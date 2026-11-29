import {useMemo,useState} from "react";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {InkLayer} from "./InkMark";
import {previewInkAlignment,type Alignment,type AlignmentPreview,type HorizontalAlignment,type VerticalAlignment} from "./ink-alignment";
import type {InkStroke} from "./model";
export type AlignmentSession={pageId:string;source:InkStroke[];ids:Set<string>;aspect:number;remainingBytes:number};
export function InkAlignmentDialog({session,onApply,onCancel}:{session:AlignmentSession;onApply:(preview:AlignmentPreview)=>boolean;onCancel:()=>void}){
 const [options,setOptions]=useState<Alignment>({horizontal:"keep",vertical:"keep"}),[before,setBefore]=useState(false),[error,setError]=useState("");
 const preview=useMemo(()=>previewInkAlignment(session.source,session.ids,options,session.aspect,session.remainingBytes),[session,options]);
 const visible=before?session.source:preview.strokes;
 const button="min-h-11 rounded-lg border border-border bg-secondary px-2 text-sm disabled:opacity-40";
 return <Dialog open onOpenChange={open=>{if(!open)onCancel();}}><DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl" aria-label="محاذاة مجموعة الحبر">
 <DialogTitle>محاذاة مجموعة الحبر</DialogTitle>
 <DialogDescription>تتحرك الضربات المحددة كوحدة واحدة، فتظل النقاط والمسافات بينها محفوظة. المحاذاة إلى منتصف الورقة أو هامش 5%.</DialogDescription>
 <div className="grid grid-cols-2 gap-3">
 <label className="text-sm">أفقيًا<select aria-label="المحاذاة الأفقية للحبر" value={options.horizontal} onChange={e=>{setOptions(v=>({...v,horizontal:e.target.value as HorizontalAlignment}));setError("");}} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-2"><option value="keep">دون تغيير</option><option value="left">يسار</option><option value="center">وسط</option><option value="right">يمين</option></select></label>
 <label className="text-sm">رأسيًا<select aria-label="المحاذاة الرأسية للحبر" value={options.vertical} onChange={e=>{setOptions(v=>({...v,vertical:e.target.value as VerticalAlignment}));setError("");}} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-2"><option value="keep">دون تغيير</option><option value="top">أعلى</option><option value="center">وسط</option><option value="bottom">أسفل</option></select></label>
 </div>
 <div className="grid grid-cols-2 gap-2"><button type="button" className={button} aria-pressed={before} onClick={()=>setBefore(true)}>قبل المحاذاة</button><button type="button" className={button} aria-pressed={!before} onClick={()=>setBefore(false)}>بعد المحاذاة</button></div>
 <svg role="img" aria-label="معاينة محاذاة الحبر على الورقة" className="mx-auto h-56 w-full rounded-lg border border-border bg-white" viewBox={"0 0 1000 "+1000*session.aspect}>
 <rect x={50} y={50*session.aspect} width={900} height={900*session.aspect} fill="none" stroke="#9ca3af" strokeDasharray="12 12" strokeWidth={2}/>
 <path d={`M500 0 V${1000*session.aspect} M0 ${500*session.aspect} H1000`} stroke="#9ca3af" strokeDasharray="10 10" strokeWidth={2}/>
 <InkLayer strokes={visible} aspect={session.aspect} selected={session.ids}/>
 </svg>
 <p className="text-xs text-muted-foreground">المعاينة تشمل الحبر فقط. لا تتحرك النصوص أو الملصقات، ولا تُعدّل الحروف تلقائيًا.</p>
 {(preview.error||error)&&<p role="alert" className="text-sm text-destructive">{preview.error||error}</p>}
 <div className="grid grid-cols-2 gap-2"><button type="button" disabled={!preview.changed||!!preview.error} className="min-h-11 rounded-lg bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-40" onClick={()=>{if(!onApply(preview))setError("تغيرت المذكرة أو تعذر الحفظ. أعد المحاولة.");}}>تطبيق المحاذاة</button><button type="button" className={button} onClick={onCancel}>إلغاء المحاذاة</button></div>
 </DialogContent></Dialog>;
}
