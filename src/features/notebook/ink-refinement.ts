import type {InkStroke} from "./model";
type Point=InkStroke["points"][number];
/** Gentle local jitter reduction, not handwriting recognition. Keep endpoints,
 * stationary samples, sharp corners and the exact raw capture. No resampling,
 * invented pressure/time, or changes to an existing cut parameter domain. */
export function canRefineInk(stroke:InkStroke){
  return stroke.tool==="pen"&&!stroke.cuts?.length&&!stroke.span&&!stroke.controlPoints&&!stroke.controlKnots;
}
export function refineInkGeometry(stroke:InkStroke,strength:number,aspect:number):InkStroke{
  if(!Number.isFinite(strength)||strength<0||strength>1||!Number.isFinite(aspect)||aspect<=0)
    throw Error("درجة التنعيم أو أبعاد الورقة غير صالحة.");
  if(strength===0)return stroke;
  if(!canRefineInk(stroke))throw Error("التنعيم الهندسي متاح لضربات القلم غير الممسوحة أو المعدلة هندسيًا فقط.");
  const source=stroke.points;
  if(source.length<3)return stroke;
  const maxShift=2*strength;
  const points:Point[]=source.map((p,i)=>{
    if(i===0||i===source.length-1)return p;
    const a=source[i-1],b=source[i+1];
    const ux=p[0]-a[0],uy=(p[1]-a[1])*aspect,vx=b[0]-p[0],vy=(b[1]-p[1])*aspect;
    const u=Math.hypot(ux,uy),v=Math.hypot(vx,vy);
    // Dots, repeated samples and pronounced turns carry letter shape.
    if(u<.001||v<.001||(ux*vx+uy*vy)/(u*v)<.5)return p;
    // Interpolate by segment lengths to avoid moving irregularly spaced
    // samples along a straight line. Clamp perpendicular displacement.
    const t=u/(u+v);
    const dx=a[0]+(b[0]-a[0])*t-p[0],dy=(a[1]+(b[1]-a[1])*t-p[1])*aspect;
    const magnitude=Math.hypot(dx,dy);
    if(magnitude<.00001)return p;
    const factor=Math.min(strength,maxShift/magnitude);
    return [p[0]+dx*factor,p[1]+dy*factor/aspect];
  });
  if(points.every((p,i)=>p===source[i]))return stroke;
  return {...stroke,controlPoints:points};
}

/** Restore raw capture geometry, not historical position or styling. Refuse
 * cut/fragment domains so restoration cannot reveal an erased section. */
export function canRestoreCapturedGeometry(stroke:InkStroke){
  return stroke.tool==="pen"&&!stroke.cuts?.length&&!stroke.span;
}
export function restoreCapturedGeometry(stroke:InkStroke):InkStroke{
  if(!canRestoreCapturedGeometry(stroke))throw Error("استعادة المسار الأصلي لا تدعم المقاطع الممسوحة أو المفصولة أو المظلل.");
  if(!stroke.controlPoints&&!stroke.controlKnots)return stroke;
  return {...stroke,controlPoints:undefined,controlKnots:undefined};
}
