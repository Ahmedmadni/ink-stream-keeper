import { useEffect,useMemo,useState } from "react";
import { Dialog,DialogContent,DialogTitle,DialogDescription } from "@/components/ui/dialog";
import { InkLayer } from "./InkMark";
import { inkBounds } from "./ink";
import { previewInkStyle,type InkStylePreview } from "./ink-style";
import { canRefineInk,canRestoreCapturedGeometry } from "./ink-refinement";
import type { InkStroke } from "./model";

export type InkStyleSession={pageId:string;source:InkStroke[];ids:Set<string>;aspect:number;remainingBytes:number};
export function InkStyleDialog({session,onApply,onCancel}:{session:InkStyleSession;onApply:(preview:InkStylePreview)=>boolean;onCancel:()=>void}){
  const selected=session.source.filter(s=>session.ids.has(s.id)),first=selected[0];
  const [color,setColor]=useState(first?.color??"#293648"),[width,setWidth]=useState(String(first?.width??4));
  const [brush,setBrush]=useState<"solid"|"pencil">(first?.brush??"solid");
  const [editColor,setEditColor]=useState(false),[editWidth,setEditWidth]=useState(false),[editBrush,setEditBrush]=useState(false);
  const [editRefinement,setEditRefinement]=useState(false),[refinement,setRefinement]=useState(50);
  const canRefine=selected.length>0&&selected.every(canRefineInk);
  const [editPressure,setEditPressure]=useState(false),[pressure,setPressure]=useState(first?.pressureResponse??1);
  const canPressure=selected.length>0&&selected.every(s=>s.tool==="pen"&&!!s.pressures?.length);
  const mixedPressure=selected.some(s=>(s.pressureResponse??1)!==(first?.pressureResponse??1));
  const [restoreGeometry,setRestoreGeometry]=useState(false),[showOriginal,setShowOriginal]=useState(false);
  const canRestore=selected.length>0&&selected.every(canRestoreCapturedGeometry)&&selected.some(s=>!!s.controlPoints);
  const [applyError,setApplyError]=useState("");
  useEffect(()=>setApplyError(""),[color,width,brush,editColor,editWidth,editBrush,editRefinement,refinement,editPressure,pressure,restoreGeometry]);
  const mixedColor=selected.some(s=>s.color.toLowerCase()!==first?.color.toLowerCase());
  const mixedWidth=selected.some(s=>s.width!==first?.width),mixedBrush=selected.some(s=>s.brush!==first?.brush);
  const preview=useMemo(()=>previewInkStyle(session.source,session.ids,{
    ...(editColor?{color}:{}),...(editWidth?{width:width.trim()?Number(width):NaN}:{}),...(editBrush?{brush}:{}),...(editRefinement?{refinement:refinement/100}:{}),...(editPressure?{pressureResponse:pressure}:{}),...(restoreGeometry?{restoreGeometry:true}:{}),
  },session.aspect,session.remainingBytes),[session,color,width,brush,editColor,editWidth,editBrush,editRefinement,refinement,editPressure,pressure,restoreGeometry]);
  const result=preview.strokes.filter(s=>session.ids.has(s.id));
  const bounds=inkBounds([...selected,...result],session.aspect);
  const displayed=showOriginal?selected:result;
  const canBrush=selected.length>0&&selected.every(s=>s.tool==="pen");
  const button="min-h-11 rounded-xl border border-border bg-secondary px-4 text-sm font-semibold disabled:opacity-40";
  return <Dialog open onOpenChange={open=>{if(!open)onCancel();}}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" aria-label="تعديل نمط الحبر المحدد">
    <DialogTitle className="ps-7">نمط الحبر · {selected.length} ضربة</DialogTitle>
    <DialogDescription>فعّل الخصائص التي تريد تغييرها. المعاينة للتحديد فقط؛ تُحفظ التغييرات عند التطبيق بخطوة تراجع واحدة.</DialogDescription>
    <div className="space-y-3">
      <div className="flex items-center gap-3"><label className="flex min-h-11 flex-1 items-center gap-2"><input type="checkbox" checked={editColor} onChange={e=>setEditColor(e.target.checked)} aria-label="تغيير لون التحديد"/>اللون {mixedColor&&!editColor&&<small className="text-muted-foreground">متعدد</small>}</label>
        <input type="color" disabled={!editColor} value={color} aria-label="لون الحبر المحدد" onChange={e=>setColor(e.target.value)} className="h-11 w-16"/></div>
      <div className="flex items-center gap-3"><label className="flex min-h-11 flex-1 items-center gap-2"><input type="checkbox" checked={editWidth} onChange={e=>setEditWidth(e.target.checked)} aria-label="تغيير سمك التحديد"/>السمك {mixedWidth&&!editWidth&&<small className="text-muted-foreground">متعدد</small>}</label>
        <input type="number" disabled={!editWidth} min={1} max={40} step={.5} value={width} aria-label="سمك الحبر المحدد" onChange={e=>setWidth(e.target.value)} className="min-h-11 w-24 rounded-lg border border-border bg-background px-2"/></div>
      <div className="flex items-center gap-3"><label className="flex min-h-11 flex-1 items-center gap-2"><input type="checkbox" disabled={!canBrush} checked={editBrush} onChange={e=>setEditBrush(e.target.checked)} aria-label="تغيير خامة التحديد"/>خامة القلم {mixedBrush&&!editBrush&&<small className="text-muted-foreground">متعدد</small>}</label>
        <select disabled={!editBrush} value={brush} aria-label="خامة الحبر المحدد" onChange={e=>setBrush(e.target.value as "solid"|"pencil")} className="min-h-11 rounded-lg border border-border bg-background px-2"><option value="solid">حبر مصمت</option><option value="pencil">قلم رصاص</option></select></div>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={editRefinement} disabled={!canRefine||restoreGeometry} onChange={e=>setEditRefinement(e.target.checked)} aria-label="تحسين انحناءات الحبر"/>تنعيم اهتزاز القلم</label>
      <label className="block text-xs text-muted-foreground">درجة التنعيم · {refinement}%<input type="range" min={0} max={100} step={5} disabled={!editRefinement||!canRefine} value={refinement} onChange={e=>setRefinement(Number(e.target.value))} aria-label="درجة تحسين انحناءات الحبر" className="block w-full accent-primary"/></label>
      <p className="text-xs text-muted-foreground">{canRefine?"تنقيح محدود للانحناءات مع حفظ النقاط والضغط والزمن. يمكنك التراجع بعد التطبيق.":"يتطلب التنعيم ضربات قلم غير ممسوحة وغير معدلة هندسيًا."}</p>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" disabled={!canPressure} checked={editPressure} onChange={e=>setEditPressure(e.target.checked)} aria-label="تعديل استجابة ضغط الحبر"/>استجابة الضغط {mixedPressure&&!editPressure&&<small className="text-muted-foreground">متعدد</small>}</label>
      <div className="space-y-1"><label className="block text-xs text-muted-foreground">منحنى الضغط · {pressure.toFixed(2)}<input type="range" min={.5} max={1.5} step={.05} disabled={!editPressure||!canPressure} value={pressure} onChange={e=>setPressure(Number(e.target.value))} aria-label="منحنى ضغط الحبر المحدد" className="block w-full accent-primary"/></label><div className="flex justify-between text-xs text-muted-foreground"><span>أخف ضغطًا / حبر أعرض</span><span>أشد ضغطًا / حبر أنحف</span></div><button type="button" disabled={!editPressure||!canPressure} onClick={()=>setPressure(1)} className="min-h-11 rounded-lg border border-border px-3 text-xs disabled:opacity-40">الاستجابة الطبيعية</button><p className="text-xs text-muted-foreground">{canPressure?"يغير عرض الحبر المعروض دون تعديل عينات الضغط الأصلية.":"لا تتوفر عينات ضغط في كل الضربات المحددة."}</p></div>
      {canRestore&&<label className="flex min-h-11 items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={restoreGeometry} onChange={e=>{setRestoreGeometry(e.target.checked);if(e.target.checked)setEditRefinement(false);}} aria-label="استعادة هندسة الالتقاط الأصلية"/><span>استعادة هندسة الالتقاط الأصلية<small className="block text-xs text-muted-foreground">تلغي تعديلات نقاط المسار والتكبير والدوران؛ تبقي الإزاحة الحالية واللون والضغط. لا تشمل المقاطع الممسوحة أو المفصولة.</small></span></label>}
      {!canBrush&&<p className="text-xs text-muted-foreground">لتغيير الخامة، حدد ضربات قلم دون مظلل.</p>}
    </div>
    <div className="grid grid-cols-2 gap-2" role="group" aria-label="مقارنة نمط الحبر"><button type="button" aria-pressed={showOriginal} onClick={()=>setShowOriginal(true)} className={"min-h-11 rounded-lg text-sm "+(showOriginal?"bg-primary text-primary-foreground":"bg-secondary")}>قبل التعديل</button><button type="button" aria-pressed={!showOriginal} onClick={()=>setShowOriginal(false)} className={"min-h-11 rounded-lg text-sm "+(!showOriginal?"bg-primary text-primary-foreground":"bg-secondary")}>بعد التعديل</button></div>
    <svg role="img" aria-label="معاينة نمط الحبر المحدد" className="h-40 w-full rounded-xl border border-border bg-white" viewBox={bounds?`${bounds.x-30} ${bounds.y*session.aspect-30} ${Math.max(60,bounds.width+60)} ${Math.max(60,bounds.height*session.aspect+60)}`:"0 0 1000 200"}>
      <InkLayer strokes={displayed} aspect={session.aspect}/>
    </svg>
    {showOriginal&&preview.changed&&<p className="text-xs text-muted-foreground">تعرض المعاينة النسخة السابقة فقط؛ زر التطبيق يحفظ التعديل المقترح.</p>}
    {preview.error&&<p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{preview.error}</p>}
    {applyError&&<p role="alert" className="text-sm text-destructive">{applyError}</p>}
    <div className="flex gap-2"><button type="button" className={button.replace("bg-secondary","bg-primary text-primary-foreground")} disabled={!preview.changed||!!preview.error} onClick={()=>{if(!onApply(preview))setApplyError("تعذر حفظ نمط الحبر. قلّل التعديل أو ألغِ المعاينة وراجع حالة المذكرة.");}}>تطبيق نمط الحبر</button>
      <button type="button" className={button} onClick={onCancel}>إلغاء نمط الحبر</button></div>
  </DialogContent></Dialog>;
}
