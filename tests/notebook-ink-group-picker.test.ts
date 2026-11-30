import {test,expect} from "bun:test";
import {pickInkStroke,assignInkGroup} from "../src/features/notebook/ink-group-picker";
import type {InkStroke} from "../src/features/notebook/model";
const pen=(points:InkStroke["points"]):InkStroke=>({id:crypto.randomUUID(),tool:"pen",color:"#123456",width:4,points,smoothing:false});
test("pick selects only eligible visible ink and uses physical aspect",()=>{
 const a=pen([[100,100],[300,100]]),b=pen([[100,200],[300,200]]);
 expect(pickInkStroke([a,b],new Set([a.id,b.id]),[200,140],1.4,8)).toBe(a.id);
 expect(pickInkStroke([a,b],new Set([b.id]),[200,140],1.4,8)).toBeNull();
 const clipped={...a,cuts:[[.3,.7]] as [number,number][]};
 expect(pickInkStroke([clipped],new Set([a.id]),[200,140],1.4,8)).toBeNull();
});
test("dots and topmost overlapping strokes are pickable",()=>{
 const a=pen([[150,150]]),b=pen([[150,150]]);
 expect(pickInkStroke([a,b],new Set([a.id,b.id]),[150,150],1,10)).toBe(b.id);
 expect(pickInkStroke([a],new Set([a.id]),[600,600],1,10)).toBeNull();
});
test("batch assignment is immutable and rejects foreign strokes and invalid groups",()=>{
 const old={a:1,b:1,c:2};expect(assignInkGroup(old,["a","b"],3)).toEqual({a:3,b:3,c:2});expect(old).toEqual({a:1,b:1,c:2});
 expect(()=>assignInkGroup(old,["a","x"],3)).toThrow();expect(()=>assignInkGroup(old,["a"],13)).toThrow();
});
