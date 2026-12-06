import {expect,test} from "bun:test";
import {exportJournalBackup,importJournalBackup} from "../src/features/notebook/vault-journal-backup";
import {savePreparedAttachment,readPreparedAttachment,type JournalRecord,type AttachmentJournalStore} from "../src/features/notebook/vault-attachment-journal";
import {prepareAttachmentPackage} from "../src/features/notebook/vault-attachment-transfer";
const userId="11111111-1111-4111-8111-111111111111",noteId="22222222-2222-4222-8222-222222222222",transferId="33333333-3333-4333-8333-333333333333";
const active=async()=>{};
function store(){
 const records=new Map<string,JournalRecord>();
 const port:AttachmentJournalStore={async get(id){return records.get(id);},async add(r){if(records.has(r.id))throw Error("duplicate");records.set(r.id,r);}};
 return {records,port};
}
async function fixture(){
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const source=store(),destination=store();
 const prepared=await prepareAttachmentPackage([{id:"a",name:"private.pdf",mime:"application/pdf",bytes:new Uint8Array([1,2,3]).buffer}],{userId,noteId,transferId},key);
 await savePreparedAttachment(prepared,"secret-revision",key,source.port,active);
 const backup=await exportJournalBackup(userId,transferId,key,source.port,active);
 return {key,source,destination,prepared,backup};
}
test("restores exact encrypted package without exporting private metadata or replacing existing records",async()=>{
 const f=await fixture();
 const text=await f.backup.text();
 expect(text).not.toContain("private.pdf");expect(text).not.toContain("secret-revision");expect(text).not.toContain(noteId);
 expect(await importJournalBackup(f.backup,userId,f.key,f.destination.port,active)).toEqual({transferId,verifiedFileCount:1});
 const record=await readPreparedAttachment(userId,transferId,f.key,f.destination.port,active);
 expect(record.sourceRevision).toBe("secret-revision");
 expect(await record.prepared.body.arrayBuffer()).toEqual(await f.prepared.body.arrayBuffer());
 await expect(importJournalBackup(f.backup,userId,f.key,f.destination.port,active)).rejects.toThrow();
 expect(f.destination.records.size).toBe(1);expect(f.source.records.size).toBe(1);
});
test("refuses tampered or truncated backups, wrong account and wrong key without writing",async()=>{
 const f=await fixture();
 const bytes=new Uint8Array(await f.backup.arrayBuffer());bytes[bytes.length-1]^=1;
 const wrong=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 for(const backup of [new Blob([bytes]),f.backup.slice(0,10),f.backup.slice(0,f.backup.size-1)])
  await expect(importJournalBackup(backup,userId,f.key,f.destination.port,active)).rejects.toThrow();
 await expect(importJournalBackup(f.backup,noteId,f.key,f.destination.port,active)).rejects.toThrow();
 await expect(importJournalBackup(f.backup,userId,wrong,f.destination.port,active)).rejects.toThrow();
 expect(f.destination.records.size).toBe(0);
});
test("note-bound restore rejects another note and preserves the original record",async()=>{
 const f=await fixture();
 await expect(importJournalBackup(f.backup,userId,f.key,f.destination.port,active,transferId)).rejects.toThrow();
 expect(f.destination.records.size).toBe(0);
 expect(await importJournalBackup(f.backup,userId,f.key,f.destination.port,active,noteId)).toEqual({transferId,verifiedFileCount:1});
 const original=[...f.destination.records.values()][0];
 await expect(importJournalBackup(f.backup,userId,f.key,f.destination.port,active,noteId)).rejects.toThrow();
 expect([...f.destination.records.values()][0]).toBe(original);
});
test("export rejects mismatched transfer identity even with a valid encrypted record",async()=>{
 const f=await fixture();
 const record=[...f.source.records.values()][0];
 const bad:AttachmentJournalStore={async get(){return record;},async add(){throw Error("unexpected write");}};
 await expect(exportJournalBackup(userId,noteId,f.key,bad,active)).rejects.toThrow();
});
test("lock during validation prevents restoration",async()=>{
 const f=await fixture();let checks=0;
 await expect(importJournalBackup(f.backup,userId,f.key,f.destination.port,async()=>{if(++checks>=3)throw Error("locked");})).rejects.toThrow("locked");
 expect(f.destination.records.size).toBe(0);
});
