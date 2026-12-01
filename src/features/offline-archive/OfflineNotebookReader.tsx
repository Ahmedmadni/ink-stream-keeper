import {useEffect,useMemo,useRef,useState} from "react";
import {PageArtwork} from "@/features/notebook/PageArtwork";
import {parseNotebook} from "@/features/notebook/model";
import {pageLayout} from "@/features/notebook/page-layout";

/** Read-only, in-memory artwork; no editor, autosave, remote fetch or new
 * plaintext persistence. One sheet at a time, preserving its aspect ratio. */
export function OfflineNotebookReader({content}:{content:string}){
  const parsed=useMemo(()=>{
    try{return {book:parseNotebook(content),error:false};}
    catch{return {book:null,error:true};}
  },[content]);
  const [index,setIndex]=useState(0);
  const container=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(0);
  useEffect(()=>{
    const element=container.current;
    if(!element)return;
    const measure=()=>setWidth(element.clientWidth);
    measure();
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
    observer?.observe(element);
    window.addEventListener("resize",measure);
    return()=>{observer?.disconnect();window.removeEventListener("resize",measure);};
  },[parsed.book]);
  if(parsed.error||!parsed.book)return <p role="alert" className="rounded-lg bg-warning/10 p-3">تعذر قراءة صفحات الدفتر المحفوظ. لم نغيّر النسخة المشفّرة.</p>;
  const book=parsed.book,current=Math.min(index,book.pages.length-1),page=book.pages[current];
  const layout=pageLayout(page),scale=Math.min(1,Math.max(1,width)/layout.width);
  return <section aria-label="قراءة الدفتر دون اتصال" className="min-w-0 space-y-3">
    <nav aria-label="صفحات الدفتر المحفوظ" className="flex items-center justify-between gap-1">
      <button type="button" disabled={current===0} onClick={()=>setIndex(current-1)} className="min-h-11 rounded-xl bg-secondary px-3 disabled:opacity-40">السابقة</button>
      <span aria-live="polite">صفحة {current+1} من {book.pages.length}</span>
      <button type="button" disabled={current===book.pages.length-1} onClick={()=>setIndex(current+1)} className="min-h-11 rounded-xl bg-secondary px-3 disabled:opacity-40">التالية</button>
    </nav>
    <div ref={container} className="w-full min-w-0 overflow-hidden">
      {width>0&&<div data-offline-notebook-sheet className="relative mx-auto overflow-hidden rounded border border-border" style={{width:layout.width*scale,height:layout.height*scale}}>
        <div className="absolute left-0 top-0 origin-top-left" style={{transform:"scale("+scale+")"}}>
          <PageArtwork page={page} remoteImages={false} allowLinks={false}/>
        </div>
      </div>}
    </div>
    <p className="text-xs text-muted-foreground">عرض للقراءة فقط. الصور المرتبطة والمرفقات الخارجية غير متاحة.</p>
  </section>;
}
