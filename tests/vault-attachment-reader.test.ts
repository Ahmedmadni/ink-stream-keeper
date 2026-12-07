import { describe,expect,test } from "bun:test";
import { readLinkedAttachments,verifyLinkedAttachments,openLinkedAttachmentCatalog,clearAttachmentBytes,attachmentPreviewKind } from "../src/features/notebook/vault-attachment-reader";
import { prepareAttachmentPackage } from "../src/features/notebook/vault-attachment-transfer";
import { serializeLinkedVaultNoteCopy,type LinkedVaultNoteCopy } from "../src/features/notebook/vault-note";
import { encryptVaultField } from "../src/lib/vault-crypto";
import { digest } from "../src/features/backup/format";
const userId="11111111-1111-4111-8111-111111111111",noteId="22222222-2222-4222-8222-222222222222",transferId="33333333-3333-4333-8333-333333333333";
async function fixture(){
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const p=await prepareAttachmentPackage([{id:"file",name:"secret.txt",mime:"text/plain",bytes:new TextEncoder().encode("سر").buffer}],{userId,noteId,transferId},key);
  const copy:LinkedVaultNoteCopy={version:2,title:"مذكرة",content:"<p>سر</p>",copiedAt:"2026-11-29T00:00:00Z",attachments:{noteId,transferId,count:1,size:p.body.size,sha256:await digest(new Uint8Array(await p.body.arrayBuffer()))}};
  const state={active:true,body:p.body,reads:0};
  const saved={row:{id:transferId,user_id:userId,notes:await encryptVaultField(serializeLinkedVaultNoteCopy(copy),"notes",key),label:"",username:"",url:"",password_iv:"",password_ct:""},reference:{transferId,vaultEntryId:transferId,size:p.body.size,sha256:copy.attachments.sha256,createdAt:copy.copiedAt}};
  const assertActive=async()=>{if(!state.active)throw Error("locked");};
  const registry={assertActive,async read(){return saved;}};
  const storage={assertActive,async download(){state.reads++;return state.body;},async uploadNew(){throw Error("read only");}};
  return {key,copy,state,saved,registry,storage,read:()=>readLinkedAttachments(userId,transferId,copy,key,registry,storage)};
}
describe("linked attachment reader",()=>{
  test("checks durable link and returns authenticated bytes; clears buffers",async()=>{
    const f=await fixture();const files=await f.read();
    expect(new TextDecoder().decode(files[0].bytes)).toBe("سر");
    expect(attachmentPreviewKind(files[0])).toBe("text");
    clearAttachmentBytes(files);expect(new Uint8Array(files[0].bytes).every(v=>v===0)).toBe(true);
  });
  test("read-only verification uses local guards between frames and rejects tampering",async()=>{
    const f=await fixture();
    let localChecks=0;
    const storage={...f.storage,assertLocalActive:async()=>{localChecks++;if(!f.state.active)throw Error("locked");}};
    const verify=()=>verifyLinkedAttachments(userId,transferId,f.copy,f.key,f.registry,storage);
    expect(await verify()).toBe(1);
    expect(localChecks).toBeGreaterThan(4);
    const bytes=new Uint8Array(await f.state.body.arrayBuffer());bytes[bytes.length-1]^=1;
    f.state.body=new Blob([bytes]);
    await expect(verify()).rejects.toThrow();
    const g=await fixture();
    await expect(verifyLinkedAttachments(userId,transferId,g.copy,g.key,g.registry,{...g.storage,assertLocalActive:async()=>{throw Error("locked");}})).rejects.toThrow("locked");
  });
  test("verified catalog returns metadata only and opens one file without downloading again",async()=>{
    const f=await fixture();
    const catalog=await openLinkedAttachmentCatalog(userId,transferId,f.copy,f.key,f.registry,f.storage);
    expect(catalog.summaries).toEqual([{id:"file",name:"secret.txt",mime:"text/plain",size:4}]);
    expect(f.state.reads).toBe(1);
    const selected=await catalog.open("file");
    expect(new TextDecoder().decode(selected.bytes)).toBe("سر");
    clearAttachmentBytes([selected]);
    const next=await catalog.open("file");
    expect(new TextDecoder().decode(next.bytes)).toBe("سر");
    clearAttachmentBytes([next]);
    expect(f.state.reads).toBe(1);
    await expect(catalog.open("unknown")).rejects.toThrow();
    f.state.active=false;
    await expect(catalog.open("file")).rejects.toThrow("locked");
  });
  test("catalog refuses a corrupted linked package before showing metadata",async()=>{
    const f=await fixture();
    const bytes=new Uint8Array(await f.state.body.arrayBuffer());bytes[bytes.length-1]^=1;
    f.state.body=new Blob([bytes]);
    await expect(openLinkedAttachmentCatalog(userId,transferId,f.copy,f.key,f.registry,f.storage)).rejects.toThrow();
  });
  test("wrong reference or owner rejects before download",async()=>{
    const f=await fixture();f.saved.reference.sha256="0".repeat(64);
    await expect(f.read()).rejects.toThrow();expect(f.state.reads).toBe(0);
    f.saved.reference.sha256=f.copy.attachments.sha256;f.saved.row.user_id=noteId;
    await expect(f.read()).rejects.toThrow();expect(f.state.reads).toBe(0);
  });
  test("tampered same-size bytes and lock during read are rejected",async()=>{
    const f=await fixture();const bytes=new Uint8Array(await f.state.body.arrayBuffer());bytes[bytes.length-1]^=1;f.state.body=new Blob([bytes]);
    await expect(f.read()).rejects.toThrow();
    const g=await fixture();g.storage.download=async()=>{g.state.active=false;return g.state.body;};
    await expect(g.read()).rejects.toThrow("locked");
  });
  test("active document formats never enter inline preview",()=>{
    const file={id:"x",name:"x.png",mime:"image/svg+xml",bytes:new TextEncoder().encode("<svg/>").buffer};
    expect(attachmentPreviewKind(file)).toBe("unsupported");
    expect(attachmentPreviewKind({...file,mime:"image/png"})).toBe("unsupported");
    expect(attachmentPreviewKind({...file,mime:"application/pdf"})).toBe("unsupported");
  });
});

test("PDF and audio require an explicit matching MIME and signature",()=>{
  const f=(mime:string,bytes:number[])=>({id:"a",name:"file",mime,bytes:new Uint8Array(bytes).buffer});
  expect(attachmentPreviewKind(f("application/pdf",[37,80,68,70,45]))).toBe("pdf");
  expect(attachmentPreviewKind(f("audio/wav",[82,73,70,70,0,0,0,0,87,65,86,69]))).toBe("audio");
  expect(attachmentPreviewKind(f("audio/ogg",[79,103,103,83]))).toBe("audio");
  expect(attachmentPreviewKind(f("audio/webm",[26,69,223,163]))).toBe("audio");
  expect(attachmentPreviewKind(f("audio/mp4",[0,0,0,12,102,116,121,112,0,0,0,0]))).toBe("audio");
  expect(attachmentPreviewKind(f("audio/wav",[82,73,70,70]))).toBe("unsupported");
  expect(attachmentPreviewKind(f("text/html",[37,80,68,70,45]))).toBe("unsupported");
});
