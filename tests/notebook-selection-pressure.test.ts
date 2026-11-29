import {test,expect} from "bun:test";
import {styleInk,previewInkStyle} from "../src/features/notebook/ink-style";
import {visibleInkRuns} from "../src/features/notebook/ink-segments";
import {InkHistory} from "../src/features/notebook/ink";
import {createPage,serializeNotebook,parseNotebook,type InkStroke} from "../src/features/notebook/model";
const pen=():InkStroke=>({id:crypto.randomUUID(),tool:"pen",width:20,color:"#123456",points:[[100,200],[500,200],[900,200]],pressures:[.25,.25,.25],times:[1,2,3],smoothing:false});
test("selected pressure edits preserve captured samples, cuts and unchanged neighbors",()=>{
 const s={...pen(),cuts:[[.4,.6]] as [number,number][]},other=pen(),source=[s,other],ids=new Set([s.id]);
 for(const aspect of [.7,1,1.4]){
  const next=styleInk(source,ids,{pressureResponse:.5},aspect);
  expect(next[0].pressureResponse).toBe(.5);expect(next[1]).toBe(other);
  for(const k of ["points","pressures","times","cuts"] as const)expect(next[0][k]).toBe(s[k]);
  expect(visibleInkRuns(next[0],aspect)[0][0].r).toBeGreaterThan(visibleInkRuns(s,aspect)[0][0].r);
 }
 expect(styleInk(source,ids,{pressureResponse:1})).toBe(source);
});
test("unsupported or invalid pressure edits fail the whole selection",()=>{
 const a=pen(),b={...pen(),pressures:undefined},source=[a,b],ids=new Set(source.map(v=>v.id));
 for(const p of [.49,1.51,NaN,Infinity,.5]){const result=previewInkStyle(source,ids,{pressureResponse:p});expect(result.changed).toBe(false);expect(result.strokes).toBe(source);expect(result.error).not.toBe("");}
 const edge={...pen(),points:[[5,100],[500,100],[900,100]] as InkStroke["points"]};
 expect(()=>styleInk([edge],new Set([edge.id]),{pressureResponse:.5})).toThrow("خارج الورقة");
 expect(styleInk([edge],new Set([edge.id]),{pressureResponse:1.5})[0].pressureResponse).toBe(1.5);
});
test("pressure adjustment persists and supports single-step undo",()=>{
 const s=pen(),page={...createPage(),strokes:[s]},after={...page,strokes:styleInk(page.strokes,new Set([s.id]),{pressureResponse:1.5})};
 const history=new InkHistory();history.record(page.id,page,after);expect(history.undo(page.id)?.strokes).toBe(page.strokes);
 expect(history.redo(page.id)?.strokes).toBe(after.strokes);
 expect(parseNotebook(serializeNotebook({version:1,pages:[after]}))?.pages[0].strokes).toEqual(after.strokes);
});
