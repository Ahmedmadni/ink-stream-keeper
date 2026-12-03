import { describe,expect,test } from "bun:test";
import { startLinkedNoteCopy,resumeLinkedNoteCopy,type LinkedCopyPorts,type CommittedCopy } from "../src/features/notebook/linked-note-copy";
import { parseVaultNoteCopy,serializeVaultNoteCopy } from "../src/features/notebook/vault-note";
import { cleanCommittedJournal,verifyCommittedJournal,type CleanableAttachmentJournal } from "../src/features/notebook/vault-journal-cleanup";
import { decryptVaultField } from "../src/lib/vault-crypto";
import type { JournalRecord } from "../src/features/notebook/vault-attachment-journal";
const userId="11111111-1111-4111-8111-111111111111",noteId="22222222-2222-4222-8222-222222222222",transferId="33333333-3333-4333-8333-333333333333";
async function fixture(){
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const context={userId,noteId,transferId};
  const note={id:noteId,user_id:userId,title:"عنوان خاص",content:"<p>سر</p>",updated_at:"2026-11-29"};
  const records=new Map<string,JournalRecord>();
  const state={active:true,uploads:0,commits:0,stored:null as Blob|null,entry:null as CommittedCopy|null,lose:false,fail:false};
  const assertActive=async()=>{if(!state.active)throw Error("locked");};
  const p:LinkedCopyPorts={
    source:{assertActive,async readNote(){return {...note};},async listAttachments(){return [{id:"a",user_id:userId,note_id:noteId,name:"secret.pdf",mime_type:"application/pdf",size_bytes:2,storage_path:userId+"/a",created_at:"2026-11-29"}];},async download(){return new Blob([new Uint8Array([1,2])]);}},
    journal:{async add(r){if(records.has(r.id))throw Error("duplicate");records.set(r.id,r);},async get(id){return records.get(id);}},
    storage:{assertActive,async download(){return state.stored;},async uploadNew(_path,body){state.uploads++;state.stored=body;}},
    registry:{assertActive,async read(){return state.entry;},async commit(row,reference){state.commits++;if(state.fail)throw Error("failed");state.entry={row,reference};if(state.lose)throw Error("lost");}}
  };
  const journal:CleanableAttachmentJournal={...p.journal,async listKeys(prefix){return [...records.keys()].filter(k=>k.startsWith(prefix));},async removeIfUnchanged(expected,isActive){if(!isActive()||records.get(expected.id)!==expected)return false;return records.delete(expected.id);}};
  return {key,context,note,state,p,journal,records};
}
describe("linked encrypted note copies",()=>{
  test("retains legacy parser and creates encrypted V2 metadata linked to exact package",async()=>{
    const {key,context,state,p}=await fixture();
    expect(parseVaultNoteCopy(serializeVaultNoteCopy("legacy","<p>old</p>"))?.version).toBe(1);
    expect(await startLinkedNoteCopy(context,key,p)).toEqual({entryId:transferId,verifiedFileCount:1});
    const stored=state.entry!;
    expect(stored.row.notes).not.toContain("سر");
    const parsed=parseVaultNoteCopy((await decryptVaultField(stored.row.notes,"notes",key)).value);
    expect(parsed?.version).toBe(2);
    if(parsed?.version===2)expect(parsed.attachments.sha256).toBe(stored.reference.sha256);
    await resumeLinkedNoteCopy(userId,transferId,key,p);
    expect(state.uploads).toBe(1);expect(state.commits).toBe(1);
  });
  test("lost commit response is accepted only after verifying both records",async()=>{
    const {key,context,state,p}=await fixture();state.lose=true;
    await startLinkedNoteCopy(context,key,p);
    expect(state.commits).toBe(1);
  });
  test("failed commit can be resumed without duplicate upload",async()=>{
    const {key,context,state,p}=await fixture();state.fail=true;
    await expect(startLinkedNoteCopy(context,key,p)).rejects.toThrow();
    state.fail=false;await resumeLinkedNoteCopy(userId,transferId,key,p);
    expect(state.uploads).toBe(1);expect(state.commits).toBe(2);
  });
  test("source change or reference tampering blocks approval",async()=>{
    const {key,context,note,state,p}=await fixture();
    await startLinkedNoteCopy(context,key,p);
    note.content="changed";
    await expect(resumeLinkedNoteCopy(userId,transferId,key,p)).rejects.toThrow();
    note.content="<p>سر</p>";state.entry!.reference.sha256="0".repeat(64);
    await expect(resumeLinkedNoteCopy(userId,transferId,key,p)).rejects.toThrow();
  });
});

describe("read-only verification of committed snapshots",()=>{
  test("verifies even after source changes, without writes or local cleanup",async()=>{
    const f=await fixture();
    await startLinkedNoteCopy(f.context,f.key,f.p);
    f.note.content="new source";
    f.p.source.readNote=async()=>{throw Error("source unavailable");};
    const before={uploads:f.state.uploads,commits:f.state.commits,record:[...f.records.values()][0],entry:f.state.entry,body:f.state.stored};
    expect(await verifyCommittedJournal(userId,noteId,transferId,f.key,f.journal,f.p.registry,f.p.storage,()=>f.state.active)).toEqual({verifiedFileCount:1});
    expect(f.state.uploads).toBe(before.uploads);expect(f.state.commits).toBe(before.commits);
    expect([...f.records.values()][0]).toBe(before.record);expect(f.state.entry).toBe(before.entry);expect(f.state.stored).toBe(before.body);
  });
  test("cannot treat missing commit or damaged ciphertext as verified",async()=>{
    const f=await fixture();f.state.fail=true;
    await expect(startLinkedNoteCopy(f.context,f.key,f.p)).rejects.toThrow();
    await expect(verifyCommittedJournal(userId,noteId,transferId,f.key,f.journal,f.p.registry,f.p.storage,()=>f.state.active)).rejects.toThrow();
    f.state.fail=false;await resumeLinkedNoteCopy(userId,transferId,f.key,f.p);
    f.state.stored=new Blob([new Uint8Array([1])]);
    await expect(verifyCommittedJournal(userId,noteId,transferId,f.key,f.journal,f.p.registry,f.p.storage,()=>f.state.active)).rejects.toThrow();
    expect(f.records.size).toBe(1);expect(f.state.uploads).toBe(1);expect(f.state.commits).toBe(2);
  });
});
describe("safe local journal cleanup",()=>{
  test("cleans only verified committed staging, even if the original note changed",async()=>{
    const {key,context,note,state,p,journal,records}=await fixture();
    await startLinkedNoteCopy(context,key,p);note.content="new source";
    await cleanCommittedJournal(userId,noteId,transferId,key,journal,p.registry,p.storage,()=>state.active);
    expect(records.size).toBe(0);expect(state.entry).not.toBeNull();expect(state.stored).not.toBeNull();expect(state.uploads).toBe(1);expect(note.content).toBe("new source");
  });
  test("uncommitted or damaged remote package keeps local journal",async()=>{
    const f=await fixture();f.state.fail=true;
    await expect(startLinkedNoteCopy(f.context,f.key,f.p)).rejects.toThrow();
    await expect(cleanCommittedJournal(userId,noteId,transferId,f.key,f.journal,f.p.registry,f.p.storage,()=>f.state.active)).rejects.toThrow();
    expect(f.records.size).toBe(1);
    f.state.fail=false;await resumeLinkedNoteCopy(userId,transferId,f.key,f.p);
    f.state.stored=new Blob([new Uint8Array([1])]);
    await expect(cleanCommittedJournal(userId,noteId,transferId,f.key,f.journal,f.p.registry,f.p.storage,()=>f.state.active)).rejects.toThrow();
    expect(f.records.size).toBe(1);
  });
  test("wrong note, lock, or changed local record never remove staging",async()=>{
    const f=await fixture();await startLinkedNoteCopy(f.context,f.key,f.p);
    await expect(cleanCommittedJournal(userId,transferId,transferId,f.key,f.journal,f.p.registry,f.p.storage,()=>f.state.active)).rejects.toThrow();
    f.state.active=false;await expect(cleanCommittedJournal(userId,noteId,transferId,f.key,f.journal,f.p.registry,f.p.storage,()=>f.state.active)).rejects.toThrow();
    f.state.active=true;f.journal.removeIfUnchanged=async()=>false;
    await expect(cleanCommittedJournal(userId,noteId,transferId,f.key,f.journal,f.p.registry,f.p.storage,()=>f.state.active)).rejects.toThrow();
    expect(f.records.size).toBe(1);
  });
});
