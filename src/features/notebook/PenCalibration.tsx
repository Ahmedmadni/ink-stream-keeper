import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {appendPressureSamples,pressureStats,pressureWidthFactor} from "./pen-calibration";

type Props={response:number;width:number;disabled:boolean;onResponse:(value:number)=>void};
export function PenCalibration({response,width,disabled,onResponse}:Props){
 const [samples,setSamples]=useState<number[]>([]),[active,setActive]=useState(false);
 const [candidate,setCandidate]=useState(response);
 useEffect(()=>setCandidate(response),[response]);
 const pointer=useRef<number|null>(null),surface=useRef<HTMLDivElement>(null);
 const stop=()=>{
  const id=pointer.current;pointer.current=null;setActive(false);
  if(id!==null&&surface.current?.hasPointerCapture(id))surface.current.releasePointerCapture(id);
 };
 const clear=()=>{stop();setSamples([]);};
 useEffect(()=>{
  const hidden=()=>{if(document.hidden)clear();};
  window.addEventListener("blur",clear);document.addEventListener("visibilitychange",hidden);
  return()=>{window.removeEventListener("blur",clear);document.removeEventListener("visibilitychange",hidden);};
 },[]);
 useEffect(()=>{if(disabled)clear();},[disabled]);
 const record=(e:ReactPointerEvent<HTMLDivElement>)=>{
  if(disabled||document.hidden||pointer.current!==e.pointerId)return;
  const native=e.nativeEvent;
  const batch=native.getCoalescedEvents?.()??[];
  setSamples(previous=>appendPressureSamples(previous,batch.length?batch:[native]));
 };
 const stats=pressureStats(samples);
 return <section aria-label="معاينة استجابة القلم" className="space-y-3 rounded-lg border border-border p-3">
  <h4 className="font-semibold">اختبار ضغط القلم الإلكتروني</h4>
  <p className="text-xs text-muted-foreground">اضغط بالقلم بخفة ثم بقوة متدرجة على منطقة الاختبار. تُقاس قيم الضغط التي يرسلها الجهاز فقط؛ لا تُحفظ عينات الاختبار ولا تُرسل للخادم.</p>
  <div ref={surface} role="region" aria-label="سطح اختبار ضغط القلم" className="flex min-h-24 touch-none select-none items-center justify-center rounded-xl border border-dashed border-border bg-secondary/40 p-3 text-center text-xs"
   onPointerDown={e=>{if(disabled||document.hidden||pointer.current!==null||e.pointerType!=="pen"||e.button!==0||!e.isPrimary)return;e.preventDefault();try{e.currentTarget.setPointerCapture(e.pointerId);}catch{return;}pointer.current=e.pointerId;setActive(true);record(e);}}
   onPointerMove={e=>{if(pointer.current===e.pointerId){if(disabled||document.hidden)clear();else record(e);}}}
   onPointerUp={e=>{if(pointer.current===e.pointerId)stop();}}
   onPointerCancel={e=>{if(pointer.current===e.pointerId)clear();}}
   onLostPointerCapture={e=>{if(pointer.current===e.pointerId)clear();}}>
   {active?"غيّر ضغط القلم تدريجيًا":"اختبر القلم هنا"}
  </div>
  {stats?<dl className="grid grid-cols-2 gap-2 text-xs">
   <dt>عدد العينات</dt><dd data-testid="pen-pressure-count">{stats.count}</dd>
   <dt>أقل ضغط</dt><dd>{Math.round(stats.min*100)}%</dd>
   <dt>أعلى ضغط</dt><dd>{Math.round(stats.max*100)}%</dd>
   <dt>متوسط الضغط</dt><dd>{Math.round(stats.mean*100)}%</dd>
  </dl>:<p role="status" className="text-xs">لم تُلتقط عينات ضغط من قلم إلكتروني بعد. استخدم قلمًا رقميًا يدعم الضغط.</p>}
  {stats&&<p role="status" className="text-xs text-muted-foreground">
   {stats.count<5?"اجمع خمس عينات على الأقل بالضغط الخفيف ثم القوي قبل تقييم استجابة القلم.":
    stats.max-stats.min<.05?"لم يظهر تغير واضح في الضغط؛ قد لا يدعم القلم حساسية الضغط أو قد لا يرسل المتصفح قراءات متغيرة.":
    "تم رصد تغير في ضغط القلم. يمكنك الآن ضبط منحنى السُمك ومقارنة المعاينة."}
  </p>}
  <label className="block text-xs">استجابة الاختبار {candidate.toFixed(1)}<input aria-label="استجابة ضغط الاختبار" className="block w-full" type="range" min={.5} max={1.5} step={.1} value={candidate} disabled={disabled||active} onChange={e=>setCandidate(Number(e.target.value))}/></label>
  <div aria-label="معاينة درجات الضغط" className="space-y-1">{[.1,.5,.9].map(p=><div key={p} className="flex items-center gap-2 text-xs"><span className="w-10">{p*100}%</span><svg aria-hidden="true" viewBox="0 0 160 18" className="h-5 flex-1"><path d="M8 9 H152" stroke="currentColor" strokeLinecap="round" strokeWidth={width*pressureWidthFactor(p,candidate)}/></svg></div>)}</div>
  <div className="flex flex-wrap gap-2">
   <button type="button" disabled={disabled||active||candidate===response} className="min-h-11 rounded-lg border border-border px-3 disabled:opacity-40" onClick={()=>{if(!disabled&&!document.hidden&&pointer.current===null&&candidate!==response)onResponse(candidate);}}>اعتماد استجابة الاختبار للقلم</button>
   <button type="button" disabled={disabled||active||!samples.length} className="min-h-11 rounded-lg border border-border px-3 disabled:opacity-40" onClick={clear}>مسح عينات الاختبار</button>
  </div>
  <p className="text-xs text-muted-foreground">هذه معايرة لاستجابة سُمك الحبر داخل MemoFlow فقط؛ لا تغيّر معايرة نظام Android أو موضع سن القلم. لا تثبت دقة الجهاز دون اختبار فعلي.</p>
 </section>;
}
