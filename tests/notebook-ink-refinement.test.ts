import {test,expect} from "bun:test";
import {refineInkGeometry} from "../src/features/notebook/ink-refinement";
import {styleInk,previewInkStyle} from "../src/features/notebook/ink-style";
import {createPage,serializeNotebook,parseNotebook,type InkStroke} from "../src/features/notebook/model";
import {InkHistory} from "../src/features/notebook/ink";
const pen=():InkStroke=>({id:crypto.randomUUID(),tool:"pen",color:"#123456",width:4,points:[[200,200],[220,202],[240,200],[260,202],[280,200]],pressures:[.2,.4,.5,.6,.8],times:[1,2,3,4,5]});
test("bounded refinement preserves raw capture, endpoints, and pressure in portrait and landscape",()=>{
 const s=pen(),before=structuredClone(s);
 for(const aspect of [1,.7,1.4]){
   const next=refineInkGeometry(s,1,aspect);
   expect(next.controlPoints).toBeDefined();expect(next.points).toBe(s.points);expect(next.pressures).toBe(s.pressures);expect(next.times).toBe(s.times);
   expect(next.controlPoints![0]).toEqual(s.points[0]);expect(next.controlPoints![4]).toEqual(s.points[4]);
   next.controlPoints!.forEach((p,i)=>expect(Math.hypot(p[0]-s.points[i][0],(p[1]-s.points[i][1])*aspect)).toBeLessThanOrEqual(2.000001));
 }
 expect(s).toEqual(before);
});
test("sharp corners, dots, straight irregular samples and zero strength remain unchanged",()=>{
 const s=pen();
 for(const points of [[[100,100],[110,100],[110,110]],[[100,100],[100,100],[100,100]],[[100,100],[105,100],[140,100]]]){
   const v={...s,points:points as InkStroke["points"],pressures:undefined,times:undefined};expect(refineInkGeometry(v,1,1)).toBe(v);
 }
 expect(refineInkGeometry(s,0,1)).toBe(s);
});
test("clipped or edited selections fail atomically; valid edits persist with one undo step",()=>{
 const s=pen(),cut={...pen(),cuts:[[.2,.4]] as [number,number][]},all=[s,cut];
 const bad=previewInkStyle(all,new Set(all.map(v=>v.id)),{refinement:.5});expect(bad.changed).toBe(false);expect(bad.strokes).toBe(all);
 const p={...createPage(),strokes:[s]},next={...p,strokes:styleInk(p.strokes,new Set([s.id]),{refinement:1})};
 const h=new InkHistory();h.record(p.id,p,next);expect(h.undo(p.id)?.strokes).toBe(p.strokes);
 expect(parseNotebook(serializeNotebook({version:1,pages:[next]}))?.pages[0].strokes).toEqual(next.strokes);
});
