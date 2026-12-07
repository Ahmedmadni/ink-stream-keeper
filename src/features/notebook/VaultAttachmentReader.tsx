import { useEffect, useRef, useState } from "react";
import { vaultSession } from "@/features/vault/session";
import { createLinkedCopyPorts } from "./linked-note-copy-port";
import { attachmentPreviewKind, clearAttachmentBytes, openLinkedAttachmentCatalog, type LinkedAttachmentCatalog } from "./vault-attachment-reader";
import type { AttachmentInput, AttachmentSummary } from "./vault-attachments";
import type { LinkedVaultNoteCopy } from "./vault-note";
import { VaultPdfPreview } from "./VaultPdfPreview";
import { rasterPreviewDimensions } from "./vault-raster-policy";

function AudioPreview({file}:{file:AttachmentInput}) {
  const ref=useRef<HTMLAudioElement>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    const element=ref.current;
    if(!element)return;
    setError(false);
    if(document.hidden||vaultSession.isLocked())return;
    const url=URL.createObjectURL(new Blob([file.bytes],{type:file.mime}));
    let released=false;
    const release=()=>{
      if(released)return;
      released=true;
      element.removeEventListener("error",failed);
      element.pause();
      element.removeAttribute("src");
      element.load();
      URL.revokeObjectURL(url);
    };
    function failed(){release();setError(true);}
    const hide=()=>{if(document.hidden)release();};
    element.setAttribute("disableremoteplayback","");
    element.addEventListener("error",failed);
    const unsubscribe=vaultSession.subscribe(release);
    document.addEventListener("visibilitychange",hide);
    window.addEventListener("pagehide",release);
    element.src=url;
    return ()=>{
      unsubscribe();
      document.removeEventListener("visibilitychange",hide);
      window.removeEventListener("pagehide",release);
      release();
    };
  },[file]);
  return <><audio ref={ref} controls preload="metadata" controlsList="nodownload noremoteplayback" className="w-full" aria-label="تشغيل التسجيل المحمي"/>{error&&<p role="alert" className="text-sm text-destructive">صيغة الصوت غير مدعومة على هذا الجهاز. المرفق الأصلي محفوظ.</p>}</>;
}

function RasterPreview({file}:{file:AttachmentInput}) {
  const [url,setUrl]=useState("");
  const [error,setError]=useState(false);
  useEffect(()=>{
    setUrl("");setError(false);
    if(!rasterPreviewDimensions(file.bytes,file.mime)){setError(true);return;}
    const objectUrl=URL.createObjectURL(new Blob([file.bytes],{type:file.mime}));
    setUrl(objectUrl);
    return ()=>URL.revokeObjectURL(objectUrl);
  },[file]);
  if(error)return <p role="alert" className="text-sm text-destructive">تعذر عرض الصورة أو تجاوزت حد أبعاد المعاينة. المرفق الأصلي محفوظ.</p>;
  return url?<img src={url} alt={file.name} onError={()=>setError(true)} className="max-h-80 max-w-full rounded-lg object-contain mx-auto" />:null;
}
export function VaultAttachmentReader({copy,entryId,userId}:{copy:LinkedVaultNoteCopy;entryId:string;userId:string}) {
  const [files,setFiles]=useState<AttachmentSummary[]|null>(null);
  const [selected,setSelected]=useState<string|null>(null);
  const [file,setFile]=useState<AttachmentInput|null>(null);
  const [busy,setBusy]=useState(false);
  const [opening,setOpening]=useState(false);
  const [error,setError]=useState("");
  const held=useRef<AttachmentInput|null>(null);
  const catalog=useRef<LinkedAttachmentCatalog|null>(null);
  const generation=useRef(0),selection=useRef(0);
  const mounted=useRef(false);
  const clearFile=()=>{
    selection.current++;
    if(held.current)clearAttachmentBytes([held.current]);
    held.current=null;
    setFile(null);setSelected(null);setOpening(false);
  };
  const close=()=>{
    generation.current++;catalog.current=null;
    clearFile();setFiles(null);setBusy(false);setError("");
  };
  useEffect(()=>{
    mounted.current=true;close();
    const unsub=vaultSession.subscribe(close);
    const hide=()=>{if(document.hidden)close();};
    document.addEventListener("visibilitychange",hide);
    return ()=>{
      mounted.current=false;generation.current++;selection.current++;
      catalog.current=null;
      if(held.current)clearAttachmentBytes([held.current]);
      held.current=null;unsub();document.removeEventListener("visibilitychange",hide);
    };
  },[userId,entryId,copy.attachments.noteId,copy.attachments.transferId,copy.attachments.count,copy.attachments.size,copy.attachments.sha256,copy.copiedAt,copy.title,copy.content]);
  const load=async()=>{
    if(document.hidden||!mounted.current)return;
    close();
    const token=++generation.current;
    const active=()=>mounted.current&&token===generation.current&&!document.hidden;
    setBusy(true);
    try{
      const key=vaultSession.requireKey(userId);
      const ports=createLinkedCopyPorts(userId,key,active);
      const result=await openLinkedAttachmentCatalog(userId,entryId,copy,key,ports.registry,ports.storage);
      if(!active())return;
      catalog.current=result;setFiles(result.summaries);
    }catch{if(active())setError("تعذر التحقق من المرفقات المشفرة. أعد فتح الخزنة وحاول مجددًا.");}
    finally{if(active())setBusy(false);}
  };
  const select=async(id:string)=>{
    const current=catalog.current;
    if(!current||document.hidden||!mounted.current)return;
    const wasSelected=selected===id;
    clearFile();setError("");
    if(wasSelected)return;
    const token=selection.current;
    const active=()=>mounted.current&&token===selection.current&&catalog.current===current&&!document.hidden;
    setSelected(id);setOpening(true);
    try{
      const result=await current.open(id);
      if(!active()){clearAttachmentBytes([result]);return;}
      held.current=result;setFile(result);
    }catch{if(active()){setSelected(null);setError("تعذر فتح المرفق المحمي. تحقق من جلسة الخزنة وحاول مجددًا.");}}
    finally{if(active())setOpening(false);}
  };
  let text="";
  if(file&&attachmentPreviewKind(file)==="text"){
    try{text=new TextDecoder("utf-8",{fatal:true}).decode(file.bytes);}
    catch{text="تعذر عرض ترميز النص.";}
  }
  return <section className="space-y-2 border-t border-border pt-3" aria-label="المرفقات المحمية">
    <p className="text-sm font-semibold">المرفقات المشفرة ({copy.attachments.count})</p>
    {!files?<button type="button" disabled={busy} onClick={()=>void load()} className="min-h-11 w-full rounded-xl bg-primary-soft px-3 text-sm font-semibold text-primary">{busy?"جارٍ التحقق من المرفقات…":"عرض المرفقات المحمية"}</button>:
      <>
        <button type="button" onClick={close} className="min-h-11 w-full rounded-xl bg-secondary px-3 text-sm">إخفاء المرفقات</button>
        {files.length===0&&<p className="text-sm text-muted-foreground">لا توجد مرفقات.</p>}
        {files.map(f=><button key={f.id} type="button" aria-pressed={selected===f.id} disabled={opening} onClick={()=>void select(f.id)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border px-3 text-start text-sm"><span className="min-w-0 break-all">{f.name}</span><span className="shrink-0 text-xs text-muted-foreground">{Math.ceil(f.size/1024)} KB</span></button>)}
        {opening&&<p role="status" className="text-sm text-muted-foreground">جارٍ فتح المرفق المحدد…</p>}
        {file&&<div className="overflow-hidden rounded-xl bg-card p-3">
          {attachmentPreviewKind(file)==="image"?<RasterPreview key={file.id} file={file}/>:attachmentPreviewKind(file)==="pdf"?<VaultPdfPreview key={file.id} file={file}/>:attachmentPreviewKind(file)==="audio"?<AudioPreview key={file.id} file={file}/>:attachmentPreviewKind(file)==="text"?<pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all text-sm">{text}</pre>:<p className="text-sm text-muted-foreground">هذا النوع محفوظ ومشفر، ولا تتوفر معاينته الآمنة داخل الخزنة حاليًا.</p>}
        </div>}
      </>}
    {busy&&!files&&<button type="button" onClick={close} className="min-h-11 w-full rounded-xl bg-secondary px-3 text-sm">إلغاء التحقق</button>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
