import {useEffect,useState} from "react";
import {PenLine,Star} from "lucide-react";
import {Popover,PopoverContent,PopoverTrigger} from "@/components/ui/popover";
import {penFavoritesKey,readPenFavorites,type PenFavorites,type PenPreset} from "./pen-favorites";
export function QuickFavoritePens({scope,onUse,portalContainer}:{scope:string;onUse:(pen:PenPreset)=>void;portalContainer?:HTMLElement|null}){
 const [open,setOpen]=useState(false);
 const [data,setData]=useState<PenFavorites|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
  const refresh=()=>{try{setData(readPenFavorites(window.localStorage,scope));setError(false);}catch{setData(null);setError(true);}};
  refresh();
  const changed=(event:StorageEvent)=>{if(event.key===null||event.key===penFavoritesKey(scope))refresh();};
  window.addEventListener("storage",changed);return()=>window.removeEventListener("storage",changed);
 },[scope]);
 function useSlot(slot:number){
  try{
   const fresh=readPenFavorites(window.localStorage,scope);setData(fresh);setError(false);
   const pen=fresh.pens[slot];if(pen){onUse(pen);setOpen(false);}
  }catch{setData(null);setError(true);}
 }
 return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" aria-label="فتح الأقلام المفضلة السريعة" title="الأقلام المفضلة" className="grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-background"><Star className="size-4"/></button></PopoverTrigger><PopoverContent portalContainer={portalContainer} align="end" side={portalContainer?"bottom":"top"} className="w-auto max-w-[calc(100vw-32px)] p-2"><div role="group" aria-label="الأقلام المفضلة السريعة" className="flex flex-wrap items-center gap-1">
  {[0,1,2].map(i=>{const pen=data?.pens[i];return <button key={i} type="button" disabled={!pen} aria-label={"القلم المفضل السريع "+(i+1)} title={pen?("قلم "+(i+1)+" · "+(pen.brush==="pencil"?"رصاص":"حبر")+" · "+pen.width):"قلم مفضل فارغ"} onClick={()=>useSlot(i)} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl border border-border bg-background px-2 text-xs disabled:opacity-40">
   <PenLine className="size-4" style={{color:pen?.color}}/><span>{i+1}</span>
  </button>;})}
  {error&&<span role="status" className="max-w-32 text-xs text-muted-foreground">تعذر قراءة الأقلام. افتح الإعدادات لإصلاحها.</span>}
 </div></PopoverContent></Popover>;
}
