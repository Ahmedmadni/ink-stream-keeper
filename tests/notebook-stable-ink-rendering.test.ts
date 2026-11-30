import {expect,test} from "bun:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {InkLayer,SavedInkLayer,InkMark,LiveInkMark} from "../src/features/notebook/InkMark";
import {stabilizePen} from "../src/features/notebook/pen-stabilizer";
import type {InkStroke} from "../src/features/notebook/model";
const pen=():InkStroke=>({id:crypto.randomUUID(),tool:"pen",color:"#123456",width:4,points:[[100,100],[150,160],[200,100]],pressures:[.2,.5,.9],times:[1,2,3]});
test("saved layer preserves ordering, opacity and selected appearance when no strokes are erased",()=>{
 const a=pen(),b={...pen(),opacity:.6},strokes=[a,b],selected=new Set([b.id]);
 expect(renderToStaticMarkup(createElement(SavedInkLayer,{strokes,aspect:1.4,selected,erased:new Set<string>()}))).toBe(renderToStaticMarkup(createElement(InkLayer,{strokes,aspect:1.4,selected})));
});
test("erased IDs are filtered before compositing and source data is untouched",()=>{
 const a={...pen(),tool:"highlighter" as const,pressures:undefined,paintGroup:crypto.randomUUID(),opacity:.45},b={...a,id:crypto.randomUUID()};
 const strokes=[a,b],before=structuredClone(strokes);
 const html=renderToStaticMarkup(createElement(SavedInkLayer,{strokes,aspect:1,erased:new Set([a.id])}));
 expect(html).not.toContain(a.id);expect(html).toContain(b.id);expect(html).toContain('opacity="0.45"');expect(strokes).toEqual(before);
});
test("live mark uses the identical stabilization and rendering as the finalized geometry",()=>{
 const stroke=pen();
 for(const strength of [0,.55,1]){
  const actual=renderToStaticMarkup(createElement(LiveInkMark,{stroke,aspect:1.4,strength}));
  const expected=renderToStaticMarkup(createElement(InkMark,{stroke:stabilizePen(stroke,strength,1.4),aspect:1.4}));
  expect(actual).toBe(expected);
 }
});
