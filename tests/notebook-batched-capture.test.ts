import {test,expect} from "bun:test";
import {appendInkSamples,type CaptureSample} from "../src/features/notebook/ink-capture";
import type {InkStroke} from "../src/features/notebook/model";
const pen=():InkStroke=>({id:crypto.randomUUID(),tool:"pen",color:"#123456",width:4,points:[[100,100]],pressures:[.2],times:[10]});
const sample=(x:number,p:number,time:number,type="pointermove"):CaptureSample=>({point:[x,100],type,pointerType:"pen",pressure:p,time});
test("batch capture preserves source arrays, pressure-only changes and monotonic time",()=>{
 const source=pen(),result=appendInkSamples(source,[sample(100,.5,11),sample(101,.6,9),sample(101,0,12,"pointerup")],1);
 expect(result.stroke.points).toEqual([[100,100],[100,100],[101,100]]);
 expect(result.stroke.pressures).toEqual([.2,.5,.6]);expect(result.stroke.times).toEqual([10,11,11]);
 expect(source.points).toEqual([[100,100]]);expect(source.pressures).toEqual([.2]);expect(source.times).toEqual([10]);
});
test("invalid positions, pressure and timestamps are skipped atomically",()=>{
 const source=pen();const result=appendInkSamples(source,[sample(NaN,.5,11),sample(101,2,11),sample(101,.5,NaN),sample(100,.2,11)],1);
 expect(result.stroke).toBe(source);expect(result.full).toBe(false);
});
test("bounded capture keeps valid samples through the exact 4000-point limit",()=>{
 const source=pen();source.points=Array.from({length:3999},()=>[100,100] as [number,number]);source.times=Array(3999).fill(10);source.pressures=Array(3999).fill(.2);
 const result=appendInkSamples(source,[sample(101,.4,11),sample(102,.6,12)],1);
 expect(result.full).toBe(true);expect(result.stroke.points.length).toBe(4000);expect(result.stroke.pressures?.length).toBe(4000);expect(result.stroke.times?.length).toBe(4000);expect(source.points.length).toBe(3999);
});
