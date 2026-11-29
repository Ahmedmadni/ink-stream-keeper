import { decryptSupportedBackup, encryptBackupV2 } from "./crypto";
import { decode64, digest, encode64, MAX_ATTACHMENT_BYTES, type Backup } from "./format";
import { exportBackup, restoreBackup, restoreResult, type BackupPort } from "./service";
import { composeBackupV2, parseSnapshotV2, validateBackupV2, type BackupV2 } from "./vault-backup-v2";
import { restoreVaultPackageBackup, type VaultPackageBackupPort } from "./vault-packages";

export interface VersionedBackupPort extends BackupPort {
  // False ONLY when the capability RPC is explicitly absent or unsupported.
  supportsV2(): Promise<boolean>;
  snapshotV2(): Promise<unknown>;
  vaultPackages: VaultPackageBackupPort;
  restoreV2(backup: BackupV2): Promise<unknown>;
}
export async function exportVersionedBackup(port:VersionedBackupPort,accountId:string,password:string) {
  await port.assertAccount();
  if(!await port.supportsV2())return exportBackup(port,accountId,password);
  const snapshot=await port.snapshotV2();
  const {base}=parseSnapshotV2(snapshot,accountId);
  for(const file of base.files) {
    await port.assertAccount();
    const bytes=await port.download(file.path);
    if(!bytes||bytes.length!==file.size)throw Error("تعذر قراءة أحد المرفقات بالكامل. لم تُنشأ نسخة ناقصة؛ حاول مجددًا.");
    file.sha256=await digest(bytes);file.data=encode64(bytes);
  }
  const backup=await composeBackupV2(snapshot,base,port.vaultPackages);
  const contents=await encryptBackupV2(backup,password,accountId);
  await port.assertAccount();
  return contents;
}
export const previewVersionedBackup=decryptSupportedBackup;

export async function restoreVersionedBackup(port:VersionedBackupPort,input:Backup|BackupV2,accountId:string) {
  if(input.accountId!==accountId)throw Error("هذه النسخة تخص حسابًا آخر.");
  if(input.version===1)return restoreBackup(port,input);
  const backup=await validateBackupV2(input,accountId);
  await port.assertAccount();
  if(!await port.supportsV2())throw Error("تحتاج هذه النسخة إلى تحديث قاعدة البيانات قبل الاستعادة.");
  // Preflight existing ordinary objects; never overwrite on conflict.
  const missing:Backup["files"]=[];
  async function verify(file:Backup["files"][number],bytes:Uint8Array<ArrayBuffer>) {
    if(bytes.length!==file.size||await digest(bytes)!==file.sha256)
      throw Error("يوجد مرفق مختلف في المسار نفسه. لم يُستبدل الملف الموجود.");
  }
  for(const file of backup.files) {
    await port.assertAccount();
    const existing=await port.download(file.path);
    if(existing)await verify(file,existing);else missing.push(file);
  }
  const refs=backup.vaultPackages.map(({transferId,size,sha256})=>({transferId,size,sha256}));
  await restoreVaultPackageBackup(accountId,refs,backup.vaultFiles,backup.files.reduce((n,f)=>n+f.size,0),port.vaultPackages);
  for(const file of missing) {
    await port.assertAccount();
    try {await port.upload(file.path,decode64(file.data,MAX_ATTACHMENT_BYTES),file.mime);}catch{/* ambiguous completion: verify read-back */}
    await port.assertAccount();
    const actual=await port.download(file.path);
    if(!actual)throw Error("تعذر التحقق من استعادة المرفق.");
    await verify(file,actual);
  }
  await port.assertAccount();
  const result=restoreResult.parse(await port.restoreV2(backup));
  await port.assertAccount();
  return result;
}
