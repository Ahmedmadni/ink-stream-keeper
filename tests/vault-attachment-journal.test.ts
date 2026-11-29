import { describe, expect, test } from "bun:test";
import { prepareAttachmentPackage, type AttachmentStoragePort } from "../src/features/notebook/vault-attachment-transfer";
import { savePreparedAttachment, readPreparedAttachment, resumePreparedAttachment, type JournalRecord, type AttachmentJournalStore } from "../src/features/notebook/vault-attachment-journal";
const userId="11111111-1111-4111-8111-111111111111",noteId="22222222-2222-4222-8222-222222222222",transferId="33333333-3333-4333-8333-333333333333";
const sourceRevision="private-revision";
async function setup() {
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const prepared=await prepareAttachmentPackage([{id:"a",name:"secret.pdf",mime:"application/pdf",bytes:new Uint8Array([1,2,3]).buffer}],{userId,noteId,transferId},key);
  const records=new Map<string,JournalRecord>();
  const store: AttachmentJournalStore = {
    async add(record) { if(records.has(record.id)) throw new Error("duplicate"); records.set(record.id,structuredClone(record)); },
    async get(id) { const value=records.get(id); return value ? structuredClone(value) : undefined; },
  };
  const state={active:true,revision:sourceRevision,stored:null as Blob|null,writes:0,changeOnUpload:false};
  const port: AttachmentStoragePort={
    async assertActive(){if(!state.active)throw new Error("locked");},
    async download(){return state.stored;},
    async uploadNew(_path,body){state.writes++;state.stored=body;if(state.changeOnUpload)state.revision="new";},
  };
  const active=()=>port.assertActive();
  const check=async(id:string,rev:string)=>{if(id!==noteId||rev!==state.revision)throw new Error("conflict");};
  return {key,prepared,records,store,state,port,active,check};
}
describe("durable encrypted attachment journal",()=>{
  test("stores ciphertext and encrypted revision; exact bytes survive a reopened store",async()=>{
    const {key,prepared,records,store,active}=await setup();
    await savePreparedAttachment(prepared,sourceRevision,key,store,active);
    const record=[...records.values()][0];
    expect(JSON.stringify(record)).not.toContain(noteId);
    expect(JSON.stringify(record)).not.toContain(sourceRevision);
    expect(JSON.stringify(record)).not.toContain("secret.pdf");
    const read=await readPreparedAttachment(userId,transferId,key,store,active);
    expect(read.sourceRevision).toBe(sourceRevision);
    expect(await read.prepared.body.arrayBuffer()).toEqual(await prepared.body.arrayBuffer());
  });
  test("duplicate journal record cannot replace the original",async()=>{
    const {key,prepared,store,active}=await setup();
    await savePreparedAttachment(prepared,sourceRevision,key,store,active);
    await expect(savePreparedAttachment(prepared,"new",key,store,active)).rejects.toThrow("duplicate");
    expect((await readPreparedAttachment(userId,transferId,key,store,active)).sourceRevision).toBe(sourceRevision);
  });
  test("resumes same package without repeated upload",async()=>{
    const {key,prepared,store,active,port,state,check}=await setup();
    await savePreparedAttachment(prepared,sourceRevision,key,store,active);
    await resumePreparedAttachment(userId,transferId,key,store,port,check);
    await resumePreparedAttachment(userId,transferId,key,store,port,check);
    expect(state.writes).toBe(1);
  });
  test("rejects changed revision before upload and after upload",async()=>{
    const {key,prepared,store,active,port,state,check}=await setup();
    await savePreparedAttachment(prepared,sourceRevision,key,store,active);
    state.revision="new";
    await expect(resumePreparedAttachment(userId,transferId,key,store,port,check)).rejects.toThrow("conflict");
    expect(state.writes).toBe(0);
    state.revision=sourceRevision;state.changeOnUpload=true;
    await expect(resumePreparedAttachment(userId,transferId,key,store,port,check)).rejects.toThrow("conflict");
    expect(state.writes).toBe(1);
    expect((await readPreparedAttachment(userId,transferId,key,store,active)).sourceRevision).toBe(sourceRevision);
  });
  test("wrong account, locked session or tampered metadata cannot resume",async()=>{
    const {key,prepared,records,store,active,state}=await setup();
    await savePreparedAttachment(prepared,sourceRevision,key,store,active);
    await expect(readPreparedAttachment(noteId,transferId,key,store,active)).rejects.toThrow();
    state.active=false;
    await expect(readPreparedAttachment(userId,transferId,key,store,active)).rejects.toThrow("locked");
    state.active=true;
    const record=[...records.values()][0];record.ct=(record.ct[0]==="A"?"B":"A")+record.ct.slice(1);
    await expect(readPreparedAttachment(userId,transferId,key,store,active)).rejects.toThrow();
  });
});
