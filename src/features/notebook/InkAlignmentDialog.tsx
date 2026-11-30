import {useMemo,useState,type PointerEvent} from "react";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {InkLayer} from "./InkMark";
import {previewInkAlignment,type Alignment,type AlignmentPreview,type HorizontalAlignment,type VerticalAlignment} from "./ink-alignment";
import type {InkStroke} from "./model";
import {visibleInkBounds} from "./ink-segments";
import {previewInkDistribution,inkGroupBounds,type SpacingAxis} from "./ink-distribution";
import {pickInkStroke,assignInkGroup} from "./ink-group-picker";
export type AlignmentSession={pageId:string;source:InkStroke[];ids:Set<string>;aspect:number;remainingBytes:number};
export function InkAlignmentDialog({session,onApply,onCancel}:{session:AlignmentSession;onApply:(preview:AlignmentPreview)=>boolean;onCancel:()=>void}){
 const [options,setOptions]=useState<Alignment>({horizontal:"keep",vertical:"keep"}),[before,setBefore]=useState(false),[error,setError]=useState("");
 const [mode,setMode]=useState<"align"|"distribute">("align"),[axis,setAxis]=useState<SpacingAxis>("horizontal");
 const [assigned,setAssigned]=useState<Record<string,number>>(()=>Object.fromEntries([...session.ids].map(id=>[id,1])));
 const [focused,setFocused]=useState<string|null>(null);
 const [targetGroup,setTargetGroup]=useState(1),[marked,setMarked]=useState<Set<string>>(new Set());
 const selected=session.source.filter(s=>session.ids.has(s.id));
 const groups=useMemo(()=>{const map=new Map<number,string[]>();for(const id of session.ids){const g=assigned[id]??1;map.set(g,[...(map.get(g)??[]),id]);}return [...map.values()];},[session,assigned]);
 const preview=useMemo(()=>mode==="align"?previewInkAlignment(session.source,session.ids,options,session.aspect,session.remainingBytes):
 previewInkDistribution(session.source,groups,axis,session.aspect,session.remainingBytes),[session,options,mode,groups,axis]);
 const visible=before?session.source:preview.strokes;
 const grouping=mode==="distribute"&&before;
 const toggleMarked=(id:string)=>{setFocused(id);setMarked(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);return next;});};
 const pick=(e:PointerEvent<SVGSVGElement>)=>{if(!grouping||!e.isPrimary||e.button!==0)return;const matrix=e.currentTarget.getScreenCTM();if(!matrix)return;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());const tolerance=Math.min(70,18/Math.max(.001,Math.hypot(matrix.a,matrix.b)));const id=pickInkStroke(session.source,session.ids,[p.x,p.y],session.aspect,tolerance);if(id)toggleMarked(id);};
 const groupFrames=mode==="distribute"?groups.map(ids=>{const strokes=visible.filter(s=>ids.includes(s.id));try{return {group:assigned[ids[0]],bounds:inkGroupBounds(strokes,session.aspect)};}catch{return null;}}).filter((v):v is NonNullable<typeof v>=>v!==null):[];
 const button="min-h-11 rounded-lg border border-border bg-secondary px-2 text-sm disabled:opacity-40";
 return <Dialog open onOpenChange={open=>{if(!open)onCancel();}}><DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl" aria-label="محاذاة مجموعة الحبر">
 <DialogTitle>محاذاة مجموعة الحبر</DialogTitle>
 <DialogDescription>محاذاة الحبر كوحدة واحدة أو توزيع مجموعات محددة يدويًا. لا تتغير هندسة الحروف أو المسافات الداخلية للمجموعة.</DialogDescription>
 <div className="grid grid-cols-2 gap-2" role="group" aria-label="نوع ترتيب الحبر"><button type="button" className={button} aria-pressed={mode==="align"} onClick={()=>{setMode("align");setError("");}}>محاذاة المجموعة</button><button type="button" className={button} aria-pressed={mode==="distribute"} onClick={()=>{setMode("distribute");setBefore(true);setError("");}}>توزيع المجموعات</button></div>
 {mode==="align"&&<p className="text-xs text-muted-foreground">المحاذاة إلى منتصف الورقة أو هامش 5%.</p>}
 {mode==="align"&&<div className="grid grid-cols-2 gap-3">
 <label className="text-sm">أفقيًا<select aria-label="المحاذاة الأفقية للحبر" value={options.horizontal} onChange={e=>{setOptions(v=>({...v,horizontal:e.target.value as HorizontalAlignment}));setError("");}} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-2"><option value="keep">دون تغيير</option><option value="left">يسار</option><option value="center">وسط</option><option value="right">يمين</option></select></label>
 <label className="text-sm">رأسيًا<select aria-label="المحاذاة الرأسية للحبر" value={options.vertical} onChange={e=>{setOptions(v=>({...v,vertical:e.target.value as VerticalAlignment}));setError("");}} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-2"><option value="keep">دون تغيير</option><option value="top">أعلى</option><option value="center">وسط</option><option value="bottom">أسفل</option></select></label>
 </div>}
 {mode==="distribute"&&<div className="space-y-2">
 <label className="text-sm">اتجاه المسافات<select aria-label="اتجاه توزيع الحبر" value={axis} onChange={e=>{setAxis(e.target.value as SpacingAxis);setError("");}} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-2"><option value="horizontal">أفقيًا</option><option value="vertical">رأسيًا</option></select></label>
 <p className="text-xs text-muted-foreground">اجمع ضربات الكلمة ونقاطها تحت رقم واحد. اختر ثلاث مجموعات على الأقل؛ يبقى الطرفان ثابتين وتتساوى الفراغات بين المجموعات.</p>
 <div className="space-y-2 rounded-lg border border-border p-2"><p className="text-xs text-muted-foreground">في معاينة «قبل المحاذاة»، المس الضربات بالقلم أو انقر عليها لتحديدها معًا، ثم عيّن المجموعة. الأرقام على الورقة توضح حدود المجموعات الحالية.</p><div className="flex flex-wrap items-center gap-2"><label className="text-sm">المجموعة المستهدفة <select aria-label="المجموعة المستهدفة" value={targetGroup} onChange={e=>setTargetGroup(Number(e.target.value))} className="min-h-11 rounded-lg border border-border bg-background px-2">{Array.from({length:12},(_,n)=><option key={n+1} value={n+1}>{n+1}</option>)}</select></label><button type="button" disabled={!marked.size} className={button} onClick={()=>{setAssigned(a=>assignInkGroup(a,[...marked],targetGroup));setMarked(new Set());setError("");}}>تعيين المحدد ({marked.size})</button><button type="button" disabled={!marked.size} className={button} onClick={()=>setMarked(new Set())}>إلغاء التحديد</button></div></div>
 <div className="max-h-40 overflow-y-auto rounded-lg border border-border p-2" role="group" aria-label="تجميع ضربات الحبر يدويًا">
 {selected.map((s,i)=><div key={s.id} className="flex items-center gap-2"><button type="button" className={button+" flex-1"} aria-pressed={marked.has(s.id)} onClick={()=>{setBefore(true);toggleMarked(s.id);}}>ضربة {i+1}</button><select aria-label={"مجموعة الضربة "+(i+1)} value={assigned[s.id]??1} onChange={e=>{setAssigned(a=>assignInkGroup(a,[s.id],Number(e.target.value)));setFocused(s.id);setError("");}} className="min-h-11 rounded-lg border border-border bg-background px-2">{Array.from({length:12},(_,n)=><option key={n+1} value={n+1}>مجموعة {n+1}</option>)}</select></div>)}
 </div>
 <p className="text-xs text-muted-foreground">المجموعات المحددة: {groups.length}. الضربات المختارة للتعيين: {marked.size}.</p>
 </div>}
 <div className="grid grid-cols-2 gap-2"><button type="button" className={button} aria-pressed={before} onClick={()=>setBefore(true)}>قبل المحاذاة</button><button type="button" className={button} aria-pressed={!before} onClick={()=>setBefore(false)}>بعد المحاذاة</button></div>
 <svg role="img" aria-label="معاينة محاذاة الحبر على الورقة" className="mx-auto h-56 w-full rounded-lg border border-border bg-white" viewBox={"0 0 1000 "+1000*session.aspect} onPointerDown={pick} style={{touchAction:grouping?"none":"auto",cursor:grouping?"crosshair":"default"}}>
 <rect x={50} y={50*session.aspect} width={900} height={900*session.aspect} fill="none" stroke="#9ca3af" strokeDasharray="12 12" strokeWidth={2}/>
 <path d={`M500 0 V${1000*session.aspect} M0 ${500*session.aspect} H1000`} stroke="#9ca3af" strokeDasharray="10 10" strokeWidth={2}/>
 <InkLayer strokes={visible} aspect={session.aspect} selected={mode==="distribute"?marked:session.ids}/>
 {groupFrames.map(({group,bounds:b})=><g key={group} pointerEvents="none"><rect x={b.left} y={b.top*session.aspect} width={Math.max(1,b.right-b.left)} height={Math.max(1,(b.bottom-b.top)*session.aspect)} fill="none" stroke="#64748b" strokeDasharray="9 6" strokeWidth={2}/><text x={b.left+6} y={Math.max(22,b.top*session.aspect-8)} fill="#334155" fontSize={24} fontWeight={600}>{group}</text></g>)}
 {mode==="distribute"&&focused&&visible.filter(s=>s.id===focused).map(s=>{const b=visibleInkBounds(s,session.aspect);return b?<rect key={s.id} x={b.x-10} y={(b.y-10)*session.aspect} width={b.width+20} height={(b.height+20)*session.aspect} fill="none" stroke="#2563eb" strokeWidth={3} strokeDasharray="8 6"/>:null;})}
 </svg>
 <p className="text-xs text-muted-foreground">المعاينة تشمل الحبر فقط. لا تتحرك النصوص أو الملصقات، ولا تُعدّل الحروف تلقائيًا.</p>
 {(preview.error||error)&&<p role="alert" className="text-sm text-destructive">{preview.error||error}</p>}
 <div className="grid grid-cols-2 gap-2"><button type="button" disabled={!preview.changed||!!preview.error} className="min-h-11 rounded-lg bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-40" onClick={()=>{if(!onApply(preview))setError("تغيرت المذكرة أو تعذر الحفظ. أعد المحاولة.");}}>{mode==="align"?"تطبيق المحاذاة":"تطبيق توزيع المسافات"}</button><button type="button" className={button} onClick={onCancel}>إلغاء المحاذاة</button></div>
 </DialogContent></Dialog>;
}
