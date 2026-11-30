import {useEffect,useState} from "react";
import {PreciseInkColor} from "./PreciseInkColor";
import {Palette,Check,Star,Trash2} from "lucide-react";
import {Popover,PopoverContent,PopoverTrigger} from "@/components/ui/popover";
import {INK_COLOR_FAMILIES,inkShades,normalizeInkColor,readRecentInkColors,rememberInkColor,clearRecentInkColors,recentInkKey,readFavoriteInkColors,updateFavoriteInkColor,clearFavoriteInkColors,favoriteInkKey,FAVORITE_INK_LIMIT} from "./ink-colors";
export function InkColorPalette({scope,value,onChange,tool="pen"}:{scope?:string;value:string;onChange:(color:string)=>void;tool?:"pen"|"highlighter"}){
 const [open,setOpen]=useState(false),[family,setFamily]=useState(0),[recent,setRecent]=useState<string[]>([]),[error,setError]=useState(false);
 const [precise,setPrecise]=useState(false);
 const [favorites,setFavorites]=useState<string[]>([]),[favoriteError,setFavoriteError]=useState(""),[removeMode,setRemoveMode]=useState(false);
 useEffect(()=>{
  const refresh=()=>{try{if(scope)setRecent(readRecentInkColors(window.localStorage,scope));setError(false);}catch{setRecent([]);setError(true);}};
  refresh();if(!scope)return;
  const changed=(e:StorageEvent)=>{if(e.key===null||e.key===recentInkKey(scope))refresh();};
  window.addEventListener("storage",changed);return()=>window.removeEventListener("storage",changed);
 },[scope,open]);
 useEffect(()=>{
  if(!scope)return;
  const refresh=()=>{try{setFavorites(readFavoriteInkColors(window.localStorage,scope));setFavoriteError("");}catch{setFavorites([]);setFavoriteError("تعذر قراءة الألوان المفضلة.");}};
  refresh();
  const changed=(e:StorageEvent)=>{if(e.key===null||e.key===favoriteInkKey(scope))refresh();};
  window.addEventListener("storage",changed);return()=>window.removeEventListener("storage",changed);
 },[scope,open]);
 const updateFavorite=(color:string,add:boolean)=>{
  try{
   const c=normalizeInkColor(color);
   if(scope)setFavorites(updateFavoriteInkColor(window.localStorage,scope,c,add));
   else setFavorites(old=>add?(old.includes(c)||old.length>=FAVORITE_INK_LIMIT?old:[...old,c]):old.filter(v=>v!==c));
   setFavoriteError("");
  }catch(e){setFavoriteError(e instanceof Error&&e.message==="الحد الأقصى 12 لونًا مفضلًا"?e.message:"تعذر حفظ الألوان المفضلة. لا تزال الباليتة متاحة.");}
 };
 const choose=(color:string)=>{
  const next=normalizeInkColor(color);onChange(next);
  if(scope){try{setRecent(rememberInkColor(window.localStorage,scope,next));setError(false);}catch{setError(true);}}
  else setRecent(old=>[next,...old.filter(c=>c!==next)].slice(0,12));
  setPrecise(false);setOpen(false);
 };
 const swatch=(color:string,label:string)=> <button key={label+color} type="button" title={label+" "+color} aria-label={label+" "+color} aria-pressed={value.toLowerCase()===color} onClick={()=>choose(color)} className="grid size-11 shrink-0 place-items-center rounded-lg border border-border" style={{backgroundColor:color}}>{value.toLowerCase()===color&&<Check className="size-5 rounded-full bg-white p-0.5 text-black"/>}</button>;
 return <Popover open={open} onOpenChange={v=>{setOpen(v);if(!v){setRemoveMode(false);setPrecise(false);}}}><PopoverTrigger asChild><button type="button" aria-label={tool==="highlighter"?"فتح باليتة ألوان المظلل":"فتح باليتة ألوان القلم"} title="باليتة الألوان" className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background"><Palette className="size-5"/></button></PopoverTrigger>
 <PopoverContent side="top" align="end" className="w-[320px] max-w-[calc(100vw-24px)] max-h-[min(420px,75dvh)] overflow-y-auto p-3" dir="rtl">
 <p className="mb-2 text-sm font-semibold">{tool==="highlighter"?"باليتة ألوان المظلل":"باليتة ألوان القلم"}</p>
 <button type="button" aria-expanded={precise} onClick={()=>setPrecise(v=>!v)} className="min-h-11 rounded-lg border border-border px-2 text-xs">تحرير اللون الدقيق · HEX / RGB</button>
 {precise&&<PreciseInkColor value={value} onApply={choose} onCancel={()=>setPrecise(false)}/> }
 <div role="group" aria-label="عائلات ألوان القلم" className="flex flex-wrap gap-1">
 {INK_COLOR_FAMILIES.map((f,i)=><button key={f.name} type="button" aria-label={"درجات "+f.name} aria-pressed={family===i} title={f.name} onClick={()=>setFamily(i)} className={"size-11 rounded-lg border-2 "+(family===i?"border-primary ring-2 ring-primary/30":"border-border")} style={{backgroundColor:f.base}}/>)}
 </div>
 <p className="my-2 text-xs text-muted-foreground">درجات اللون · {INK_COLOR_FAMILIES[family].name}</p>
 <div role="group" aria-label="درجات ألوان القلم" className="flex flex-wrap gap-1">{inkShades(INK_COLOR_FAMILIES[family].base).map(c=>swatch(c,"اختيار لون"))}</div>
 <div className="my-2 flex gap-1">{swatch("#000000","أسود")}{swatch("#ffffff","أبيض")}</div>
 <div className="my-2 flex flex-wrap items-center justify-between gap-1"><p className="text-xs font-semibold">ألواني المفضلة · {favorites.length}/{FAVORITE_INK_LIMIT}</p><button type="button" aria-label="حفظ لون القلم الحالي في المفضلة" title="حفظ اللون الحالي" disabled={favorites.includes(value.toLowerCase())||favorites.length>=FAVORITE_INK_LIMIT} onClick={()=>updateFavorite(value,true)} className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-2 text-xs disabled:opacity-40"><Star className="size-4"/>حفظ الحالي</button></div>
 <div role="group" aria-label="ألوان القلم المفضلة" className="flex flex-wrap gap-1">{favorites.map(c=>removeMode?<button key={c} type="button" aria-label={"إزالة لون مفضل "+c} title={"إزالة "+c} onClick={()=>updateFavorite(c,false)} className="grid size-11 place-items-center rounded-lg border border-border" style={{backgroundColor:c}}><Trash2 className="size-5 rounded bg-white p-0.5 text-black"/></button>:swatch(c,"لون مفضل"))}{!favorites.length&&<span className="text-xs text-muted-foreground">احفظ اللون الحالي لإضافته هنا.</span>}</div>
 {!!favorites.length&&<button type="button" aria-pressed={removeMode} onClick={()=>setRemoveMode(v=>!v)} className="min-h-11 text-xs underline">{removeMode?"إنهاء تحرير المفضلة":"تحرير المفضلة"}</button>}
 {favoriteError&&<p role="alert" className="my-1 text-xs text-destructive">{favoriteError}</p>}
 {favoriteError&&scope&&<button type="button" className="min-h-11 text-xs underline" onClick={()=>{try{clearFavoriteInkColors(window.localStorage,scope);setFavorites([]);setFavoriteError("");}catch{setFavoriteError("تعذر إعادة ضبط الألوان المفضلة.");}}}>إعادة ضبط الألوان المفضلة</button>}
 <p className="my-2 text-xs text-muted-foreground">الألوان المستخدمة مؤخرًا من الباليتة</p>
 <div role="group" aria-label="ألوان القلم الأخيرة" className="flex flex-wrap gap-1">{recent.map(c=>swatch(c,"لون أخير"))}{!recent.length&&<span className="text-xs text-muted-foreground">لا توجد ألوان محفوظة.</span>}</div>
 {error&&<p role="alert" className="my-2 text-xs text-destructive">تعذر قراءة أو حفظ الألوان الأخيرة. اختيار اللون ما زال متاحًا.</p>}
 {!!scope&&(recent.length>0||error)&&<button type="button" className="mt-2 min-h-11 text-xs underline" onClick={()=>{try{clearRecentInkColors(window.localStorage,scope);setRecent([]);setError(false);}catch{setError(true);}}}>مسح الألوان الأخيرة</button>}
 <p className="mt-2 text-xs text-muted-foreground">تُطبق الألوان على الكتابة الجديدة فقط.</p>
 </PopoverContent></Popover>;
}
