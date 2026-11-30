import type {InkStroke} from "./model";
import {MAX_NOTEBOOK_BYTES} from "./model";
import {inkWorldPoints,visibleInkBounds,visibleInkRuns} from "./ink-segments";
export type HorizontalAlignment="keep"|"left"|"center"|"right";
export type VerticalAlignment="keep"|"top"|"center"|"bottom";
export type Alignment={horizontal:HorizontalAlignment;vertical:VerticalAlignment};
export type AlignmentPreview={source:InkStroke[];strokes:InkStroke[];changed:boolean;error:string};
const MARGIN=50;
/** Move the selection as a single block. Never interpret individual strokes
 * as letters, words or lines, and never change capture or eraser domains. */
export function alignInkGroup(source:InkStroke[],ids:Set<string>,options:Alignment,aspect=1,remainingBytes=MAX_NOTEBOOK_BYTES):InkStroke[]{
 if(!["keep","left","center","right"].includes(options.horizontal)||!["keep","top","center","bottom"].includes(options.vertical)||
 !Number.isFinite(aspect)||aspect<=0||!Number.isFinite(remainingBytes)||remainingBytes<0)throw Error("إعدادات المحاذاة غير صالحة.");
 const selected=source.filter(s=>ids.has(s.id));
 if(!selected.length||selected.length!==ids.size)throw Error("أعد تحديد الحبر المراد محاذاته.");
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
 for(const s of selected){
   const b=visibleInkBounds(s,aspect);if(!b)continue;
   let radius=s.width/2;
   if(s.tool==="pen"&&s.pressures){radius=0;for(const run of visibleInkRuns(s,aspect))for(const p of run)radius=Math.max(radius,p.r);}
   left=Math.min(left,b.x-radius);right=Math.max(right,b.x+b.width+radius);
   top=Math.min(top,b.y-radius/aspect);bottom=Math.max(bottom,b.y+b.height+radius/aspect);
 }
 if(!Number.isFinite(left))throw Error("لا يوجد حبر ظاهر للمحاذاة.");
 const dx=options.horizontal==="left"?MARGIN-left:options.horizontal==="right"?1000-MARGIN-right:options.horizontal==="center"?500-(left+right)/2:0;
 const dy=options.vertical==="top"?MARGIN-top:options.vertical==="bottom"?1000-MARGIN-bottom:options.vertical==="center"?500-(top+bottom)/2:0;
 if(Math.abs(dx)<1e-8&&Math.abs(dy)<1e-8)return source;
 if(left+dx< -1e-5||right+dx>1000.00001||top+dy< -1e-5||bottom+dy>1000.00001)
   throw Error("لا تتسع الورقة للمحاذاة المطلوبة؛ صغّر التحديد أو اختر محاذاة مختلفة.");
 const next=source.map(s=>{
   if(!ids.has(s.id))return s;
   const offset:[number,number]=[(s.offset?.[0]??0)+dx,(s.offset?.[1]??0)+dy];
   if(offset.some(v=>Math.abs(v)>10000)||inkWorldPoints(s).some(([x,y])=>Math.abs(x+dx)>10000||Math.abs(y+dy)>10000))
     throw Error("تجاوزت إحداثيات الحبر مجال التحرير الآمن.");
   return {...s,offset};
 });
 if(JSON.stringify(next).length-JSON.stringify(source).length>remainingBytes)throw Error("مساحة الدفتر لا تسمح بالتعديل.");
 return next;
}
export function previewInkAlignment(source:InkStroke[],ids:Set<string>,options:Alignment,aspect=1,remainingBytes=MAX_NOTEBOOK_BYTES):AlignmentPreview{
 try{const strokes=alignInkGroup(source,ids,options,aspect,remainingBytes);return{source,strokes,changed:strokes!==source,error:""};}
 catch(e){return{source,strokes:source,changed:false,error:e instanceof Error?e.message:"تعذرت المحاذاة."};}
}
