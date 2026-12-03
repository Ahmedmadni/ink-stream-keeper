import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {Pen,Highlighter,Eraser,MousePointer2,Sticker,Undo2,Redo2} from "lucide-react";
import {appendInkSamples,type CaptureSample} from "@/features/notebook/ink-capture";
import {LiveInkMark,SavedInkLayer} from "@/features/notebook/InkMark";
import {stabilizePen} from "@/features/notebook/pen-stabilizer";
import {defaultInkOpacity,storedInkOpacity} from "@/features/notebook/ink-opacity";
import {defaultPenPreferences,loadPenPreferences,savePenPreferences,clearPenPreferences} from "./pen-preferences";
import {defaultFavoritePens,loadFavoritePens,saveFavoritePens,type FavoritePen} from "./pen-favorites";
import {OfflinePenCalibration} from "./OfflinePenCalibration";
import {pageLayout,paperStyle} from "@/features/notebook/page-layout";
import {PaperGuides} from "@/features/notebook/PaperGuides";
import {PageArtwork} from "@/features/notebook/PageArtwork";
import {hitStroke,InkHistory,moveInk,type Point} from "@/features/notebook/ink";
import {eraseInkSegments,visibleInkBounds} from "@/features/notebook/ink-segments";
import {transformInk} from "@/features/notebook/ink-transform";
import type {InkStroke,NotebookPage,PageSticker} from "@/features/notebook/model";

type Props={paper:NotebookPage;strokes:InkStroke[];onChange:(strokes:InkStroke[])=>void;disabled:boolean;onDrawing:(drawing:boolean)=>void;showArtwork?:boolean;onStickerChange?:(next:PageSticker[])=>void};
type Gesture={pointerId:number;kind:"draw";stroke:InkStroke;strength:number}|{pointerId:number;kind:"erase";last:Point;preview:InkStroke[];radius:number;mode:"segment"|"stroke";failed:boolean}|{pointerId:number;kind:"move";source:InkStroke[];ids:Set<string>;start:Point;preview:InkStroke[];moved:boolean;toggleOff:string|null;radius:number}|{pointerId:number;kind:"sticker";source:PageSticker[];sticker:PageSticker;start:Point;preview:PageSticker[]};
const control="min-h-11 rounded-lg border border-border bg-background px-3 disabled:opacity-40";
const toolControl=control+" inline-flex items-center justify-center gap-2 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary";
const EMPTY_STICKERS:PageSticker[]=[];
const marks=(strokes:InkStroke[])=>({strokes,stickers:EMPTY_STICKERS});
const stamp=(event:PointerEvent)=>Math.max(0,Math.round(event.timeStamp));
function capture(event:PointerEvent,rect:DOMRect):CaptureSample{
 const clamp=(v:number)=>Math.min(1000,Math.max(0,v));
 return {point:[clamp((event.clientX-rect.left)*1000/rect.width),clamp((event.clientY-rect.top)*1000/rect.height)],type:event.type,pointerType:event.pointerType,pressure:event.pressure,time:stamp(event)};
}
/** New-page drawing only. No network or plaintext persistence. One complete
 * gesture is one bounded history entry; cancelled erasures never commit. */
export function OfflineInkPad({paper,strokes,onChange,disabled,onDrawing,showArtwork=false,onStickerChange}:Props){
 const [tool,setTool]=useState<InkStroke["tool"]|"eraser"|"select"|"sticker">("pen");
 const [initial]=useState(()=>{try{return loadPenPreferences(window.localStorage);}catch{return defaultPenPreferences();}});
 const [presets,setPresets]=useState({pen:initial.pen,highlighter:initial.highlighter});
 const [penOnly,setPenOnly]=useState(false);
 const [calibrationOpen,setCalibrationOpen]=useState(false);
 const [strength,setStrength]=useState(initial.strength),[pressureResponse,setPressureResponse]=useState(initial.pressureResponse);
 const presetKey=tool==="highlighter"?"highlighter":"pen";
 const {color,width}=presets[presetKey];
 const opacity=presets[presetKey].opacity??defaultInkOpacity(presetKey);
 const brush=presets.pen.brush;
 const setOpacity=(value:number)=>setPresets(previous=>({...previous,[presetKey]:{...previous[presetKey],opacity:storedInkOpacity(presetKey,value)}}));
 const setBrush=(value:"pencil"|undefined)=>setPresets(previous=>({...previous,pen:{...previous.pen,brush:value}}));
 const setColor=(value:string)=>setPresets(previous=>({...previous,[presetKey]:{...previous[presetKey],color:value}}));
 const setWidth=(value:number)=>setPresets(previous=>({...previous,[presetKey]:{...previous[presetKey],width:value}}));
 const [eraser,setEraser]=useState<"segment"|"stroke">(initial.eraser),[eraserWidth,setEraserWidth]=useState(initial.eraserWidth);
 const [preferenceStatus,setPreferenceStatus]=useState("");
 const [favorites,setFavorites]=useState(()=>{try{return loadFavoritePens(window.localStorage);}catch{return defaultFavoritePens();}});
 const [favoriteSlot,setFavoriteSlot]=useState(0),[favoriteStatus,setFavoriteStatus]=useState("");
 const applyFavorite=(favorite:FavoritePen)=>{
  setTool(favorite.tool);setPresets(previous=>({...previous,[favorite.tool]:{color:favorite.color,width:favorite.width,opacity:favorite.opacity,...(favorite.tool==="pen"?{brush:favorite.brush}:{})}}));
  if(favorite.tool==="pen"){setStrength(favorite.strength);setPressureResponse(favorite.pressureResponse);}
 };
 const updateFavorites=(next:Array<FavoritePen|null>,message:string)=>{
  try{saveFavoritePens(window.localStorage,next);setFavorites(next);setFavoriteStatus(message);}
  catch{setFavoriteStatus("تعذر حفظ حقيبة الأقلام على هذا الجهاز.");}
 };
 const storeFavorite=()=>{
  if(tool!=="pen"&&tool!=="highlighter")return;
  const favorite:FavoritePen=tool==="pen"?{tool,color,width,strength,pressureResponse,brush,opacity:storedInkOpacity(tool,opacity)}:{tool,color,width,opacity:storedInkOpacity(tool,opacity)};
  const next=favorites.map((value,index)=>index===favoriteSlot?favorite:value);
  updateFavorites(next,"حُفظ القلم المفضل في الخانة "+(favoriteSlot+1)+".");
 };
 const removeFavorite=()=>updateFavorites(favorites.map((value,index)=>index===favoriteSlot?null:value),"أُفرغت الخانة المحددة.");

 const savePreferences=()=>{try{savePenPreferences(window.localStorage,{version:1,...presets,strength,pressureResponse,eraser,eraserWidth});setPreferenceStatus("حُفظت إعدادات الأدوات على هذا الجهاز.");}catch{setPreferenceStatus("تعذر حفظ إعدادات الأدوات على هذا الجهاز.");}};
 const resetPreferences=()=>{try{clearPenPreferences(window.localStorage);const value=defaultPenPreferences();setPresets({pen:value.pen,highlighter:value.highlighter});setStrength(value.strength);setPressureResponse(value.pressureResponse);setEraser(value.eraser);setEraserWidth(value.eraserWidth);setPenOnly(false);setPreferenceStatus("استُعيدت الإعدادات الافتراضية للأدوات.");}catch{setPreferenceStatus("تعذر مسح الإعدادات المحفوظة على هذا الجهاز.");}};
 const [live,setLive]=useState<InkStroke|null>(null),[warning,setWarning]=useState("");
 const [preview,setPreview]=useState<InkStroke[]|null>(null),[drawing,setDrawing]=useState(false);
 const [stickerPreview,setStickerPreview]=useState<PageSticker[]|null>(null);
 const [multiple,setMultiple]=useState(false);
 const [selection,setSelection]=useState<Set<string>>(()=>new Set());
 const selectedIds=new Set(strokes.filter(stroke=>selection.has(stroke.id)).map(stroke=>stroke.id));
 const selected=strokes.find(stroke=>selectedIds.has(stroke.id));
 const toggleSelection=(id:string)=>{
  setSelection(previous=>{const next=new Set(previous);if(next.has(id))next.delete(id);else next.add(id);return next;});
 };
 const history=useRef(new InkHistory());
 const [historyVersion,bumpHistory]=useState(0);void historyVersion;
 const gesture=useRef<Gesture|null>(null);
 const svg=useRef<SVGSVGElement>(null);
 const layout=pageLayout(paper);
 const sheet=useRef<HTMLDivElement>(null);
 const [sheetWidth,setSheetWidth]=useState(0);
 useEffect(()=>{
  const element=sheet.current;if(!element)return;
  const measure=()=>setSheetWidth(element.clientWidth);
  measure();const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
  observer?.observe(element);window.addEventListener("resize",measure);
  return()=>{observer?.disconnect();window.removeEventListener("resize",measure);};
 },[]);
 const cancel=()=>{
  const current=gesture.current;gesture.current=null;setLive(null);setPreview(null);setStickerPreview(null);setDrawing(false);onDrawing(false);
  if(current&&svg.current?.hasPointerCapture(current.pointerId))svg.current.releasePointerCapture(current.pointerId);
 };
 useEffect(()=>{
  const hide=()=>{if(document.hidden)cancel();};
  const blur=()=>cancel();
  document.addEventListener("visibilitychange",hide);window.addEventListener("blur",blur);
  return()=>{document.removeEventListener("visibilitychange",hide);window.removeEventListener("blur",blur);};
 },[]);
 useEffect(()=>{if(disabled&&gesture.current)cancel();},[disabled]);
 const commit=(next:InkStroke[])=>{
  if(next===strokes)return;
  history.current.record(paper.id,marks(strokes),marks(next));
  onChange(next);setSelection(previous=>new Set(next.filter(stroke=>previous.has(stroke.id)).map(stroke=>stroke.id)));bumpHistory(v=>v+1);
 };
 const undo=()=>{
  const value=history.current.undo(paper.id);
  if(value){onChange(value.strokes);setSelection(previous=>new Set(value.strokes.filter(stroke=>previous.has(stroke.id)).map(stroke=>stroke.id)));bumpHistory(v=>v+1);}
 };
 const redo=()=>{
  const value=history.current.redo(paper.id);
  if(value){onChange(value.strokes);setSelection(previous=>new Set(value.strokes.filter(stroke=>previous.has(stroke.id)).map(stroke=>stroke.id)));bumpHistory(v=>v+1);}
 };
 const checkedMove=(source:InkStroke[],ids:Set<string>,dx:number,dy:number)=>{
  let left=-Infinity,right=Infinity,top=-Infinity,bottom=Infinity;
  for(const stroke of source){
   if(!ids.has(stroke.id))continue;
   const bounds=visibleInkBounds(stroke,layout.aspect);
   if(!bounds)continue;
   const radius=stroke.width/2;
   left=Math.max(left,radius-bounds.x);
   right=Math.min(right,1000-radius-bounds.x-bounds.width);
   top=Math.max(top,radius/layout.aspect-bounds.y);
   bottom=Math.min(bottom,1000-radius/layout.aspect-bounds.y-bounds.height);
  }
  if(left>right||top>bottom||![left,right,top,bottom,dx,dy].every(Number.isFinite))
   throw Error("تعذر تحريك التحديد داخل حدود الورقة.");
  // Do not move a clipped mark automatically on an axis without user movement.
  const x=dx===0?0:Math.max(left,Math.min(right,dx)),y=dy===0?0:Math.max(top,Math.min(bottom,dy));
  const next=moveInk(source,ids,x,y,layout.aspect);
  for(const stroke of next){
   if(!ids.has(stroke.id)||stroke===source.find(item=>item.id===stroke.id))continue;
   const bounds=visibleInkBounds(stroke,layout.aspect),radius=stroke.width/2;
   if(!bounds||bounds.x-radius < -1e-5||bounds.y-radius/layout.aspect < -1e-5||
      bounds.x+bounds.width+radius>1000.00001||bounds.y+bounds.height+radius/layout.aspect>1000.00001)
      throw Error("قد يخرج الحبر عن حدود الورقة؛ اختر حركة أصغر.");
  }
  return next;
 };
 const editSelection=(action:"move"|"transform",a:number,b:number)=>{
  if(disabled||gesture.current||!selectedIds.size)return;
  try{
   const next=action==="move"?checkedMove(strokes,selectedIds,a,b):transformInk(strokes,selectedIds,{scale:a,rotation:b},layout.aspect);
   commit(next);setWarning("");
  }catch(error){setWarning(error instanceof Error?error.message:"تعذر تعديل التحديد.");}
 };
 const erase=(current:Extract<Gesture,{kind:"erase"}>,point:Point)=>{
  if(current.failed||!point.every(Number.isFinite))return;
  try{
   if(current.mode==="segment"){
    current.preview=eraseInkSegments(current.preview,current.last,point,current.radius,layout.aspect);
   }else{
    const remaining=current.preview.filter(stroke=>!hitStroke(stroke,current.last,point,current.radius,layout.aspect));
    if(remaining.length!==current.preview.length)current.preview=remaining;
   }
   current.last=point;setPreview(current.preview);
  }catch(error){
   current.failed=true;setPreview(null);
   setWarning(error instanceof Error?error.message:"تعذر مسح المسار؛ لم يتغير الرسم.");
  }
 };
 const start=(e:ReactPointerEvent<SVGSVGElement>)=>{
  if(disabled||gesture.current||!e.isPrimary||e.button!==0||(penOnly&&e.pointerType!=="pen")||((tool==="pen"||tool==="highlighter")&&strokes.length>=350))return;
  const rect=e.currentTarget.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const sample=capture(e.nativeEvent,rect);
  if(!sample.point.every(Number.isFinite)||!Number.isSafeInteger(sample.time))return;
  e.preventDefault();
  if(tool==="sticker"){
   if(!onStickerChange)return;
   const [x,y]=sample.point;
   const hit=[...paper.stickers].reverse().find(sticker=>{
    const dx=x/1000-sticker.x,dy=(y/1000-sticker.y)*layout.aspect;
    const angle=(sticker.rotation??0)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    return Math.abs(dx*c+dy*s)<=sticker.scale/2&&Math.abs(-dx*s+dy*c)<=sticker.scale/2;
   });
   if(!hit)return;
   try{e.currentTarget.setPointerCapture(e.pointerId);}catch{return;}
   gesture.current={pointerId:e.pointerId,kind:"sticker",source:paper.stickers,sticker:hit,start:sample.point,preview:paper.stickers};
   setDrawing(true);onDrawing(true);return;
  }
  if(tool==="select"){
   const radius=Math.min(70,Math.max(3,1000*10/rect.width));
   const hit=[...strokes].reverse().find(stroke=>hitStroke(stroke,sample.point,sample.point,radius,layout.aspect));
   setWarning("");
   if(!hit){if(!multiple)setSelection(new Set());return;}
   const already=selectedIds.has(hit.id);
   const ids=multiple?new Set([...selectedIds,hit.id]):new Set([hit.id]);
   setSelection(ids);
   try{e.currentTarget.setPointerCapture(e.pointerId);}catch{return;}
   gesture.current={pointerId:e.pointerId,kind:"move",source:strokes,ids,start:sample.point,preview:strokes,moved:false,toggleOff:multiple&&already?hit.id:null,radius:Math.max(2,1000*3/rect.width)};
   setDrawing(true);onDrawing(true);return;
  }
  try{e.currentTarget.setPointerCapture(e.pointerId);}catch{return;}
  setDrawing(true);onDrawing(true);setWarning("");
  if(tool==="eraser"){
   const current:Extract<Gesture,{kind:"erase"}>={pointerId:e.pointerId,kind:"erase",last:sample.point,preview:strokes,radius:eraserWidth/2,mode:eraser,failed:false};
   gesture.current=current;erase(current,sample.point);return;
  }
  const pressure=tool==="pen"&&e.pointerType==="pen"&&Number.isFinite(e.pressure)&&e.pressure>=0&&e.pressure<=1;
  const strokeOpacity=storedInkOpacity(tool,opacity);
  const stroke:InkStroke={id:crypto.randomUUID(),tool,color,width:tool==="highlighter"?Math.max(4,width):width,points:[sample.point],times:[sample.time],...(strokeOpacity!==undefined?{opacity:strokeOpacity}:{}),...(tool==="pen"&&brush?{brush}:{}),...(pressure?{pressures:[sample.pressure],pressureResponse}:{})};
  gesture.current={pointerId:e.pointerId,kind:"draw",stroke,strength:tool==="pen"?strength:0};setLive(stroke);
 };
 const append=(e:ReactPointerEvent<SVGSVGElement>)=>{
  const current=gesture.current;if(!current||current.pointerId!==e.pointerId)return;
  const rect=e.currentTarget.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const native=e.nativeEvent,events=[...(native.getCoalescedEvents?.()??[]),native];
  if(current.kind==="erase"){
   for(const event of events)erase(current,capture(event,rect).point);
   return;
  }
  if(current.kind==="sticker"){
   const point=capture(native,rect).point;
   if(!point.every(Number.isFinite))return;
   const dx=(point[0]-current.start[0])/1000,dy=(point[1]-current.start[1])/1000;
   if(dx===0&&dy===0){current.preview=current.source;setStickerPreview(null);return;}
   const sticker=current.sticker,angle=(sticker.rotation??0)*Math.PI/180;
   const half=sticker.scale*(Math.abs(Math.cos(angle))+Math.abs(Math.sin(angle)))/2;
   const x=Math.max(half,Math.min(1-half,sticker.x+dx));
   const y=Math.max(half/layout.aspect,Math.min(1-half/layout.aspect,sticker.y+dy));
   current.preview=x===sticker.x&&y===sticker.y?current.source:current.source.map(item=>item.id===sticker.id?{...item,x,y}:item);
   setStickerPreview(current.preview);return;
  }
  if(current.kind==="move"){
   const point=capture(native,rect).point;
   const dx=point[0]-current.start[0],dy=point[1]-current.start[1];
   if(!current.moved&&Math.hypot(dx,dy*layout.aspect)<current.radius)return;
   current.moved=true;
   try{
    current.preview=checkedMove(current.source,current.ids,dx,dy);
    setPreview(current.preview);setWarning("");
   }catch(error){
    current.preview=current.source;setPreview(null);
    setWarning(error instanceof Error?error.message:"تعذر تحريك التحديد.");
   }
   return;
  }
  const next=appendInkSamples(current.stroke,events.map(event=>capture(event,rect)),layout.aspect);
  current.stroke=next.stroke;setLive(next.stroke);
  if(next.full)setWarning("بلغ المسار الحد الآمن للعينات؛ ارفع القلم وابدأ مسارًا جديدًا.");
 };
 const finish=(e:ReactPointerEvent<SVGSVGElement>)=>{
  if(gesture.current?.pointerId!==e.pointerId)return;
  append(e);const current=gesture.current!;cancel();
  if(current.kind==="draw")commit([...strokes,stabilizePen(current.stroke,current.strength,layout.aspect)]);
  else if(current.kind==="sticker"){
   if(current.source===paper.stickers&&current.preview!==current.source)onStickerChange?.(current.preview);
  }
  else if(current.kind==="move"){
   if(current.source!==strokes)return;
   if(current.moved)commit(current.preview);
   else if(current.toggleOff)toggleSelection(current.toggleOff);
  }else if(!current.failed)commit(current.preview);
 };
 const blocked=disabled||drawing;
 return <section aria-label="رسم الصفحة المحلية" className="min-w-0 space-y-2">
  <div className="space-y-2 rounded-xl border border-border p-2">
   <div className="flex flex-wrap items-center justify-between gap-2">
    <div role="group" aria-label="أدوات الرسم المحلي" className="flex flex-wrap gap-1">
   <button type="button" className={toolControl} aria-pressed={tool==="pen"} aria-label="قلم محلي" title="قلم محلي" disabled={blocked} onClick={()=>setTool("pen")}><Pen className="size-5" aria-hidden="true"/><span className="hidden sm:inline">قلم</span></button>
   <button type="button" className={toolControl} aria-pressed={tool==="highlighter"} aria-label="تمييز محلي" title="تمييز محلي" disabled={blocked} onClick={()=>setTool("highlighter")}><Highlighter className="size-5" aria-hidden="true"/><span className="hidden sm:inline">تمييز</span></button>
   <button type="button" className={toolControl} aria-pressed={tool==="eraser"} aria-label="ممحاة محلية" title="ممحاة محلية" disabled={blocked} onClick={()=>setTool("eraser")}><Eraser className="size-5" aria-hidden="true"/><span className="hidden sm:inline">ممحاة</span></button>
   <button type="button" className={toolControl} aria-pressed={tool==="select"} aria-label="تحديد محلي" title="تحديد محلي" disabled={blocked} onClick={()=>{setTool("select");setWarning("");}}><MousePointer2 className="size-5" aria-hidden="true"/><span className="hidden sm:inline">تحديد</span></button>
   {onStickerChange&&<button type="button" className={toolControl} aria-pressed={tool==="sticker"} aria-label="سحب الملصقات محليًا" title="سحب الملصقات محليًا" disabled={blocked} onClick={()=>{setTool("sticker");setWarning("");}}><Sticker className="size-5" aria-hidden="true"/><span className="hidden sm:inline">ملصقات</span></button>}
    </div>
    <div role="group" aria-label="سجل الرسم المحلي" className="flex gap-1">
     <button type="button" className={toolControl} aria-label="تراجع محلي" title="تراجع محلي" disabled={blocked||tool==="sticker"||!history.current.canUndo(paper.id)} onClick={undo}><Undo2 className="size-5" aria-hidden="true"/></button>
     <button type="button" className={toolControl} aria-label="إعادة محلية" title="إعادة محلية" disabled={blocked||tool==="sticker"||!history.current.canRedo(paper.id)} onClick={redo}><Redo2 className="size-5" aria-hidden="true"/></button>
    </div>
   </div>
   <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={penOnly} disabled={blocked} onChange={e=>setPenOnly(e.target.checked)}/>استخدام القلم الإلكتروني فقط</label>
   {penOnly&&<p className="text-xs text-muted-foreground">تُرفض اللمسات والفأرة على سطح الرسم؛ ألغِ الخيار للعودة للرسم بالإصبع أو الفأرة.</p>}
   <div className="flex flex-wrap items-center gap-2"><button type="button" className={control} disabled={blocked} onClick={savePreferences}>حفظ إعدادات الأدوات محليًا</button><button type="button" className={control} disabled={blocked} onClick={resetPreferences}>استعادة إعدادات الأدوات الافتراضية</button>{preferenceStatus&&<p role="status" className="w-full text-xs">{preferenceStatus}</p>}<p className="w-full text-xs text-muted-foreground">تُحفظ إعدادات اللون والسُمك والعتامة ونوع القلم والتثبيت والضغط والممحاة فقط على الجهاز. لا تُحفظ الكتابة أو بيانات الحساب ضمن الإعدادات، ولا يُفعّل وضع القلم فقط تلقائيًا.</p></div>
   <section aria-label="حقيبة الأقلام المفضلة" className="space-y-2 border-t border-border pt-2">
    <h4 className="text-xs font-semibold">الأقلام المفضلة</h4>
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
     {favorites.map((favorite,index)=><button key={index} type="button" className={toolControl+" min-w-0"} disabled={blocked||!favorite} aria-label={"استخدام القلم المفضل "+(index+1)} title={favorite?favorite.tool==="pen"?(favorite.brush==="pencil"?"قلم رصاص":"قلم"):"تمييز":"خانة فارغة"} onClick={()=>{if(favorite)applyFavorite(favorite);}}>
      {favorite?<><span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-border" style={{backgroundColor:favorite.color}}/><span className="text-xs">{index+1} · {favorite.width}</span></>:<span className="text-xs">{index+1} · فارغ</span>}
     </button>)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
     <label className="text-xs">خانة القلم المفضل<select aria-label="خانة القلم المفضل" className={control} value={favoriteSlot} disabled={blocked} onChange={e=>setFavoriteSlot(Number(e.target.value))}>{favorites.map((_,index)=><option key={index} value={index}>{index+1}</option>)}</select></label>
     <button type="button" className={control} disabled={blocked||(tool!=="pen"&&tool!=="highlighter")} onClick={storeFavorite}>حفظ الأداة في الخانة</button>
     <button type="button" className={control} disabled={blocked||!favorites[favoriteSlot]} onClick={removeFavorite}>إفراغ الخانة</button>
    </div>
    {favoriteStatus&&<p role="status" className="text-xs">{favoriteStatus}</p>}
    <p className="text-xs text-muted-foreground">إعدادات الخانات محفوظة على الجهاز فقط. اختيار قلم مفضل يغير الأدوات الجديدة دون تعديل الرسم السابق.</p>
   </section>
   <div aria-label="إعدادات الأداة الحالية" className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
   {tool==="sticker"?<p className="w-full text-xs text-muted-foreground">اسحب الملصق مباشرة داخل الورقة. لا يتغير الحبر، وتلغى الحركة عند انقطاع اللمس.</p>:tool==="select"?<>
    <label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={multiple} disabled={blocked} onChange={e=>{setMultiple(e.target.checked);if(!e.target.checked)setSelection(selected?new Set([selected.id]):new Set());}}/>تحديد متعدد</label>
    {multiple?<div className="w-full space-y-2">
      <div className="flex flex-wrap items-center gap-2"><button type="button" className={control} disabled={blocked||!strokes.length} onClick={()=>setSelection(new Set(strokes.map(stroke=>stroke.id)))}>تحديد الكل محليًا</button><button type="button" className={control} disabled={blocked||!selectedIds.size} onClick={()=>setSelection(new Set())}>إلغاء التحديد المحلي</button><span role="status">المحدد: {selectedIds.size}</span></div>
      <div className="flex max-h-32 flex-wrap gap-2 overflow-auto" aria-label="المسارات المحلية المحددة">{strokes.map((stroke,i)=><label key={stroke.id} className="flex min-h-11 items-center gap-1 rounded-lg border border-border px-2"><input type="checkbox" checked={selectedIds.has(stroke.id)} disabled={blocked} onChange={()=>toggleSelection(stroke.id)}/>مسار {i+1}</label>)}</div>
    </div>:<label>المسار المحدد<select className={control} aria-label="اختيار المسار المحلي" value={selected?.id??""} disabled={blocked} onChange={e=>{setSelection(e.target.value?new Set([e.target.value]):new Set());setWarning("");}}><option value="">لا يوجد تحديد</option>{strokes.map((stroke,i)=><option key={stroke.id} value={stroke.id}>مسار {i+1}</option>)}</select></label>}
    <div className="flex flex-wrap gap-1" aria-label="تحويل المسار المحلي">
     {([{label:"تحريك لليمين",x:20,y:0},{label:"تحريك لليسار",x:-20,y:0},{label:"تحريك لأعلى",x:0,y:-20/layout.aspect},{label:"تحريك لأسفل",x:0,y:20/layout.aspect}]).map(item=><button key={item.label} type="button" className={control} disabled={blocked||!selected} onClick={()=>editSelection("move",item.x,item.y)}>{item.label}</button>)}
     {([{label:"تكبير المسار",scale:1.25,rotation:0},{label:"تصغير المسار",scale:.8,rotation:0},{label:"تدوير يمينًا",scale:1,rotation:15},{label:"تدوير يسارًا",scale:1,rotation:-15}]).map(item=><button key={item.label} type="button" className={control} disabled={blocked||!selected} onClick={()=>editSelection("transform",item.scale,item.rotation)}>{item.label}</button>)}
    </div>
    <p className="w-full text-xs text-muted-foreground">اضغط على الحبر أو اختر رقم المسار، ثم اسحب لتحريك التحديد كله. في التحديد المتعدد، اضغط مرة أخرى دون سحب لإلغاء تحديد المسار. تبقى عينات القلم الأصلية والسُمك محفوظة.</p>
   </>:tool==="eraser"?<>
    <label>نوع الممحاة<select aria-label="نوع الممحاة المحلية" className={control} value={eraser} disabled={blocked} onChange={e=>setEraser(e.target.value as "segment"|"stroke")}><option value="segment">مسح جزء</option><option value="stroke">مسح المسار كاملًا</option></select></label>
    <label>حجم الممحاة {eraserWidth}<input className="block" aria-label="حجم الممحاة المحلية" type="range" min={6} max={60} value={eraserWidth} disabled={blocked} onChange={e=>setEraserWidth(Number(e.target.value))}/></label>
   </>:<>
    <label>اللون <input aria-label="لون القلم المحلي" type="color" value={color} disabled={blocked} onChange={e=>setColor(e.target.value)}/></label>
    <label>السُمك {width}<input className="block" aria-label="سمك القلم المحلي" type="range" min={tool==="pen"?1:4} max={tool==="pen"?10:40} value={width} disabled={blocked} onChange={e=>setWidth(Number(e.target.value))}/></label>
    <label className="min-w-0">عتامة الحبر {Math.round(opacity*100)}%<input className="block max-w-full" aria-label="عتامة الحبر المحلي" type="range" min={10} max={100} step={1} value={Math.round(opacity*100)} disabled={blocked} onChange={e=>setOpacity(Number(e.target.value)/100)}/></label>
    {tool==="pen"&&<><label>نوع القلم<select aria-label="نوع القلم المحلي" className={control} value={brush??"solid"} disabled={blocked} onChange={e=>setBrush(e.target.value==="pencil"?"pencil":undefined)}><option value="solid">قلم حبر</option><option value="pencil">قلم رصاص</option></select></label><label className="min-w-0">تثبيت الخط {Math.round(strength*100)}%<input className="block max-w-full" aria-label="تثبيت القلم المحلي" type="range" min={0} max={1} step={.1} value={strength} disabled={blocked} onChange={e=>setStrength(Number(e.target.value))}/></label><label className="min-w-0">استجابة الضغط {pressureResponse.toFixed(1)}<input className="block max-w-full" aria-label="استجابة ضغط القلم المحلي" type="range" min={.5} max={1.5} step={.1} value={pressureResponse} disabled={blocked} onChange={e=>setPressureResponse(Number(e.target.value))}/></label><p className="w-full text-xs text-muted-foreground">تؤثر الإعدادات على المسارات الجديدة فقط. يُحفظ مسار القلم الخام وعينات الضغط، ولا يُعاد تشكيل الحروف تلقائيًا.</p></>}
   </>}
   </div>
   {tool==="pen"&&<><button type="button" className={control} aria-expanded={calibrationOpen} disabled={blocked} onClick={()=>setCalibrationOpen(value=>!value)}>{calibrationOpen?"إغلاق اختبار ضغط القلم":"اختبار ومعاينة ضغط القلم"}</button>
    {calibrationOpen&&<OfflinePenCalibration response={pressureResponse} width={width} disabled={blocked} onResponse={setPressureResponse}/>}</>}
  </div>
  <div ref={sheet} className="relative mx-auto w-full max-w-2xl overflow-hidden rounded-xl border border-border" style={{...paperStyle(paper),aspectRatio:layout.width+"/"+layout.height}}>
   {showArtwork?<div className="pointer-events-none absolute inset-0 select-none overflow-hidden" aria-label="محتوى الصفحة المحفوظ للمعاينة" inert>
     {sheetWidth>0&&<div className="absolute left-0 top-0 origin-top-left" style={{transform:"scale("+sheetWidth/layout.width+")"}}><PageArtwork page={{...paper,strokes:[],stickers:stickerPreview??paper.stickers}} remoteImages={false} allowLinks={false}/></div>}
   </div>:<div className="pointer-events-none absolute inset-0"><PaperGuides page={paper} preview/></div>}
   <svg ref={svg} role="img" aria-label="مساحة الرسم المحلي" viewBox={"0 0 1000 "+1000*layout.aspect} preserveAspectRatio="none" className="absolute inset-0 size-full touch-none select-none"
    onPointerDown={start} onPointerMove={append} onPointerUp={finish} onPointerCancel={e=>{if(gesture.current?.pointerId===e.pointerId)cancel();}} onLostPointerCapture={e=>{if(gesture.current?.pointerId===e.pointerId)cancel();}}>
    <SavedInkLayer strokes={preview??strokes} aspect={layout.aspect} selected={tool==="select"?selectedIds:undefined}/>{live&&<LiveInkMark stroke={live} aspect={layout.aspect} strength={tool==="pen"?strength:0}/>}
   </svg>
  </div>
  <p className="text-xs text-muted-foreground">المسارات المكتملة: {strokes.length} / 350 · {penOnly?"القلم الإلكتروني فقط":"القلم أو الإصبع أو الفأرة"}. لا يُحفظ الرسم حتى تأكيد الحفظ المشفّر. قد تُزال خطوات التراجع القديمة عند بلوغ حد الذاكرة.</p>
  {warning&&<p role="status">{warning}</p>}
  {strokes.length>=350&&<p role="status">بلغت صفحة الرسم الحد الأقصى للمسارات.</p>}
 </section>;
}
