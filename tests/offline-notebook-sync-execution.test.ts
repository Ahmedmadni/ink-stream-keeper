import {expect,test} from "bun:test";
import {createPage,serializeNotebook} from "../src/features/notebook/model";
import {planOfflineNotebookSync} from "../src/features/offline-archive/notebook-sync-preflight";
import {executeApprovedOfflineSync,type OfflineSyncPort} from "../src/features/offline-archive/notebook-sync-execution";
import type {OfflineNotebookEdit} from "../src/features/offline-archive/notebook-edit-crypto";
import type {OfflineNote} from "../src/features/offline-archive/crypto";

function fixture(){
 const page=createPage({paper:"ledger"});
 const base=serializeNotebook({version:1,pages:[{...page,html:"<p>الأصل</p>"}]});
 const draft=serializeNotebook({version:1,pages:[{...page,html:"<p>محلي</p>"}]});
 const edit:OfflineNotebookEdit={version:1,accountId:crypto.randomUUID(),noteId:crypto.randomUUID(),editId:crypto.randomUUID(),base:{title:"دفتر",content:base,updated_at:"2026-12-01T06:00:00Z"},draft:{title:"تعديل",content:draft}};
 let remote:OfflineNote={...edit.base,id:edit.noteId,user_id:edit.accountId};
 const approval=planOfflineNotebookSync(edit,remote,edit.accountId);
 if(approval.status!=="ready")throw Error("fixture");
 const state={account:edit.accountId as string|null,active:true,writes:0,reads:0,lostAck:false,failWrite:false,failReadback:false,race:false,lockAfterWrite:false};
 const port:OfflineSyncPort={
  isActive:()=>state.active,
  activeAccount:async()=>state.account,
  read:async(identity)=>{state.reads++;expect(identity).toEqual({id:edit.noteId,user_id:edit.accountId});if(state.failReadback&&state.reads>1)throw Error("offline");return {...remote};},
  compareAndSet:async(expected,value)=>{
   state.writes++;
   expect(expected).toEqual(approval.expected);
   expect(value).toEqual(edit.draft);
   if(state.race)remote={...remote,title:"concurrent update",updated_at:"2026-12-01T08:00:00Z"};
   if(state.failWrite||expected.id!==remote.id||expected.user_id!==remote.user_id||expected.updated_at!==remote.updated_at||expected.title!==remote.title||expected.content!==remote.content)throw Error("CAS rejected");
   remote={...remote,...value,updated_at:"2026-12-01T09:00:00Z"};
   if(state.lockAfterWrite)state.active=false;
   if(state.lostAck)throw Error("response lost");
  }
 };
 return {edit,approval,state,port,getRemote:()=>remote,setRemote:(patch:Partial<OfflineNote>)=>{remote={...remote,...patch};}};
}
test("approved exact revision is conditionally written once and verified by a new read",async()=>{
 const f=fixture(),before=JSON.stringify(f.edit);
 expect(await executeApprovedOfflineSync(f.edit,f.approval,f.port)).toBe("verified");
 expect(f.state.writes).toBe(1);expect(f.state.reads).toBe(2);expect(f.getRemote().content).toBe(f.edit.draft.content);
 expect(JSON.stringify(f.edit)).toBe(before);
 expect(await executeApprovedOfflineSync(f.edit,f.approval,f.port)).toBe("already-saved");expect(f.state.writes).toBe(1);
});
test("changed timestamps or fields invalidate approval even when content matches base",async()=>{
 for(const patch of [{updated_at:"2026-12-01T07:00:00Z"},{title:"remote change"}]){
  const f=fixture();f.setRemote(patch);
  expect(await executeApprovedOfflineSync(f.edit,f.approval,f.port)).toBe("conflict");expect(f.state.writes).toBe(0);
 }
});
test("wrong account, canceled lifecycle and modified draft block all writes",async()=>{
 const a=fixture();a.state.account=crypto.randomUUID();expect(await executeApprovedOfflineSync(a.edit,a.approval,a.port)).toBe("blocked");expect(a.state.writes).toBe(0);
 const b=fixture();b.state.active=false;expect(await executeApprovedOfflineSync(b.edit,b.approval,b.port)).toBe("blocked");expect(b.state.writes).toBe(0);
 const c=fixture();c.edit.draft.title="different approval";expect(await executeApprovedOfflineSync(c.edit,c.approval,c.port)).toBe("blocked");expect(c.state.writes).toBe(0);
});
test("lost acknowledgement is reconciled without a second write",async()=>{
 const f=fixture();f.state.lostAck=true;
 expect(await executeApprovedOfflineSync(f.edit,f.approval,f.port)).toBe("verified");expect(f.state.writes).toBe(1);expect(f.state.reads).toBe(2);
});
test("conditional rejection protects concurrent edits and never retries",async()=>{
 const f=fixture();f.state.race=true;
 expect(await executeApprovedOfflineSync(f.edit,f.approval,f.port)).toBe("conflict");expect(f.state.writes).toBe(1);expect(f.getRemote().title).toBe("concurrent update");
});
test("failed write, failed readback or lock after write stay uncertain without deleting local data",async()=>{
 for(const kind of ["failWrite","failReadback","lockAfterWrite"] as const){
  const f=fixture();f.state[kind]=true;const before=JSON.stringify(f.edit);
  expect(await executeApprovedOfflineSync(f.edit,f.approval,f.port)).toBe("uncertain");
  expect(f.state.writes).toBe(1);expect(JSON.stringify(f.edit)).toBe(before);
 }
});

test("account switch after remote read blocks write even with a previously approved revision",async()=>{
 const f=fixture(),read=f.port.read,original=JSON.stringify(f.edit);
 f.port.read=async(identity)=>{const value=await read(identity);f.state.account=crypto.randomUUID();return value;};
 expect(await executeApprovedOfflineSync(f.edit,f.approval,f.port)).toBe("blocked");
 expect(f.state.writes).toBe(0);expect(JSON.stringify(f.edit)).toBe(original);
});
test("account switch after write is uncertain, and cannot verify using another account",async()=>{
 const f=fixture(),write=f.port.compareAndSet;
 f.port.compareAndSet=async(expected,draft)=>{await write(expected,draft);f.state.account=crypto.randomUUID();};
 expect(await executeApprovedOfflineSync(f.edit,f.approval,f.port)).toBe("uncertain");
 expect(f.state.writes).toBe(1);expect(f.state.reads).toBe(1);
});
test("network failure before conditional write preserves the draft and does not attempt upload",async()=>{
 const f=fixture(),original=JSON.stringify(f.edit);
 f.port.read=async()=>{throw Error("offline");};
 expect(await executeApprovedOfflineSync(f.edit,f.approval,f.port)).toBe("unavailable");
 expect(f.state.writes).toBe(0);expect(JSON.stringify(f.edit)).toBe(original);
});
