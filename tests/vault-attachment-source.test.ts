import { describe,expect,test } from "bun:test";
import { captureAttachmentSource,prepareVerifiedSource,assertAttachmentSourceRevision,type SourceInventoryPort,type SourceAttachment } from "../src/features/notebook/vault-attachment-source";
import { decryptAttachments } from "../src/features/notebook/vault-attachments";
import { decodeAttachmentPackage } from "../src/features/notebook/vault-attachment-format";
const userId="11111111-1111-4111-8111-111111111111",noteId="22222222-2222-4222-8222-222222222222",transferId="33333333-3333-4333-8333-333333333333";
function fixture(){
  const note={id:noteId,user_id:userId,updated_at:"2026-11-29T00:00:00Z",title:"عنوان",content:"مذكرة"};
  const rows:SourceAttachment[]=["b","a"].map(id=>({id,user_id:userId,note_id:noteId,name:id+".pdf",mime_type:"application/pdf",size_bytes:2,storage_path:userId+"/"+id,created_at:note.updated_at}));
  const state={active:true,downloads:0,changed:false,mutateOnDownload:false,bytes:[1,2]};
  const port:SourceInventoryPort={
    async assertActive(){if(!state.active)throw Error("locked");},
    async readNote(){return {...note};},
    async listAttachments(){return rows.map(r=>({...r}));},
    async download(){state.downloads++;if(state.mutateOnDownload)note.title="changed";return new Blob([new Uint8Array(state.bytes)]);},
  };
  return {note,rows,state,port};
}
describe("authoritative vault attachment source inventory",()=>{
  test("stable digest independent of row order; exact source files encrypted",async()=>{
    const {rows,port}=fixture();
    const first=await captureAttachmentSource(userId,noteId,port);
    rows.reverse();
    expect((await captureAttachmentSource(userId,noteId,port)).revision).toBe(first.revision);
    const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
    const context={userId,noteId,transferId};
    const prepared=await prepareVerifiedSource(context,key,port);
    expect(prepared.sourceRevision).toBe(first.revision);
    expect(await decryptAttachments(decodeAttachmentPackage(await prepared.prepared.body.arrayBuffer()),context,key)).toEqual(first.files);
  });
  test("clears owned downloaded buffers after failed capture and revision-only verification",async()=>{
    const {note,port}=fixture();
    const buffers:ArrayBuffer[]=[];
    port.download=async()=>{
      const bytes=new Uint8Array([1,2]).buffer;
      buffers.push(bytes);
      const blob=new Blob([bytes]);
      Object.defineProperty(blob,"arrayBuffer",{value:async()=>bytes});
      return blob;
    };
    const first=await captureAttachmentSource(userId,noteId,port);
    expect(first.files.map(f=>Array.from(new Uint8Array(f.bytes)))).toEqual([[1,2],[1,2]]);
    buffers.length=0;
    await assertAttachmentSourceRevision(userId,noteId,first.revision,port);
    expect(buffers.map(b=>Array.from(new Uint8Array(b)))).toEqual([[0,0],[0,0]]);
    buffers.length=0;
    const read=port.readNote;let reads=0;
    port.readNote=async()=>{if(++reads===2)note.title="changed";return read();};
    await expect(captureAttachmentSource(userId,noteId,port)).rejects.toThrow();
    expect(buffers.map(b=>Array.from(new Uint8Array(b)))).toEqual([[0,0],[0,0]]);
  });
  test("detects same-size byte changes without updated_at changes",async()=>{
    const {state,port}=fixture();
    const first=await captureAttachmentSource(userId,noteId,port);
    state.bytes=[2,1];
    await expect(assertAttachmentSourceRevision(userId,noteId,first.revision,port)).rejects.toThrow();
  });
  test("detects added, removed, renamed files and changed note content",async()=>{
    const {note,rows,port}=fixture();
    const first=await captureAttachmentSource(userId,noteId,port);
    const row=rows.pop()!;
    await expect(assertAttachmentSourceRevision(userId,noteId,first.revision,port)).rejects.toThrow();
    rows.push(row);
    row.name="new.pdf";
    await expect(assertAttachmentSourceRevision(userId,noteId,first.revision,port)).rejects.toThrow();
    row.name=row.id+".pdf";note.content="new";
    await expect(assertAttachmentSourceRevision(userId,noteId,first.revision,port)).rejects.toThrow();
  });
  test("fails closed before download on foreign, duplicated or oversized rows",async()=>{
    const {rows,state,port}=fixture();
    rows[0].user_id=noteId;
    await expect(captureAttachmentSource(userId,noteId,port)).rejects.toThrow();
    rows[0].user_id=userId;rows[0].storage_path=rows[1].storage_path;
    await expect(captureAttachmentSource(userId,noteId,port)).rejects.toThrow();
    rows[0].storage_path=userId+"/b";rows[0].size_bytes=99*1024*1024;
    await expect(captureAttachmentSource(userId,noteId,port)).rejects.toThrow();
    expect(state.downloads).toBe(0);
  });
  test("rejects changed metadata during download, missing bytes and locked session",async()=>{
    const {state,port}=fixture();
    state.mutateOnDownload=true;
    await expect(captureAttachmentSource(userId,noteId,port)).rejects.toThrow();
    state.mutateOnDownload=false;state.bytes=[1];
    await expect(captureAttachmentSource(userId,noteId,port)).rejects.toThrow();
    state.active=false;
    await expect(captureAttachmentSource(userId,noteId,port)).rejects.toThrow("locked");
  });
});
