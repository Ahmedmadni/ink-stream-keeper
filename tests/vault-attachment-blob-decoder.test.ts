import {expect,test} from "bun:test";
import {decodeAttachmentBlob,decodeAttachmentPackage,encodeAttachmentPackage,MAX_VAULT_PACKAGE_BYTES} from "../src/features/notebook/vault-attachment-format";
import {encryptAttachments,decryptAttachments,verifyAttachmentPackage} from "../src/features/notebook/vault-attachments";
const context={userId:"11111111-1111-4111-8111-111111111111",noteId:"22222222-2222-4222-8222-222222222222",transferId:"33333333-3333-4333-8333-333333333333"};
const active=async()=>{};
async function fixture(){
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
 const files=[{id:"a",name:"large.bin",mime:"application/octet-stream",bytes:new Uint8Array(512*1024).fill(19).buffer},{id:"b",name:"empty.txt",mime:"text/plain",bytes:new ArrayBuffer(0)}];
 const bytes=encodeAttachmentPackage(await encryptAttachments(files,context,key));
 return {key,files,bytes};
}
test("Blob decoder matches legacy MFA1 parser without a whole-package read",async()=>{
 const {key,files,bytes}=await fixture();
 const reads:number[]=[];
 class TrackedBlob extends Blob{
  override slice(start?:number,end?:number,contentType?:string):Blob{
   const part=super.slice(start,end,contentType);
   reads.push(part.size);
   return part;
  }
  override async arrayBuffer():Promise<ArrayBuffer>{throw Error("Unexpected whole-package read");}
 }
 const decoded=await decodeAttachmentBlob(new TrackedBlob([bytes]),active);
 expect(decoded).toEqual(decodeAttachmentPackage(bytes));
 expect(reads.slice(0,5)).toEqual([5,16,16,16,16]);
 expect(reads.every(size=>size<bytes.byteLength)).toBe(true);
 expect(await verifyAttachmentPackage(decoded,context,key)).toBe(2);
 expect(await decryptAttachments(decoded,context,key)).toEqual(files);
});
test("rejects malformed headers, frame lengths, truncated and trailing data",async()=>{
 const {bytes}=await fixture();
 const magic=bytes.slice(0);new Uint8Array(magic)[0]^=1;
 const count=bytes.slice(0);new Uint8Array(count)[4]=33;
 const length=bytes.slice(0);new DataView(length).setUint32(17,MAX_VAULT_PACKAGE_BYTES,false);
 for(const blob of [new Blob([magic]),new Blob([count]),new Blob([length]),new Blob([bytes.slice(0,4)]),new Blob([bytes.slice(0,20)]),new Blob([bytes.slice(0,-1)]),new Blob([bytes,new Uint8Array(1)])]){
  await expect(decodeAttachmentBlob(blob,active)).rejects.toThrow();
 }
});
test("checks session before each read and before returning decoded data",async()=>{
 const {bytes}=await fixture();
 let checks=0;
 await expect(decodeAttachmentBlob(new Blob([bytes]),async()=>{if(++checks===4)throw Error("locked");})).rejects.toThrow("locked");
 const blob=new Blob([bytes]);checks=0;
 await decodeAttachmentBlob(blob,async()=>{checks++;});
 const finalCheck=checks;checks=0;
 await expect(decodeAttachmentBlob(blob,async()=>{if(++checks===finalCheck)throw Error("locked");})).rejects.toThrow("locked");
});
test("structural parsing cannot substitute for authentication",async()=>{
 const {key,bytes}=await fixture();
 const changed=bytes.slice(0);new Uint8Array(changed)[changed.byteLength-1]^=1;
 const parsed=await decodeAttachmentBlob(new Blob([changed]),active);
 await expect(verifyAttachmentPackage(parsed,context,key)).rejects.toThrow();
});
