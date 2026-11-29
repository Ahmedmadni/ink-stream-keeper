import type {InkStroke} from "./model";
import {MAX_NOTEBOOK_BYTES} from "./model";
import {inkWorldPoints,visibleInkBounds,visibleInkRuns} from "./ink-segments";
import type {AlignmentPreview} from "./ink-alignment";
export type SpacingAxis="horizontal"|"vertical";
export function inkGroupBounds(strokes:InkStroke[],aspect:number){
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
 for(const s of strokes){
  const b=visibleInkBounds(s,aspect);if(!b)continue;
  let radius=s.width/2;
  if(s.tool==="pen"&&s.pressures){radius=0;for(const run of visibleInkRuns(s,aspect))for(const p of run)radius=Math.max(radius,p.r);}
  left=Math.min(left,b.x-radius);right=Math.max(right,b.x+b.width+radius);
  top=Math.min(top,b.y-radius/aspect);bottom=Math.max(bottom,b.y+b.height+radius/aspect);
 }
 if(!Number.isFinite(left))throw Error("لا يوجد حبر ظاهر في إحدى المجموعات.");
 return {left,right,top,bottom};
}
/** Equalize empty gaps between explicitly grouped strokes. Keep the two
 * outer groups fixed, preserve ordering and internal geometry, and reject
 * overlapping groups rather than guessing word or line boundaries. */
export function distributeInkGroups(source:InkStroke[],groups:readonly (readonly string[])[],axis:SpacingAxis,aspect=1,remainingBytes=MAX_NOTEBOOK_BYTES):InkStroke[]{
 if(!["horizontal","vertical"].includes(axis)||!Number.isFinite(aspect)||aspect<=0||!Number.isFinite(remainingBytes)||remainingBytes<0)
  throw Error("إعدادات التوزيع غير صالحة.");
 if(groups.length<3||groups.length>12||groups.some(g=>!g.length))throw Error("حدد ثلاث مجموعات غير فارغة على الأقل (حتى 12).");
 const byId=new Map(source.map(s=>[s.id,s]));
 const used=new Set<string>();
 const horizontal=axis==="horizontal";
 const frames=groups.map(ids=>{
  const strokes=ids.map(id=>{const s=byId.get(id);if(!s||used.has(id))throw Error("المجموعات متداخلة أو التحديد غير صالح.");used.add(id);return s;});
  const b=inkGroupBounds(strokes,aspect);
  return {ids,b,start:horizontal?b.left:b.top,end:horizontal?b.right:b.bottom};
 }).sort((a,b)=>a.start-b.start);
 for(let i=1;i<frames.length;i++)if(frames[i].start<frames[i-1].end-1e-8)
  throw Error("تتداخل المجموعات على المحور المختار. غيّر التجميع أو المحور.");
 const first=frames[0],last=frames[frames.length-1];
 const gap=(last.end-first.start-frames.reduce((sum,f)=>sum+f.end-f.start,0))/(frames.length-1);
 if(gap< -1e-8)throw Error("لا توجد مساحة كافية للتوزيع.");
 const shifts=new Map<string,number>();
 let cursor=first.end+gap;
 for(let i=1;i<frames.length-1;i++){
  const f=frames[i],shift=cursor-f.start;
  const dx=horizontal?shift:0,dy=horizontal?0:shift;
  if(f.b.left+dx< -1e-5||f.b.right+dx>1000.00001||f.b.top+dy< -1e-5||f.b.bottom+dy>1000.00001)
   throw Error("قد يخرج الحبر خارج الورقة.");
  for(const id of f.ids)shifts.set(id,shift);
  cursor+=f.end-f.start+gap;
 }
 const next=source.map(s=>{
  const shift=shifts.get(s.id)??0;if(Math.abs(shift)<1e-8)return s;
  const dx=horizontal?shift:0,dy=horizontal?0:shift;
  const offset:[number,number]=[(s.offset?.[0]??0)+dx,(s.offset?.[1]??0)+dy];
  if(offset.some(v=>Math.abs(v)>10000)||inkWorldPoints(s).some(([x,y])=>Math.abs(x+dx)>10000||Math.abs(y+dy)>10000))throw Error("تجاوزت إحداثيات الحبر مجال التحرير الآمن.");
  return {...s,offset};
 });
 if(next.every((s,i)=>s===source[i]))return source;
 if(JSON.stringify(next).length-JSON.stringify(source).length>remainingBytes)throw Error("مساحة الدفتر لا تسمح بالتعديل.");
 return next;
}
export function previewInkDistribution(source:InkStroke[],groups:readonly (readonly string[])[],axis:SpacingAxis,aspect=1,remainingBytes=MAX_NOTEBOOK_BYTES):AlignmentPreview{
 try{const strokes=distributeInkGroups(source,groups,axis,aspect,remainingBytes);return{source,strokes,changed:strokes!==source,error:""};}
 catch(e){return{source,strokes:source,changed:false,error:e instanceof Error?e.message:"تعذر توزيع الحبر."};}
}
