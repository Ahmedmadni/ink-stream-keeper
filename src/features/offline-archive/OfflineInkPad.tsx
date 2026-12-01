import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {appendInkSamples,type CaptureSample} from "@/features/notebook/ink-capture";
import {InkMark,SavedInkLayer} from "@/features/notebook/InkMark";
import {pageLayout,paperStyle} from "@/features/notebook/page-layout";
import {PaperGuides} from "@/features/notebook/PaperGuides";
import type {InkStroke,NotebookPage} from "@/features/notebook/model";

type Props={paper:NotebookPage;strokes:InkStroke[];onChange:(strokes:InkStroke[])=>void;disabled:boolean;onDrawing:(drawing:boolean)=>void};
type Gesture={pointerId:number;stroke:InkStroke};
const control="min-h-11 rounded-lg border border-border bg-background px-3 disabled:opacity-40";
const stamp=(event:PointerEvent)=>Math.max(0,Math.round(event.timeStamp));
function capture(event:PointerEvent,rect:DOMRect):CaptureSample{
 const clamp=(v:number)=>Math.min(1000,Math.max(0,v));
 return {point:[clamp((event.clientX-rect.left)*1000/rect.width),clamp((event.clientY-rect.top)*1000/rect.height)],type:event.type,pointerType:event.pointerType,pressure:event.pressure,time:stamp(event)};
}
/** New-page drawing only. No network, persisted preferences, rich HTML or
 * unencrypted drafts. Commit only complete gestures, preserving raw pressure. */
export function OfflineInkPad({paper,strokes,onChange,disabled,onDrawing}:Props){
 const [tool,setTool]=useState<InkStroke["tool"]>("pen"),[color,setColor]=useState("#293648"),[width,setWidth]=useState(4);
 const [live,setLive]=useState<InkStroke|null>(null),[warning,setWarning]=useState("");
 const [redo,setRedo]=useState<InkStroke[]>([]);
 const gesture=useRef<Gesture|null>(null);
 const svg=useRef<SVGSVGElement>(null);
 const layout=pageLayout(paper);
 const cancel=()=>{
  const current=gesture.current;gesture.current=null;setLive(null);onDrawing(false);
  if(current&&svg.current?.hasPointerCapture(current.pointerId))svg.current.releasePointerCapture(current.pointerId);
 };
 useEffect(()=>{
  const hide=()=>{if(document.hidden)cancel();};
  const blur=()=>cancel();
  document.addEventListener("visibilitychange",hide);window.addEventListener("blur",blur);
  return()=>{document.removeEventListener("visibilitychange",hide);window.removeEventListener("blur",blur);};
 },[]);
 useEffect(()=>{if(disabled&&gesture.current)cancel();if(!strokes.length)setRedo([]);},[disabled]); 
 const start=(e:ReactPointerEvent<SVGSVGElement>)=>{
  if(disabled||gesture.current||!e.isPrimary||e.button!==0||strokes.length>=350)return;
  const rect=e.currentTarget.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const sample=capture(e.nativeEvent,rect);
  if(!sample.point.every(Number.isFinite))return;
  e.preventDefault();
  try{e.currentTarget.setPointerCapture(e.pointerId);}catch{return;}
  const pressure=tool==="pen"&&e.pointerType==="pen"&&Number.isFinite(e.pressure)&&e.pressure>=0&&e.pressure<=1;
  const stroke:InkStroke={id:crypto.randomUUID(),tool,color,width:tool==="highlighter"?Math.max(4,width):width,points:[sample.point],times:[sample.time],...(pressure?{pressures:[sample.pressure]}:{})};
  gesture.current={pointerId:e.pointerId,stroke};setLive(stroke);onDrawing(true);setWarning("");
 };
 const append=(e:ReactPointerEvent<SVGSVGElement>)=>{
  const current=gesture.current;if(!current||current.pointerId!==e.pointerId)return;
  const rect=e.currentTarget.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const native=e.nativeEvent;
  const events=[...(native.getCoalescedEvents?.()??[]),native];
  const next=appendInkSamples(current.stroke,events.map(event=>capture(event,rect)),layout.aspect);
  current.stroke=next.stroke;setLive(next.stroke);
  if(next.full)setWarning("بلغ المسار الحد الآمن للعينات؛ ارفع القلم وابدأ مسارًا جديدًا.");
 };
 const finish=(e:ReactPointerEvent<SVGSVGElement>)=>{
  if(gesture.current?.pointerId!==e.pointerId)return;
  append(e);const stroke=gesture.current!.stroke;cancel();
  onChange([...strokes,stroke]);setRedo([]);
 };
 return <section aria-label="رسم الصفحة المحلية" className="space-y-2">
  <div className="flex flex-wrap items-center gap-2">
   <button type="button" className={control} aria-pressed={tool==="pen"} disabled={disabled||!!live} onClick={()=>{setTool("pen");setWidth(4);setColor("#293648");}}>قلم محلي</button>
   <button type="button" className={control} aria-pressed={tool==="highlighter"} disabled={disabled||!!live} onClick={()=>{setTool("highlighter");setWidth(16);setColor("#f2c94c");}}>تمييز محلي</button>
   <label>اللون <input aria-label="لون القلم المحلي" type="color" value={color} disabled={disabled||!!live} onChange={e=>setColor(e.target.value)}/></label>
   <label>السُمك {width}<input className="block" aria-label="سمك القلم المحلي" type="range" min={tool==="pen"?1:4} max={tool==="pen"?10:40} value={width} disabled={disabled||!!live} onChange={e=>setWidth(Number(e.target.value))}/></label>
   <button type="button" className={control} disabled={disabled||!!live||!strokes.length} onClick={()=>{setRedo(v=>[...v,strokes[strokes.length-1]]);onChange(strokes.slice(0,-1));}}>تراجع محلي</button>
   <button type="button" className={control} disabled={disabled||!!live||!redo.length} onClick={()=>{onChange([...strokes,redo[redo.length-1]]);setRedo(v=>v.slice(0,-1));}}>إعادة محلية</button>
  </div>
  <div className="relative mx-auto w-full max-w-xl overflow-hidden rounded-xl border border-border" style={{...paperStyle(paper),aspectRatio:layout.width+"/"+layout.height}}>
   <div className="pointer-events-none absolute inset-0"><PaperGuides page={paper} preview/></div>
   <svg ref={svg} role="img" aria-label="مساحة الرسم المحلي" viewBox={"0 0 1000 "+1000*layout.aspect} preserveAspectRatio="none" className="absolute inset-0 size-full touch-none select-none"
    onPointerDown={start} onPointerMove={append} onPointerUp={finish} onPointerCancel={e=>{if(gesture.current?.pointerId===e.pointerId)cancel();}} onLostPointerCapture={e=>{if(gesture.current?.pointerId===e.pointerId)cancel();}}>
    <SavedInkLayer strokes={strokes} aspect={layout.aspect}/>{live&&<InkMark stroke={live} aspect={layout.aspect}/>}
   </svg>
  </div>
  <p className="text-xs text-muted-foreground">المسارات المكتملة: {strokes.length} / 350 · القلم أو الإصبع. لا يُحفظ الرسم حتى تأكيد الحفظ المشفّر.</p>
  {warning&&<p role="status">{warning}</p>}
  {strokes.length>=350&&<p role="status">بلغت صفحة الرسم الحد الأقصى للمسارات.</p>}
 </section>;
}
