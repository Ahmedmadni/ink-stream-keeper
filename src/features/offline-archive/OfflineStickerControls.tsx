import {useState} from "react";
import {STICKER_TYPES,type PageSticker,type NotebookPage} from "@/features/notebook/model";
import {pageLayout} from "@/features/notebook/page-layout";
import {StickerArtwork} from "@/features/notebook/StickerArtwork";

const control="min-h-11 rounded-lg border border-border bg-background px-3 disabled:opacity-40";
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
/** Keep the rotated square within page bounds, including its center on landscape paper. */
function fit(sticker:PageSticker,aspect:number):PageSticker{
 const rotation=(sticker.rotation??0)*Math.PI/180;
 const half=sticker.scale*(Math.abs(Math.cos(rotation))+Math.abs(Math.sin(rotation)))/2;
 return {...sticker,x:clamp(sticker.x,half,1-half),y:clamp(sticker.y,half/aspect,1-half/aspect)};
}
export function OfflineStickerControls({page,stickers,onChange,disabled}:{page:NotebookPage;stickers:PageSticker[];onChange:(next:PageSticker[])=>void;disabled:boolean}){
 const [id,setId]=useState(""),[kind,setKind]=useState<PageSticker["kind"]>("fl-memo");
 const selected=stickers.find(item=>item.id===id);
 const aspect=pageLayout(page).aspect;
 const edit=(patch:Partial<PageSticker>,geometry=false)=>{
  if(disabled||!selected)return;
  const next={...selected,...patch};
  onChange(stickers.map(item=>item.id===id?(geometry?fit(next,aspect):next):item));
 };
 const add=()=>{
  if(disabled||stickers.length>=120)return;
  const next:PageSticker={id:crypto.randomUUID(),kind,color:"#325b91",x:.5,y:.5,scale:.12,rotation:0};
  onChange([...stickers,fit(next,aspect)]);setId(next.id);
 };
 return <section aria-label="تحرير الملصقات المحلية" className="space-y-2 rounded-lg border border-border p-2">
  <h3 className="font-semibold">ملصقات الصفحة</h3>
  <div className="flex flex-wrap items-center gap-2">
   <label>نوع الملصق الجديد<select className={control} value={kind} disabled={disabled} onChange={e=>setKind(e.target.value as PageSticker["kind"])}>{STICKER_TYPES.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
   <button type="button" className={control} disabled={disabled||stickers.length>=120} onClick={add}>إضافة ملصق محلي</button>
   <span>الملصقات: {stickers.length} / 120</span>
  </div>
  <div className="flex flex-wrap gap-2 max-h-40 overflow-auto" aria-label="ملصقات الصفحة الحالية">{stickers.map((item,i)=><button type="button" key={item.id} className={control+" flex items-center gap-1"} aria-pressed={id===item.id} aria-label={"اختيار ملصق "+(i+1)} disabled={disabled} onClick={()=>setId(item.id)}><span className="grid size-6 place-items-center" style={{color:item.color}}><StickerArtwork sticker={{...item,presentation:"cutout"}}/></span>{i+1}</button>)}</div>
  {selected&&<div className="space-y-2">
   <label className="block">موضع الملصق أفقيًا<input className="block w-full" type="range" min={0} max={100} step={1} value={selected.x*100} disabled={disabled} onChange={e=>edit({x:Number(e.target.value)/100},true)}/></label>
   <label className="block">موضع الملصق رأسيًا<input className="block w-full" type="range" min={0} max={100} step={1} value={selected.y*100} disabled={disabled} onChange={e=>edit({y:Number(e.target.value)/100},true)}/></label>
   <label className="block">حجم الملصق<input className="block w-full" type="range" min={4.5} max={24} step={.5} value={selected.scale*100} disabled={disabled} onChange={e=>edit({scale:Number(e.target.value)/100},true)}/></label>
   <label className="block">دوران الملصق<input className="block w-full" type="range" min={-180} max={180} step={1} value={selected.rotation??0} disabled={disabled} onChange={e=>edit({rotation:Number(e.target.value)},true)}/></label>
   <label>لون الملصق <input type="color" value={selected.color} disabled={disabled} onChange={e=>edit({color:e.target.value})}/></label>
   <label>شكل الملصق<select className={control} value={selected.presentation??""} disabled={disabled} onChange={e=>edit({presentation:(e.target.value||undefined) as PageSticker["presentation"]})}><option value="">افتراضي</option><option value="badge">شارة</option><option value="cutout">حر</option></select></label>
   <button type="button" className={control} disabled={disabled} onClick={()=>{if(window.confirm("حذف هذا الملصق من التعديل المحلي؟")){onChange(stickers.filter(item=>item.id!==id));setId("");}}}>حذف الملصق المحدد</button>
  </div>}
 </section>;
}
