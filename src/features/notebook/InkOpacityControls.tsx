import {defaultInkOpacity} from "./ink-opacity";
type Props={enabled:boolean;onEnabled:(v:boolean)=>void;pen:number;highlighter:number;penColor:string;markerColor:string;onPen:(v:number)=>void;onHighlighter:(v:number)=>void};
export function InkOpacityControls({enabled,onEnabled,pen,highlighter,penColor,markerColor,onPen,onHighlighter}:Props){
 return <fieldset className="min-w-0 space-y-2 rounded-xl border border-border p-2">
  <legend className="px-1 text-sm font-semibold">عتامة الحبر</legend>
  <label className="flex min-h-11 items-center gap-2 text-xs"><input type="checkbox" checked={enabled} onChange={e=>onEnabled(e.target.checked)} aria-label="تفعيل عتامة الحبر التجريبية"/>تفعيل التحكم في العتامة لهذه الجلسة</label>
  <p className="text-xs text-muted-foreground">حدّث التطبيق على جميع أجهزتك أولًا؛ المذكرات التي تحتوي عتامة مخصصة قد لا تُفتح في الإصدارات القديمة. لا تتغير الكتابة السابقة.</p>
  {enabled&&<div className="space-y-2">
    {([{tool:"pen",label:"القلم",value:pen,color:penColor,change:onPen},{tool:"highlighter",label:"المظلل",value:highlighter,color:markerColor,change:onHighlighter}] as const).map(({tool,label,value,color,change})=>
      <div key={tool} className="min-w-0 rounded-lg border border-border p-2">
        <div className="flex items-center justify-between gap-1 text-xs"><span>عتامة {label}</span><output aria-label={"نسبة عتامة "+label}>{Math.round(value*100)}%</output></div>
        <div className="flex min-w-0 items-center gap-2">
          <input type="range" min={10} max={100} step={1} value={Math.round(value*100)} aria-label={"عتامة "+label} onChange={e=>change(Number(e.target.value)/100)} className="min-w-0 flex-1 accent-primary"/>
          <button type="button" aria-label={"إعادة عتامة "+label+" الافتراضية"} onClick={()=>change(defaultInkOpacity(tool))} className="min-h-11 shrink-0 rounded-lg border border-border px-2 text-xs">افتراضي</button>
        </div>
        <div className="relative h-10 overflow-hidden rounded-lg border border-border bg-white text-center text-xs leading-10 text-black" aria-label={"معاينة عتامة "+label}>
          <span>ABC · مثال للكتابة</span><span aria-hidden="true" className="absolute inset-x-3 top-4 rounded-full" style={{height:tool==="pen"?4:14,backgroundColor:color,opacity:value}}/>
        </div>
      </div>)}
    <p className="text-xs text-muted-foreground">100% عتامة كاملة، و10% حبر خفيف. الإعدادات للضربات الجديدة فقط.</p>
  </div>}
 </fieldset>;
}
