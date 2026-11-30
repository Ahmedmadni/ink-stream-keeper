import {useState} from "react";
import {normalizeInkColor,hexToInkRGB,inkRGBToHex,parseInkRGBFields,type InkRGB} from "./ink-colors";
export function PreciseInkColor({value,onApply,onCancel}:{value:string;onApply:(color:string)=>void;onCancel:()=>void}){
 const [hex,setHex]=useState(value),[fields,setFields]=useState<string[]>(()=>hexToInkRGB(value).map(String)),[mode,setMode]=useState<"hex"|"rgb">("hex");
 const rgb=parseInkRGBFields(fields);
 let valid:string|null=null;
 try{valid=mode==="hex"?normalizeInkColor(hex):rgb?inkRGBToHex(rgb):null;}catch{}
 const setChannel=(i:number,v:string)=>{setMode("rgb");const next=fields.map((x,j)=>i===j?v:x);setFields(next);const parsed=parseInkRGBFields(next);if(parsed)setHex(inkRGBToHex(parsed));};
 const setHexValue=(v:string)=>{setMode("hex");setHex(v);try{setFields(hexToInkRGB(v).map(String));}catch{}};
 const reset=()=>{setHex(value);setFields(hexToInkRGB(value).map(String));setMode("hex");};
 return <div className="my-2 space-y-2 rounded-xl border border-border p-2" role="group" aria-label="محرر لون القلم الدقيق">
 <div className="grid grid-cols-2 gap-2 text-xs">
 <div><p>الحالي</p><div className="mt-1 h-10 rounded border border-border" style={{backgroundColor:value}}/></div>
 <div><p>المعاينة</p><div className="mt-1 h-10 rounded border border-border" style={{backgroundColor:valid??"transparent"}}/></div>
 </div>
 <label className="block text-xs">HEX<input dir="ltr" aria-label="رمز لون القلم HEX" value={hex} maxLength={7} onChange={e=>setHexValue(e.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-2 font-mono text-sm" autoComplete="off" spellCheck={false}/></label>
 <div className="grid grid-cols-3 gap-1" dir="ltr">
 {(["R","G","B"] as const).map((name,i)=><label key={name} className="min-w-0 text-xs">{name}<input aria-label={"قناة اللون "+name} inputMode="numeric" value={fields[i]} maxLength={3} onChange={e=>setChannel(i,e.target.value)} className="mt-1 min-h-11 w-full rounded border border-border bg-background px-1 text-center tabular-nums"/></label>)}
 </div>
 {(["R","G","B"] as const).map((name,i)=><label key={name} className="flex items-center gap-2 text-xs" dir="ltr"><span className="w-4">{name}</span><input type="range" min={0} max={255} step={1} aria-label={"درجة قناة "+name} value={rgb?.[i]??0} onChange={e=>{const next:InkRGB=rgb?[...rgb]:hexToInkRGB(value);next[i]=Number(e.target.value);setFields(next.map(String));setHex(inkRGBToHex(next));setMode("rgb");}} className="min-w-0 flex-1 accent-primary"/></label>)}
 {!valid&&<p role="alert" className="text-xs text-destructive">أدخل HEX من ست خانات أو قيم RGB صحيحة بين 0 و255.</p>}
 <div className="grid grid-cols-3 gap-1"><button type="button" disabled={!valid} onClick={()=>{if(valid)onApply(valid);}} className="min-h-11 rounded bg-primary px-1 text-xs text-primary-foreground disabled:opacity-40">اعتماد اللون</button><button type="button" onClick={reset} className="min-h-11 rounded border border-border text-xs">إعادة ضبط</button><button type="button" onClick={onCancel} className="min-h-11 rounded border border-border text-xs">إلغاء</button></div>
 </div>;
}
