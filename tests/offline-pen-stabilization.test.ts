import {expect,test} from "bun:test";
import {appendInkSamples} from "../src/features/notebook/ink-capture";
import {stabilizePen} from "../src/features/notebook/pen-stabilizer";
import {inkShape} from "../src/features/notebook/ink";
import {createPage,serializeNotebook,parseNotebook,type InkStroke} from "../src/features/notebook/model";
test("offline stabilization preserves captured coordinates, pressure and time through notebook serialization",()=>{
 const start:InkStroke={id:crypto.randomUUID(),tool:"pen",color:"#293648",width:4,points:[[100,100]],pressures:[.4],times:[10],pressureResponse:1.5};
 const captured=appendInkSamples(start,[
  {point:[120,125],type:"pointermove",pointerType:"pen",pressure:.6,time:20},
  {point:[150,110],type:"pointermove",pointerType:"pen",pressure:.8,time:30},
  {point:[180,140],type:"pointermove",pointerType:"pen",pressure:.7,time:40},
 ],1.4).stroke;
 const smooth=stabilizePen(captured,.8,1.4);
 expect(smooth.controlPoints).toBeDefined();
 expect(smooth.points).toBe(captured.points);
 expect(smooth.pressures).toBe(captured.pressures);
 expect(smooth.times).toBe(captured.times);
 expect(smooth.pressureResponse).toBe(1.5);
 expect(smooth.controlPoints?.[0]).toEqual(captured.points[0]);
 expect(smooth.controlPoints?.at(-1)).toEqual(captured.points.at(-1));
 const page=createPage({paper:"ledger"});
 const restored=parseNotebook(serializeNotebook({version:1,pages:[{...page,strokes:[smooth]}]}))?.pages[0].strokes[0];
 expect(restored).toEqual(smooth);
 expect(inkShape(restored!,1.4)).toEqual(inkShape(smooth,1.4));
 expect(stabilizePen(captured,0,1.4)).toBe(captured);
 expect(stabilizePen({...captured,tool:"highlighter",pressures:undefined,pressureResponse:undefined},.8,1.4).controlPoints).toBeUndefined();
});

test("stationary pressure samples do not acquire fictitious motion during stabilization",()=>{
 const stroke:InkStroke={id:crypto.randomUUID(),tool:"pen",color:"#293648",width:4,points:[[100,100],[100,100],[101,100],[150,180],[150,180],[151,180],[400,200],[400,200]],pressures:[.1,.8,.4,.3,.9,.5,.2,.7],times:[0,1,2,3,4,5,6,7]};
 for(const aspect of [.75,1,1.4,2]){
  const result=stabilizePen(stroke,.8,aspect);
  const points=result.controlPoints!;
  expect(points.length).toBe(stroke.points.length);
  for(const [a,b] of [[0,1],[3,4],[6,7]])expect(points[a]).toEqual(points[b]);
  expect(points[0]).toEqual(stroke.points[0]);
  expect(points.at(-1)).toEqual(stroke.points.at(-1));
  expect(result.pressures).toBe(stroke.pressures);
  expect(result.times).toBe(stroke.times);
  expect(points.every(p=>p.every(v=>Number.isFinite(v)&&v>=0&&v<=1000))).toBe(true);
 }
});
test("zero-length and already edited paths remain unchanged",()=>{
 const stroke:InkStroke={id:crypto.randomUUID(),tool:"pen",color:"#293648",width:4,points:[[10,10],[10,10],[10,10]],pressures:[.2,.5,.8]};
 expect(stabilizePen(stroke,1,1.4)).toBe(stroke);
 const edited={...stroke,points:[[10,10],[20,30],[40,50]] as InkStroke["points"],controlPoints:[[10,10],[22,32],[40,50]] as InkStroke["points"]};
 expect(stabilizePen(edited,1,1.4)).toBe(edited);
});
