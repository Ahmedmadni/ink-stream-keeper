import {classifyOfflineNotebookEdit,validateOfflineNotebookEdit,type OfflineNotebookEdit} from "./notebook-edit-crypto";
import type {OfflineNote} from "./crypto";

type Fields=Pick<OfflineNote,"title"|"content">;
type Change="unchanged"|"local-only"|"remote-only"|"same-change"|"conflict";
type Blocked={status:"foreign"|"missing"|"invalid"|"unchanged"|"already-saved"};
type Comparison={title:Change;content:Change};
type Ready={status:"ready";comparison:Comparison;expected:Readonly<OfflineNote>;draft:Readonly<Fields>};
type Conflict={status:"conflict";comparison:Comparison};
export type OfflineSyncPreflight=Blocked|Ready|Conflict;

function fieldChange(base:string,local:string,remote:string):Change{
 if(local===remote)return local===base?"unchanged":"same-change";
 if(remote===base)return "local-only";
 if(local===base)return "remote-only";
 return "conflict";
}

/** Pure, read-only preflight. No storage or network side effects.
 * A ready result is only valid for an atomic conditional write matching
 * every expected field, account, note and revision, not a later blind update.
 * Any divergence from base is kept for manual resolution, even if changes
 * affect different fields. Never silently combine two notebook bodies.
 */
export function planOfflineNotebookSync(edit:OfflineNotebookEdit,remote:OfflineNote|null,activeAccountId:string):OfflineSyncPreflight{
 const valid=validateOfflineNotebookEdit(edit);
 if(activeAccountId!==valid.accountId)return {status:"foreign"};
 if(!remote)return {status:"missing"};
 if(remote.id!==valid.noteId||remote.user_id!==valid.accountId)return {status:"foreign"};
 if(typeof remote.title!=="string"||typeof remote.content!=="string"||
    typeof remote.updated_at!=="string"||!Number.isFinite(Date.parse(remote.updated_at)))return {status:"invalid"};
 const status=classifyOfflineNotebookEdit(valid,remote);
 const comparison:Comparison={title:fieldChange(valid.base.title,valid.draft.title,remote.title),content:fieldChange(valid.base.content,valid.draft.content,remote.content)};
 if(valid.base.title===valid.draft.title&&valid.base.content===valid.draft.content)return {status:"unchanged"};
 if(status==="already-saved")return {status};
 if(status!=="ready")return {status:"conflict",comparison};
 return {status:"ready",comparison,expected:Object.freeze({id:remote.id,user_id:remote.user_id,title:remote.title,content:remote.content,updated_at:remote.updated_at}),draft:Object.freeze({title:valid.draft.title,content:valid.draft.content})};
}
