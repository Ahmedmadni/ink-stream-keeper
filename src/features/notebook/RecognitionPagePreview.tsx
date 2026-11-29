import {useEffect,useRef,useState} from "react";
import {PageArtwork} from "./PageArtwork";
import {pageLayout} from "./page-layout";
import type {NotebookPage} from "./model";

export function RecognitionPagePreview({page}:{page:NotebookPage}){
  const host=useRef<HTMLDivElement>(null),sheet=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(280),[overflow,setOverflow]=useState(false);
  const layout=pageLayout(page);
  useEffect(()=>{
    if(!host.current)return;
    const observer=new ResizeObserver(([e])=>setWidth(Math.max(1,e.contentRect.width)));
    observer.observe(host.current);return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    let active=true;
    const check=()=>{
      if(!active)return;
      const area=sheet.current?.querySelector<HTMLElement>(".notebook-content");
      const prose=area?.querySelector<HTMLElement>(".prose-mf");
      if(area&&prose)setOverflow(prose.scrollHeight>area.clientHeight+2);
    };
    check();void document.fonts.ready.then(check);
    const observer=new ResizeObserver(check);
    const prose=sheet.current?.querySelector(".prose-mf");if(prose)observer.observe(prose);
    return()=>{active=false;observer.disconnect();};
  },[page.html,page.fontSize,page.lineSpacing,page.paper]);
  const scale=Math.min(1,width/layout.width);
  return <section className="space-y-2 rounded-xl border border-border p-3" aria-label="معاينة الصفحة المنسقة">
    <p className="text-sm font-semibold">معاينة الصفحة بعد تنسيق الخط</p>
    <div ref={host} className="relative mx-auto max-w-sm overflow-hidden rounded-lg border border-border" style={{height:layout.height*scale}}>
      <div ref={sheet} className="absolute left-0 top-0" style={{transform:"scale("+scale+")",transformOrigin:"top left"}}><PageArtwork page={page}/></div>
    </div>
    {overflow&&<p role="status" className="text-xs text-warning">قد يتجاوز النص مساحة الصفحة. قلّل حجم الخط أو تباعد السطور، أو انقل النص الزائد إلى صفحة أخرى بعد الحفظ. النص لا يُحذف.</p>}
  </section>;
}
