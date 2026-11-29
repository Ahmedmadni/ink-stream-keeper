import { z } from "zod";
import { decode64, digest, encode64, MAX_ATTACHMENT_BYTES } from "./format";
import { decodeAttachmentPackage, MAX_VAULT_PACKAGE_BYTES } from "../notebook/vault-attachment-format";

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const refSchema = z.object({
  transferId: uuid, size: z.number().int().positive().max(MAX_VAULT_PACKAGE_BYTES),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
}).strict();
const fileSchema = refSchema.extend({ data: z.string() }).strict();
export type VaultPackageReference = z.infer<typeof refSchema>;
export type VaultPackageBackupFile = z.infer<typeof fileSchema>;
export interface VaultPackageBackupPort {
  assertAccount(): Promise<void>;
  download(path: string): Promise<Uint8Array<ArrayBuffer> | null>;
  uploadNew(path: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>;
}
function pathFor(accountId:string,transferId:string) {
  return uuid.parse(accountId)+"/"+uuid.parse(transferId)+".mfa";
}
function references(input: readonly VaultPackageReference[], ordinaryBytes:number) {
  if (!Number.isSafeInteger(ordinaryBytes)||ordinaryBytes<0||ordinaryBytes>MAX_ATTACHMENT_BYTES||input.length>1000)
    throw Error("Invalid backup package limits");
  const refs=input.map(x=>refSchema.parse(x));
  if(new Set(refs.map(x=>x.transferId)).size!==refs.length||
    refs.reduce((n,r)=>n+r.size,ordinaryBytes)>MAX_ATTACHMENT_BYTES)
    throw Error("Duplicate or oversized backup packages");
  return refs;
}
async function validateBytes(bytes:Uint8Array<ArrayBuffer>,ref:VaultPackageReference) {
  if(bytes.byteLength!==ref.size||await digest(bytes)!==ref.sha256)
    throw Error("Vault backup package is missing or changed");
  // Framing check only. Actual authenticated recovery still needs the vault key.
  decodeAttachmentPackage(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
}

/** The reference list must come from the authoritative committed vault snapshot,
 * never from arbitrary bucket listings or local pending journals. */
export async function collectVaultPackageBackup(accountId:string, input:readonly VaultPackageReference[],
  ordinaryBytes:number,port:VaultPackageBackupPort):Promise<VaultPackageBackupFile[]> {
  uuid.parse(accountId);
  const refs=references(input,ordinaryBytes);
  const files:VaultPackageBackupFile[]=[];
  await port.assertAccount();
  for(const ref of refs) {
    const bytes=await port.download(pathFor(accountId,ref.transferId));
    await port.assertAccount();
    if(!bytes)throw Error("Vault backup package is missing");
    await validateBytes(bytes,ref);
    files.push({...ref,data:encode64(bytes)});
    await port.assertAccount();
  }
  return files;
}

/** Validate all manifests and bytes before any network writes. Reject missing,
 * unreferenced and duplicate objects, including otherwise well-framed data. */
export async function validateVaultPackageBackup(input:readonly VaultPackageReference[],files:readonly VaultPackageBackupFile[],ordinaryBytes:number) {
  const refs=references(input,ordinaryBytes);
  if(files.length!==refs.length)throw Error("Incomplete vault package backup");
  const expected=new Map(refs.map(r=>[r.transferId,r]));
  const output:{ref:VaultPackageReference;bytes:Uint8Array<ArrayBuffer>}[]=[];
  for(const raw of files) {
    const f=fileSchema.parse(raw);
    const ref=expected.get(f.transferId);
    if(!ref||ref.size!==f.size||ref.sha256!==f.sha256)throw Error("Unexpected vault backup package");
    expected.delete(f.transferId);
    const bytes=decode64(f.data,ref.size);
    await validateBytes(bytes,ref);
    output.push({ref,bytes});
  }
  return output;
}

/** Stage exact ciphertext before restoring its database references. The caller
 * must verify matching vault settings and commit references transactionally.
 * No plaintext, overwrites, deletes or signed URLs. */
export async function restoreVaultPackageBackup(accountId:string,input:readonly VaultPackageReference[],
  files:readonly VaultPackageBackupFile[],ordinaryBytes:number,port:VaultPackageBackupPort):Promise<void> {
  uuid.parse(accountId);
  const validated=await validateVaultPackageBackup(input,files,ordinaryBytes);
  await port.assertAccount();
  // Preflight conflicts for all objects before the first write.
  const missing:typeof validated=[];
  for(const item of validated) {
    const existing=await port.download(pathFor(accountId,item.ref.transferId));
    await port.assertAccount();
    if(existing)await validateBytes(existing,item.ref);
    else missing.push(item);
  }
  for(const {ref,bytes} of missing) {
    await port.assertAccount();
    const path=pathFor(accountId,ref.transferId);
    try { await port.uploadNew(path,bytes); } catch { /* lost response or collision: read back */ }
    await port.assertAccount();
    const actual=await port.download(path);
    await port.assertAccount();
    if(!actual)throw Error("Vault backup package restore incomplete");
    await validateBytes(actual,ref);
  }
  await port.assertAccount();
}
