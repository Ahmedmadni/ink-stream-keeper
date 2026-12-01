import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {appendInkSamples,type CaptureSample} from "@/features/notebook/ink-capture";
import {InkMark,SavedInkLayer} from "@/features/notebook/InkMark";
import {pageLayout,paperStyle} from "@/features/notebook/page-layout";
import {PaperGuides} from "@/features/notebook/PaperGuides";
import {hitStroke,InkHistory,type Point} from "@/features/notebook/ink";
import {eraseInkSegments} from "@/features/notebook/ink-segments";
import type {InkStroke,NotebookPage,PageSticker} from "@/features/notebook/model";

type Props={paper:NotebookPage;strokes:InkStroke[];onChange:(strokes:InkStroke[])=>void;disabled:boolean;onDrawing:(drawing:boolean)=>void};
type Gesture={pointerId:number;kind:"draw";stroke:InkStroke}|{pointerId:number;kind:"erase";last:Point;preview:InkStroke[];radius:number;mode:"segment"|"stroke";failed:boolean};
const control="min-h-11 rounded-lg border border-border bg-background px-3 disabled:opacity-40";
const EMPTY_STICKERS:PageSticker[]=[];
const marks=(strokes:InkStroke[])=>({strokes,stickers:EMPTY_STICKERS});
const stamp=(event:PointerEvent)=>Math.max(0,Math.round(event.timeStamp));
function capture(event:PointerEvent,rect:DOMRect):CaptureSample{
 const clamp=(v:number)=>Math.min(1000,Math.max(0,v));
 return {point:[clamp((event.clientX-rect.left)*1000/rect.width),clamp((event.clientY-rect.top)*1000/rect.height)],type:event.type,pointerType:event.pointerType,pressure:event.pressure,time:stamp(event)};
}
/** New-page drawing only. No network or plaintext persistence. One complete
 * gesture is one bounded history entry; cancelled erasures never commit. */
export function OfflineInkPad({paper,strokes,onChange,disabled,onDrawing}:Props){
 const [tool,setTool]=useState<InkStroke["tool"]|"eraser">("pen"),[color,setColor]=useState("#293648"),[width,setWidth]=useState(4);
 const [eraser,setEraser]=useState<"segment"|"stroke">("segment"),[eraserWidth,setEraserWidth]=useState(20);
 const [live,setLive]=useState<InkStroke|null>(null),[warning,setWarning]=useState("");
 const [preview,setPreview]=useState<InkStroke[]|null>(null),[drawing,setDrawing]=useState(false);
 const history=useRef(new InkHistory());
 const [historyVersion,bumpHistory]=useState(0);void historyVersion;
 const gesture=useRef<Gesture|null>(null);
 const svg=useRef<SVGSVGElement>(null);
 const layout=pageLayout(paper);
 const cancel=()=>{
  const current=gesture.current;gesture.current=null;setLive(null);setPreview(null);setDrawing(false);onDrawing(false);
  if(current&&svg.current?.hasPointerCapture(current.pointerId))svg.current.releasePointerCapture(current.pointerId);
 };
 useEffect(()=>{
  const hide=()=>{if(document.hidden)cancel();};
  const blur=()=>cancel();
  document.addEventListener("visibilitychange",hide);window.addEventListener("blur",blur);
  return()=>{document.removeEventListener("visibilitychange",hide);window.removeEventListener("blur",blur);};
 },[]);
 useEffect(()=>{if(disabled&&gesture.current)cancel();},[disabled]);
 const commit=(next:InkStroke[])=>{
  if(next===strokes)return;
  history.current.record(paper.id,marks(strokes),marks(next));
  onChange(next);bumpHistory(v=>v+1);
 };
 const undo=()=>{
  const value=history.current.undo(paper.id);
  if(value){onChange(value.strokes);bumpHistory(v=>v+1);}
 };
 const redo=()=>{
  const value=history.current.redo(paper.id);
  if(value){onChange(value.strokes);bumpHistory(v=>v+1);}
 };
 const erase=(current:Extract<Gesture,{kind:"erase"}>,point:Point)=>{
  if(current.failed||!point.every(Number.isFinite))return;
  try{
   if(current.mode==="segment"){
    current.preview=eraseInkSegments(current.preview,current.last,point,current.radius,layout.aspect);
   }else{
    const remaining=current.preview.filter(stroke=>!hitStroke(stroke,current.last,point,current.radius,layout.aspect));
    if(remaining.length!==current.preview.length)current.preview=remaining;
   }
   current.last=point;setPreview(current.preview);
  }catch(error){
   current.failed=true;setPreview(null);
   setWarning(error instanceof Error?error.message:"تعذر مسح المسار؛ لم يتغير الرسم.");
  }
 };
 const start=(e:ReactPointerEvent<SVGSVGElement>)=>{
  if(disabled||gesture.current||!e.isPrimary||e.button!==0||(tool!=="eraser"&&strokes.length>=350))return;
  const rect=e.currentTarget.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const sample=capture(e.nativeEvent,rect);
  if(!sample.point.every(Number.isFinite)||!Number.isSafeInteger(sample.time))return;
  e.preventDefault();
  try{e.currentTarget.setPointerCapture(e.pointerId);}catch{return;}
  setDrawing(true);onDrawing(true);setWarning("");
  if(tool==="eraser"){
   const current:Extract<Gesture,{kind:"erase"}>={pointerId:e.pointerId,kind:"erase",last:sample.point,preview:strokes,radius:eraserWidth/2,mode:eraser,failed:false};
   gesture.current=current;erase(current,sample.point);return;
  }
  const pressure=tool==="pen"&&e.pointerType==="pen"&&Number.isFinite(e.pressure)&&e.pressure>=0&&e.pressure<=1;
  const stroke:InkStroke={id:crypto.randomUUID(),tool,color,width:tool==="highlighter"?Math.max(4,width):width,points:[sample.point],times:[sample.time],...(pressure?{pressures:[sample.pressure]}:{})};
  gesture.current={pointerId:e.pointerId,kind:"draw",stroke};setLive(stroke);
 };
 const append=(e:ReactPointerEvent<SVGSVGElement>)=>{
  const current=gesture.current;if(!current||current.pointerId!==e.pointerId)return;
  const rect=e.currentTarget.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const native=e.nativeEvent,events=[...(native.getCoalescedEvents?.()??[]),native];
  if(current.kind==="erase"){
   for(const event of events)erase(current,capture(event,rect).point);
   return;
  }
  const next=appendInkSamples(current.stroke,events.map(event=>capture(event,rect)),layout.aspect);
  current.stroke=next.stroke;setLive(next.stroke);
  if(next.full)setWarning("بلغ المسار الحد الآمن للعينات؛ ارفع القلم وابدأ مسارًا جديدًا.");
 };
 const finish=(e:ReactPointerEvent<SVGSVGElement>)=>{
  if(gesture.current?.pointerId!==e.pointerId)return;
  append(e);const current=gesture.current!;cancel();
  if(current.kind==="draw")commit([...strokes,current.stroke]);
  else if(!current.failed)commit(current.preview);
 };
 const blocked=disabled||drawing;
 return <section aria-label="رسم الصفحة المحلية" className="space-y-2">
  <div className="flex flex-wrap items-center gap-2">
   <button type="button" className={control} aria-pressed={tool==="pen"} disabled={blocked} onClick={()=>{setTool("pen");setWidth(4);setColor("#293648");}}>قلم محلي</button>
   <button type="button" className={control} aria-pressed={tool==="highlighter"} disabled={blocked} onClick={()=>{setTool("highlighter");setWidth(16);setColor("#f2c94c");}}>تمييز محلي</button>
   <button type="button" className={control} aria-pressed={tool==="eraser"} disabled={blocked} onClick={()=>setTool("eraser")}>ممحاة محلية</button>
   {tool==="eraser"?<>
    <label>نوع الممحاة<select aria-label="نوع الممحاة المحلية" className={control} value={eraser} disabled={blocked} onChange={e=>setEraser(e.target.value as "segment"|"stroke")}><option value="segment">مسح جزء</option><option value="stroke">مسح المسار كاملًا</option></select></label>
    <label>حجم الممحاة {eraserWidth}<input className="block" aria-label="حجم الممحاة المحلية" type="range" min={6} max={60} value={eraserWidth} disabled={blocked} onChange={e=>setEraserWidth(Number(e.target.value))}/></label>
   </>:<>
    <label>اللون <input aria-label="لون القلم المحلي" type="color" value={color} disabled={blocked} onChange={e=>setColor(e.target.value)}/></label>
    <label>السُمك {width}<input className="block" aria-label="سمك القلم المحلي" type="range" min={tool==="pen"?1:4} max={tool==="pen"?10:40} value={width} disabled={blocked} onChange={e=>setWidth(Number(e.target.value))}/></label>
   </>}
   <button type="button" className={control} disabled={blocked||!history.current.canUndo(paper.id)} onClick={undo}>تراجع محلي</button>
   <button type="button" className={control} disabled={blocked||!history.current.canRedo(paper.id)} onClick={redo}>إعادة محلية</button>
  </div>
  <div className="relative mx-auto w-full max-w-xl overflow-hidden rounded-xl border border-border" style={{...paperStyle(paper),aspectRatio:layout.width+"/"+layout.height}}>
   <div className="pointer-events-none absolute inset-0"><PaperGuides page={paper} preview/></div>
   <svg ref={svg} role="img" aria-label="مساحة الرسم المحلي" viewBox={"0 0 1000 "+1000*layout.aspect} preserveAspectRatio="none" className="absolute inset-0 size-full touch-none select-none"
    onPointerDown={start} onPointerMove={append} onPointerUp={finish} onPointerCancel={e=>{if(gesture.current?.pointerId===e.pointerId)cancel();}} onLostPointerCapture={e=>{if(gesture.current?.pointerId===e.pointerId)cancel();}}>
    <SavedInkLayer strokes={preview??strokes} aspect={layout.aspect}/>{live&&<InkMark stroke={live} aspect={layout.aspect}/>}
   </svg>
  </div>
  <p className="text-xs text-muted-foreground">المسارات المكتملة: {strokes.length} / 350 · القلم أو الإصبع. لا يُحفظ الرسم حتى تأكيد الحفظ المشفّر. قد تُزال خطوات التراجع القديمة عند بلوغ حد الذاكرة.</p>
  {warning&&<p role="status">{warning}</p>}
  {strokes.length>=350&&<p role="status">بلغت صفحة الرسم الحد الأقصى للمسارات.</p>}
 </section>;
}
