import {test,expect} from "bun:test";
import {alignInkGroup,previewInkAlignment} from "../src/features/notebook/ink-alignment";
import {createPage,serializeNotebook,parseNotebook,type InkStroke} from "../src/features/notebook/model";
import {InkHistory} from "../src/features/notebook/ink";
const pen=(x:number,y:number):InkStroke=>({id:crypto.randomUUID(),tool:"pen",color:"#123456",width:10,points:[[x,y],[x+20,y+10]],times:[1,2],pressures:[1,1]});
test("aligns selected strokes as one group with unchanged internal spacing and capture",()=>{
 const a=pen(100,200),b=pen(150,230),c=pen(700,700),source=[a,b,c],ids=new Set([a.id,b.id]);
 for(const aspect of [.7,1,1.4]){
 const result=alignInkGroup(source,ids,{horizontal:"right",vertical:"top"},aspect);
 expect(result[0].offset).toEqual(result[1].offset);
 expect(result[1].offset![0]).toBe(775);
 expect(result[0].offset![1]).toBeCloseTo(50-200+5/aspect);
 expect(result[2]).toBe(c);
 expect(result[0].points).toBe(a.points);expect(result[0].times).toBe(a.times);expect(result[0].pressures).toBe(a.pressures);
 }
});
test("unsafe or stale selection and invalid size budget fail without partial changes",()=>{
 const a=pen(1,2),b=pen(960,960),source=[a,b],ids=new Set([a.id,b.id]);
 for(const options of [{horizontal:"left",vertical:"top"},{horizontal:"right",vertical:"bottom"}] as const){
 const p=previewInkAlignment(source,ids,options);expect(p.strokes).toBe(source);expect(p.error).not.toBe("");
 }
 expect(()=>alignInkGroup(source,new Set(["missing"]),{horizontal:"center",vertical:"center"})).toThrow();
 expect(()=>alignInkGroup([a],new Set([a.id]),{horizontal:"center",vertical:"center"},1,0)).toThrow();
});
test("alignment supports single undo and persists without changing split or erased domains",()=>{
 const a={...pen(200,200),cuts:[[.2,.4]] as [number,number][]},p={...createPage(),strokes:[a]};
 const next={...p,strokes:alignInkGroup(p.strokes,new Set([a.id]),{horizontal:"center",vertical:"center"})};
 expect(next.strokes[0].cuts).toBe(a.cuts);
 const h=new InkHistory();h.record(p.id,p,next);expect(h.undo(p.id)?.strokes).toBe(p.strokes);
 expect(parseNotebook(serializeNotebook({version:1,pages:[next]}))?.pages[0].strokes).toEqual(next.strokes);
});
