import {useEffect,useRef,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
import {callUntypedRpc} from "../backup/rpc";
import {OfflineNotebookReader} from "./OfflineNotebookReader";
import {saveOfflineNotebookEdit,type OfflineEditMetadata} from "./notebook-edit-storage";
import {planOfflineNotebookSync,type OfflineSyncPreflight} from "./notebook-sync-preflight";
import {executeApprovedOfflineSync,type SyncOutcome} from "./notebook-sync-execution";
import {createOfflineSyncPort} from "./notebook-sync-remote";
import type {OfflineNotebookEdit} from "./notebook-edit-crypto";
import type {OfflineNote} from "./crypto";

const labels={
 ready:"النسخة البعيدة تطابق الأصل؛ يمكن التخطيط للمزامنة لاحقًا.",
 conflict:"توجد تغييرات على الخادم؛ لم ندمج أو نستبدل أي نسخة.",
 "already-saved":"المحتوى المحلي مطابق للمحتوى البعيد.",
 unchanged:"لا توجد تغييرات محلية تحتاج إلى رفع.",
 missing:"المذكرة غير متاحة في الحساب الحالي.",
 foreign:"الحساب أو المذكرة غير مطابقين.",
 invalid:"تعذر التحقق من النسخة البعيدة."
} satisfies Record<OfflineSyncPreflight["status"],string>;
const changes={"unchanged":"دون تغيير","local-only":"تغيير محلي فقط","remote-only":"تغيير بعيد فقط","same-change":"تغيير متطابق","conflict":"تغييران مختلفان"} as const;
const syncLabels:Record<SyncOutcome,string>={
 verified:"تم التحقق من تطابق المحتوى المحفوظ على الخادم. النسخة المحلية المشفّرة محفوظة.",
 "already-saved":"المحتوى موجود بالفعل على الخادم؛ لم يُكرر الرفع.",
 conflict:"تغيرت نسخة الخادم. أعد المقارنة؛ لم يُستبدل التعديل المتزامن.",
 blocked:"توقفت المزامنة لعدم تحقق شروط الأمان. أعد المقارنة.",
 unavailable:"تعذر الاتصال قبل الحفظ. النسخة المحلية محفوظة.",
 uncertain:"تعذر تأكيد نتيجة الحفظ. لا تكرر الرفع؛ أعد المقارنة أولًا."
};
type Result={plan:OfflineSyncPreflight;remote:OfflineNote|null;checkedAt:string;syncReady:boolean};
const control="min-h-11 rounded-xl bg-secondary px-3 font-medium disabled:opacity-40";

/** Read-only comparison followed by explicit, optional conditional upload.
 * Never changes encrypted revisions. Clear transient results on hide/auth change. */
export function OfflineSyncComparison({edit,disabled,onSaved}:{edit:OfflineNotebookEdit;disabled:boolean;onSaved?:(row:OfflineEditMetadata)=>void}){
 const [result,setResult]=useState<Result|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [view,setView]=useState<"local"|"base"|"remote">("remote");
 const [titleChoice,setTitleChoice]=useState<"local"|"remote">("local");
 const [contentChoice,setContentChoice]=useState<"local"|"remote">("local");
 const [resolutionPassword,setResolutionPassword]=useState("");
 const [savingResolution,setSavingResolution]=useState(false);
 const [resolutionMessage,setResolutionMessage]=useState("");
 const [resolutionError,setResolutionError]=useState("");
 const [savedResolution,setSavedResolution]=useState<OfflineNotebookEdit|null>(null);
 const request=useRef<AbortController|null>(null),resolutionRequest=useRef<AbortController|null>(null),syncRequest=useRef<AbortController|null>(null);
 const [approved,setApproved]=useState(false),[syncing,setSyncing]=useState(false),[syncOutcome,setSyncOutcome]=useState<SyncOutcome|null>(null);
 const disabledRef=useRef(disabled);disabledRef.current=disabled;
 const clear=()=>{syncRequest.current?.abort();syncRequest.current=null;setApproved(false);setSyncing(false);setSyncOutcome(null);request.current?.abort();request.current=null;resolutionRequest.current?.abort();resolutionRequest.current=null;setBusy(false);setSavingResolution(false);setResult(null);setError("");setResolutionError("");setResolutionMessage("");setSavedResolution(null);setResolutionPassword("");};
 useEffect(()=>{
  const hidden=()=>{if(document.hidden)clear();};
  document.addEventListener("visibilitychange",hidden);
  return()=>{syncRequest.current?.abort();syncRequest.current=null;request.current?.abort();request.current=null;resolutionRequest.current?.abort();resolutionRequest.current=null;document.removeEventListener("visibilitychange",hidden);};
 },[edit.editId]);
 useEffect(()=>{
  if(!result&&!busy)return;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||(session&&session.user.id!==edit.accountId))clear();
  });
  return()=>subscription.unsubscribe();
 },[edit.accountId,result,busy]);
 const compare=async()=>{
  if(disabled||busy||savingResolution||syncRequest.current||request.current||document.hidden)return;
  clear();const controller=new AbortController();request.current=controller;setBusy(true);
  const current=()=>request.current===controller&&!controller.signal.aborted&&!document.hidden;
  try{
   const auth=await supabase.auth.getUser();
   if(!current())return;
   if(auth.error||auth.data.user?.id!==edit.accountId)throw Error("يلزم تسجيل الدخول بالحساب الذي يملك هذه النسخة.");
   const response=await supabase.from("notes").select("id,user_id,title,content,updated_at").eq("id",edit.noteId).eq("user_id",edit.accountId).abortSignal(controller.signal).maybeSingle();
   if(!current())return;
   if(response.error)throw Error("تعذر قراءة النسخة من الخادم؛ لم تتغير البيانات.");
   const verified=await supabase.auth.getUser();
   if(!current())return;
   if(verified.error||verified.data.user?.id!==edit.accountId)throw Error("تغير الحساب أثناء المقارنة.");
   const plan=planOfflineNotebookSync(edit,response.data,verified.data.user.id);
   let syncReady=false;
   if(plan.status==="ready"){
    // Missing or unreachable migration is safe: comparison remains available.
    try{
     const readiness=await callUntypedRpc(supabase,"memoflow_offline_note_sync_ready_v1");
     if(!current())return;
     syncReady=!readiness.error&&readiness.data===true;
    }catch{if(!current())return;}
    const afterProbe=await supabase.auth.getUser();
    if(!current())return;
    if(afterProbe.error||afterProbe.data.user?.id!==edit.accountId)throw Error("تغير الحساب أثناء التحقق من جاهزية المزامنة.");
   }
   setResult({plan,remote:plan.status==="foreign"||plan.status==="invalid"?null:response.data,checkedAt:new Date().toISOString(),syncReady});setView("remote");
  }catch(reason){if(current())setError(reason instanceof Error?reason.message:"تعذر إجراء المقارنة.");}
  finally{if(request.current===controller){request.current=null;setBusy(false);}}
 };
 const synchronize=async()=>{
  if(disabled||busy||savingResolution||!approved||syncOutcome||syncRequest.current||document.hidden||result?.plan.status!=="ready"||!result.syncReady)return;
  const controller=new AbortController();syncRequest.current=controller;setSyncing(true);setApproved(false);
  const current=()=>syncRequest.current===controller&&!document.hidden&&!disabledRef.current;
  const outcome=await executeApprovedOfflineSync(edit,result.plan,createOfflineSyncPort(controller.signal,current));
  if(syncRequest.current===controller){syncRequest.current=null;setSyncing(false);setSyncOutcome(outcome);}
 };
 useEffect(()=>{if(disabled){setApproved(false);syncRequest.current?.abort();}},[disabled]);
 const selected=view==="local"?edit.draft:view==="base"?edit.base:result?.remote;
 const resolvedDraft=result?.plan.status==="conflict"&&result.remote?{
  title:titleChoice==="local"?edit.draft.title:result.remote.title,
  content:contentChoice==="local"?edit.draft.content:result.remote.content
 }:null;
 const saveResolution=async()=>{
  if(disabled||savingResolution||result?.plan.status!=="conflict"||!result.remote||!resolvedDraft)return;
  if(resolvedDraft.title===result.remote.title&&resolvedDraft.content===result.remote.content){setResolutionError("اختر تغييرًا محليًا واحدًا على الأقل قبل حفظ نسخة الحل.");return;}
  const controller=new AbortController();resolutionRequest.current=controller;setSavingResolution(true);setResolutionError("");setResolutionMessage("");setSavedResolution(null);
  const current=()=>resolutionRequest.current===controller&&!controller.signal.aborted&&!document.hidden;
  try{
   const auth=await supabase.auth.getUser();
   if(!current())return;
   if(auth.error||auth.data.user?.id!==edit.accountId)throw Error("يلزم تسجيل الدخول بالحساب الذي يملك هذه النسخة.");
   const response=await supabase.from("notes").select("id,user_id,title,content,updated_at").eq("id",edit.noteId).eq("user_id",edit.accountId).abortSignal(controller.signal).maybeSingle();
   if(!current())return;
   if(response.error||!response.data)throw Error("تعذر إعادة التحقق من النسخة البعيدة؛ لم يتم حفظ الحل.");
   const latest=response.data;
   if(latest.id!==result.remote.id||latest.user_id!==result.remote.user_id||latest.title!==result.remote.title||latest.content!==result.remote.content||latest.updated_at!==result.remote.updated_at)
    throw Error("تغيرت نسخة الخادم منذ المقارنة. أعد المقارنة قبل حفظ الحل.");
   const verified=await supabase.auth.getUser();
   if(!current())return;
   if(verified.error||verified.data.user?.id!==edit.accountId)throw Error("تغير الحساب أثناء حفظ الحل.");
   const resolution:OfflineNotebookEdit={version:1,accountId:edit.accountId,noteId:edit.noteId,editId:crypto.randomUUID(),base:{title:latest.title,content:latest.content,updated_at:latest.updated_at},draft:resolvedDraft};
   const row=await saveOfflineNotebookEdit(resolution,resolutionPassword);
   if(!current())return;
   const plan=planOfflineNotebookSync(resolution,latest,edit.accountId);
   if(plan.status!=="ready")throw Error("تعذر اعتماد أساس نسخة الحل؛ أعد المقارنة.");
   onSaved?.(row);setSavedResolution(resolution);setResolutionMessage("حُفظ حل التعارض كنسخة محلية مشفّرة جديدة. لم تتغير نسخة الخادم أو النسخ السابقة.");
  }catch(reason){if(current())setResolutionError(reason instanceof Error?reason.message:"تعذر حفظ نسخة الحل.");}
  finally{if(resolutionRequest.current===controller){resolutionRequest.current=null;setSavingResolution(false);setResolutionPassword("");}}
 };
 return <section aria-label="مقارنة النسخ قبل المزامنة" className="space-y-2 rounded-xl border border-border p-3">
  <h3 className="font-semibold">مقارنة النسخ قبل المزامنة</h3>
  <p className="text-xs text-muted-foreground">اختياري: قراءة النسخة الحالية من حسابك على الخادم دون رفع التعديل المحلي. المقارنة لا تعني السماح بالكتابة أو الدمج.</p>
  <button type="button" className={control} disabled={disabled||busy||savingResolution||syncing} onClick={()=>void compare()}>{busy?"جارٍ قراءة النسخة…":"مقارنة مع نسخة الخادم"}</button>
  {(busy||result||error||savedResolution)&&<button type="button" className={control} disabled={savingResolution||syncing} onClick={clear}>إغلاق المقارنة</button>}
  {error&&<p role="alert">{error}</p>}
  {result&&<>
   <p role="status">{labels[result.plan.status]}</p>
   <p className="text-xs text-muted-foreground">آخر تحقق: {new Date(result.checkedAt).toLocaleString("ar-SA")} · يلزم تحقق جديد قبل أي كتابة.</p>
   {(result.plan.status==="ready"||result.plan.status==="conflict")&&<dl className="grid grid-cols-2 gap-2"><dt>العنوان</dt><dd>{changes[result.plan.comparison.title]}</dd><dt>محتوى الدفتر</dt><dd>{changes[result.plan.comparison.content]}</dd></dl>}
   <div className="flex flex-wrap gap-2">{(["base","local","remote"] as const).map(item=><button key={item} type="button" className={control} aria-pressed={view===item} disabled={item==="remote"&&!result.remote} onClick={()=>setView(item)}>{item==="base"?"الأصل المؤرشف":item==="local"?"التعديل المحلي":"نسخة الخادم"}</button>)}</div>
   {selected&&<div aria-label="معاينة النسخة المحددة"><h4 className="font-semibold break-words">{selected.title||"بدون عنوان"}</h4><OfflineNotebookReader key={view} content={selected.content}/></div>}
   {result.plan.status==="ready"&&!result.syncReady&&<p role="status" className="text-sm">المزامنة غير متاحة حاليًا؛ لم يتم التحقق من جاهزية الخادم. يمكنك متابعة التحرير المحلي والمقارنة دون رفع البيانات.</p>}
   {result.plan.status==="ready"&&result.syncReady&&<div className="space-y-2 rounded-lg border border-border p-3" aria-label="المزامنة اليدوية">
    <h4 className="font-semibold">رفع النسخة المحلية اختياريًا</h4>
    <p className="text-sm">سيُرسل عنوان الدفتر ومحتواه بعد فك التشفير إلى حسابك على الخادم. تبقى النسخ المحلية المشفّرة محفوظة. لا تغلق المحرر أثناء العملية؛ الانقطاع قد يجعل النتيجة غير مؤكدة.</p>
    <label className="flex items-start gap-2"><input type="checkbox" checked={approved} disabled={disabled||syncing||!!syncOutcome} onChange={e=>setApproved(e.target.checked)}/>أوافق على رفع هذه النسخة إلى الخادم</label>
    <button type="button" className={control} disabled={disabled||!approved||syncing||!!syncOutcome} onClick={()=>void synchronize()}>{syncing?"جارٍ المزامنة والتحقق…":"مزامنة هذه النسخة الآن"}</button>
    {syncOutcome&&<p role="status">{syncLabels[syncOutcome]}</p>}
    {syncOutcome&&<p className="text-xs text-muted-foreground">يلزم إجراء مقارنة جديدة قبل أي محاولة أخرى.</p>}
   </div>}
   {result.plan.status==="conflict"&&result.remote&&<div className="space-y-3 rounded-lg border border-warning/40 p-3">
    <h4 className="font-semibold">إنشاء نسخة حل محلية</h4>
    <p className="text-sm">اختر مصدر كل حقل صراحة. محتوى الدفتر يُختار كاملًا من نسخة واحدة؛ لا يحدث دمج تلقائي للصفحات أو الرسومات.</p>
    <label className="block">مصدر العنوان<select className={control+" mt-1 w-full"} value={titleChoice} disabled={savingResolution} onChange={e=>setTitleChoice(e.target.value as "local"|"remote")}><option value="local">التعديل المحلي — {edit.draft.title||"بدون عنوان"}</option><option value="remote">نسخة الخادم — {result.remote.title||"بدون عنوان"}</option></select></label>
    <label className="block">مصدر محتوى الدفتر الكامل<select className={control+" mt-1 w-full"} value={contentChoice} disabled={savingResolution} onChange={e=>setContentChoice(e.target.value as "local"|"remote")}><option value="local">النسخة المحلية</option><option value="remote">نسخة الخادم</option></select></label>
    {resolvedDraft&&<div className="rounded-lg bg-secondary/50 p-2" aria-label="معاينة نسخة الحل"><h5 className="font-medium">{resolvedDraft.title||"بدون عنوان"}</h5><OfflineNotebookReader key={"resolved-"+contentChoice} content={resolvedDraft.content}/></div>}
    <label className="block">كلمة مرور تشفير نسخة الحل<input className={control+" mt-1 w-full"} type="password" autoComplete="new-password" maxLength={256} value={resolutionPassword} disabled={savingResolution} onChange={e=>setResolutionPassword(e.target.value)}/></label>
    <button type="button" className={control} disabled={disabled||savingResolution||!!savedResolution||!resolutionPassword||!resolvedDraft||(resolvedDraft.title===result.remote.title&&resolvedDraft.content===result.remote.content)} onClick={()=>void saveResolution()}>{savingResolution?"جارٍ التحقق والحفظ…":"حفظ نسخة الحل محليًا مشفّرة"}</button>
    {resolutionError&&<p role="alert">{resolutionError}</p>}
    {resolutionMessage&&<p role="status">{resolutionMessage}</p>}
    {savedResolution&&<p className="text-xs text-muted-foreground">أساس النسخة الجديدة هو آخر إصدار خادم تمت مراجعته؛ أعد المقارنة قبل أي مزامنة مستقبلية.</p>}
   </div>}
  </>}
 </section>;
}
