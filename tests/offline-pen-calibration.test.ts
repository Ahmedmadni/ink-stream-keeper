import {expect,test} from "bun:test";
import {appendPressureSamples,pressureStats,pressureWidthFactor,MAX_CALIBRATION_SAMPLES} from "../src/features/offline-archive/pen-calibration";
test("only finite real pen contact samples contribute to diagnostics",()=>{
 const samples=appendPressureSamples([],[
  {pointerType:"pen",type:"pointerdown",pressure:.2},
  {pointerType:"pen",type:"pointermove",pressure:.8},
  {pointerType:"pen",type:"pointerup",pressure:0},
  {pointerType:"touch",type:"pointermove",pressure:.5},
  {pointerType:"mouse",type:"pointermove",pressure:.5},
  {pointerType:"pen",type:"pointermove",pressure:NaN},
  {pointerType:"pen",type:"pointermove",pressure:2}
 ]);
 expect(samples).toEqual([.2,.8]);
 expect(pressureStats(samples)).toEqual({count:2,min:.2,max:.8,mean:.5});
 expect(pressureStats([])).toBeNull();
});
test("calibration memory is bounded and does not mutate source samples",()=>{
 const previous=[.2];
 const samples=appendPressureSamples(previous,Array.from({length:600},()=>({pointerType:"pen",type:"pointermove",pressure:.6})));
 expect(samples.length).toBe(MAX_CALIBRATION_SAMPLES);expect(previous).toEqual([.2]);expect(pressureStats(samples)?.min).toBe(.6);
});
test("preview matches the pressure response curve endpoints and direction",()=>{
 for(const response of [.5,1,1.5]){
  expect(pressureWidthFactor(0,response)).toBe(.25);
  expect(pressureWidthFactor(1,response)).toBe(1);
  expect(pressureWidthFactor(.8,response)).toBeGreaterThan(pressureWidthFactor(.2,response));
 }
 expect(pressureWidthFactor(.5,.5)).toBeGreaterThan(pressureWidthFactor(.5,1.5));
});
