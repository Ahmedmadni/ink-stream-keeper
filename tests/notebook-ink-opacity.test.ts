import {test,expect} from "bun:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {InkLayer} from "../src/features/notebook/InkMark";
import {createPage,parseNotebook,serializeNotebook,validateNotebook,type InkStroke} from "../src/features/notebook/model";
import {effectiveInkOpacity,storedInkOpacity} from "../src/features/notebook/ink-opacity";
import {styleInk} from "../src/features/notebook/ink-style";
import {splitInk} from "../src/features/notebook/ink-edit";
const stroke=(tool:InkStroke["tool"]="pen"):InkStroke=>({id:crypto.randomUUID(),tool,color:"#123456",width:4,points:[[100,300],[900,300]],smoothing:false});
const markup=(strokes:InkStroke[])=>renderToStaticMarkup(createElement(InkLayer,{strokes}));
test("legacy opacity defaults and exact serialization remain unchanged",()=>{
 const a=stroke(),b=stroke("highlighter");
 expect(effectiveInkOpacity(a)).toBe(1);expect(effectiveInkOpacity(b)).toBe(.34);
 expect(markup([a,b])).toContain('opacity="0.34"');expect(storedInkOpacity("pen",1)).toBeUndefined();
 const p={...createPage(),strokes:[a,b]};const restored=parseNotebook(serializeNotebook({version:1,pages:[p]}))!;
 expect(restored.pages[0].strokes.every(s=>s.opacity===undefined)).toBe(true);
 for(const invalid of [0,1.1,NaN])expect(()=>validateNotebook({version:1,pages:[{...p,strokes:[{...a,opacity:invalid}]}]})).toThrow();
});
test("translucent split ink composites adjacent matching fragments only once",()=>{
 const a={...stroke(),opacity:.55,cuts:[[.4,.6]] as [number,number][]};
 const parts=splitInk([a],new Set([a.id])).strokes;expect(parts.length).toBe(2);
 const rendered=markup(parts);expect(rendered.match(/opacity="0.55"/g)?.length).toBe(1);expect(rendered.match(/data-ink-paint-group=/g)?.length).toBe(1);
 expect(markup([parts[0],{...parts[1],opacity:.8}])).toContain('opacity="0.8"');
 expect(markup([parts[0],{...parts[1],opacity:.8}]).match(/data-ink-paint-group=/g)?.length).toBe(2);
 const b={...stroke("highlighter"),cuts:[[.4,.6]] as [number,number][]};expect(markup(splitInk([b],new Set([b.id])).strokes).match(/opacity="0.34"/g)?.length).toBe(1);
});
test("selected opacity changes preserve original geometry and explicit default reset",()=>{
 const a=stroke(),b=stroke("highlighter"),source=[a,b],ids=new Set([a.id]);
 const changed=styleInk(source,ids,{opacity:.65});expect(changed[0].points).toBe(a.points);expect(changed[1]).toBe(b);expect(changed[0].opacity).toBe(.65);
 expect(styleInk(changed,ids,{opacity:1})[0].opacity).toBeUndefined();
 expect(styleInk(source,ids,{opacity:1})).toBe(source);expect(()=>styleInk(source,ids,{opacity:0})).toThrow();
 const p={...createPage(),strokes:changed};expect(parseNotebook(serializeNotebook({version:1,pages:[p]}))!.pages[0].strokes[0].opacity).toBe(.65);
});
