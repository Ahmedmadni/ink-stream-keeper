import {useEffect,useState} from "react";
import {Palette,Check} from "lucide-react";
import {Popover,PopoverContent,PopoverTrigger} from "@/components/ui/popover";
import {INK_COLOR_FAMILIES,inkShades,normalizeInkColor,readRecentInkColors,rememberInkColor,clearRecentInkColors,recentInkKey} from "./ink-colors";
export function InkColorPalette({scope,value,onChange}:{scope?:string;value:string;onChange:(color:string)=>void}){
 const [open,setOpen]=useState(false),[family,setFamily]=useState(0),[recent,setRecent]=useState<string[]>([]),[error,setError]=useState(false);
 useEffect(()=>{
  const refresh=()=>{try{setRecent(scope?readRecentInkColors(window.localStorage,scope):[]);setError(false);}catch{setRecent([]);setError(true);}};
  refresh();if(!scope)return;
  const changed=(e:StorageEvent)=>{if(e.key===null||e.key===recentInkKey(scope))refresh();};
  window.addEventListener("storage",changed);return()=>window.removeEventListener("storage",changed);
 },[scope,open]);
 const choose=(color:string)=>{
  const next=normalizeInkColor(color);onChange(next);
  if(scope){try{setRecent(rememberInkColor(window.localStorage,scope,next));setError(false);}catch{setError(true);}}
  else setRecent(old=>[next,...old.filter(c=>c!==next)].slice(0,12));
  setOpen(false);
 };
 const swatch=(color:string,label:string)=> <button key={label+color} type="button" title={label+" "+color} aria-label={label+" "+color} aria-pressed={value.toLowerCase()===color} onClick={()=>choose(color)} className="grid size-11 shrink-0 place-items-center rounded-lg border border-border" style={{backgroundColor:color}}>{value.toLowerCase()===color&&<Check className="size-5 rounded-full bg-white p-0.5 text-black"/>}</button>;
 return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" aria-label="فتح باليتة ألوان القلم" title="باليتة الألوان" className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background"><Palette className="size-5"/></button></PopoverTrigger>
 <PopoverContent side="top" align="end" className="w-[320px] max-w-[calc(100vw-24px)] max-h-[min(420px,75dvh)] overflow-y-auto p-3" dir="rtl">
 <p className="mb-2 text-sm font-semibold">باليتة ألوان القلم</p>
 <div role="group" aria-label="عائلات ألوان القلم" className="flex flex-wrap gap-1">
 {INK_COLOR_FAMILIES.map((f,i)=><button key={f.name} type="button" aria-label={"درجات "+f.name} aria-pressed={family===i} title={f.name} onClick={()=>setFamily(i)} className={"size-11 rounded-lg border-2 "+(family===i?"border-primary ring-2 ring-primary/30":"border-border")} style={{backgroundColor:f.base}}/>)}
 </div>
 <p className="my-2 text-xs text-muted-foreground">درجات اللون · {INK_COLOR_FAMILIES[family].name}</p>
 <div role="group" aria-label="درجات ألوان القلم" className="flex flex-wrap gap-1">{inkShades(INK_COLOR_FAMILIES[family].base).map(c=>swatch(c,"اختيار لون"))}</div>
 <div className="my-2 flex gap-1">{swatch("#000000","أسود")}{swatch("#ffffff","أبيض")}</div>
 <p className="my-2 text-xs text-muted-foreground">الألوان المستخدمة مؤخرًا من الباليتة</p>
 <div role="group" aria-label="ألوان القلم الأخيرة" className="flex flex-wrap gap-1">{recent.map(c=>swatch(c,"لون أخير"))}{!recent.length&&<span className="text-xs text-muted-foreground">لا توجد ألوان محفوظة.</span>}</div>
 {error&&<p role="alert" className="my-2 text-xs text-destructive">تعذر قراءة أو حفظ الألوان الأخيرة. اختيار اللون ما زال متاحًا.</p>}
 {!!scope&&(recent.length>0||error)&&<button type="button" className="mt-2 min-h-11 text-xs underline" onClick={()=>{try{clearRecentInkColors(window.localStorage,scope);setRecent([]);setError(false);}catch{setError(true);}}}>مسح الألوان الأخيرة</button>}
 <p className="mt-2 text-xs text-muted-foreground">تُطبق الألوان على الكتابة الجديدة فقط.</p>
 </PopoverContent></Popover>;
}
