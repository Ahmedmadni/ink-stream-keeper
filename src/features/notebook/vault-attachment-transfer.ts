import { encryptAttachments, decryptAttachments, verifyAttachmentPackage, clearAttachmentBytes, type AttachmentContext, type AttachmentInput } from "./vault-attachments";
import { encodeAttachmentPackage, decodeAttachmentBlob, MAX_VAULT_PACKAGE_BYTES } from "./vault-attachment-format";

export const VAULT_ATTACHMENT_BUCKET = "vault-attachment-packages";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type PreparedAttachmentPackage = Readonly<{ context: Readonly<AttachmentContext>; body: Blob }>;
export interface AttachmentStoragePort {
  assertActive(): Promise<void>;
  /** Local lock/account guard for CPU and Blob operations, not server authorization. */
  assertLocalActive?(): Promise<void>;
  uploadNew(path: string, body: Blob): Promise<void>;
  download(path: string): Promise<Blob | null>;
}

export function attachmentPackagePath(context: AttachmentContext): string {
  if (![context.userId, context.noteId, context.transferId].every(id => UUID.test(id)))
    throw new Error("معرف حزمة المرفقات غير صالح.");
  return context.userId + "/" + context.transferId + ".mfa";
}

const COMPARE_CHUNK_BYTES=256*1024;
/** Exact ciphertext comparison with bounded temporary buffers, not hash-only
 * equality. Check the active session between every asynchronous read. */
export async function sameAttachmentBytes(a:Blob,b:Blob,assertActive:()=>Promise<void>):Promise<boolean>{
  await assertActive();
  if(!(a instanceof Blob)||!(b instanceof Blob)||a.size>MAX_VAULT_PACKAGE_BYTES||b.size>MAX_VAULT_PACKAGE_BYTES)
    throw Error("حجم حزمة المرفقات غير صالح.");
  if(a.size!==b.size)return false;
  for(let offset=0;offset<a.size;offset+=COMPARE_CHUNK_BYTES){
    const end=Math.min(offset+COMPARE_CHUNK_BYTES,a.size);
    const x=new Uint8Array(await a.slice(offset,end).arrayBuffer());
    await assertActive();
    const y=new Uint8Array(await b.slice(offset,end).arrayBuffer());
    await assertActive();
    if(x.length!==end-offset||y.length!==x.length||!x.every((value,i)=>value===y[i]))return false;
  }
  await assertActive();
  return true;
}

export async function prepareAttachmentPackage(
  input: readonly AttachmentInput[], context: AttachmentContext, key: CryptoKey,
): Promise<PreparedAttachmentPackage> {
  const snapshot = Object.freeze({ ...context });
  attachmentPackagePath(snapshot);
  const pack = await encryptAttachments(input, snapshot, key);
  return Object.freeze({ context: snapshot, body: new Blob([encodeAttachmentPackage(pack)], { type: "application/octet-stream" }) });
}

/** Retry with the SAME prepared immutable Blob and transfer ID. Never overwrite
 * existing ciphertext. A lost upload response is recovered by exact read-back.
 * No success result contains plaintext or authorizes deletion of the original. */
export async function uploadAndVerifyAttachmentPackage(
  prepared: PreparedAttachmentPackage, key: CryptoKey, port: AttachmentStoragePort,
): Promise<{ path: string; verifiedFileCount: number }> {
  const context = { ...prepared.context };
  const path = attachmentPackagePath(context);
  const body = prepared.body;
  await port.assertActive();
  const local=()=>port.assertLocalActive?port.assertLocalActive():port.assertActive();
  // Do not retain the first complete ciphertext buffer during network I/O.
  await verifyAttachmentPackage(await decodeAttachmentBlob(body,local), context, key);
  await port.assertActive();
  let stored = await port.download(path);
  await port.assertActive();
  if (!stored) {
    try {
      await port.uploadNew(path, body);
    } catch {
      // Even an error may follow a committed upload. Never overwrite or
      // assume absence; only a complete matching read can prove success.
    }
    await port.assertActive();
    stored = await port.download(path);
    await port.assertActive();
  }
  if (!stored) throw new Error("لم يُتحقق من رفع المرفقات. أعد المحاولة بالحزمة نفسها؛ الأصل محفوظ.");
  if (!await sameAttachmentBytes(body, stored, local)) throw new Error("تعارض في الحزمة المخزنة؛ لم تُستبدل ولم يُحذف الأصل.");
  const verifiedFileCount = await verifyAttachmentPackage(await decodeAttachmentBlob(stored,local), context, key);
  await port.assertActive();
  return { path, verifiedFileCount };
}

/** Authenticated recovery of a complete saved package. The caller must discard
 * plaintext on screen closure or lock; no URL or browser cache is created here. */
export async function recoverAttachmentPackage(
  context: AttachmentContext, key: CryptoKey, port: AttachmentStoragePort,
): Promise<AttachmentInput[]> {
  const snapshot = { ...context };
  const path = attachmentPackagePath(snapshot);
  await port.assertActive();
  const stored = await port.download(path);
  await port.assertActive();
  if (!stored) throw new Error("حزمة المرفقات غير موجودة.");
  const files = await decryptAttachments(await decodeAttachmentBlob(stored,()=>port.assertLocalActive?port.assertLocalActive():port.assertActive()), snapshot, key);
  try { await port.assertActive(); return files; }
  catch(error) { clearAttachmentBytes(files); throw error; }
}
