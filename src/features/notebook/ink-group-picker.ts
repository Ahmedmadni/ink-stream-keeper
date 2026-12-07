import {visibleInkRuns,type Center} from "./ink-segments";
import type {InkStroke} from "./model";
type Point=[number,number];
/** Minimum gap to a linearly tapered sampled segment. The closest
 * centerline point need not minimize distance minus the varying radius. */
export function taperedInkGap(a:Center,b:Center,x:number,y:number):number{
 const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy),dr=b.r-a.r;
 if(length===0)return Math.max(0,Math.hypot(x-a.x,y-a.y)-Math.max(a.r,b.r));
 const ux=dx/length,uy=dy/length,ox=x-a.x,oy=y-a.y;
 const along=ox*ux+oy*uy,perpendicular=Math.abs(ox*uy-oy*ux);
 const gap=(t:number)=>Math.hypot(along-length*t,perpendicular)-(a.r+dr*t);
 let minimum=Math.min(gap(0),gap(1));
 // In the interior, the derivative of distance equals the radius slope.
 // When |dr| >= length, an endpoint already minimizes the convex gap.
 if(Math.abs(dr)<length){
  const slope=dr/length;
  const t=(along+perpendicular*slope/Math.sqrt(1-slope*slope))/length;
  if(t>0&&t<1)minimum=Math.min(minimum,gap(t));
 }
 return Math.max(0,minimum);
}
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
    const a=run[Math.max(0,i-1)],b=run[i];
    // Cheap conservative rejection before the precise tapered distance.
    const padding=best+Math.max(a.r,b.r);
    if(x<Math.min(a.x,b.x)-padding||x>Math.max(a.x,b.x)+padding||
       y<Math.min(a.y,b.y)-padding||y>Math.max(a.y,b.y)+padding)continue;
    const distance=taperedInkGap(a,b,x,y);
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
