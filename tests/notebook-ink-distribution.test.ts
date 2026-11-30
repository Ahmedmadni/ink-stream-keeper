import {test,expect} from "bun:test";
import {distributeInkGroups,previewInkDistribution,inkGroupBounds} from "../src/features/notebook/ink-distribution";
import {createPage,serializeNotebook,parseNotebook,type InkStroke} from "../src/features/notebook/model";
import {InkHistory} from "../src/features/notebook/ink";
const pen=(x:number,y:number):InkStroke=>({id:crypto.randomUUID(),tool:"pen",color:"#123456",width:4,points:[[x,y],[x+20,y+10]],pressures:[1,1],times:[1,2]});
test("horizontal equal gaps preserve each explicit group, both endpoints and unrelated strokes",()=>{
 const a=pen(100,200),b=pen(210,200),dot=pen(212,175),c=pen(700,200),other=pen(400,800),source=[a,b,dot,c,other];
 const next=distributeInkGroups(source,[[c.id],[b.id,dot.id],[a.id]],"horizontal");
 expect(next[0]).toBe(a);expect(next[3]).toBe(c);expect(next[4]).toBe(other);
 expect(next[1].offset).toEqual(next[2].offset);expect(next[1].points).toBe(b.points);expect(next[2].times).toBe(dot.times);
 const first=inkGroupBounds([next[0]],1),middle=inkGroupBounds([next[1],next[2]],1),last=inkGroupBounds([next[3]],1);
 expect(middle.left-first.right).toBeCloseTo(last.left-middle.right);
});
test("vertical distribution works in physical page aspect and persists one undo",()=>{
 const a=pen(200,100),b=pen(220,210),c=pen(190,700),p={...createPage(),strokes:[a,b,c]};
 const next={...p,strokes:distributeInkGroups(p.strokes,[[a.id],[b.id],[c.id]],"vertical",1.4)};
 expect(next.strokes[1].offset?.[0]).toBe(0);const first=inkGroupBounds([a],1.4),middle=inkGroupBounds([next.strokes[1]],1.4),last=inkGroupBounds([c],1.4);
 expect(middle.top-first.bottom).toBeCloseTo(last.top-middle.bottom);
 const history=new InkHistory();history.record(p.id,p,next);expect(history.undo(p.id)?.strokes).toBe(p.strokes);
 expect(parseNotebook(serializeNotebook({version:1,pages:[next]}))?.pages[0].strokes).toEqual(next.strokes);
});
test("overlap, duplicate or incomplete groups and budget reject without partial writes",()=>{
 const a=pen(100,200),b=pen(105,200),c=pen(700,200),source=[a,b,c];
 for(const groups of [[[a.id],[b.id],[c.id]],[[a.id],[a.id],[c.id]],[[a.id],[],[c.id]],[[a.id],[c.id]]]){
 const result=previewInkDistribution(source,groups,"horizontal");expect(result.strokes).toBe(source);expect(result.error).not.toBe("");
 }
 const d=pen(210,200);expect(()=>distributeInkGroups([a,d,c],[[a.id],[d.id],[c.id]],"horizontal",1,0)).toThrow();
});
