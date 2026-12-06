import {expect,test} from "bun:test";
import {sameAttachmentBytes} from "../src/features/notebook/vault-attachment-transfer";
import {encryptAttachments,decryptAttachments,verifyAttachmentPackage,clearAttachmentBytes} from "../src/features/notebook/vault-attachments";
const context={userId:"11111111-1111-4111-8111-111111111111",noteId:"22222222-2222-4222-8222-222222222222",transferId:"33333333-3333-4333-8333-333333333333"};
async function fixture(){
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const files=[{id:"a",name:"first.txt",mime:"text/plain",bytes:new Uint8Array([1,2,3]).buffer},{id:"b",name:"second.bin",mime:"application/octet-stream",bytes:new Uint8Array([4,5,6]).buffer},{id:"c",name:"empty.txt",mime:"text/plain",bytes:new ArrayBuffer(0)}];
 return {key,files,pack:await encryptAttachments(files,context,key)};
}
test("verification counts all authenticated attachments without returning plaintext; recovery remains unchanged",async()=>{
 const {key,files,pack}=await fixture();
 expect(await verifyAttachmentPackage(pack,context,key)).toBe(3);
 const recovered=await decryptAttachments(pack,context,key);
 try{expect(recovered).toEqual(files);}finally{clearAttachmentBytes(recovered);}
 expect(await verifyAttachmentPackage(pack,context,key)).toBe(3);
 expect(new Uint8Array(files[0].bytes)).toEqual(new Uint8Array([1,2,3]));
});
test("verification rejects late ciphertext corruption, reordering and foreign context",async()=>{
 const {key,pack}=await fixture();
 const last=pack.files[2].ciphertext.slice(0);
 new Uint8Array(last)[0]^=1;
 const damaged={...pack,files:[...pack.files.slice(0,2),{...pack.files[2],ciphertext:last}]};
 await expect(verifyAttachmentPackage(damaged,context,key)).rejects.toThrow();
 await expect(verifyAttachmentPackage({...pack,files:[pack.files[1],pack.files[0],pack.files[2]]},context,key)).rejects.toThrow();
 await expect(verifyAttachmentPackage(pack,{...context,noteId:context.transferId},key)).rejects.toThrow();
 const wrong=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 await expect(verifyAttachmentPackage(pack,context,wrong)).rejects.toThrow();
});
test("empty package is authenticated rather than skipped",async()=>{
 const {key}=await fixture();
 const empty=await encryptAttachments([],context,key);
 expect(await verifyAttachmentPackage(empty,context,key)).toBe(0);
 const damaged=empty.manifest.ciphertext.slice(0);new Uint8Array(damaged)[0]^=1;
 await expect(verifyAttachmentPackage({...empty,manifest:{...empty.manifest,ciphertext:damaged}},context,key)).rejects.toThrow();
});

const CHUNK=256*1024;
const active=async()=>{};
test("exact chunk comparison covers empty, boundary and partial final chunks",async()=>{
 for(const size of [0,1,CHUNK-1,CHUNK,CHUNK+1,2*CHUNK+17]){
  const bytes=new Uint8Array(size).fill(73);
  const original=new Blob([bytes]);
  expect(await sameAttachmentBytes(original,new Blob([bytes]),active)).toBe(true);
  expect(await sameAttachmentBytes(original,new Blob([new Uint8Array(size+1)]),active)).toBe(false);
  if(size>0){
   for(const offset of new Set([0,Math.min(CHUNK-1,size-1),Math.min(CHUNK,size-1),size-1])){
    const changed=bytes.slice();changed[offset]^=1;
    expect(await sameAttachmentBytes(original,new Blob([changed]),active)).toBe(false);
   }
  }
 }
});
test("comparison never reads more than a chunk at once and rejects a locked session",async()=>{
 const size=2*CHUNK+17;
 const reads:number[]=[];
 class TrackedBlob extends Blob {
  override slice(start?:number,end?:number,contentType?:string):Blob {
   const part=super.slice(start,end,contentType);
   reads.push(part.size);
   return part;
  }
  override async arrayBuffer():Promise<ArrayBuffer>{throw Error("Unexpected complete read");}
 }
 const a=new TrackedBlob([new Uint8Array(size)]),b=new TrackedBlob([new Uint8Array(size)]);
 expect(await sameAttachmentBytes(a,b,active)).toBe(true);
 expect(reads).toEqual([CHUNK,CHUNK,CHUNK,CHUNK,17,17]);
 reads.length=0;
 let checks=0;
 await expect(sameAttachmentBytes(a,b,async()=>{if(++checks===2)throw Error("locked");})).rejects.toThrow("locked");
 expect(reads).toEqual([CHUNK]);
});
