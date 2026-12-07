import {expect,test} from "bun:test";
import {visibleInkRuns} from "../src/features/notebook/ink-segments";
import type {InkStroke} from "../src/features/notebook/model";
import {appendPressureSamples,pressureStats,pressureWidthFactor,MAX_CALIBRATION_SAMPLES} from "../src/features/notebook/pen-calibration";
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

test("calibration curve agrees exactly with saved geometry across pressure and response ranges",()=>{
 for(const response of [.5,.7,1,1.3,1.5])for(const pressure of [0,.01,.1,.25,.5,.75,.99,1]){
  const stroke:InkStroke={id:crypto.randomUUID(),tool:"pen",color:"#293648",width:8,points:[[100,100]],pressures:[pressure],pressureResponse:response};
  for(const aspect of [.75,1,1.4,2]){
   const center=visibleInkRuns(stroke,aspect)[0][0];
   expect(center.r*2).toBe(stroke.width*pressureWidthFactor(pressure,response));
   expect(center.x).toBe(100);
   expect(center.y).toBe(100*aspect);
  }
 }
});
