import { useEffect,useRef,useState } from "react";
import type { PDFDocumentProxy,PDFDocumentLoadingTask,RenderTask } from "pdfjs-dist";
import type { AttachmentInput } from "./vault-attachments";
import { MAX_PDF_PAGES,pdfPreviewScale } from "./vault-pdf-policy";

export function VaultPdfPreview({file}:{file:AttachmentInput}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const [document,setDocument]=useState<PDFDocumentProxy|null>(null);
  const [page,setPage]=useState(1);
  const [error,setError]=useState("");
  const [rendered,setRendered]=useState(false);
  useEffect(()=>{
    let active=true;
    let loading:PDFDocumentLoadingTask|undefined;
    const dispose=()=>{
      const task=loading;loading=undefined;
      if(task)void task.destroy().catch(()=>{});
    };
    // Separate copy: PDF.js transfers its buffer into the worker.
    const bytes=new Uint8Array(file.bytes.slice(0));
    setDocument(null);setError("");setPage(1);setRendered(false);
    void (async()=>{
      try {
        const [pdf,worker]=await Promise.all([import("pdfjs-dist"),import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
        if(!active)return;
        pdf.GlobalWorkerOptions.workerSrc=worker.default;
        loading=pdf.getDocument({data:bytes,disableAutoFetch:true,disableRange:true,disableStream:true,
          isEvalSupported:false,enableXfa:false,useSystemFonts:false,disableFontFace:true,
          useWorkerFetch:false,useWasm:false,maxImageSize:2_000_000,stopAtErrors:true,verbosity:0});
        const doc=await loading.promise;
        if(!active)return;
        if(doc.numPages<1||doc.numPages>MAX_PDF_PAGES)throw Error("PDF page limit");
        setDocument(doc);
      }catch{
        dispose();
        if(bytes.byteLength)bytes.fill(0);
        if(active)setError("تعذر عرض هذا المستند أو تجاوز حد المعاينة (200 صفحة).");
      }
    })();
    return ()=>{
      active=false;
      if(bytes.byteLength)bytes.fill(0);
      dispose();
      const target=canvas.current;
      if(target){target.width=0;target.height=0;}
    };
  },[file]);
  useEffect(()=>{
    if(!document)return;
    let active=true;
    let render:RenderTask|undefined;
    const target=canvas.current;
    if(!target)return;
    setRendered(false);setError("");
    void (async()=>{
      try{
        const p=await document.getPage(page);
        if(!active)return;
        const base=p.getViewport({scale:1});
        const viewport=p.getViewport({scale:pdfPreviewScale(base.width,base.height)});
        target.width=Math.max(1,Math.floor(viewport.width));
        target.height=Math.max(1,Math.floor(viewport.height));
        const context=target.getContext("2d");
        if(!context)throw Error("Canvas unavailable");
        render=p.render({canvas:target,canvasContext:context,viewport,annotationMode:0});
        try{
          await render.promise;
          if(active)setRendered(true);
        }finally{p.cleanup();}
      }catch{if(active)setError("تعذر عرض الصفحة بأمان.");}
    })();
    return ()=>{active=false;render?.cancel();target.width=0;target.height=0;};
  },[document,page]);
  return <div className="space-y-2" aria-label="معاينة PDF المحمية">
    <canvas ref={canvas} aria-label={"صفحة PDF "+page} className={"mx-auto h-auto max-w-full rounded-md "+(rendered?"":"hidden")}/>
    {!error&&!rendered&&<p role="status" className="text-sm text-muted-foreground">جارٍ عرض الصفحة…</p>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {document&&<div className="flex items-center justify-between gap-2">
      <button type="button" disabled={page<=1} onClick={()=>setPage(p=>p-1)} className="min-h-11 rounded-lg bg-secondary px-3 text-sm disabled:opacity-50">السابق</button>
      <span className="text-xs tabular-nums">{page} / {document.numPages}</span>
      <button type="button" disabled={page>=document.numPages} onClick={()=>setPage(p=>p+1)} className="min-h-11 rounded-lg bg-secondary px-3 text-sm disabled:opacity-50">التالي</button>
    </div>}
  </div>;
}
