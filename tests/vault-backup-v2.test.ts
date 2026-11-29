import { describe, expect, test } from "bun:test";
import { parseSnapshotV2, composeBackupV2, validateBackupV2 } from "../src/features/backup/vault-backup-v2";
import { prepareAttachmentPackage } from "../src/features/notebook/vault-attachment-transfer";
import { digest } from "../src/features/backup/format";
import { ACCOUNT, OTHER, NOTE, fixture } from "./backup-fixture";
const entry="44444444-4444-4444-8444-444444444444", transfer="55555555-5555-4555-8555-555555555555";
async function setup() {
  const ordinary=fixture();
  ordinary.tables.vault_settings.push({user_id:ACCOUNT,kdf_salt:"salt",verifier_iv:"iv",verifier_ct:"ct",created_at:ordinary.createdAt,updated_at:ordinary.createdAt});
  ordinary.tables.vault_entries.push({id:entry,user_id:ACCOUNT,category_id:null,label:"entry",username:"",url:"",notes:"",password_iv:"iv",password_ct:"ct",created_at:ordinary.createdAt,updated_at:ordinary.createdAt});
  const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  const p=await prepareAttachmentPackage([],{userId:ACCOUNT,noteId:NOTE,transferId:transfer},key);
  const bytes=new Uint8Array(await p.body.arrayBuffer());
  const link={transferId:transfer,vaultEntryId:entry,size:bytes.length,sha256:await digest(bytes),createdAt:ordinary.createdAt};
  const snap={version:2,accountId:ACCOUNT,createdAt:ordinary.createdAt,tables:ordinary.tables,vaultPackages:[link]};
  const port={async assertAccount(){},async download(){return bytes;},async uploadNew(){throw Error("not allowed");}};
  return {ordinary,snap,link,port};
}
describe("vault v2 backup snapshot validation",()=>{
  test("composes complete package data and validates account and bytes",async()=>{
    const {ordinary,snap,port}=await setup();
    const b=await composeBackupV2(snap,ordinary,port);
    expect(b.version).toBe(2);expect(b.vaultFiles).toHaveLength(1);
    expect(await validateBackupV2(b,ACCOUNT)).toEqual(b);
    await expect(validateBackupV2(b,OTHER)).rejects.toThrow();
    await expect(validateBackupV2({...b,vaultFiles:[]},ACCOUNT)).rejects.toThrow();
  });
  test("rejects orphan, duplicate and cross-account reference snapshots",async()=>{
    const {snap,link}=await setup();
    expect(()=>parseSnapshotV2({...snap,vaultPackages:[{...link,vaultEntryId:NOTE}]},ACCOUNT)).toThrow();
    expect(()=>parseSnapshotV2({...snap,vaultPackages:[link,link]},ACCOUNT)).toThrow();
    expect(()=>parseSnapshotV2(snap,OTHER)).toThrow();
  });
  test("does not combine two different source snapshots",async()=>{
    const {ordinary,snap,port}=await setup();
    const altered=structuredClone(ordinary);altered.tables.notes[0].title="changed";
    await expect(composeBackupV2(snap,altered,port)).rejects.toThrow();
  });
});
