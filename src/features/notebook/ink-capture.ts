import type {InkStroke} from "./model";
import type {Point} from "./ink";

/** Distance filter plus real pen pressure changes. Pointer-up pressure is
 * commonly zero; don't append a fabricated taper to a stationary endpoint. */
export function shouldCaptureInkSample(stroke:InkStroke,next:Point,aspect:number,event:Pick<PointerEvent,"type"|"pointerType"|"pressure">):boolean{
  const prev=stroke.points[stroke.points.length-1];
  if(Math.hypot(next[0]-prev[0],(next[1]-prev[1])*aspect)>=.35)return true;
  return stroke.tool==="pen"&&!!stroke.pressures&&event.pointerType==="pen"&&event.type==="pointermove"&&
    Number.isFinite(event.pressure)&&event.pressure>=0&&event.pressure<=1&&
    Math.abs(event.pressure-stroke.pressures[stroke.pressures.length-1])>=.01;
}

export type CaptureSample={point:Point;type:string;pointerType:string;pressure:number;time:number};
/** Validate all captured values, allocate arrays once per native event, and
 * never mutate the source stroke or its original arrays. */
export function appendInkSamples(source:InkStroke,samples:Iterable<CaptureSample>,aspect:number):{stroke:InkStroke;full:boolean}{
 if(!Number.isFinite(aspect)||aspect<=0)return {stroke:source,full:false};
 let next:InkStroke|undefined;
 for(const sample of samples){
  if(!sample.point.every(v=>Number.isFinite(v)&&v>=0&&v<=1000))continue;
  if(source.times&&(!Number.isSafeInteger(sample.time)||sample.time<0))continue;
  if(source.pressures&&(!Number.isFinite(sample.pressure)||sample.pressure<0||sample.pressure>1))continue;
  const current=next??source;
  if(!shouldCaptureInkSample(current,sample.point,aspect,sample))continue;
  if(current.points.length>=4000)return {stroke:current,full:true};
  if(!next)next={...source,points:[...source.points],...(source.times?{times:[...source.times]}:{}),...(source.pressures?{pressures:[...source.pressures]}:{})};
  next.points.push(sample.point);
  if(next.times)next.times.push(Math.max(next.times[next.times.length-1],sample.time));
  if(next.pressures)next.pressures.push(sample.pressure);
 }
 return {stroke:next??source,full:false};
}
