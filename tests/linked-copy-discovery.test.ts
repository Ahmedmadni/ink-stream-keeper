import { describe,expect,test } from "bun:test";
import { listNoteTransferIds, discoverNoteTransfers } from "../src/features/notebook/linked-copy-discovery";
import { savePreparedAttachment,type DiscoverableAttachmentJournal,type JournalRecord } from "../src/features/notebook/vault-attachment-journal";
import { prepareAttachmentPackage } from "../src/features/notebook/vault-attachment-transfer";
const userId="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",noteId="33333333-3333-4333-8333-333333333333",transferId="44444444-4444-4444-8444-444444444444";
async function fixture(){
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const records=new Map<string,JournalRecord>();
  const store:DiscoverableAttachmentJournal={async add(r){records.set(r.id,r);},async get(id){return records.get(id);},async listKeys(prefix){return [...records.keys()].filter(id=>id.startsWith(prefix));}};
  const state={active:true};
  const assertActive=async()=>{if(!state.active)throw Error("locked");};
  for(const context of [{userId,noteId,transferId},{userId,noteId:other,transferId:other},{userId:other,noteId,transferId}])
    await savePreparedAttachment(await prepareAttachmentPackage([],context,key),"revision",key,store,assertActive);
  return {key,store,state,assertActive,records};
}
describe("note-specific transfer discovery",()=>{
  test("only finds the active account and current note",async()=>{
    const f=await fixture();
    expect(await listNoteTransferIds(userId,noteId,f.key,f.store,f.assertActive)).toEqual([transferId]);
    expect(await listNoteTransferIds(userId,other,f.key,f.store,f.assertActive)).toEqual([other]);
  });
  test("isolates unreadable metadata without deleting it or concealing valid transfers",async()=>{
    const f=await fixture();
    const broken=f.records.get(userId+"/"+other+".mfa")!;
    broken.ct=(broken.ct[0]==="A"?"B":"A")+broken.ct.slice(1);
    expect(await discoverNoteTransfers(userId,noteId,f.key,f.store,f.assertActive)).toEqual({matches:[transferId],unreadableCount:1});
    expect(f.records.size).toBe(3);
    await expect(listNoteTransferIds(userId,noteId,f.key,f.store,f.assertActive)).rejects.toThrow();
  });
  test("a lock or storage error aborts discovery instead of reporting damaged metadata",async()=>{
    const f=await fixture(),read=f.store.get;
    f.store.get=async(id)=>{f.state.active=false;return read(id);};
    await expect(discoverNoteTransfers(userId,noteId,f.key,f.store,f.assertActive)).rejects.toThrow("locked");
    f.state.active=true;
    f.store.get=async()=>{throw Error("storage unavailable");};
    await expect(discoverNoteTransfers(userId,noteId,f.key,f.store,f.assertActive)).rejects.toThrow("storage unavailable");
  });
  test("wrong key does not identify transfers and marks incomplete discovery",async()=>{
    const f=await fixture();
    const wrong=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
    expect(await discoverNoteTransfers(userId,noteId,wrong,f.store,f.assertActive)).toEqual({matches:[],unreadableCount:2});
  });
  test("lock or wrong encryption key fails closed",async()=>{
    const f=await fixture();f.state.active=false;
    await expect(listNoteTransferIds(userId,noteId,f.key,f.store,f.assertActive)).rejects.toThrow("locked");
    f.state.active=true;
    const wrong=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
    await expect(listNoteTransferIds(userId,noteId,wrong,f.store,f.assertActive)).rejects.toThrow();
  });
});
