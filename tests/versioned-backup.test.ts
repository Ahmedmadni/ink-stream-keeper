import { describe,expect,test } from "bun:test";
import { exportVersionedBackup,previewVersionedBackup,restoreVersionedBackup,type VersionedBackupPort } from "../src/features/backup/versioned-service";
import { ACCOUNT,OTHER,NOTE,fixture } from "./backup-fixture";
import { prepareAttachmentPackage } from "../src/features/notebook/vault-attachment-transfer";
import { digest } from "../src/features/backup/format";
const password="safe backup password 2026";
async function setup() {
  const ordinary=fixture(), entry="44444444-4444-4444-8444-444444444444",transferId="55555555-5555-4555-8555-555555555555";
  ordinary.tables.vault_settings.push({user_id:ACCOUNT,kdf_salt:"salt",verifier_iv:"iv",verifier_ct:"ct",created_at:ordinary.createdAt,updated_at:ordinary.createdAt});
  ordinary.tables.vault_entries.push({id:entry,user_id:ACCOUNT,category_id:null,label:"entry",username:"",url:"",notes:"",password_iv:"iv",password_ct:"ct",created_at:ordinary.createdAt,updated_at:ordinary.createdAt});
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const pkg=await prepareAttachmentPackage([],{userId:ACCOUNT,noteId:NOTE,transferId},key);
  const bytes=new Uint8Array(await pkg.body.arrayBuffer()),path=ACCOUNT+"/"+transferId+".mfa";
  const snapshot={version:2,accountId:ACCOUNT,createdAt:ordinary.createdAt,tables:ordinary.tables,vaultPackages:[{transferId,vaultEntryId:entry,size:bytes.length,sha256:await digest(bytes),createdAt:ordinary.createdAt}]};
  const storage=new Map([[path,bytes]]);
  const state={v2:true,active:true,writes:0,restoreV1:0,restoreV2:0,legacyReads:0,failProbe:false};
  const assertAccount=async()=>{if(!state.active)throw Error("account");};
  const port:VersionedBackupPort={
    assertAccount,
    async supportsV2(){if(state.failProbe)throw Error("network");return state.v2;},
    async snapshot(){state.legacyReads++;return ordinary;},
    async snapshotV2(){return snapshot;},
    async download(){return null;},
    async upload(){throw Error("unexpected ordinary upload");},
    async restore(){state.restoreV1++;return {inserted:0,skipped:1};},
    vaultPackages:{assertAccount,async download(path){return storage.get(path)??null;},async uploadNew(path,bytes){state.writes++;storage.set(path,bytes);}},
    async restoreV2(){state.restoreV2++;return {inserted:1,skipped:0};}
  };
  return {port,state,storage,path};
}
describe("versioned backup workflow",()=>{
  test("v2 export preview restore and retry with exact ciphertext",async()=>{
    const {port,state,storage,path}=await setup();
    const text=await exportVersionedBackup(port,ACCOUNT,password);
    const b=await previewVersionedBackup(text,password,ACCOUNT);
    expect(b.version).toBe(2);
    storage.clear();
    await restoreVersionedBackup(port,b,ACCOUNT);await restoreVersionedBackup(port,b,ACCOUNT);
    expect(storage.has(path)).toBe(true);expect(state.writes).toBe(1);expect(state.restoreV2).toBe(2);expect(state.restoreV1).toBe(0);
  },15000);
  test("explicit legacy capability supports v1, never downgrades on failure",async()=>{
    const {port,state}=await setup();state.v2=false;
    const text=await exportVersionedBackup(port,ACCOUNT,password);
    const b=await previewVersionedBackup(text,password,ACCOUNT);
    expect(b.version).toBe(1);await restoreVersionedBackup(port,b,ACCOUNT);expect(state.restoreV1).toBe(1);
    state.failProbe=true;
    await expect(exportVersionedBackup(port,ACCOUNT,password)).rejects.toThrow("network");
    expect(state.legacyReads).toBe(1);
  },15000);
  test("missing backend capability and foreign account stop before staging",async()=>{
    const {port,state,storage}=await setup();
    const b=await previewVersionedBackup(await exportVersionedBackup(port,ACCOUNT,password),password,ACCOUNT);
    state.v2=false;storage.clear();
    await expect(restoreVersionedBackup(port,b,ACCOUNT)).rejects.toThrow();
    await expect(restoreVersionedBackup(port,b,OTHER)).rejects.toThrow();
    expect(state.writes).toBe(0);expect(state.restoreV2).toBe(0);
  },15000);
  test("missing or conflicting package never commits database references",async()=>{
    const {port,state,storage,path}=await setup();
    const b=await previewVersionedBackup(await exportVersionedBackup(port,ACCOUNT,password),password,ACCOUNT);
    storage.set(path,new Uint8Array([1]));
    await expect(restoreVersionedBackup(port,b,ACCOUNT)).rejects.toThrow();
    expect(state.restoreV2).toBe(0);expect(state.writes).toBe(0);
    storage.clear();
    await expect(exportVersionedBackup(port,ACCOUNT,password)).rejects.toThrow();
    expect(state.legacyReads).toBe(0);
  },15000);
});
