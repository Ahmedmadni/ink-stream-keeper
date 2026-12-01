import {useEffect,useMemo,useRef,useState} from "react";
import {useBlocker} from "@tanstack/react-router";
import {createPage,parseNotebook,serializeNotebook,type InkStroke} from "@/features/notebook/model";
import {OfflineInkPad} from "./OfflineInkPad";
import {openOfflineArchive} from "./storage";
import {saveOfflineNotebookEdit,listOfflineNotebookEdits,openOfflineNotebookEdit,type OfflineEditMetadata} from "./notebook-edit-storage";
import type {OfflineNotebookEdit} from "./notebook-edit-crypto";
import type {OfflineNote} from "./crypto";
import {OfflineNotebookReader} from "./OfflineNotebookReader";

const escape=(text:string)=>text.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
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
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 const [rows,setRows]=useState<OfflineEditMetadata[]|null>(null);
 const [revision,setRevision]=useState<OfflineNotebookEdit|null>(null);
 const active=useRef(true),saving=useRef(false);
 const dirty=title!==sourceTitle||text.trim().length>0||strokes.length>0||Object.keys(pageInk).length>0;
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
 const save=async()=>{
  if(!parsed||!dirty||saving.current||drawing||!withinLimit||!password||rows===null)return;
  saving.current=true;setBusy(true);setError("");setMessage("");setRevision(null);
  try{
   const archive=await openOfflineArchive(accountId,password);
   const original=archive.notes.find(n=>n.id===note.id);
   if(!original||original.user_id!==accountId||original.updated_at!==note.updated_at||original.content!==note.content||original.title!==note.title)
    throw Error("تغيرت النسخة الأصلية المحلية. افتح الأرشيف مجددًا قبل إنشاء تعديل جديد.");
   if(!active.current||document.hidden)return;
   if(source&&(source.accountId!==accountId||source.noteId!==note.id||source.base.title!==original.title||source.base.content!==original.content||source.base.updated_at!==original.updated_at))
    throw Error("تغير أصل التعديل السابق؛ لا يمكن متابعة تحريره بأمان.");
   let content=sourceContent;
   if(extraPages||Object.keys(pageInk).length){
    if(!withinLimit)throw Error("بلغ الدفتر الحد الأقصى للصفحات.");
    const last=parsed.pages[parsed.pages.length-1];
    const make=()=>createPage({paper:last.paper,size:last.size,orientation:last.orientation,tint:last.tint,texture:last.texture,lineSpacing:last.lineSpacing,fontSize:last.fontSize});
    const pages=parsed.pages.map(page=>Object.hasOwn(pageInk,page.id)?{...page,strokes:pageInk[page.id]}:page);
    if(text.trim()){
     const page=make();
     page.html=text.trim().split(/\r?\n/).map(line=>"<p>"+(escape(line)||"<br>")+"</p>").join("");
     pages.push(page);
    }
    if(strokes.length)pages.push({...make(),strokes});
    content=serializeNotebook({...parsed,pages});
   }
   const edit:OfflineNotebookEdit={version:1,accountId,noteId:note.id,editId:crypto.randomUUID(),base:{title:note.title,content:note.content,updated_at:note.updated_at},draft:{title,content}};
   const saved=await saveOfflineNotebookEdit(edit,password);
   if(!active.current||document.hidden)return;
   setRows(previous=>[saved,...(previous??[])]);
   setSource(null);setTitle(note.title);setText("");setStrokes([]);setDraw(false);setPageId("");setPageInk({});dirtyRef.current=false;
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
  if(edit&&(edit.accountId!==accountId||edit.noteId!==note.id||edit.base.title!==note.title||edit.base.content!==note.content||edit.base.updated_at!==note.updated_at)){
   setError("لا يطابق أصل التعديل النسخة المؤرشفة الحالية. يمكن معاينته فقط.");return;
  }
  if(dirty&&!window.confirm("سيتم تجاهل التغييرات غير المحفوظة. متابعة؟"))return;
  setSource(edit);setTitle(edit?.draft.title??note.title);setText("");setStrokes([]);setDraw(false);setPageId("");setPageInk({});setRevision(null);setPassword("");setError("");setMessage("");
 };
 const close=()=>{if(!busy&&!drawing&&(!dirty||window.confirm("إغلاق المحرر دون حفظ التغييرات الحالية؟")))onClose();};
 return <section aria-label="التحرير المحلي المشفر" className="space-y-3 rounded-2xl border border-border bg-card p-4 text-sm">
  <div className="flex items-center justify-between gap-2"><h2 className="font-bold">تعديل محلي مستقل</h2><button type="button" className={button} onClick={close} disabled={busy}>العودة للأرشيف</button></div>
  <p className="text-muted-foreground">غيّر العنوان أو أضف صفحات نصية ورسمًا بالقلم. يمكنك متابعة نسخة محفوظة وإنشاء نسخة مشفرة مستقلة دون تغيير الأصل أو رفع البيانات للخادم.</p>
  <p className="rounded-lg bg-warning/10 p-3">احفظ التعديل صراحة قبل قفل الأرشيف أو مغادرة التطبيق؛ التعديلات غير المحفوظة تضيع عند القفل التلقائي.</p>
  {!parsed?<p role="alert">تعذر قراءة الدفتر؛ لم يتم تغيير الأصل.</p>:<>
   {source&&<div className="space-y-2 rounded-xl border border-border p-3"><p role="status">تحرير نسخة محلية محفوظة: {source.draft.title||"بدون عنوان"}</p><button type="button" className={button} disabled={busy||drawing} onClick={()=>switchSource(null)}>البدء من الأصل المؤرشف</button></div>}
   <label className="block">عنوان التعديل المحلي<input className={field} maxLength={2000} disabled={busy} value={title} onChange={e=>setTitle(e.target.value)}/></label>
   <label className="block">نص صفحة إضافية<textarea className={field} rows={6} maxLength={100000} disabled={busy||parsed.pages.length>=36} value={text} onChange={e=>setText(e.target.value)}/></label>
   <div className="space-y-2 rounded-xl border border-border p-3">
    <label className="block">تحرير حبر صفحة موجودة<select className={field} value={pageId} disabled={busy||drawing||draw} onChange={e=>setPageId(e.target.value)}><option value="">اختر صفحة</option>{parsed.pages.map((page,i)=><option key={page.id} value={page.id}>صفحة {i+1}{Object.hasOwn(pageInk,page.id)?" · معدلة":""}</option>)}</select></label>
    {Object.keys(pageInk).length>0&&<p role="status">صفحات الحبر المعدلة: {Object.keys(pageInk).length}</p>}
    {editingPage&&<>
     <p className="text-xs text-muted-foreground">تحرير طبقة الحبر فقط؛ النصوص والملصقات غير معروضة في مساحة الرسم وتبقى محفوظة دون تغيير. سجل التراجع خاص بجلسة الصفحة الحالية.</p>
     <OfflineInkPad key={editingPage.id} paper={editingPage} strokes={pageInk[editingPage.id]??editingPage.strokes} disabled={busy} onDrawing={setDrawing} onChange={next=>setPageInk(previous=>{
      const updated={...previous};
      if(JSON.stringify(next)===JSON.stringify(editingPage.strokes))delete updated[editingPage.id];else updated[editingPage.id]=next;
      return updated;
     })}/>
     <button type="button" className={button} disabled={busy||drawing} onClick={()=>setPageId("")}>إنهاء تحرير الصفحة</button>
    </>}
   </div>
   {parsed.pages.length>=36&&<p>بلغ الدفتر 36 صفحة؛ يمكن تغيير العنوان وتحرير حبر الصفحات الحالية دون إضافة صفحات.</p>}
   {parsed.pages.length<36&&drawingPage&&<>
    {!draw&&<button type="button" className={button} disabled={busy||!!editingPage} onClick={()=>setDraw(true)}>إضافة صفحة رسم محلية</button>}
    {draw&&<><OfflineInkPad paper={drawingPage} strokes={strokes} onChange={setStrokes} disabled={busy} onDrawing={setDrawing}/><button type="button" className={button} disabled={busy||drawing} onClick={()=>setDraw(false)}>إنهاء الرسم الإضافي</button></>}
   </>}
   {!withinLimit&&<p role="alert">لا تتسع الصفحات المتبقية لكل الإضافات. قلّل النص أو تراجع عن الرسم قبل الحفظ.</p>}
   <label className="block">كلمة مرور التعديل المحلي<input className={field} type="password" autoComplete="off" maxLength={256} disabled={busy} value={password} onChange={e=>setPassword(e.target.value)}/></label>
   <button type="button" className="min-h-12 w-full rounded-xl bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-40" disabled={!dirty||!password||busy||drawing||!withinLimit||rows===null} onClick={()=>void save()}>{busy?"جارٍ المعالجة…":"حفظ تعديل مشفّر محليًا"}</button>
  </>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert" className="text-destructive">{error}</p>}
  <h3 className="font-semibold">التعديلات المحلية المحفوظة ({rows?.length??"…"})</h3>
  <p className="text-xs text-muted-foreground">كل حفظ ينشئ نسخة مستقلة. افتح نسخة سابقة بكلمة مرورها ثم اختر متابعة تحريرها. تبقى النسخ السابقة والأصل محفوظة. لا توجد مزامنة أو حذف تلقائي.</p>
  {rows?.map((row,i)=><button key={row.editId} type="button" className={button+" w-full text-start"} disabled={busy||drawing||!password} onClick={()=>void read(row)}>فتح التعديل المحلي {i+1} · {new Date(row.createdAt).toLocaleString("ar-SA")}</button>)}
  {revision&&<div className="space-y-2 rounded-xl border border-border p-2"><h3 className="font-semibold">{revision.draft.title||"بدون عنوان"}</h3><OfflineNotebookReader key={revision.editId} content={revision.draft.content}/><button type="button" className={button} disabled={busy||drawing} onClick={()=>switchSource(revision)}>متابعة تحرير هذه النسخة</button><button type="button" className={button} disabled={busy||drawing} onClick={()=>setRevision(null)}>إغلاق معاينة التعديل</button></div>}
 </section>;
}
