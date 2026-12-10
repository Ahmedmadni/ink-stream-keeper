import {supabase} from "@/integrations/supabase/client";
import {callUntypedRpc} from "../backup/rpc";
import type {OfflineSyncPort} from "./notebook-sync-execution";

/** One explicitly approved operation per lifecycle signal. The RPC runs
 * under the caller's RLS and atomically checks account, note, timestamp
 * and exact text. Cancellation cannot undo a server commit; the caller
 * retains the encrypted revision and treats an interrupted result as uncertain.
 */
export function createOfflineSyncPort(signal:AbortSignal,isUnlocked:()=>boolean):OfflineSyncPort{
 const active=()=>!signal.aborted&&isUnlocked();
 const requireActive=()=>{if(!active())throw Error("MF_SYNC_CANCELED");};
 return {
  isActive:active,
  activeAccount:async()=>{
   requireActive();
   const {data,error}=await supabase.auth.getUser();
   requireActive();
   if(error)throw error;
   return data.user?.id??null;
  },
  read:async(identity)=>{
   requireActive();
   const {data,error}=await supabase.from("notes").select("id,user_id,title,content,updated_at")
    .eq("id",identity.id).eq("user_id",identity.user_id).abortSignal(signal).maybeSingle();
   requireActive();
   if(error)throw error;
   return data;
  },
  compareAndSet:async(expected,draft)=>{
   requireActive();
   const {data,error}=await callUntypedRpc(supabase,"memoflow_offline_note_cas_v1",{
    expected_account:expected.user_id,expected_note:expected.id,
    expected_updated_at:expected.updated_at,expected_title:expected.title,
    expected_content:expected.content,next_title:draft.title,next_content:draft.content
   });
   requireActive();
   if(error)throw error;
   if(data!==true)throw Error("MF_SYNC_CAS_REJECTED");
  }
 };
}
