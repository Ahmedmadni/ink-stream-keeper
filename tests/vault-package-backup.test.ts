import { describe,expect,test } from "bun:test";
import { collectVaultPackageBackup,restoreVaultPackageBackup,validateVaultPackageBackup,type VaultPackageBackupPort } from "../src/features/backup/vault-packages";
import { prepareAttachmentPackage } from "../src/features/notebook/vault-attachment-transfer";
import { digest,MAX_ATTACHMENT_BYTES } from "../src/features/backup/format";
import { ACCOUNT,NOTE } from "./backup-fixture";
const transferId="44444444-4444-4444-8444-444444444444";
async function setup(){
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const p=await prepareAttachmentPackage([{id:"file",name:"secret.pdf",mime:"application/pdf",bytes:new Uint8Array([1,2,3]).buffer}],{userId:ACCOUNT,noteId:NOTE,transferId},key);
  const bytes=new Uint8Array(await p.body.arrayBuffer());
  const ref={transferId,size:bytes.byteLength,sha256:await digest(bytes)};
  const path=ACCOUNT+"/"+transferId+".mfa";
  const store=new Map([[path,bytes]]);
  const state={writes:0,active:true,lost:false,reads:0};
  const port:VaultPackageBackupPort={
    async assertAccount(){if(!state.active)throw Error("account");},
    async download(path){state.reads++;return store.get(path)??null;},
    async uploadNew(path,bytes){state.writes++;if(store.has(path))throw Error("exists");store.set(path,bytes);if(state.lost)throw Error("lost");}
  };
  const files=await collectVaultPackageBackup(ACCOUNT,[ref],0,port);
  return {ref,files,bytes,path,store,state,port};
}
describe("encrypted vault package backup staging",()=>{
  test("collects ciphertext and restores exact bytes; retry never overwrites",async()=>{
    const {ref,files,bytes,path,store,state,port}=await setup();
    expect(JSON.stringify(files)).not.toContain("secret.pdf");
    store.clear();
    await restoreVaultPackageBackup(ACCOUNT,[ref],files,0,port);
    await restoreVaultPackageBackup(ACCOUNT,[ref],files,0,port);
    expect(store.get(path)).toEqual(bytes);expect(state.writes).toBe(1);
  });
  test("missing, duplicated, unexpected or tampered packages fail before writes",async()=>{
    const {ref,files,state,port,store}=await setup();
    store.clear();state.reads=0;
    for(const candidate of [[],[...files,...files],[{...files[0],data:"AAAA"}],[{...files[0],sha256:"0".repeat(64)}]])
      await expect(restoreVaultPackageBackup(ACCOUNT,[ref],candidate,0,port)).rejects.toThrow();
    expect(state.writes).toBe(0);expect(state.reads).toBe(0);
  });
  test("rejects conflicting existing ciphertext and incomplete export",async()=>{
    const {ref,files,path,store,state,port}=await setup();
    store.set(path,new Uint8Array([1]));
    await expect(restoreVaultPackageBackup(ACCOUNT,[ref],files,0,port)).rejects.toThrow();
    expect(state.writes).toBe(0);
    store.clear();
    await expect(collectVaultPackageBackup(ACCOUNT,[ref],0,port)).rejects.toThrow();
  });
  test("shared attachment budget and strict transfer IDs",async()=>{
    const {ref,files,port}=await setup();
    await expect(validateVaultPackageBackup([ref],files,MAX_ATTACHMENT_BYTES)).rejects.toThrow();
    await expect(collectVaultPackageBackup(ACCOUNT,[{...ref,transferId:"../other"}],0,port)).rejects.toThrow();
    await expect(collectVaultPackageBackup(ACCOUNT,[ref,ref],0,port)).rejects.toThrow();
  });
  test("ambiguous upload response requires read-back; account change blocks operation",async()=>{
    const {ref,files,store,state,port}=await setup();
    store.clear();state.lost=true;
    await restoreVaultPackageBackup(ACCOUNT,[ref],files,0,port);
    expect(state.writes).toBe(1);
    state.active=false;
    await expect(restoreVaultPackageBackup(ACCOUNT,[ref],files,0,port)).rejects.toThrow("account");
  });
});
