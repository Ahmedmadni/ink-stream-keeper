import { getStrokePoints } from "perfect-freehand";
import type { InkStroke } from "./model";
/** Optional stabilization of NEW pen geometry. Raw capture/pressure/time stay
 * untouched. The shared renderer/eraser/PDF continue to use controlPoints.
 * This is path stabilization, not text recognition or a paint-texture engine. */
export function stabilizePen(stroke: InkStroke, strength: number, aspect: number): InkStroke {
  if (!strength || stroke.tool !== "pen" || stroke.points.length < 3 || stroke.controlPoints || stroke.cuts || stroke.span) return stroke;
  if (!Number.isFinite(strength) || strength < 0 || strength > 1 || !Number.isFinite(aspect) || aspect <= 0) return stroke;
  if(stroke.points.every(([x,y])=>x===stroke.points[0][0]&&y===stroke.points[0][1]))return stroke;
  const points = getStrokePoints(stroke.points.map(([x, y]) => [x, y * aspect]), { size: stroke.width, streamline: strength, last: true });
  if (points.length < 2) return stroke;
  // Correspondence by cumulative physical distance, not index ratio:
  // uneven event sampling and stationary pressure samples must not shift
  // later corners or associate pressure with a different part of the stroke.
  const distances=(path:readonly (readonly number[])[])=>{
    const cumulative=[0];
    for(let i=1;i<path.length;i++)cumulative.push(cumulative[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]));
    return cumulative;
  };
  const raw=stroke.points.map(([x,y])=>[x,y*aspect]);
  const smooth=points.map(p=>p.point);
  const rawDistance=distances(raw),smoothDistance=distances(smooth);
  const rawTotal=rawDistance[rawDistance.length-1],smoothTotal=smoothDistance[smoothDistance.length-1];
  if(!Number.isFinite(rawTotal)||!Number.isFinite(smoothTotal)||rawTotal<=0||smoothTotal<=0)return stroke;
  let n=0;
  const controlPoints = stroke.points.map((original, i): [number, number] => {
    if (i === 0 || i === stroke.points.length - 1) return [...original];
    const target=rawDistance[i]/rawTotal*smoothTotal;
    while(n+1<smooth.length-1&&smoothDistance[n+1]<=target)n++;
    const a=smooth[n],b=smooth[n+1];
    const span=smoothDistance[n+1]-smoothDistance[n];
    const f=span>0?Math.max(0,Math.min(1,(target-smoothDistance[n])/span)):0;
    return [Math.max(0, Math.min(1000, a[0] + (b[0] - a[0]) * f)), Math.max(0, Math.min(1000, (a[1] + (b[1] - a[1]) * f) / aspect))];
  });
  // Preserve repeated physical positions, including pressure-only samples
  // at either endpoint, while leaving raw pressure/time arrays untouched.
  for(let i=1;i<controlPoints.length;i++){
    if(rawDistance[i]===rawDistance[i-1])controlPoints[i]=[...controlPoints[i-1]];
  }
  for(let i=controlPoints.length-2;i>=0&&rawDistance[i]===rawTotal;i--)controlPoints[i]=[...stroke.points[stroke.points.length-1]];
  return { ...stroke, controlPoints };
}
