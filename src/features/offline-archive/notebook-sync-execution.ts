import {validateOfflineNotebookEdit,type OfflineNotebookEdit} from "./notebook-edit-crypto";
import {planOfflineNotebookSync,type OfflineSyncPreflight} from "./notebook-sync-preflight";
import type {OfflineNote} from "./crypto";

type Ready=Extract<OfflineSyncPreflight,{status:"ready"}>;
type Fields=Pick<OfflineNote,"title"|"content">;
type Identity=Pick<OfflineNote,"id"|"user_id">;
export type SyncOutcome="verified"|"already-saved"|"conflict"|"blocked"|"unavailable"|"uncertain";
export type OfflineSyncPort={
 activeAccount:()=>Promise<string|null>;
 read:(identity:Readonly<Identity>)=>Promise<OfflineNote|null>;
 /** Must atomically match ALL expected fields and identity before updating.
  * No unconditional fallback or implicit retries. */
 compareAndSet:(expected:Readonly<OfflineNote>,draft:Readonly<Fields>)=>Promise<void>;
 isActive:()=>boolean;
};
const equal=(a:Readonly<OfflineNote>,b:Readonly<OfflineNote>)=>
 a.id===b.id&&a.user_id===b.user_id&&a.updated_at===b.updated_at&&a.title===b.title&&a.content===b.content;

/** Explicit invocation only. This module has no network adapter or UI trigger.
 * Keep the encrypted local revision regardless of outcome. A failed or lost
 * write acknowledgement is never retried: verify by a fresh authenticated read.
 */
export async function executeApprovedOfflineSync(input:OfflineNotebookEdit,approval:Ready,port:OfflineSyncPort):Promise<SyncOutcome>{
 let attempted=false;
 try{
  const edit=validateOfflineNotebookEdit(input);
  const expected=Object.freeze({...approval.expected}),draft=Object.freeze({...approval.draft});
  const approved=planOfflineNotebookSync(edit,expected,edit.accountId);
  if(approved.status!=="ready"||!equal(approved.expected,expected)||draft.title!==edit.draft.title||draft.content!==edit.draft.content)return "blocked";
  const identity=Object.freeze({id:edit.noteId,user_id:edit.accountId});
  const authorized=async()=>port.isActive()&&(await port.activeAccount())===edit.accountId&&port.isActive();
  if(!await authorized())return "blocked";
  const latest=await port.read(identity);
  if(!await authorized())return "blocked";
  const plan=planOfflineNotebookSync(edit,latest,edit.accountId);
  if(plan.status==="already-saved")return "already-saved";
  if(plan.status!=="ready")return plan.status==="conflict"?"conflict":"blocked";
  if(!equal(expected,plan.expected))return "conflict";
  if(!port.isActive())return "blocked";
  attempted=true;
  try{await port.compareAndSet(expected,draft);}catch{/* outcome may be ambiguous; read back once */}
  if(!await authorized())return "uncertain";
  const after=await port.read(identity);
  if(!await authorized())return "uncertain";
  if(!after||after.id!==identity.id||after.user_id!==identity.user_id||!Number.isFinite(Date.parse(after.updated_at)))return "uncertain";
  if(after.title===draft.title&&after.content===draft.content)return "verified";
  return equal(after,expected)?"uncertain":"conflict";
 }catch{return attempted?"uncertain":"unavailable";}
}
