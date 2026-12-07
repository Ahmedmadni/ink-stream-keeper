import { useEffect, useRef, useState } from "react";
import { X, ScanText, Download, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { NotebookPage } from "./model";
import { recognitionInput,recognizedTextPage,recognitionPageFormat,validateRecognitionPreContext,limitRecognitionPreContext,type RecognitionPageFormat } from "./handwriting";
import { RecognitionPagePreview } from "./RecognitionPagePreview";
import { recognitionPreview,hasReviewedEdits } from "./handwriting-review";

/** Experimental native recognition. Never auto-replace ink, auto-download a
 * language model, or treat a mocked test candidate as an accuracy measurement. */
export function HandwritingPanel({ page, selection, onClose, onAddPage }: {
  page: NotebookPage; selection: Set<string>; onClose: () => void;
  onAddPage: (text: string, font: "ruqaa" | "ibm",format:RecognitionPageFormat) => boolean;
}) {
  const [status, setStatus] = useState<"checking" | "unsupported" | "missing" | "ready">("checking");
  const [busy, setBusy] = useState(false);
  const [operation,setOperation]=useState<"download"|"recognize"|"remove"|null>(null);
  const running=useRef(false);
  const [selectedCandidate,setSelectedCandidate]=useState<string|null>(null);
  const [error, setError] = useState("");
  const [candidates, setCandidates] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [font, setFont] = useState<"ruqaa" | "ibm">("ruqaa");
  const [format,setFormat]=useState(()=>recognitionPageFormat(page));
  const [showPreview,setShowPreview]=useState(false);
  const [wifiOnly,setWifiOnly]=useState(true);
  const [preContext,setPreContext]=useState("");
  const epoch = useRef(0);
  const [source] = useState(() => {
    try { const input=recognitionInput(page,selection);return {input,preview:recognitionPreview(input),error:""}; }
    catch (e) { return { input: null,preview:null, error: e instanceof Error ? e.message : "تعذر قراءة الكتابة." }; }
  });
  useEffect(() => {
    let active = true;
    import("@/services/handwriting").then(({ handwriting }) => handwriting.status())
      .then((value) => { if (active) setStatus(!value.supported ? "unsupported" : value.ready ? "ready" : "missing"); })
      .catch(() => { if (active) { setStatus("unsupported"); setError("تعذر فحص محرك التعرف في هذه النسخة."); } });
    const hide = () => { if (document.hidden) { epoch.current++; setText(""); setCandidates([]); setSelectedCandidate(null); onClose(); } };
    document.addEventListener("visibilitychange", hide);
    return () => {
      active = false; epoch.current++; document.removeEventListener("visibilitychange", hide);
      void import("@/services/handwriting").then(({ handwriting }) => handwriting.cancel()).catch(() => {});
    };
  }, [onClose]);
  async function run(download: boolean) {
    if(running.current||document.hidden||(!download&&!source.input))return;
    let context="";
    if(!download){
      try{context=validateRecognitionPreContext(preContext);}
      catch(e){setError(e instanceof Error?e.message:"السياق السابق غير صالح.");return;}
    }
    if(!download&&hasReviewedEdits(text,selectedCandidate)&&!window.confirm("إذا نجح التعرف الجديد فسيستبدل النص الذي عدّلته. هل تريد المتابعة؟"))return;
    if(download&&!wifiOnly&&!window.confirm("سيُسمح بتنزيل نموذج التعرف عبر بيانات الجوال، وقد يستهلك ذلك بيانات إضافية. هل تريد المتابعة؟"))return;
    running.current=true;
    const ticket = ++epoch.current;
    setOperation(download?"download":"recognize");setBusy(true); setError("");
    try {
      const { handwriting } = await import("@/services/handwriting");
      if(ticket!==epoch.current||document.hidden)return;
      if (download) { await handwriting.download({wifiOnly});const current=await handwriting.status();if(ticket===epoch.current){if(!current.supported||!current.ready)throw Error("لم يكتمل تنزيل نموذج العربية. أعد المحاولة.");setStatus("ready");} }
      else if (source.input) {
        const suggestions = await handwriting.recognize({...source.input,...(context?{preContext:context}:{})});
        if (ticket !== epoch.current||document.hidden) return;
        if (!suggestions.length) {
          setError("لم يتعرف المحرك على هذا الجزء. لم يتغير النص السابق؛ جرب كلمة أو سطرًا أوضح.");
          return;
        }
        setCandidates(suggestions);setText(suggestions[0]);setSelectedCandidate(suggestions[0]);
      }
    } catch (e) { if (ticket === epoch.current) setError(e instanceof Error ? e.message : "تعذرت العملية. أعد المحاولة."); }
    finally { if (ticket === epoch.current) {running.current=false;setBusy(false);setOperation(null);} }
  }
  async function cancelRecognition(){
    if(operation!=="recognize")return;
    const ticket=++epoch.current;
    setError("");
    try{const {handwriting}=await import("@/services/handwriting");await handwriting.cancel();}
    catch{if(ticket===epoch.current)setError("تعذر تأكيد الإلغاء. أغلق النافذة قبل إعادة المحاولة.");}
    finally{if(ticket===epoch.current){running.current=false;setBusy(false);setOperation(null);}}
  }
  function chooseCandidate(candidate:string){
    if(running.current||document.hidden)return;
    if(hasReviewedEdits(text,selectedCandidate)&&!window.confirm("استبدال النص الذي عدّلته بهذا الاقتراح؟"))return;
    setSelectedCandidate(candidate);setText(candidate);
  }
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-24px)] max-w-xl space-y-4 overflow-y-auto rounded-3xl border border-border bg-card p-4 shadow-xl sm:p-6 [&>button:last-child]:hidden">
      <header className="flex items-center justify-between gap-3">
        <div><DialogTitle className="font-bold">التعرف على الخط العربي · تجريبي</DialogTitle>
          <DialogDescription className="mt-1 text-xs leading-6 text-muted-foreground">اقتراحات تراجعها قبل حفظها بخط منسق في صفحة جديدة. تبقى الكتابة بالقلم محفوظة.</DialogDescription></div>
        <button type="button" aria-label="إغلاق التعرف على الخط" className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary" onClick={onClose}><X className="size-5"/></button>
      </header>
      <p className="rounded-xl bg-secondary p-3 text-sm leading-7">
        حدد كلمة أو سطرًا واحدًا لنتائج أفضل. راجع الأرقام والأسماء بعناية؛ دقة الكتابة العربية لم تعتمد بعد باختبار أقلام وأجهزة فعلية.
      </p>
      {source.preview&&<section className="space-y-2 rounded-xl border border-border p-3" aria-label="معاينة الحبر المحدد">
        <p className="text-sm font-semibold">{selection.size?"الحبر المحدد":"كل الحبر الظاهر في الصفحة"}</p>
        <svg viewBox={source.preview.viewBox} aria-label="نقاط الحبر المرسلة لمحرك التعرف" role="img" className="h-36 w-full rounded-lg bg-background text-foreground" preserveAspectRatio="xMidYMid meet">
          {source.preview.paths.map((coords,index)=>coords.length===1?
            <circle key={index} cx={coords[0][0]} cy={coords[0][1]} r={source.preview!.strokeWidth/2} fill="currentColor"/>:
            <polyline key={index} points={coords.map(([x,y])=>x+","+y).join(" ")} fill="none" stroke="currentColor" strokeWidth={source.preview!.strokeWidth} strokeLinecap="round" strokeLinejoin="round"/>)}
        </svg>
        <p className="text-xs text-muted-foreground">{source.preview.strokes} مسار · {source.preview.points} نقطة · {source.preview.timed} مسار بزمن الالتقاط الأصلي. المعاينة للمدخلات فقط وليست قياسًا للدقة.</p>
      </section>}
      {status === "checking" && <p role="status" className="text-sm">فحص المحرك المحلي...</p>}
      {status === "unsupported" && <p role="status" className="text-sm leading-7">هذه النسخة لا توفر محرك التعرف المحلي. التجربة متاحة في أندرويد عند تضمين المحرك؛ يمكنك مواصلة الكتابة والرسم والتصدير هنا.</p>}
      {(status === "missing" || status === "ready") && <div className="space-y-3">
        <p className="text-xs leading-6 text-muted-foreground">التعرف يعمل على الجهاز بعد تنزيل نموذج العربية. لا يرسل ML Kit الحبر أو النص الناتج إلى Google؛ قد يرسل مقاييس أداء واستخدام ويتصل لتحديث النماذج.</p>
        {status==="missing"&&<label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm">
          <input type="checkbox" className="mt-1" checked={wifiOnly} disabled={busy} onChange={e=>setWifiOnly(e.target.checked)}/>
          <span><strong>التنزيل عبر Wi-Fi فقط</strong><span className="block text-xs text-muted-foreground">مفعّل افتراضيًا لتجنب استهلاك بيانات الجوال. إذا لم تتوفر شبكة Wi-Fi فسينتظر التنزيل حتى تتصل بها. ألغِه للسماح بالتنزيل عبر أي اتصال بعد تأكيد إضافي.</span></span>
        </label>}
        <a href="https://developers.google.com/ml-kit/terms" target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">شروط ML Kit والخصوصية</a>
        {status==="ready"&&<label className="block space-y-1 text-sm">السياق السابق · اختياري
          <input type="text" dir="rtl" lang="ar" maxLength={40} value={preContext} disabled={busy} onChange={e=>setPreContext(limitRecognitionPreContext(e.target.value))} placeholder="آخر كلمات سبقت الكتابة" className="min-h-11 w-full rounded-xl border border-border bg-background px-3"/>
          <span className="block text-xs text-muted-foreground">أدخل آخر 20 حرفًا من النص الذي يسبق الجزء المكتوب مباشرة، مع المسافات. يُقصّ الإدخال تلقائيًا إلى آخر 20 حرفًا؛ ولا يُحفظ ضمن المذكرة أو الإعدادات.</span>
        </label>}
        <button type="button" disabled={busy || (status === "ready" && !source.input)} onClick={() => void run(status === "missing")}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50">
          {busy ? <Loader2 className="size-4 animate-spin"/> : status === "missing" ? <Download className="size-4"/> : <ScanText className="size-4"/>}
          {busy ? "جارٍ التنفيذ..." : status === "missing" ? "تنزيل نموذج العربية" : "اقتراح نص من الحبر"}
        </button>
        {operation==="recognize"&&<button type="button" onClick={()=>void cancelRecognition()} className="min-h-11 w-full rounded-xl border border-border px-3 text-sm">إلغاء التعرف الحالي</button>}
        {status === "ready" && <button type="button" disabled={busy} className="min-h-11 rounded-xl border border-border px-3 text-xs text-muted-foreground"
          onClick={async () => {
            if(running.current||document.hidden)return;running.current=true;
            const ticket = ++epoch.current; setOperation("remove");setBusy(true); setError("");
            try {
              const { handwriting } = await import("@/services/handwriting");
              if(ticket!==epoch.current||document.hidden)return;
              await handwriting.remove();
              if (ticket === epoch.current) setStatus("missing");
            } catch { if (ticket === epoch.current) setError("تعذر إزالة النموذج. أعد المحاولة لاحقًا."); }
            finally { if (ticket === epoch.current) {running.current=false;setBusy(false);setOperation(null);} }
          }}>إزالة نموذج العربية من الجهاز</button>}
      </div>}
      {source.error && <p role="alert" className="text-sm text-destructive">{source.error}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!!candidates.length && <div className="space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="اقتراحات التعرف">
          {candidates.map((candidate, index) => <button type="button" key={index} disabled={busy} aria-pressed={candidate===selectedCandidate} onClick={() => chooseCandidate(candidate)}
            className={"min-h-11 rounded-xl border border-border px-3 text-sm "+(candidate===selectedCandidate?"bg-primary text-primary-foreground":"bg-secondary")}>{candidate}</button>)}
        </div>
        <label className="block text-sm">راجع النص وعدله
          <textarea aria-label="النص المقترح للكتابة" value={text} disabled={busy} onChange={(e) => {if(!running.current)setText(e.target.value);}} maxLength={5000}
            className="mt-2 min-h-32 w-full rounded-xl border border-border bg-background p-3 text-2xl leading-10 outline-none"
            style={{ fontFamily: font === "ruqaa" ? '"Aref Ruqaa",serif' : '"IBM Plex Sans Arabic",sans-serif' }}/>
        </label>
        <label className="flex items-center gap-2 text-sm">خط الصفحة
          <select aria-label="خط النص المعترف به" value={font} onChange={(e) => setFont(e.target.value as "ruqaa" | "ibm")} className="min-h-11 rounded-xl border border-border bg-background px-3">
            <option value="ruqaa">عارف رقعة</option><option value="ibm">IBM Plex Sans Arabic</option>
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3">
          <label className="space-y-1 text-sm">حجم الخط · {format.fontSize}
            <input type="range" min={12} max={24} step={1} value={format.fontSize} aria-label="حجم الخط المنسق" onChange={e=>{const n=Number(e.target.value);setFormat(f=>({...f,fontSize:n,lineSpacing:Math.max(f.lineSpacing,n+8)}));}} className="w-full accent-primary"/>
          </label>
          <label className="space-y-1 text-sm">تباعد السطور · {format.lineSpacing}
            <input type="range" min={Math.max(20,format.fontSize+8)} max={56} step={1} value={format.lineSpacing} aria-label="تباعد سطور الخط المنسق" onChange={e=>setFormat(f=>({...f,lineSpacing:Number(e.target.value)}))} className="w-full accent-primary"/>
          </label>
          <label className="col-span-2 flex items-center justify-between gap-2 text-sm">ورقة النص المنسق
            <select aria-label="ورقة النص المنسق" value={format.paper} onChange={e=>setFormat(f=>({...f,paper:e.target.value as RecognitionPageFormat["paper"]}))} className="min-h-11 rounded-lg border border-border bg-background px-2">
              <option value="source">مثل الصفحة الأصلية</option><option value="lined">مسطرة</option><option value="plain">سادة</option>
            </select>
          </label>
          <button type="button" className="col-span-2 min-h-11 rounded-lg bg-secondary text-sm" onClick={()=>setFormat(recognitionPageFormat(page))}>استعادة إعدادات التنسيق</button>
        </div>
        <button type="button" disabled={!text.trim()} aria-expanded={showPreview} onClick={()=>setShowPreview(v=>!v)} className="min-h-11 w-full rounded-xl border border-border text-sm">{showPreview?"إخفاء معاينة الصفحة":"معاينة الصفحة قبل الحفظ"}</button>
        {showPreview&&text.trim()&&<RecognitionPagePreview page={recognizedTextPage(page,text,font,format)}/>}
        <button type="button" disabled={!text.trim() || busy} onClick={() => {
          if(running.current||document.hidden)return;
          try { if (onAddPage(text, font,format)) onClose(); else setError("تعذر إضافة الصفحة. تحقق من حد الصفحات ومساحة الحفظ قبل المحاولة مجددًا."); }
          catch (e) { setError(e instanceof Error ? e.message : "تعذر حفظ الصفحة."); }
        }}
          className="min-h-12 w-full rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50">حفظ صفحة بالنص المنسق</button>
      </div>}
    </DialogContent>
  </Dialog>;
}
