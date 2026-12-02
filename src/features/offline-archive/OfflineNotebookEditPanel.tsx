import {useEffect,useMemo,useRef,useState} from "react";
import {useBlocker} from "@tanstack/react-router";
import {createPage,parseNotebook,serializeNotebook,type InkStroke,type PageSticker} from "@/features/notebook/model";
import {OfflineInkPad} from "./OfflineInkPad";
import {OfflineStickerControls} from "./OfflineStickerControls";
import {openOfflineArchive} from "./storage";
import {saveOfflineNotebookEdit,listOfflineNotebookEdits,openOfflineNotebookEdit,exportOfflineNotebookEdit,importOfflineNotebookEdit,archiveOfflineNotebookEdit,OFFLINE_REVISION_LIMITS,type OfflineEditMetadata} from "./notebook-edit-storage";
import {files} from "@/services/files";
import type {OfflineNotebookEdit} from "./notebook-edit-crypto";
import type {OfflineNote} from "./crypto";
import {OfflineNotebookReader} from "./OfflineNotebookReader";
import {OfflineSyncComparison} from "./OfflineSyncComparison";

const escape=(text:string)=>text.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
// Only canonical plain paragraphs may be replaced as text. Rich formatting,
 // embedded images, tables and links remain untouched; append is always explicit.
const plainPageText=(html:string):string|null=>{
 const template=document.createElement("template");template.innerHTML=html;
 const nodes=Array.from(template.content.childNodes);
 if(nodes.some(node=>node.nodeType!==1||(node as Element).tagName!=="P"||(node as Element).attributes.length!==0))return null;
 const lines:string[]=[];
 for(const node of nodes){
  const p=node as Element;
  if(p.childNodes.length===1&&p.firstChild?.nodeName==="BR"&&!(p.firstChild as Element).attributes.length){lines.push("");continue;}
  if(Array.from(p.childNodes).some(child=>child.nodeType!==3))return null;
  const value=p.textContent??"";if(/[\r\n]/.test(value))return null;lines.push(value);
 }
 return lines.join("\n");
};
const textParagraphs=(text:string)=>text.split(/\r?\n/).map(line=>"<p>"+(escape(line)||"<br>")+"</p>").join("");
const field="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2";
const button="min-h-11 rounded-xl bg-secondary px-3 font-medium disabled:opacity-40";

/** Explicit local revision save. No remote resources, ordinary draft store or server mutation. */
export function OfflineNotebookEditPanel({note,accountId,onClose}:{note:OfflineNote;accountId:string;onClose:()=>void}){
 const [source,setSource]=useState<OfflineNotebookEdit|null>(null);
 const sourceContent=source?.draft.content??note.content;
 const sourceTitle=source?.draft.title??note.title;
 const parsed=useMemo(()=>{try{return parseNotebook(sourceContent);}catch{return null;}},[sourceContent]);
 const [title,setTitle]=useState(note.title),[text,setText]=useState(""),[password,setPassword]=useState("");
 const [strokes,setStrokes]=useState<InkStroke[]>([]),[draw,setDraw]=useState(false),[drawing,setDrawing]=useState(false);
 const [pageId,setPageId]=useState("");
 const [pageInk,setPageInk]=useState<Record<string,InkStroke[]>>({});
 const editingPage=parsed?.pages.find(page=>page.id===pageId);
 const [pageHtml,setPageHtml]=useState<Record<string,string>>({});
 const [stickerEdits,setStickerEdits]=useState<Record<string,{past:PageSticker[][];present:PageSticker[];future:PageSticker[][]}>>({});
 const pageStickers=useMemo(()=>Object.fromEntries(Object.entries(stickerEdits).filter(([id,entry])=>JSON.stringify(entry.present)!==JSON.stringify(parsed?.pages.find(page=>page.id===id)?.stickers)).map(([id,entry])=>[id,entry.present])),[stickerEdits,parsed]);
 const stickerEntry=editingPage?stickerEdits[editingPage.id]:undefined;
 const currentStickers=editingPage?(stickerEntry?.present??editingPage.stickers):[];
 const updateStickers=(next:PageSticker[])=>{
  if(!editingPage)return;
  setStickerEdits(previous=>{
   const entry=previous[editingPage.id]??{past:[],present:editingPage.stickers,future:[]};
   if(JSON.stringify(entry.present)===JSON.stringify(next))return previous;
   return {...previous,[editingPage.id]:{past:[...entry.past,entry.present].slice(-30),present:next,future:[]}};
  });
 };
 const stepStickers=(direction:"undo"|"redo")=>{
  if(!editingPage)return;
  setStickerEdits(previous=>{
   const entry=previous[editingPage.id];if(!entry)return previous;
   if(direction==="undo"&&entry.past.length)return {...previous,[editingPage.id]:{past:entry.past.slice(0,-1),present:entry.past[entry.past.length-1],future:[entry.present,...entry.future].slice(0,30)}};
   if(direction==="redo"&&entry.future.length)return {...previous,[editingPage.id]:{past:[...entry.past,entry.present].slice(-30),present:entry.future[0],future:entry.future.slice(1)}};
   return previous;
  });
 };
 const [appendText,setAppendText]=useState("");
 const currentHtml=editingPage?(pageHtml[editingPage.id]??editingPage.html):"";
 const plainText=editingPage?plainPageText(currentHtml):null;
 const updatePageHtml=(html:string)=>{if(!editingPage)return;setPageHtml(previous=>{const updated={...previous};if(html===editingPage.html)delete updated[editingPage.id];else updated[editingPage.id]=html;return updated;});};
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 const [rows,setRows]=useState<OfflineEditMetadata[]|null>(null);
 const [usage,setUsage]=useState<{records:number;chars:number}|null>(null);
 const [showManagement,setShowManagement]=useState(true);
 const [importFile,setImportFile]=useState<File|null>(null);
 const fileInput=useRef<HTMLInputElement>(null);
 const [archiveTarget,setArchiveTarget]=useState<OfflineEditMetadata|null>(null);
 const [archiveFile,setArchiveFile]=useState<File|null>(null);
 const [archiveConfirmed,setArchiveConfirmed]=useState(false);
 const archiveInput=useRef<HTMLInputElement>(null);
 const resetArchive=()=>{setArchiveTarget(null);setArchiveFile(null);setArchiveConfirmed(false);if(archiveInput.current)archiveInput.current.value="";};
 const [revision,setRevision]=useState<OfflineNotebookEdit|null>(null);
 const active=useRef(true),saving=useRef(false);
 const dirty=title!==sourceTitle||text.trim().length>0||strokes.length>0||Object.keys(pageInk).length>0||Object.keys(pageHtml).length>0||Object.keys(pageStickers).length>0||appendText.trim().length>0;
 const drawingRef=useRef(drawing);drawingRef.current=drawing;
 const drawingPage=parsed?.pages[parsed.pages.length-1];
 const extraPages=(text.trim()?1:0)+(strokes.length?1:0);
 const withinLimit=!!parsed&&parsed.pages.length+extraPages<=36;
 const dirtyRef=useRef(dirty);dirtyRef.current=dirty;
 useBlocker({shouldBlockFn:()=> (dirtyRef.current||saving.current||drawingRef.current)&&!window.confirm("هناك تعديل محلي غير محفوظ أو قيد الحفظ. مغادرة المحرر؟"),enableBeforeUnload:()=>dirtyRef.current||saving.current||drawingRef.current});
 useEffect(()=>{
  active.current=true;
  const hide=()=>{if(document.hidden)active.current=false;};
  document.addEventListener("visibilitychange",hide);
  void listOfflineNotebookEdits(accountId,note.id).then(value=>{if(active.current)setRows(value);}).catch(()=>{if(active.current)setError("تعذر قراءة سجل التعديلات المحلية.");});
  return()=>{active.current=false;document.removeEventListener("visibilitychange",hide);};
 },[accountId,note.id]);
 useEffect(()=>{
  let current=true;setUsage(null);
  void listOfflineNotebookEdits(accountId).then(all=>{
   if(current&&active.current)setUsage({records:all.length,chars:all.reduce((sum,row)=>sum+row.encryptedChars,0)});
  }).catch(()=>{if(current)setUsage(null);});
  return()=>{current=false;};
 },[accountId,rows]);
 const archiveAllowed=!dirty&&!source&&!revision&&!drawing&&!draw;
 useEffect(()=>{if(!archiveAllowed)resetArchive();},[archiveAllowed]);
 const archiveRevision=async()=>{
  if(!archiveAllowed||busy||saving.current||!archiveTarget||!archiveFile||!archiveConfirmed||!password||!active.current||document.hidden)return;
  if(archiveTarget.accountId!==accountId||archiveTarget.noteId!==note.id)return;
  saving.current=true;setBusy(true);setError("");setMessage("");
  const current=()=>active.current&&!document.hidden;
  let removed=false;
  try{
   if(archiveFile.size>OFFLINE_REVISION_LIMITS.fileBytes)throw Error("حجم الملف غير صالح.");
   const raw=await archiveFile.text();
   if(!current())return;
   await archiveOfflineNotebookEdit(archiveTarget,raw,password,current);
   removed=true;
   if(!current())return;
   setRows(previous=>previous?.filter(row=>row.editId!==archiveTarget.editId)??null);
   resetArchive();
   setMessage("أُزيلت النسخة المحلية المحددة بعد التحقق من ملفها المشفّر. احتفظ بالملف وكلمة مروره للاستعادة.");
   const all=await listOfflineNotebookEdits(accountId,note.id);
   if(current())setRows(all);
  }catch{if(current())setError(removed?"أُزيلت النسخة المحددة، لكن تعذر تحديث القائمة؛ أعد فتح المحرر.":"تعذرت الأرشفة. تحقق من تطابق الملف وكلمة المرور؛ لم تُزل النسخة المحلية.");}
  finally{saving.current=false;if(current()){setBusy(false);setPassword("");setArchiveConfirmed(false);}}
 };
 const exportRevision=async(row:OfflineEditMetadata)=>{
  if(saving.current||busy||drawing||!password||!active.current||document.hidden)return;
  saving.current=true;setBusy(true);setError("");setMessage("");
  try{
   const raw=await exportOfflineNotebookEdit(row,password);
   if(!active.current||document.hidden)return;
   const result=await files.save(new Blob([raw],{type:"application/json"}),"MemoFlow-revision-"+row.editId+".mfrevision");
   if(active.current&&!document.hidden)setMessage(result.mode==="cancelled"?"أُلغي حفظ الملف.":result.mode==="browser"?"بدأ تنزيل ملف النسخة المشفّرة.":"حُفظ ملف النسخة المشفّرة.");
  }catch{if(active.current)setError("تعذر تصدير النسخة؛ تحقق من كلمة المرور وإمكانية حفظ الملف.");}
  finally{saving.current=false;if(active.current){setBusy(false);setPassword("");}}
 };
 const restoreRevision=async()=>{
  if(saving.current||busy||drawing||!importFile||!password||!active.current||document.hidden)return;
  saving.current=true;setBusy(true);setError("");setMessage("");
  try{
   if(importFile.size>OFFLINE_REVISION_LIMITS.fileBytes)throw Error("يتجاوز الملف الحد المسموح للنسخة المشفّرة.");
   const raw=await importFile.text();
   const current=()=>active.current&&!document.hidden;
   if(!current())return;
   const restored=await importOfflineNotebookEdit(raw,accountId,note.id,password,current);
   if(!current())return;
   const all=await listOfflineNotebookEdits(accountId,note.id);
   if(!current())return;
   setRows(all);setImportFile(null);if(fileInput.current)fileInput.current.value="";
   setMessage(restored.status==="exists"?"هذه النسخة المشفّرة موجودة بالفعل؛ لم تُكرّر أو تُستبدل.":"استُعيدت نسخة مشفّرة مستقلة؛ لم تتغير النسخ السابقة أو الخادم.");
  }catch{if(active.current)setError("تعذر استعادة الملف. تحقق من كلمة المرور وهوية الدفتر وسلامة الملف والسعة المتاحة.");}
  finally{saving.current=false;if(active.current){setBusy(false);setPassword("");}}
 };
 const save=async()=>{
  if(!parsed||!dirty||saving.current||drawing||!withinLimit||!password||rows===null||appendText.trim())return;
  saving.current=true;setBusy(true);setError("");setMessage("");setRevision(null);
  try{
   const archive=await openOfflineArchive(accountId,password);
   const original=archive.notes.find(n=>n.id===note.id);
   if(!original||original.user_id!==accountId||original.updated_at!==note.updated_at||original.content!==note.content||original.title!==note.title)
    throw Error("تغيرت النسخة الأصلية المحلية. افتح الأرشيف مجددًا قبل إنشاء تعديل جديد.");
   if(!active.current||document.hidden)return;
   if(source&&(source.accountId!==accountId||source.noteId!==note.id))
    throw Error("هوية النسخة المحلية السابقة غير مطابقة.");
   let content=sourceContent;
   if(extraPages||Object.keys(pageInk).length||Object.keys(pageHtml).length||Object.keys(pageStickers).length){
    if(!withinLimit)throw Error("بلغ الدفتر الحد الأقصى للصفحات.");
    const last=parsed.pages[parsed.pages.length-1];
    const make=()=>createPage({paper:last.paper,size:last.size,orientation:last.orientation,tint:last.tint,texture:last.texture,lineSpacing:last.lineSpacing,fontSize:last.fontSize});
    const pages=parsed.pages.map(page=>Object.hasOwn(pageInk,page.id)||Object.hasOwn(pageHtml,page.id)||Object.hasOwn(pageStickers,page.id)?{...page,strokes:pageInk[page.id]??page.strokes,html:pageHtml[page.id]??page.html,stickers:pageStickers[page.id]??page.stickers}:page);
    if(text.trim()){
     const page=make();
     page.html=text.trim().split(/\r?\n/).map(line=>"<p>"+(escape(line)||"<br>")+"</p>").join("");
     pages.push(page);
    }
    if(strokes.length)pages.push({...make(),strokes});
    content=serializeNotebook({...parsed,pages});
   }
   const edit:OfflineNotebookEdit={version:1,accountId,noteId:note.id,editId:crypto.randomUUID(),base:source?.base??{title:note.title,content:note.content,updated_at:note.updated_at},draft:{title,content}};
   const saved=await saveOfflineNotebookEdit(edit,password);
   if(!active.current||document.hidden)return;
   setRows(previous=>[saved,...(previous??[])]);
   setSource(null);setTitle(note.title);setText("");setStrokes([]);setDraw(false);setPageId("");setPageInk({});setPageHtml({});setStickerEdits({});setAppendText("");dirtyRef.current=false;
   setMessage("حُفظ تعديل محلي مشفّر مستقل. النسخة الأصلية لم تتغير.");
  }catch(reason){if(active.current)setError(reason instanceof Error?reason.message:"تعذر حفظ التعديل المحلي.");}
  finally{saving.current=false;if(active.current){setBusy(false);setPassword("");}}
 };
 const read=async(row:OfflineEditMetadata)=>{
  if(saving.current||!password)return;
  saving.current=true;setBusy(true);setError("");setRevision(null);
  try{
   const edit=await openOfflineNotebookEdit(row,password);
   if(active.current&&!document.hidden)setRevision(edit);
  }catch(reason){if(active.current)setError(reason instanceof Error?reason.message:"تعذر فتح التعديل.");}
  finally{saving.current=false;if(active.current){setBusy(false);setPassword("");}}
 };
 const switchSource=(edit:OfflineNotebookEdit|null)=>{
  if(busy||saving.current||drawing)return;
  if(edit&&(edit.accountId!==accountId||edit.noteId!==note.id)){
   setError("هوية التعديل المحلي لا تطابق المذكرة الحالية. يمكن معاينته فقط.");return;
  }
  if(dirty&&!window.confirm("سيتم تجاهل التغييرات غير المحفوظة. متابعة؟"))return;
  setSource(edit);setTitle(edit?.draft.title??note.title);setText("");setStrokes([]);setDraw(false);setPageId("");setPageInk({});setPageHtml({});setStickerEdits({});setAppendText("");setRevision(null);setPassword("");setError("");setMessage("");
 };
 const close=()=>{if(!busy&&!drawing&&(!dirty||window.confirm("إغلاق المحرر دون حفظ التغييرات الحالية؟")))onClose();};
 return <section aria-label="التحرير المحلي المشفر" className="@container min-w-0 space-y-3 rounded-2xl border border-border bg-card p-3 text-sm sm:p-4">
  <div className="flex items-center justify-between gap-2"><h2 className="font-bold">تعديل محلي مستقل</h2><button type="button" className={button} onClick={close} disabled={busy}>العودة للأرشيف</button></div>
  <p className="text-muted-foreground">غيّر العنوان أو أضف صفحات نصية ورسمًا بالقلم. يمكنك متابعة نسخة محفوظة وإنشاء نسخة مشفرة مستقلة دون تغيير الأصل أو رفع البيانات للخادم.</p>
  <p className="rounded-lg bg-warning/10 p-3">احفظ التعديل صراحة قبل قفل الأرشيف أو مغادرة التطبيق؛ التعديلات غير المحفوظة تضيع عند القفل التلقائي.</p>
  <div className="flex flex-wrap items-center justify-between gap-2">
   <p role="status" className="text-xs text-muted-foreground">{dirty?"توجد تغييرات محلية غير محفوظة":"لا توجد تغييرات غير محفوظة"}</p>
   <button type="button" aria-expanded={showManagement} aria-controls="offline-revision-management" className={button} disabled={busy||drawing||!!revision||!!archiveTarget} onClick={()=>setShowManagement(value=>!value)}>{showManagement?"تركيز على التحرير":"عرض إدارة النسخ"}</button>
  </div>
  <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border p-3">
   <label className="block min-w-0 flex-1 basis-52">كلمة مرور التعديل المحلي<input className={field} type="password" autoComplete="off" maxLength={256} disabled={busy} value={password} onChange={e=>setPassword(e.target.value)}/></label>
   <button type="button" className="min-h-12 rounded-xl bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-40" disabled={!parsed||!dirty||!password||busy||drawing||!withinLimit||rows===null||!!appendText.trim()} onClick={()=>void save()}>{busy?"جارٍ المعالجة…":"حفظ تعديل مشفّر محليًا"}</button>
  </div>
  {message&&<p role="status">{message}</p>}{error&&<p role="alert" className="text-destructive">{error}</p>}
  <div data-offline-editor-layout className={"grid min-w-0 items-start gap-4 "+(showManagement?"@min-[860px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]":"grid-cols-1")}>
   <div aria-label="أدوات تحرير الدفتر" className="min-w-0 space-y-3">
  {!parsed?<p role="alert">تعذر قراءة الدفتر؛ لم يتم تغيير الأصل.</p>:<>
   {source&&<div className="space-y-2 rounded-xl border border-border p-3"><p role="status">تحرير نسخة محلية محفوظة: {source.draft.title||"بدون عنوان"}</p><p className="text-xs text-muted-foreground">أساس هذه النسخة: {new Date(source.base.updated_at).toLocaleString("ar-SA")} — أي تغيير لاحق على الخادم سيظهر كتعارض جديد عند المقارنة.</p><button type="button" className={button} disabled={busy||drawing} onClick={()=>switchSource(null)}>البدء من الأصل المؤرشف</button></div>}
   <label className="block">عنوان التعديل المحلي<input className={field} maxLength={2000} disabled={busy} value={title} onChange={e=>setTitle(e.target.value)}/></label>
   <label className="block">نص صفحة إضافية<textarea className={field} rows={6} maxLength={100000} disabled={busy||parsed.pages.length>=36} value={text} onChange={e=>setText(e.target.value)}/></label>
   <div className="space-y-2 rounded-xl border border-border p-3">
    <label className="block">تحرير حبر صفحة موجودة<select className={field} value={pageId} disabled={busy||drawing||draw||!!appendText.trim()} onChange={e=>{setPageId(e.target.value);setAppendText("");}}><option value="">اختر صفحة</option>{parsed.pages.map((page,i)=><option key={page.id} value={page.id}>صفحة {i+1}{(Object.hasOwn(pageInk,page.id)||Object.hasOwn(pageHtml,page.id)||Object.hasOwn(pageStickers,page.id))?" · معدلة":""}</option>)}</select></label>
    {Object.keys(pageInk).length>0&&<p role="status">صفحات الحبر المعدلة: {Object.keys(pageInk).length}</p>}
    {editingPage&&<>
     <p className="text-xs text-muted-foreground">يمكن تعديل النص البسيط أو إلحاق نص بالتنسيق الحالي. يمكن تحرير الملصقات والصور الخارجية محجوبة. سجل التراجع خاص بجلسة الصفحة الحالية.</p>
     {plainText!==null&&plainText.length<=100000?<label className="block">نص الصفحة الحالية<textarea aria-label="نص الصفحة الحالية" className={field} rows={5} maxLength={100000} value={plainText} disabled={busy||drawing} onChange={e=>updatePageHtml(e.target.value===plainPageText(editingPage.html)?editingPage.html:textParagraphs(e.target.value))}/></label>:<p className="text-xs text-muted-foreground">تحتوي الصفحة على تنسيق متقدم أو محتوى طويل؛ لا يمكن استبداله بالنص البسيط.</p>}
     <label className="block">إضافة نص إلى الصفحة الحالية<textarea className={field} rows={3} maxLength={100000} disabled={busy||drawing} value={appendText} onChange={e=>setAppendText(e.target.value)}/></label>
     <div className="flex gap-2"><button type="button" className={button} disabled={busy||drawing||!appendText.trim()||currentHtml.length+textParagraphs(appendText).length>1000000} onClick={()=>{updatePageHtml(currentHtml+textParagraphs(appendText));setAppendText("");}}>إلحاق النص بالصفحة</button><button type="button" className={button} disabled={busy||drawing||!appendText} onClick={()=>setAppendText("")}>إلغاء النص الإضافي</button></div>
     <button type="button" className={button} disabled={busy||drawing||!Object.hasOwn(pageHtml,editingPage.id)||!!appendText.trim()} onClick={()=>{if(window.confirm("استعادة النص الأصلي لهذه الصفحة؟"))updatePageHtml(editingPage.html);}}>استعادة نص الصفحة الأصلي</button>
     <OfflineStickerControls key={"stickers-"+editingPage.id} page={editingPage} stickers={currentStickers} disabled={busy||drawing} onChange={updateStickers}/>
     <button type="button" className={button} disabled={busy||drawing||!Object.hasOwn(pageStickers,editingPage.id)} onClick={()=>{if(window.confirm("استعادة ملصقات الصفحة الأصلية؟"))updateStickers(editingPage.stickers);}}>استعادة ملصقات الصفحة الأصلية</button>
     <div className="flex flex-wrap gap-2" aria-label="سجل تعديل الملصقات"><button type="button" className={button} disabled={busy||drawing||!stickerEntry?.past.length} onClick={()=>stepStickers("undo")}>تراجع عن الملصقات</button><button type="button" className={button} disabled={busy||drawing||!stickerEntry?.future.length} onClick={()=>stepStickers("redo")}>إعادة تعديل الملصقات</button><p className="text-xs text-muted-foreground">سجل مستقل لكل صفحة، يحتفظ بآخر 30 خطوة أثناء جلسة التحرير.</p></div>
     <OfflineInkPad key={editingPage.id} showArtwork onStickerChange={updateStickers} paper={{...editingPage,html:currentHtml,stickers:currentStickers}} strokes={pageInk[editingPage.id]??editingPage.strokes} disabled={busy} onDrawing={setDrawing} onChange={next=>setPageInk(previous=>{
      const updated={...previous};
      if(JSON.stringify(next)===JSON.stringify(editingPage.strokes))delete updated[editingPage.id];else updated[editingPage.id]=next;
      return updated;
     })}/>
     <button type="button" className={button} disabled={busy||drawing||!!appendText.trim()} onClick={()=>{setPageId("");setAppendText("");}}>إنهاء تحرير الصفحة</button>
    </>}
   </div>
   {parsed.pages.length>=36&&<p>بلغ الدفتر 36 صفحة؛ يمكن تغيير العنوان وتحرير حبر الصفحات الحالية دون إضافة صفحات.</p>}
   {parsed.pages.length<36&&drawingPage&&<>
    {!draw&&<button type="button" className={button} disabled={busy||!!editingPage} onClick={()=>setDraw(true)}>إضافة صفحة رسم محلية</button>}
    {draw&&<><OfflineInkPad paper={drawingPage} strokes={strokes} onChange={setStrokes} disabled={busy} onDrawing={setDrawing}/><button type="button" className={button} disabled={busy||drawing} onClick={()=>setDraw(false)}>إنهاء الرسم الإضافي</button></>}
   </>}
   {!withinLimit&&<p role="alert">لا تتسع الصفحات المتبقية لكل الإضافات. قلّل النص أو تراجع عن الرسم قبل الحفظ.</p>}
  </>}
   </div>
   <aside id="offline-revision-management" hidden={!showManagement} className="min-w-0 space-y-3">
  <h3 className="font-semibold">التعديلات المحلية المحفوظة ({rows?.length??"…"})</h3>
  <p className="text-xs text-muted-foreground">كل حفظ ينشئ نسخة مستقلة. افتح نسخة سابقة بكلمة مرورها ثم اختر متابعة تحريرها. تبقى النسخ السابقة والأصل محفوظة. لا توجد مزامنة أو حذف تلقائي.</p>
  <section className="space-y-3 rounded-xl border border-border p-3" aria-label="إدارة النسخ المشفّرة">
   <h4 className="font-semibold">السعة والنقل بين الأجهزة</h4>
   {usage?<div className="space-y-1 text-xs">
    <p>نسخ الحساب على هذا الجهاز: {usage.records} / {OFFLINE_REVISION_LIMITS.records}</p>
    <progress className="w-full" aria-label="عدد النسخ المستخدمة" max={OFFLINE_REVISION_LIMITS.records} value={usage.records}/>
    <p>حجم النص المشفّر: {usage.chars.toLocaleString("ar-SA")} / {OFFLINE_REVISION_LIMITS.encryptedChars.toLocaleString("ar-SA")} حرف</p>
    <progress className="w-full" aria-label="سعة النص المشفر المستخدمة" max={OFFLINE_REVISION_LIMITS.encryptedChars} value={usage.chars}/>
    <p>السعة تخص جميع دفاتر هذا الحساب، ولا تمثل المساحة الفعلية على القرص. لا تُحذف النسخ تلقائيًا.</p>
   </div>:<p className="text-xs text-muted-foreground">لم تُقرأ سعة التخزين بعد.</p>}
   <p className="text-xs">اختر ملفًا مشفّرًا للدفتر نفسه وأدخل كلمة مرور الملف في حقل كلمة مرور التعديل المحلي أعلى المحرر. لا يُرفع الملف إلى الخادم.</p>
   <label className="block">ملف نسخة مشفّرة<input ref={fileInput} aria-label="ملف نسخة مشفّرة" className={field+" min-w-0 max-w-full"} type="file" accept=".mfrevision,application/json" disabled={busy||drawing} onChange={e=>{const file=e.target.files?.[0]??null;if(file&&file.size>OFFLINE_REVISION_LIMITS.fileBytes){setImportFile(null);e.target.value="";setError("يتجاوز الملف الحد المسموح للنسخة المشفّرة.");}else{setImportFile(file);setError("");}}}/></label>
   <button type="button" className={button} disabled={busy||drawing||!importFile||!password} onClick={()=>void restoreRevision()}>استعادة ملف نسخة مشفّرة</button>
  </section>
  {rows?.map((row,i)=><div key={row.editId} className="flex flex-wrap gap-2 rounded-lg border border-border p-2">
   <button type="button" className={button+" flex-1 text-start"} disabled={busy||drawing||!password} onClick={()=>void read(row)}>فتح التعديل المحلي {i+1} · {new Date(row.createdAt).toLocaleString("ar-SA")}</button>
   <button type="button" className={button} aria-label={"تصدير التعديل المحلي "+(i+1)} disabled={busy||drawing||!password} onClick={()=>void exportRevision(row)}>تصدير مشفّر</button>
   <button type="button" className={button} aria-label={"أرشفة التعديل المحلي "+(i+1)} disabled={busy||!archiveAllowed} onClick={()=>{resetArchive();setArchiveTarget(row);setPassword("");setError("");setMessage("");}}>أرشفة خارجية</button>
   <p className="w-full text-xs text-muted-foreground">{row.encryptedChars.toLocaleString("ar-SA")} حرف من النص المشفّر</p>
  </div>)}
  {archiveTarget&&archiveAllowed&&<section aria-label="تأكيد الأرشفة الخارجية" className="space-y-3 rounded-xl border border-border p-3">
   <h4 className="font-semibold">إزالة النسخة المحلية بعد التحقق من ملفها</h4>
   <p className="text-xs">النسخة المحددة: {new Date(archiveTarget.createdAt).toLocaleString("ar-SA")} · {archiveTarget.editId.slice(0,8)}</p>
   <p className="rounded-lg bg-warning/10 p-3">صدّر النسخة أولًا واحفظ الملف في مكان مستقل وآمن. بعد الإزالة لن تتمكن من فتحها هنا إلا باستيراد الملف مجددًا. فقدان الملف أو كلمة مروره يعني فقدان إمكانية استعادتها. التحقق لا يضمن بقاء الملف مستقبلًا.</p>
   <label className="block">ملف الأرشفة الخارجي<input ref={archiveInput} aria-label="ملف الأرشفة الخارجي" className={field+" min-w-0 max-w-full"} type="file" accept=".mfrevision,application/json" disabled={busy} onChange={e=>{const next=e.target.files?.[0]??null;setArchiveConfirmed(false);if(next&&next.size>OFFLINE_REVISION_LIMITS.fileBytes){setArchiveFile(null);e.target.value="";setError("يتجاوز الملف الحد المسموح للنسخة المشفّرة.");}else{setArchiveFile(next);setError("");}}}/></label>
   <p className="text-xs">أدخل كلمة مرور النسخة في حقل كلمة مرور التعديل المحلي أعلاه.</p>
   <label className="flex items-start gap-2"><input type="checkbox" checked={archiveConfirmed} disabled={busy||!archiveFile} onChange={e=>setArchiveConfirmed(e.target.checked)}/>أحتفظ بنسخة خارجية مستقلة وأوافق على إزالة هذه النسخة من الجهاز</label>
   <button type="button" className="min-h-11 rounded-xl border border-destructive px-3 font-medium text-destructive disabled:opacity-40" disabled={busy||!archiveFile||!password||!archiveConfirmed} onClick={()=>void archiveRevision()}>تحقق وأزل النسخة المحلية</button>
   <button type="button" className={button} disabled={busy} onClick={()=>{resetArchive();setPassword("");}}>إلغاء الأرشفة</button>
  </section>}
   </aside>
  </div>
  {revision&&<div className="min-w-0 space-y-2 rounded-xl border border-border p-2"><h3 className="font-semibold">{revision.draft.title||"بدون عنوان"}</h3><OfflineNotebookReader key={revision.editId} content={revision.draft.content}/><OfflineSyncComparison key={"compare-"+revision.editId} edit={revision} disabled={busy||drawing} onSaved={row=>setRows(previous=>[row,...(previous??[]).filter(item=>item.editId!==row.editId)])}/><button type="button" className={button} disabled={busy||drawing} onClick={()=>switchSource(revision)}>متابعة تحرير هذه النسخة</button><button type="button" className={button} disabled={busy||drawing} onClick={()=>setRevision(null)}>إغلاق معاينة التعديل</button></div>}
 </section>;
}
