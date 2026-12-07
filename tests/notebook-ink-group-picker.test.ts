import {test,expect} from "bun:test";
import {pickInkStroke,assignInkGroup,taperedInkGap} from "../src/features/notebook/ink-group-picker";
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

test("stationary pressure selection uses the largest visible radius",()=>{
 const a={...pen([[150,150],[150,150]]),width:20,pressures:[0,1]};
 for(const aspect of [.707,1,1.414]){
  expect(pickInkStroke([a],new Set([a.id]),[150,150*aspect+9],aspect,1)).toBe(a.id);
  expect(pickInkStroke([a],new Set([a.id]),[150,150*aspect+12],aspect,1)).toBeNull();
 }
});
test("tapered gap minimizes distance to ink instead of only its centerline",()=>{
 const a={x:0,y:0,r:2,t:0},b={x:10,y:0,r:8,t:1};
 expect(taperedInkGap(a,b,2,10)).toBeCloseTo(4.8,10);
 expect(taperedInkGap(b,a,2,10)).toBeCloseTo(4.8,10);
 expect(taperedInkGap(a,b,5,0)).toBe(0);
 expect(taperedInkGap(a,{...b,x:1},0,10)).toBeCloseTo(Math.hypot(1,10)-8,10);
});
test("distant segment pruning retains topmost overlapping and clipped selection behavior",()=>{
 const a=pen([[100,100],[900,100]]),b=pen([[100,100],[900,100]]);
 const ids=new Set([a.id,b.id]);
 expect(pickInkStroke([a,b],ids,[500,100],1,3)).toBe(b.id);
 expect(pickInkStroke([a,{...b,cuts:[[.4,.6]]}],ids,[500,100],1,3)).toBe(a.id);
 expect(pickInkStroke([a,b],ids,[500,900],1,3)).toBeNull();
});
