import {useEffect,useRef,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
import {OfflineNotebookReader} from "./OfflineNotebookReader";
import {planOfflineNotebookSync,type OfflineSyncPreflight} from "./notebook-sync-preflight";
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
type Result={plan:OfflineSyncPreflight;remote:OfflineNote|null;checkedAt:string};
const control="min-h-11 rounded-xl bg-secondary px-3 font-medium disabled:opacity-40";

/** Explicit read-only comparison. Never uploads the local plaintext or
 * changes the encrypted revision. Clear transient results on hide/auth change. */
export function OfflineSyncComparison({edit,disabled}:{edit:OfflineNotebookEdit;disabled:boolean}){
 const [result,setResult]=useState<Result|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [view,setView]=useState<"local"|"base"|"remote">("remote");
 const request=useRef<AbortController|null>(null);
 const clear=()=>{request.current?.abort();request.current=null;setBusy(false);setResult(null);setError("");};
 useEffect(()=>{
  const hidden=()=>{if(document.hidden)clear();};
  document.addEventListener("visibilitychange",hidden);
  return()=>{request.current?.abort();request.current=null;document.removeEventListener("visibilitychange",hidden);};
 },[edit.editId]);
 useEffect(()=>{
  if(!result&&!busy)return;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||(session&&session.user.id!==edit.accountId))clear();
  });
  return()=>subscription.unsubscribe();
 },[edit.accountId,result,busy]);
 const compare=async()=>{
  if(disabled||request.current||document.hidden)return;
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
   setResult({plan,remote:plan.status==="foreign"||plan.status==="invalid"?null:response.data,checkedAt:new Date().toISOString()});setView("remote");
  }catch(reason){if(current())setError(reason instanceof Error?reason.message:"تعذر إجراء المقارنة.");}
  finally{if(request.current===controller){request.current=null;setBusy(false);}}
 };
 const selected=view==="local"?edit.draft:view==="base"?edit.base:result?.remote;
 return <section aria-label="مقارنة النسخ قبل المزامنة" className="space-y-2 rounded-xl border border-border p-3">
  <h3 className="font-semibold">مقارنة النسخ قبل المزامنة</h3>
  <p className="text-xs text-muted-foreground">اختياري: قراءة النسخة الحالية من حسابك على الخادم دون رفع التعديل المحلي. المقارنة لا تعني السماح بالكتابة أو الدمج.</p>
  <button type="button" className={control} disabled={disabled||busy} onClick={()=>void compare()}>{busy?"جارٍ قراءة النسخة…":"مقارنة مع نسخة الخادم"}</button>
  {(busy||result||error)&&<button type="button" className={control} onClick={clear}>إغلاق المقارنة</button>}
  {error&&<p role="alert">{error}</p>}
  {result&&<>
   <p role="status">{labels[result.plan.status]}</p>
   <p className="text-xs text-muted-foreground">آخر تحقق: {new Date(result.checkedAt).toLocaleString("ar-SA")} · يلزم تحقق جديد قبل أي كتابة.</p>
   {(result.plan.status==="ready"||result.plan.status==="conflict")&&<dl className="grid grid-cols-2 gap-2"><dt>العنوان</dt><dd>{changes[result.plan.comparison.title]}</dd><dt>محتوى الدفتر</dt><dd>{changes[result.plan.comparison.content]}</dd></dl>}
   <div className="flex flex-wrap gap-2">{(["base","local","remote"] as const).map(item=><button key={item} type="button" className={control} aria-pressed={view===item} disabled={item==="remote"&&!result.remote} onClick={()=>setView(item)}>{item==="base"?"الأصل المؤرشف":item==="local"?"التعديل المحلي":"نسخة الخادم"}</button>)}</div>
   {selected&&<div aria-label="معاينة النسخة المحددة"><h4 className="font-semibold break-words">{selected.title||"بدون عنوان"}</h4><OfflineNotebookReader key={view} content={selected.content}/></div>}
  </>}
 </section>;
}
