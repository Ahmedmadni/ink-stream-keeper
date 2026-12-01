import {expect,test} from "bun:test";
import {createPage,serializeNotebook} from "../src/features/notebook/model";
import type {OfflineNotebookEdit} from "../src/features/offline-archive/notebook-edit-crypto";
import {planOfflineNotebookSync} from "../src/features/offline-archive/notebook-sync-preflight";
function fixture(){
 const page=createPage({paper:"ledger"});
 const base=serializeNotebook({version:1,pages:[{...page,html:"<p>الأصل</p>"}]});
 const draft=serializeNotebook({version:1,pages:[{...page,html:"<p>محلي</p>"}]});
 const edit:OfflineNotebookEdit={version:1,accountId:crypto.randomUUID(),noteId:crypto.randomUUID(),editId:crypto.randomUUID(),base:{title:"دفتر",content:base,updated_at:"2026-12-01T06:00:00Z"},draft:{title:"دفتر",content:draft}};
 const remote={...edit.base,id:edit.noteId,user_id:edit.accountId,updated_at:"2026-12-01T07:00:00.123456Z"};
 return {edit,remote};
}
test("ready plan binds a fresh exact revision and detached immutable fields",()=>{
 const {edit,remote}=fixture();
 const plan=planOfflineNotebookSync(edit,remote,edit.accountId);
 expect(plan.status).toBe("ready");
 if(plan.status!=="ready")throw Error("expected ready");
 expect(plan.expected).toEqual(remote);
 expect(plan.expected.updated_at).toBe("2026-12-01T07:00:00.123456Z");
 expect(plan.draft).toEqual(edit.draft);
 expect(plan.comparison).toEqual({title:"unchanged",content:"local-only"});
 expect(Object.isFrozen(plan.expected)).toBe(true);
 expect(Object.isFrozen(plan.draft)).toBe(true);
 remote.title="new server title";edit.draft.title="new local title";
 expect(plan.expected.title).toBe("دفتر");expect(plan.draft.title).toBe("دفتر");
});
test("cross-account, wrong note, absent and invalid remote revisions cannot produce a write plan",()=>{
 const {edit,remote}=fixture();
 expect(planOfflineNotebookSync(edit,remote,crypto.randomUUID())).toEqual({status:"foreign"});
 expect(planOfflineNotebookSync(edit,{...remote,id:crypto.randomUUID()},edit.accountId)).toEqual({status:"foreign"});
 expect(planOfflineNotebookSync(edit,{...remote,user_id:crypto.randomUUID()},edit.accountId)).toEqual({status:"foreign"});
 expect(planOfflineNotebookSync(edit,null,edit.accountId)).toEqual({status:"missing"});
 expect(planOfflineNotebookSync(edit,{...remote,updated_at:"invalid"},edit.accountId)).toEqual({status:"invalid"});
});
test("same content and no local changes never need a write",()=>{
 const {edit,remote}=fixture();
 expect(planOfflineNotebookSync(edit,{...remote,...edit.draft},edit.accountId)).toEqual({status:"already-saved"});
 expect(planOfflineNotebookSync({...edit,draft:{title:edit.base.title,content:edit.base.content}},remote,edit.accountId)).toEqual({status:"unchanged"});
});
test("independent remote title and local body changes stay conflicts, not auto-merged",()=>{
 const {edit,remote}=fixture();
 expect(planOfflineNotebookSync(edit,{...remote,title:"remote title"},edit.accountId)).toEqual({status:"conflict",comparison:{title:"remote-only",content:"local-only"}});
 expect(planOfflineNotebookSync(edit,{...remote,content:"<p>remote changed</p>"},edit.accountId)).toEqual({status:"conflict",comparison:{title:"unchanged",content:"conflict"}});
 expect(planOfflineNotebookSync({...edit,draft:{...edit.draft,title:"local title"}},{...remote,title:"local title"},edit.accountId)).toEqual({status:"conflict",comparison:{title:"same-change",content:"local-only"}});
});
test("malformed local edits cannot generate a preflight",()=>{
 const {edit,remote}=fixture();
 expect(()=>planOfflineNotebookSync({...edit,draft:{...edit.draft,content:"invalid"}},remote,edit.accountId)).toThrow();
});
