import { describe, expect, test } from "bun:test";
import { prepareAttachmentPackage, uploadAndVerifyAttachmentPackage, recoverAttachmentPackage, attachmentPackagePath, type AttachmentStoragePort } from "../src/features/notebook/vault-attachment-transfer";

const context = {userId:"11111111-1111-4111-8111-111111111111",noteId:"22222222-2222-4222-8222-222222222222",transferId:"33333333-3333-4333-8333-333333333333"};
const source = [{id:"file",name:"سري.pdf",mime:"application/pdf",bytes:new Uint8Array([0,255,2]).buffer}];
async function setup() {
  const key = await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const prepared = await prepareAttachmentPackage(source,context,key);
  const state = { stored: null as Blob | null, writes:0, reads:0, active:true, lostResponse:false, failDownload:false, failUpload:false, lockOnRead:false };
  const port: AttachmentStoragePort = {
    async assertActive() { if (!state.active) throw new Error("locked"); },
    async uploadNew(path,body) {
      expect(path).toBe(attachmentPackagePath(context));
      state.writes++;
      if (state.stored || state.failUpload) throw new Error("upload error");
      state.stored=body;
      if(state.lostResponse) throw new Error("lost response");
    },
    async download(path) {
      expect(path).toBe(attachmentPackagePath(context));
      state.reads++;
      if(state.failDownload) throw new Error("network");
      if(state.lockOnRead) state.active=false;
      return state.stored;
    }
  };
  return {key,prepared,state,port};
}
describe("vault ciphertext upload and recovery", () => {
  test("uploads once and verifies every retry by reading the same ciphertext", async () => {
    const {key,prepared,state,port}=await setup();
    const result=await uploadAndVerifyAttachmentPackage(prepared,key,port);
    expect(result).toEqual({path:attachmentPackagePath(context),verifiedFileCount:1});
    expect(await uploadAndVerifyAttachmentPackage(prepared,key,port)).toEqual(result);
    expect(state.writes).toBe(1);
    expect(await recoverAttachmentPackage(context,key,port)).toEqual(source);
  });
  test("recovers a lost response after committed upload", async () => {
    const {key,prepared,state,port}=await setup();
    state.lostResponse=true;
    expect((await uploadAndVerifyAttachmentPackage(prepared,key,port)).verifiedFileCount).toBe(1);
    expect(state.writes).toBe(1);
  });
  test("failed upload or network read cannot be reported as success", async () => {
    const {key,prepared,state,port}=await setup();
    state.failUpload=true;
    await expect(uploadAndVerifyAttachmentPackage(prepared,key,port)).rejects.toThrow();
    state.failDownload=true;
    await expect(uploadAndVerifyAttachmentPackage(prepared,key,port)).rejects.toThrow();
    expect(state.writes).toBe(1);
  });
  test("same path with different valid ciphertext is a conflict, never overwritten", async () => {
    const {key,prepared,state,port}=await setup();
    state.stored=(await prepareAttachmentPackage(source,context,key)).body;
    await expect(uploadAndVerifyAttachmentPackage(prepared,key,port)).rejects.toThrow();
    expect(state.writes).toBe(0);
  });
  test("lock during read blocks success and plaintext recovery", async () => {
    const {key,prepared,state,port}=await setup();
    state.stored=prepared.body;
    state.lockOnRead=true;
    await expect(uploadAndVerifyAttachmentPackage(prepared,key,port)).rejects.toThrow("locked");
    state.active=true;
    await expect(recoverAttachmentPackage(context,key,port)).rejects.toThrow("locked");
    expect(state.writes).toBe(0);
  });
  test("invalid prepared package cannot be uploaded", async () => {
    const {key,prepared,state,port}=await setup();
    await expect(uploadAndVerifyAttachmentPackage({...prepared,body:new Blob(["invalid"])},key,port)).rejects.toThrow();
    expect(state.writes).toBe(0);
    expect(state.reads).toBe(0);
  });
});
