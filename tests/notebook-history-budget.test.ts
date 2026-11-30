import {test,expect} from "bun:test";
import {InkHistory} from "../src/features/notebook/ink";
import {createPage,type InkStroke} from "../src/features/notebook/model";
const pen=():InkStroke=>({id:crypto.randomUUID(),tool:"pen",color:"#123456",width:4,points:Array.from({length:4000},(_,i)=>[i%900+50,100]),pressures:Array(4000).fill(.5),times:Array.from({length:4000},(_,i)=>i)});
test("shared sample arrays are charged once and undo/redo retain identical budget",()=>{
 const h=new InkHistory(400000),page=createPage(),stroke=pen();
 let previous={...page,strokes:[stroke]};
 for(let i=0;i<8;i++){const next={...previous,strokes:[{...stroke,color:i%2?"#111111":"#222222"}]};h.record(page.id,previous,next);previous=next;}
 expect(h.stats().undo).toBe(8);expect(h.stats().estimatedBytes).toBeLessThan(400000);
 const cost=h.stats().estimatedBytes;
 expect(h.undo(page.id)?.strokes[0].points).toBe(stroke.points);
 expect(h.stats().estimatedBytes).toBe(cost);expect(h.redo(page.id)?.strokes[0].points).toBe(stroke.points);
 expect(h.stats().estimatedBytes).toBe(cost);
});
test("budget evicts old changes without modifying actual page content",()=>{
 const h=new InkHistory(600000),page=createPage(),a={...page,strokes:[pen()]},b={...page,strokes:[pen()]},c={...page,strokes:[pen()]};
 h.record(page.id,a,b);h.record(page.id,b,c);
 expect(h.stats().undo).toBe(1);expect(h.stats().estimatedBytes).toBeLessThanOrEqual(600000);
 expect(h.undo(page.id)?.strokes).toBe(b.strokes);expect(h.canUndo(page.id)).toBe(false);expect(c.strokes[0].points.length).toBe(4000);
 const tiny=new InkHistory(1);tiny.record(page.id,a,b);expect(tiny.stats().estimatedBytes).toBe(0);
});
test("deleting a page releases past and future without affecting other pages",()=>{
 const h=new InkHistory(),a=createPage(),b=createPage();
 h.record(a.id,a,{...a,strokes:[pen()]});h.record(b.id,b,{...b,strokes:[pen()]});
 h.undo(a.id);h.forgetPage(a.id);expect(h.canRedo(a.id)).toBe(false);expect(h.canUndo(b.id)).toBe(true);
 h.forgetPage(b.id);expect(h.stats().estimatedBytes).toBe(0);
});
test("count cap and divergent edits release retained redo memory",()=>{
 const h=new InkHistory(),page=createPage(),stroke={...pen(),points:[[100,100]] as [number,number][],pressures:undefined,times:undefined};
 let prev={...page,strokes:[stroke]};
 for(let i=0;i<60;i++){const next={...prev,strokes:[{...stroke,width:i%2?4:5}]};h.record(page.id,prev,next);prev=next;}
 expect(h.stats().undo).toBe(48);h.undo(page.id);h.record(page.id,prev,{...prev,strokes:[]});expect(h.stats().redo).toBe(0);
 h.clear();expect(h.stats().estimatedBytes).toBe(0);
});
