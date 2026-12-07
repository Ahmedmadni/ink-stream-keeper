// Cryptographic foundation only: no network writes or deletion of source files.
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
export const MAX_ATTACHMENT_COUNT = 32;
export const MAX_ATTACHMENT_BYTES = 16 * 1024 * 1024;

export type AttachmentContext = { userId: string; noteId: string; transferId: string };
export type AttachmentInput = { id: string; name: string; mime: string; bytes: ArrayBuffer };
/** Best-effort zeroing of owned plaintext buffers, not guaranteed secure RAM erasure. */
export function clearAttachmentBytes(files: readonly AttachmentInput[]) {
  for (const file of files) new Uint8Array(file.bytes).fill(0);
}
type ManifestEntry = { id: string; name: string; mime: string; size: number; sha256: string };
type Sealed = { iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };
export type EncryptedAttachments = { version: 1; wrappedKey: Sealed; manifest: Sealed; files: Sealed[] };

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error("Invalid vault attachment package");
}

function contextBytes(context: AttachmentContext, part: string, index = -1): Uint8Array<ArrayBuffer> {
  for (const id of [context.userId, context.noteId, context.transferId])
    requireValid(typeof id === "string" && id.length > 0 && id.length <= 128);
  return encoder.encode(JSON.stringify(["memoflow-attachments-v1", context.userId, context.noteId, context.transferId, part, index]));
}

async function hash(bytes: ArrayBuffer): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
}

async function seal(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>, key: CryptoKey, aad: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, ciphertext: await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, bytes) };
}

async function open(part: Sealed, key: CryptoKey, aad: Uint8Array<ArrayBuffer>, max: number): Promise<ArrayBuffer> {
  requireValid(part && part.iv instanceof Uint8Array && part.iv.byteLength === 12 &&
    part.ciphertext instanceof ArrayBuffer && part.ciphertext.byteLength >= 16 && part.ciphertext.byteLength <= max + 16);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: part.iv, additionalData: aad }, key, part.ciphertext);
}

function validMetadata(value: unknown): value is ManifestEntry {
  if (!value || typeof value !== "object") return false;
  const m = value as ManifestEntry;
  return typeof m.id === "string" && m.id.length > 0 && m.id.length <= 128 &&
    typeof m.name === "string" && m.name.length > 0 && m.name.length <= 512 &&
    typeof m.mime === "string" && m.mime.length > 0 && m.mime.length <= 256 &&
    Number.isSafeInteger(m.size) && m.size >= 0 && m.size <= MAX_ATTACHMENT_BYTES &&
    typeof m.sha256 === "string" && /^[a-f0-9]{64}$/.test(m.sha256);
}

function validateManifest(entries: unknown): asserts entries is ManifestEntry[] {
  requireValid(Array.isArray(entries) && entries.length <= MAX_ATTACHMENT_COUNT);
  requireValid(entries.every(validMetadata));
  requireValid(new Set(entries.map(e => e.id)).size === entries.length);
  requireValid(entries.reduce((sum, e) => sum + e.size, 0) <= MAX_ATTACHMENT_BYTES);
}

const MAX_MANIFEST_BYTES = 512 * 1024;

/** A fresh key per transfer, encrypted by the active vault key. Names, MIME,
 * sizes and hashes are inside the authenticated manifest, never object paths.
 * Callers must persist only ciphertext and recheck source revision separately. */
export async function encryptAttachments(
  input: readonly AttachmentInput[], context: AttachmentContext, vaultKey: CryptoKey,
): Promise<EncryptedAttachments> {
  context = { ...context };
  const wrapAad = contextBytes(context, "key");
  requireValid(input.length <= MAX_ATTACHMENT_COUNT);
  requireValid(input.every(f => f.bytes instanceof ArrayBuffer));
  requireValid(input.reduce((sum, f) => sum + f.bytes.byteLength, 0) <= MAX_ATTACHMENT_BYTES);
  // Snapshot all metadata and bytes before the first asynchronous operation.
  const files = input.map(f => ({ id: f.id, name: f.name, mime: f.mime, bytes: f.bytes.slice(0) }));
  const entries = files.map(f => ({ id: f.id, name: f.name, mime: f.mime, size: f.bytes.byteLength, sha256: "0".repeat(64) }));
  let raw:Uint8Array<ArrayBuffer>|undefined;
  try {
    validateManifest(entries);
    raw = crypto.getRandomValues(new Uint8Array(32));
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    const wrappedKey = await seal(raw, vaultKey, wrapAad);
    const encrypted: Sealed[] = [];
    for (let i = 0; i < files.length; i++) {
      entries[i].sha256 = await hash(files[i].bytes);
      encrypted.push(await seal(files[i].bytes, key, contextBytes(context, "file", i)));
    }
    const manifestBytes = encoder.encode(JSON.stringify(entries));
    try {
      requireValid(manifestBytes.byteLength <= MAX_MANIFEST_BYTES);
      return { version: 1, wrappedKey, manifest: await seal(manifestBytes, key, contextBytes(context, "manifest")), files: encrypted };
    } finally { manifestBytes.fill(0); }
  } finally {
    raw?.fill(0);
    clearAttachmentBytes(files);
  }
}

/** All-or-nothing recovery: no plaintext is returned until every file passes
 * authenticated decryption, length and SHA-256 checks. */
export async function decryptAttachments(
  pack: EncryptedAttachments, context: AttachmentContext, vaultKey: CryptoKey,
): Promise<AttachmentInput[]> {
  return (await inspectAttachments(pack,context,vaultKey,true)).files;
}

/** Authenticate every file, retaining only the current plaintext buffer.
 * A count is returned only after the entire package passes verification. */
export async function verifyAttachmentPackage(pack:EncryptedAttachments,context:AttachmentContext,vaultKey:CryptoKey):Promise<number>{
  return (await inspectAttachments(pack,context,vaultKey,false)).count;
}

export type AttachmentSummary={id:string;name:string;mime:string;size:number};

/** Verify the full package once, and expose a read-only catalog. The caller
 * owns the decoded ciphertext and must discard the catalog on session close.
 * No plaintext file buffers are retained by the catalog. */
export async function openVerifiedAttachmentCatalog(pack:EncryptedAttachments,context:AttachmentContext,vaultKey:CryptoKey,assertActive:()=>Promise<void>){
  context={...context};
  const {entries,key}=await openManifest(pack,context,vaultKey);
  for(let i=0;i<entries.length;i++){
    await assertActive();
    const file=await readEntry(pack,context,key,entries[i],i);
    clearAttachmentBytes([file]);
  }
  await assertActive();
  const summaries:AttachmentSummary[]=entries.map(({id,name,mime,size})=>({id,name,mime,size}));
  return {summaries,async open(id:string){
    await assertActive();
    const index=entries.findIndex(entry=>entry.id===id);
    requireValid(index>=0);
    const file=await readEntry(pack,context,key,entries[index],index);
    try{await assertActive();return file;}catch(error){clearAttachmentBytes([file]);throw error;}
  }};
}
async function openManifest(pack:EncryptedAttachments,context:AttachmentContext,vaultKey:CryptoKey){
  requireValid(pack?.version === 1 && Array.isArray(pack.files) && pack.files.length <= MAX_ATTACHMENT_COUNT);
  const raw=await open(pack.wrappedKey,vaultKey,contextBytes(context,"key"),32);
  try{
    requireValid(raw.byteLength===32);
    const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
    const manifest=await open(pack.manifest,key,contextBytes(context,"manifest"),MAX_MANIFEST_BYTES);
    let entries:unknown;
    try{entries=JSON.parse(decoder.decode(manifest));}finally{new Uint8Array(manifest).fill(0);}
    validateManifest(entries);
    requireValid(entries.length===pack.files.length);
    return {entries,key};
  }finally{new Uint8Array(raw).fill(0);}
}
async function readEntry(pack:EncryptedAttachments,context:AttachmentContext,key:CryptoKey,entry:ManifestEntry,index:number):Promise<AttachmentInput>{
  const bytes=await open(pack.files[index],key,contextBytes(context,"file",index),entry.size);
  try{
    requireValid(bytes.byteLength===entry.size&&await hash(bytes)===entry.sha256);
    return {id:entry.id,name:entry.name,mime:entry.mime,bytes};
  }catch(error){new Uint8Array(bytes).fill(0);throw error;}
}
async function inspectAttachments(
  pack:EncryptedAttachments,context:AttachmentContext,vaultKey:CryptoKey,retain:boolean,
):Promise<{files:AttachmentInput[];count:number}> {
  context={...context};
  const {entries,key}=await openManifest(pack,context,vaultKey);
  const files:AttachmentInput[]=[];
  try{
    for(let i=0;i<entries.length;i++){
      const file=await readEntry(pack,context,key,entries[i],i);
      if(retain)files.push(file);
      else clearAttachmentBytes([file]);
    }
    return {files,count:entries.length};
  }catch(error){clearAttachmentBytes(files);throw error;}
}
