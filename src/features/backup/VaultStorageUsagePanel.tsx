import {useEffect,useRef,useState} from "react";
import {supabase} from "@/integrations/supabase/client";
import {callUntypedRpc} from "./rpc";
import {parseVaultStorageUsage,storageUsageStatus,type VaultStorageUsage} from "./vault-storage-usage";
const mb=(n:number)=>(n/1048576).toLocaleString("ar-EG",{maximumFractionDigits:2})+" ميجابايت";
export function VaultStorageUsagePanel({accountId}:{accountId:string}){
  const [data,setData]=useState<VaultStorageUsage|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const epoch=useRef(0),mounted=useRef(false),running=useRef(false);
  useEffect(()=>{
    mounted.current=true;
    const clear=()=>{if(document.hidden){epoch.current++;setData(null);setBusy(false);setError("");}};
    document.addEventListener("visibilitychange",clear);
    return()=>{mounted.current=false;epoch.current++;document.removeEventListener("visibilitychange",clear);};
  },[accountId]);
  async function refresh(){
    if(running.current)return;running.current=true;
    const token=++epoch.current;
    const active=()=>mounted.current&&token===epoch.current&&!document.hidden;
    setBusy(true);setError("");setData(null);
    try{
      const check=async()=>{const {data,error}=await supabase.auth.getUser();if(error||data.user?.id!==accountId||!active())throw Error("account");};
      await check();
      const {data,error}=await callUntypedRpc(supabase,"memoflow_vault_storage_usage",{expected_account:accountId});
      await check();
      if(error){if(error.code==="PGRST202"){setError("يتطلب تقرير المساحة تحديث قاعدة البيانات.");return;}throw error;}
      setData(parseVaultStorageUsage(data,accountId));
    }catch{if(active())setError("تعذر تحميل تقرير المساحة. تحقق من الاتصال وأعد المحاولة.");}
    finally{running.current=false;if(active())setBusy(false);}
  }
  const status=data&&storageUsageStatus(data);
  return <details className="border-t border-border p-4" onToggle={e=>{if(!e.currentTarget.open){epoch.current++;setData(null);setBusy(false);setError("");}}}>
    <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">مساحة المرفقات المشفرة والنسخ الاحتياطي</summary>
    <p className="text-sm leading-6 text-muted-foreground">تقرير قراءة فقط. لا يحذف الملفات المؤقتة أو الأصلية.</p>
    <button disabled={busy} type="button" onClick={()=>void refresh()} className="mt-2 min-h-11 w-full rounded-xl bg-secondary px-3 text-sm font-semibold disabled:opacity-50">{busy?"جارٍ التحقق…":"فحص مساحة التخزين"}</button>
    {error&&<p role="alert" className="mt-2 text-sm text-muted-foreground">{error}</p>}
    {data&&status&&<div className="mt-3 space-y-2 text-sm" aria-label="تقرير مساحة التخزين">
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <dt>حزم معتمدة ({data.committedCount})</dt><dd>{mb(data.committedBytes)}</dd>
        <dt>حزم غير مرتبطة ({data.stagedCount})</dt><dd>{mb(data.stagedKnownBytes)}</dd>
        <dt>مرفقات عادية</dt><dd>{mb(data.ordinaryBytes)}</dd>
        <dt>المتبقي ضمن حد النسخة</dt><dd>{mb(status.remaining)}</dd>
      </dl>
      <progress className="h-2 w-full" max={data.backupLimitBytes} value={Math.min(status.bytes,data.backupLimitBytes)} aria-label="استخدام حد النسخ الاحتياطي"/>
      <p className="text-xs text-muted-foreground">حد مرفقات النسخة: {mb(data.backupLimitBytes)}. الحزم غير المرتبطة قد تكون عمليات جارية، ولا تُعد آمنة للحذف. المساحة لا تشمل النصوص أو كلفة التشفير الخارجية.</p>
      {status.overLimit&&<p role="alert" className="text-sm text-destructive">تجاوزت المرفقات حد النسخة الاحتياطية؛ قد يتعذر تصديرها كاملة.</p>}
      {status.integrityWarning&&<p role="alert" className="text-sm text-destructive">حزم مفقودة: {data.missingCount} · تعارض الحجم: {data.sizeConflictCount} · حجم غير معلوم: {data.unknownSizeCount}. هذا الفحص لا يغني عن التحقق من التشفير.</p>}
    </div>}
  </details>;
}
