import { useEffect,useRef,useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from "@/components/ui/dialog";
import { vaultSession } from "@/features/vault/session";
import { supabase } from "@/integrations/supabase/client";
import { callUntypedRpc } from "../backup/rpc";
import { createLinkedCopyPorts } from "./linked-note-copy-port";
import { startLinkedNoteCopy,resumeLinkedNoteCopy } from "./linked-note-copy";
import { browserAttachmentJournal,readJournalUsage,MAX_LOCAL_TRANSFER_COUNT,MAX_LOCAL_TRANSFER_BYTES } from "./vault-attachment-journal-idb";
import { cleanCommittedJournal, verifyCommittedJournal } from "./vault-journal-cleanup";
import { exportJournalBackup,importJournalBackup,MAX_JOURNAL_BACKUP_BYTES } from "./vault-journal-backup";
import { discoverNoteTransfers } from "./linked-copy-discovery";
import type { NoteAutosave } from "../notes/autosave";

export function VaultCopyDialog({noteId,userId,controller,onClose,onTextOnly}:{noteId:string;userId:string;controller:NoteAutosave;onClose:()=>void;onTextOnly:()=>Promise<void>}) {
  const [ready,setReady]=useState<boolean|null>(null);
  const [ids,setIds]=useState<string[]>([]);
  const [unreadableCount,setUnreadableCount]=useState(0);
  const [usage,setUsage]=useState<{count:number;bytes:number}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const mounted=useRef(false),epoch=useRef(0),inFlight=useRef(false);
  const qc=useQueryClient();
  const refreshUsage=async(active:()=>boolean,assertActive:()=>Promise<void>)=>{
    try{const current=await readJournalUsage(userId,assertActive);if(active())setUsage(current);}
    catch{if(active())setUsage(null);}
  };
  useEffect(()=>{
    mounted.current=true;
    const token=++epoch.current;
    const active=()=>mounted.current&&epoch.current===token&&!document.hidden;
    const load=async()=>{
      try {
        const key=vaultSession.requireKey(userId);
        const p=createLinkedCopyPorts(userId,key,active);
        await p.registry.assertActive();
        const {data,error}=await callUntypedRpc(supabase,"memoflow_linked_copy_ready");
        await p.registry.assertActive();
        if(error&&error.code==="PGRST202"){setReady(false);return;}
        if(error||data!==true)throw Error("backend");
        const result=await discoverNoteTransfers(userId,noteId,key,browserAttachmentJournal,p.registry.assertActive);
        if(active()){setIds(result.matches);setUnreadableCount(result.unreadableCount);setReady(true);}
        await refreshUsage(active,p.registry.assertActive);
      }catch{if(active())setError("تعذر التحقق من جاهزية النسخ أو سجل النقل. أعد فتح النافذة.");}
    };
    void load();
    const invalidate=()=>{epoch.current++;setIds([]);setUsage(null);setUnreadableCount(0);setReady(null);setBusy(false);setError("");setMessage("");};
    const unsub=vaultSession.subscribe(invalidate);
    const hide=()=>{if(document.hidden)invalidate();};
    document.addEventListener("visibilitychange",hide);
    return ()=>{mounted.current=false;epoch.current++;unsub();document.removeEventListener("visibilitychange",hide);};
  },[noteId,userId]);
  async function run(transferId?:string) {
    if(inFlight.current||ready!==true||document.hidden)return;
    if(transferId?!ids.includes(transferId):unreadableCount>0)return;
    if(!transferId&&ids.length&&!window.confirm("توجد عمليات محفوظة لهذه المذكرة. هل تريد إنشاء نسخة جديدة بدل استئناف إحداها؟"))return;
    inFlight.current=true;
    const token=++epoch.current;
    const active=()=>mounted.current&&epoch.current===token&&!document.hidden;
    setBusy(true);setError("");setMessage("");
    try {
      await controller.flush();
      const saved=controller.getSnapshot();
      if(!["clean","saved"].includes(saved.state))throw Error("احفظ المذكرة وحل التعارضات أولًا.");
      const unchanged=()=>{const s=controller.getSnapshot();return ["clean","saved"].includes(s.state)&&s.draft.title===saved.draft.title&&s.draft.content===saved.draft.content;};
      const key=vaultSession.requireKey(userId);
      const p=createLinkedCopyPorts(userId,key,()=>active()&&unchanged());
      // Ensure the authoritative saved text matches the editor, not merely a
      // cached row, before preparing or resuming a transfer.
      const read=p.source.readNote;
      p.source.readNote=async(id)=>{
        const row=await read(id);
        if(id!==noteId||!row||row.id!==noteId||row.title!==saved.draft.title||row.content!==saved.draft.content)throw Error("تغيرت المذكرة؛ أعد تحميلها أولًا.");
        return row;
      };
      const result=transferId?await resumeLinkedNoteCopy(userId,transferId,key,p):await startLinkedNoteCopy({userId,noteId,transferId:crypto.randomUUID()},key,p);
      if(active()&&unchanged()){
        await qc.invalidateQueries({queryKey:["vault","entries"]});
        if(active())setMessage("حُفظت نسخة مشفرة وتحققنا من "+result.verifiedFileCount+" مرفق. الأصل محفوظ.");
      }
    }catch(e){if(active())setError(e instanceof Error&&/^[\u0600-\u06ff]/.test(e.message)?e.message:"تعذر التحقق من النسخة. الأصل محفوظ؛ استأنف العملية بدل إنشاء نسخة مكررة.");}
    finally{
      if(active()){
        try{
          const key=vaultSession.requireKey(userId);
          const p=createLinkedCopyPorts(userId,key,active);
          const result=await discoverNoteTransfers(userId,noteId,key,browserAttachmentJournal,p.registry.assertActive);
          if(active()){setIds(result.matches);setUnreadableCount(result.unreadableCount);}
          await refreshUsage(active,p.registry.assertActive);
        }catch{if(active()){setIds([]);setReady(null);setError("تعذر تحديث سجل النقل. أعد فتح النافذة قبل محاولة أخرى.");}}
        if(active())setBusy(false);
      }
      inFlight.current=false;
    }
  }
  async function backup(id:string){
    if(inFlight.current||ready!==true||document.hidden||!ids.includes(id))return;
    inFlight.current=true;
    const token=++epoch.current;
    const active=()=>mounted.current&&epoch.current===token&&!document.hidden;
    setBusy(true);setError("");setMessage("");
    try{
      const key=vaultSession.requireKey(userId);
      const p=createLinkedCopyPorts(userId,key,active);
      const blob=await exportJournalBackup(userId,id,key,browserAttachmentJournal,p.registry.assertActive,p.storage.assertLocalActive);
      await p.registry.assertActive();
      if(!active())return;
      const url=URL.createObjectURL(blob);
      try{
        const link=document.createElement("a");link.href=url;link.download="memoflow-transfer-"+id+".mfj";
        document.body.appendChild(link);try{link.click();}finally{link.remove();}
      }finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
      if(active())setMessage("جُهز ملف سجل النقل المشفر للتنزيل. تحقق من حفظه على جهازك.");
    }catch{if(active())setError("تعذر تجهيز النسخة المشفرة.");}
    finally{if(active())setBusy(false);inFlight.current=false;}
  }
  async function restore(file:File){
    if(inFlight.current||ready!==true||document.hidden)return;
    if(file.size>MAX_JOURNAL_BACKUP_BYTES){setError("حجم نسخة سجل النقل غير صالح.");return;}
    inFlight.current=true;
    const token=++epoch.current;
    const active=()=>mounted.current&&epoch.current===token&&!document.hidden;
    setBusy(true);setError("");setMessage("");
    try{
      const key=vaultSession.requireKey(userId);
      const p=createLinkedCopyPorts(userId,key,active);
      await importJournalBackup(file,userId,key,browserAttachmentJournal,p.registry.assertActive,noteId,()=>{
        if(!active())return false;
        try{vaultSession.assertCurrent(userId,key);return true;}catch{return false;}
      },p.storage.assertLocalActive);
      const result=await discoverNoteTransfers(userId,noteId,key,browserAttachmentJournal,p.registry.assertActive);
      if(active()){setIds(result.matches);setUnreadableCount(result.unreadableCount);setMessage("استُعيد سجل النقل المحلي المشفر. لم يُرفع أي مرفق.");}
      await refreshUsage(active,p.registry.assertActive);
    }catch{if(active()){setIds([]);setReady(null);setError("تعذر تأكيد الاستعادة. أعد فتح النافذة للتحقق من السجل؛ لا تُستبدل السجلات الموجودة.");}}
    finally{if(active())setBusy(false);inFlight.current=false;}
  }
  async function verify(id:string){
    if(inFlight.current||ready!==true||document.hidden||!ids.includes(id))return;
    inFlight.current=true;
    const token=++epoch.current;
    const active=()=>mounted.current&&epoch.current===token&&!document.hidden;
    setBusy(true);setError("");setMessage("");
    try{
      const key=vaultSession.requireKey(userId);
      const p=createLinkedCopyPorts(userId,key,active);
      const result=await verifyCommittedJournal(userId,noteId,id,key,browserAttachmentJournal,p.registry,p.storage,()=>{
        if(!active())return false;
        try{vaultSession.assertCurrent(userId,key);return true;}catch{return false;}
      });
      if(active())setMessage("تحققنا من النسخة المشفرة المحفوظة و"+result.verifiedFileCount+" مرفق. لم نغير المذكرة أو سجل النقل.");
    }catch{if(active())setError("تعذر تأكيد النسخة المحفوظة. لم يُنفذ رفع أو حذف؛ يمكنك إعادة التحقق أو محاولة الاستئناف.");}
    finally{if(active())setBusy(false);inFlight.current=false;}
  }
  async function clean(id:string){
    if(inFlight.current||ready!==true||document.hidden||!ids.includes(id))return;
    if(!window.confirm("إزالة سجل الاستئناف المؤقت من هذا الجهاز فقط بعد التحقق من النسخة في الخزنة؟ لن تُحذف المذكرة أو مرفقاتها."))return;
    inFlight.current=true;
    const token=++epoch.current;
    const active=()=>mounted.current&&epoch.current===token&&!document.hidden;
    setBusy(true);setError("");setMessage("");
    try{
      const key=vaultSession.requireKey(userId);
      const p=createLinkedCopyPorts(userId,key,active);
      await cleanCommittedJournal(userId,noteId,id,key,browserAttachmentJournal,p.registry,p.storage,()=>{
        if(!active())return false;
        try{vaultSession.assertCurrent(userId,key);return true;}catch{return false;}
      });
      if(active()){setIds(prev=>prev.filter(v=>v!==id));setMessage("أُزيل سجل الاستئناف المحلي فقط. النسخة المشفرة والأصل محفوظان.");}
      await refreshUsage(active,p.registry.assertActive);
    }catch{if(active())setError("تعذر تأكيد النسخة الكاملة. لم يُعتمد تنظيف السجل المحلي؛ أعد فتح النافذة للتحقق.");}
    finally{if(active())setBusy(false);inFlight.current=false;}
  }
  return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
    <DialogContent dir="rtl" className="max-h-[85dvh] w-[92vw] overflow-y-auto rounded-2xl p-5 [&>button]:left-3 [&>button]:right-auto">
      <DialogHeader className="pe-8 text-start sm:text-start">
        <DialogTitle>نسخ المذكرة إلى الخزنة</DialogTitle>
        <DialogDescription className="leading-6">إنشاء نسخة مشفرة للقراءة فقط. ستبقى المذكرة الأصلية ومرفقاتها مرئية في قسم المذكرات. لا تشمل النسخة البنود الفرعية أو الموارد الخارجية المرتبطة.</DialogDescription>
      </DialogHeader>
      {ready===null&&!error&&<p role="status" className="text-sm text-muted-foreground">التحقق من جاهزية الخزنة…</p>}
      {ready===false&&<p className="text-sm text-muted-foreground">يتطلب نسخ المرفقات تحديث قاعدة البيانات. يمكنك اختيار نسخ النص فقط.</p>}
      {ready===true&&<div className="space-y-2">
        <button disabled={busy||unreadableCount>0} type="button" onClick={()=>void run()} className="min-h-12 w-full rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy?"جارٍ التشفير والتحقق…":"نسخ المذكرة ومرفقاتها"}</button>
        <p className="text-xs text-muted-foreground">حتى 32 مرفقًا بإجمالي 16 ميجابايت.</p>
        <div className="space-y-2 rounded-xl border border-border p-3 text-xs">
          <p className="font-semibold">مساحة سجلات النقل لهذا الحساب على الجهاز</p>
          {usage?<><div className="flex justify-between gap-2"><span>السجلات</span><span dir="ltr">{usage.count} / {MAX_LOCAL_TRANSFER_COUNT}</span></div><progress aria-label="عدد سجلات النقل" max={MAX_LOCAL_TRANSFER_COUNT} value={Math.min(usage.count,MAX_LOCAL_TRANSFER_COUNT)} className="h-2 w-full"/><div className="flex justify-between gap-2"><span>البيانات المشفرة</span><span dir="ltr">{(usage.bytes/1048576).toFixed(1)} / {MAX_LOCAL_TRANSFER_BYTES/1048576} MiB</span></div><progress aria-label="مساحة سجلات النقل" max={MAX_LOCAL_TRANSFER_BYTES} value={Math.min(usage.bytes,MAX_LOCAL_TRANSFER_BYTES)} className="h-2 w-full"/>{(usage.count>=MAX_LOCAL_TRANSFER_COUNT||usage.bytes>=MAX_LOCAL_TRANSFER_BYTES)&&<p role="status">بلغ التخزين حده. يمكنك تصدير السجلات أو إزالة السجلات المؤكدة بعد التحقق.</p>}</>:<p className="text-muted-foreground">مساحة السجلات غير متاحة حاليًا.</p>}
          <p className="text-muted-foreground">لا يشمل القياس مساحة بقية التطبيق. لا تُحذف السجلات تلقائيًا.</p>
        </div>
        {unreadableCount>0&&<p role="alert" className="rounded-xl border border-border p-3 text-sm">تعذر قراءة {unreadableCount} من سجلات النقل لهذا الحساب. لم تُحذف السجلات. يمكنك استئناف العمليات التي تم التحقق من هويتها أدناه، لكن إنشاء نسخة جديدة بالمرفقات متوقف مؤقتًا لتجنب التكرار. أعد فتح الخزنة للتحقق مجددًا.</p>}
        <label className="block rounded-xl border border-border p-3 text-sm">استعادة سجل نقل مشفر<input aria-label="استعادة سجل نقل مشفر" type="file" accept=".mfj,application/octet-stream" disabled={busy} className="mt-2 block w-full text-xs" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void restore(file);}}/><span className="block text-xs text-muted-foreground">للمذكرة الحالية وبمفتاح الخزنة نفسه. إذا قُفلت الخزنة أثناء اختيار الملف، افتحها مجددًا؛ لا تُستكمل الاستعادة تلقائيًا.</span></label>
        {ids.length>0&&<div className="space-y-2">
          <p className="text-sm font-semibold">عمليات محفوظة على هذا الجهاز</p>
          {ids.map(id=><div key={id} className="space-y-1 rounded-xl border border-border p-2"><button disabled={busy} type="button" onClick={()=>void run(id)} className="min-h-11 w-full rounded-lg bg-secondary px-3 text-sm disabled:opacity-50">استئناف النقل · {id.slice(0,8)}</button><button disabled={busy} type="button" onClick={()=>void verify(id)} className="min-h-11 w-full rounded-lg border border-border px-3 text-sm disabled:opacity-50">التحقق من النسخة المحفوظة فقط</button><button disabled={busy} type="button" onClick={()=>void backup(id)} className="min-h-11 w-full rounded-lg border border-border px-3 text-sm disabled:opacity-50">تصدير سجل النقل المشفر</button><button disabled={busy} type="button" onClick={()=>void clean(id)} className="min-h-11 w-full rounded-lg px-3 text-sm text-muted-foreground disabled:opacity-50">إزالة سجل الاستئناف المحلي بعد التحقق</button></div>)}
        </div>}
      </div>}
      <button disabled={busy} type="button" onClick={()=>{onClose();void onTextOnly();}} className="min-h-11 rounded-xl bg-secondary px-3 text-sm font-semibold disabled:opacity-50">نسخ النص والصفحات فقط (بدون المرفقات)</button>
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      {message&&<p role="status" className="text-sm text-primary">{message}</p>}
    </DialogContent>
  </Dialog>;
}
