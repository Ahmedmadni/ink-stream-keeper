import {visibleInkRuns} from "./ink-segments";
import type {InkStroke} from "./model";
type Point=[number,number];
/** Closest painted centerline distance, in physical page-width units.
 * Only selected and visible runs are eligible. Prefer topmost on exact ties. */
export function pickInkStroke(strokes:InkStroke[],ids:Set<string>,point:Point,aspect:number,tolerance:number):string|null{
 if(!Number.isFinite(aspect)||aspect<=0||!Number.isFinite(tolerance)||tolerance<=0||!point.every(Number.isFinite))return null;
 let best=tolerance,id:string|null=null;
 const [x,y]=point;
 for(const s of strokes){
  if(!ids.has(s.id))continue;
  for(const run of visibleInkRuns(s,aspect)){
   for(let i=0;i<run.length;i++){
    const a=run[Math.max(0,i-1)],b=run[i],dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
    const distance=Math.max(0,Math.hypot(x-a.x-t*dx,y-a.y-t*dy)-(a.r+(b.r-a.r)*t));
    if(distance<=best){best=distance;id=s.id;}
   }
  }
 }
 return id;
}
export function assignInkGroup(current:Record<string,number>,ids:readonly string[],group:number):Record<string,number>{
 if(!Number.isInteger(group)||group<1||group>12)throw Error("Invalid group");
 const next={...current};
 for(const id of ids){if(!Object.prototype.hasOwnProperty.call(current,id))throw Error("Invalid stroke selection");next[id]=group;}
 return next;
}
