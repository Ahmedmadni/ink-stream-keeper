import { useEffect, useRef, useState } from "react";
import { vaultSession } from "@/features/vault/session";
import { createLinkedCopyPorts } from "./linked-note-copy-port";
import { attachmentPreviewKind, clearAttachmentBytes, readLinkedAttachments } from "./vault-attachment-reader";
import type { AttachmentInput } from "./vault-attachments";
import type { LinkedVaultNoteCopy } from "./vault-note";
import { VaultPdfPreview } from "./VaultPdfPreview";

function AudioPreview({file}:{file:AttachmentInput}) {
  const ref=useRef<HTMLAudioElement>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    const element=ref.current;
    if(!element)return;
    setError(false);
    const url=URL.createObjectURL(new Blob([file.bytes],{type:file.mime}));
    element.setAttribute("disableremoteplayback","");
    element.src=url;
    return ()=>{element.pause();element.removeAttribute("src");element.load();URL.revokeObjectURL(url);};
  },[file]);
  return <><audio ref={ref} controls preload="metadata" controlsList="nodownload noremoteplayback" onError={()=>setError(true)} className="w-full" aria-label="تشغيل التسجيل المحمي"/>{error&&<p role="alert" className="text-sm text-destructive">صيغة الصوت غير مدعومة على هذا الجهاز.</p>}</>;
}

function RasterPreview({file}:{file:AttachmentInput}) {
  const [url,setUrl]=useState("");
  useEffect(()=>{
    const objectUrl=URL.createObjectURL(new Blob([file.bytes],{type:file.mime}));
    setUrl(objectUrl);
    return ()=>URL.revokeObjectURL(objectUrl);
  },[file]);
  return url?<img src={url} alt={file.name} className="max-h-80 max-w-full rounded-lg object-contain mx-auto" />:null;
}
export function VaultAttachmentReader({copy,entryId,userId}:{copy:LinkedVaultNoteCopy;entryId:string;userId:string}) {
  const [files,setFiles]=useState<AttachmentInput[]|null>(null);
  const [selected,setSelected]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const held=useRef<AttachmentInput[]|null>(null);
  const generation=useRef(0);
  const mounted=useRef(false);
  useEffect(()=>{
    mounted.current=true;
    const clear=()=>{
      generation.current++;
      if(held.current)clearAttachmentBytes(held.current);
      held.current=null;
      setFiles(null);setSelected(null);setBusy(false);setError("");
    };
    const unsub=vaultSession.subscribe(clear);
    const hide=()=>{if(document.hidden)clear();};
    document.addEventListener("visibilitychange",hide);
    return ()=>{
      mounted.current=false;generation.current++;
      if(held.current)clearAttachmentBytes(held.current);
      held.current=null;unsub();document.removeEventListener("visibilitychange",hide);
    };
  },[]);
  const close=()=>{
    generation.current++;if(held.current)clearAttachmentBytes(held.current);
    held.current=null;setFiles(null);setSelected(null);setBusy(false);setError("");
  };
  const load=async()=>{
    const token=++generation.current;
    const active=()=>mounted.current&&token===generation.current&&!document.hidden;
    setBusy(true);setError("");
    try{
      const key=vaultSession.requireKey(userId);
      const ports=createLinkedCopyPorts(userId,key,active);
      const result=await readLinkedAttachments(userId,entryId,copy,key,ports.registry,ports.storage);
      if(!active()){clearAttachmentBytes(result);return;}
      held.current=result;setFiles(result);
    }catch{if(active())setError("تعذر التحقق من المرفقات المشفرة. أعد فتح الخزنة وحاول مجددًا.");}
    finally{if(active())setBusy(false);}
  };
  const file=files?.find(f=>f.id===selected);
  let text="";
  if(file&&attachmentPreviewKind(file)==="text"){
    try{text=new TextDecoder("utf-8",{fatal:true}).decode(file.bytes);}
    catch{text="تعذر عرض ترميز النص.";}
  }
  return <section className="space-y-2 border-t border-border pt-3" aria-label="المرفقات المحمية">
    <p className="text-sm font-semibold">المرفقات المشفرة ({copy.attachments.count})</p>
    {!files?<button type="button" disabled={busy} onClick={()=>void load()} className="min-h-11 w-full rounded-xl bg-primary-soft px-3 text-sm font-semibold text-primary">{busy?"جارٍ التحقق وفك التشفير…":"عرض المرفقات المحمية"}</button>:
      <>
        <button type="button" onClick={close} className="min-h-11 w-full rounded-xl bg-secondary px-3 text-sm">إخفاء المرفقات</button>
        {files.length===0&&<p className="text-sm text-muted-foreground">لا توجد مرفقات.</p>}
        {files.map(f=><button key={f.id} type="button" aria-pressed={selected===f.id} onClick={()=>setSelected(v=>v===f.id?null:f.id)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border px-3 text-start text-sm"><span className="min-w-0 break-all">{f.name}</span><span className="shrink-0 text-xs text-muted-foreground">{Math.ceil(f.bytes.byteLength/1024)} KB</span></button>)}
        {file&&<div className="overflow-hidden rounded-xl bg-card p-3">
          {attachmentPreviewKind(file)==="image"?<RasterPreview key={file.id} file={file}/>:attachmentPreviewKind(file)==="pdf"?<VaultPdfPreview key={file.id} file={file}/>:attachmentPreviewKind(file)==="audio"?<AudioPreview key={file.id} file={file}/>:attachmentPreviewKind(file)==="text"?<pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all text-sm">{text}</pre>:<p className="text-sm text-muted-foreground">هذا النوع محفوظ ومشفر، ولا تتوفر معاينته الآمنة داخل الخزنة حاليًا.</p>}
        </div>}
      </>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}
