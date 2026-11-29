import {test,expect} from "bun:test";
import {restoreCapturedGeometry,refineInkGeometry} from "../src/features/notebook/ink-refinement";
import {styleInk,previewInkStyle} from "../src/features/notebook/ink-style";
import {createPage,serializeNotebook,parseNotebook,type InkStroke} from "../src/features/notebook/model";
import {InkHistory,inkShape} from "../src/features/notebook/ink";
const pen=():InkStroke=>({id:crypto.randomUUID(),tool:"pen",color:"#123456",width:5,points:[[200,200],[240,202],[280,200]],pressures:[.2,.4,.8],times:[1,2,3],offset:[3,4]});
test("restoring capture retains offset, pressure, time and paint",()=>{
 const s=pen(),edited=refineInkGeometry(s,1,1);
 expect(edited.controlPoints).toBeDefined();
 const restored=restoreCapturedGeometry(edited);
 expect(restored.points).toBe(s.points);expect(restored.pressures).toBe(s.pressures);expect(restored.times).toBe(s.times);expect(restored.offset).toBe(s.offset);
 expect(inkShape(restored).d).toBe(inkShape(s).d);expect(restoreCapturedGeometry(s)).toBe(s);
});
test("refuses cut or split geometry and conflicting preview operations atomically",()=>{
 const a=refineInkGeometry(pen(),1,1),b={...pen(),cuts:[[.1,.3]] as [number,number][]},all=[a,b],ids=new Set(all.map(s=>s.id));
 expect(previewInkStyle(all,ids,{restoreGeometry:true}).strokes).toBe(all);
 expect(()=>restoreCapturedGeometry({...a,span:[.1,.8]})).toThrow();
 expect(()=>styleInk([a],new Set([a.id]),{restoreGeometry:true,refinement:1})).toThrow();
});
test("restore geometry remains a reversible single transaction after save",()=>{
 const a=refineInkGeometry(pen(),1,1),p={...createPage(),strokes:[a]},next={...p,strokes:styleInk(p.strokes,new Set([a.id]),{restoreGeometry:true})};
 const h=new InkHistory();h.record(p.id,p,next);expect(h.undo(p.id)?.strokes).toBe(p.strokes);
 expect(h.redo(p.id)?.strokes).toBe(next.strokes);
 const restored=parseNotebook(serializeNotebook({version:1,pages:[next]}))!.pages[0].strokes[0];
 expect(restored.controlPoints).toBeUndefined();expect(restored.points).toEqual(a.points);
});
