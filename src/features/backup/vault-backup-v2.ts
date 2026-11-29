import { z } from "zod";
import { parseBackup, validateFiles, MAX_ATTACHMENT_BYTES, MAX_ROWS, type Backup } from "./format";
import { MAX_VAULT_PACKAGE_BYTES } from "../notebook/vault-attachment-format";
import { collectVaultPackageBackup, validateVaultPackageBackup, type VaultPackageBackupFile, type VaultPackageBackupPort } from "./vault-packages";

const reference = z.object({
  transferId: z.string().uuid(), vaultEntryId: z.string().uuid(),
  size: z.number().int().positive().max(MAX_VAULT_PACKAGE_BYTES),
  sha256: z.string().regex(/^[0-9a-f]{64}$/), createdAt: z.string().datetime({offset:true}),
}).strict();
const snapshotSchema = z.object({
  version: z.literal(2), accountId: z.string().uuid(), createdAt: z.string().datetime({offset:true}),
  tables: z.record(z.array(z.record(z.unknown()))), vaultPackages: z.array(reference).max(1000),
}).strict();
export type VaultBackupLink = z.infer<typeof reference>;
export type BackupV2 = Omit<Backup,"version"> & {version:2; vaultPackages:VaultBackupLink[]; vaultFiles:VaultPackageBackupFile[]};

/** Validate the authoritative snapshot against v1 row rules without reading
 * files yet. All linked entries and vault settings must be in the snapshot. */
export function parseSnapshotV2(input:unknown,expectedAccount:string) {
  const snap=snapshotSchema.parse(input);
  if(snap.accountId!==expectedAccount) throw Error("Backup account mismatch");
  const paths=new Map<string,{path:string;size:number;mime:string;sha256:string;data:string}>();
  for(const row of [...(snap.tables.attachments??[]),...(snap.tables.item_attachments??[])]) {
    const path=String(row.storage_path);
    paths.set(path,{path,size:Number(row.size_bytes),mime:String(row.mime_type),sha256:"0".repeat(64),data:""});
  }
  const base=parseBackup({format:"memoflow-backup",version:1,accountId:snap.accountId,createdAt:snap.createdAt,tables:snap.tables,files:[...paths.values()]});
  const entries=new Set(base.tables.vault_entries.map(r=>String(r.id)));
  const transfers=new Set<string>(), linked=new Set<string>();
  let total=base.files.reduce((n,f)=>n+f.size,0);
  for(const ref of snap.vaultPackages) {
    if(!entries.has(ref.vaultEntryId)||transfers.has(ref.transferId)||linked.has(ref.vaultEntryId))
      throw Error("Invalid vault package reference");
    transfers.add(ref.transferId);linked.add(ref.vaultEntryId);total+=ref.size;
  }
  if(snap.vaultPackages.length&&base.tables.vault_settings.length!==1)throw Error("Missing vault settings");
  if(total>MAX_ATTACHMENT_BYTES||Object.values(base.tables).reduce((n,rows)=>n+rows.length,snap.vaultPackages.length)>MAX_ROWS)
    throw Error("Backup limit exceeded");
  return {base,links:snap.vaultPackages};
}
const refs=(links:VaultBackupLink[])=>links.map(({transferId,size,sha256})=>({transferId,size,sha256}));
/** Compose validated v2 data from ordinary backup bytes and authoritative links.
 * This is staging only; encryption envelope and database restore are separate. */
export async function composeBackupV2(snapshot:unknown, ordinary:Backup, port:VaultPackageBackupPort):Promise<BackupV2> {
  const {base,links}=parseSnapshotV2(snapshot,ordinary.accountId);
  const valid=parseBackup(ordinary);
  await validateFiles(valid);
  if(JSON.stringify(base.tables)!==JSON.stringify(valid.tables)||base.createdAt!==valid.createdAt)
    throw Error("Ordinary backup and package snapshot differ");
  const vaultFiles=await collectVaultPackageBackup(valid.accountId,refs(links),valid.files.reduce((n,f)=>n+f.size,0),port);
  return {...valid,version:2,vaultPackages:links,vaultFiles};
}
export async function validateBackupV2(input:BackupV2, expectedAccount:string) {
  if (!input || typeof input !== "object" || !Array.isArray(input.vaultFiles) || input.vaultFiles.length > 1000)
    throw Error("Invalid vault backup files");
  const {version,vaultPackages,vaultFiles,...ordinary}=input;
  if(version!==2)throw Error("Unsupported backup version");
  const base=parseBackup({...ordinary,version:1});
  const parsed=parseSnapshotV2({version,accountId:base.accountId,createdAt:base.createdAt,tables:base.tables,vaultPackages},expectedAccount);
  await validateFiles(base);
  await validateVaultPackageBackup(refs(parsed.links),vaultFiles,base.files.reduce((n,f)=>n+f.size,0));
  return {...base,version:2 as const,vaultPackages:parsed.links,vaultFiles};
}
