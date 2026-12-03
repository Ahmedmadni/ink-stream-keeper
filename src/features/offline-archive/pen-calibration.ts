export type PressureStats={count:number;min:number;max:number;mean:number};
export const MAX_CALIBRATION_SAMPLES=512;
/** Keep only bounded in-memory diagnostics; no coordinates or notebook identity. */
export function appendPressureSamples(previous:readonly number[],samples:Iterable<{pressure:number;pointerType:string;type:string}>):number[]{
 const next=[...previous].slice(-MAX_CALIBRATION_SAMPLES);
 for(const sample of samples){
  if(sample.pointerType!=="pen"||!["pointerdown","pointermove"].includes(sample.type)||!Number.isFinite(sample.pressure)||sample.pressure<0||sample.pressure>1)continue;
  next.push(sample.pressure);
  if(next.length>MAX_CALIBRATION_SAMPLES)next.shift();
 }
 return next;
}
export function pressureStats(samples:readonly number[]):PressureStats|null{
 const valid=samples.filter(p=>Number.isFinite(p)&&p>=0&&p<=1);
 if(!valid.length)return null;
 return {count:valid.length,min:Math.min(...valid),max:Math.max(...valid),mean:valid.reduce((sum,p)=>sum+p,0)/valid.length};
}
export function pressureWidthFactor(pressure:number,response:number):number{
 return .25+.75*Math.pow(Math.min(1,Math.max(0,pressure)),Math.min(1.5,Math.max(.5,response)));
}
