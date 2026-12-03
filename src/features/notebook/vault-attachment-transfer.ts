import { encryptAttachments, decryptAttachments, clearAttachmentBytes, type AttachmentContext, type AttachmentInput } from "./vault-attachments";
import { encodeAttachmentPackage, decodeAttachmentPackage, MAX_VAULT_PACKAGE_BYTES } from "./vault-attachment-format";

export const VAULT_ATTACHMENT_BUCKET = "vault-attachment-packages";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type PreparedAttachmentPackage = Readonly<{ context: Readonly<AttachmentContext>; body: Blob }>;
export interface AttachmentStoragePort {
  assertActive(): Promise<void>;
  uploadNew(path: string, body: Blob): Promise<void>;
  download(path: string): Promise<Blob | null>;
}

export function attachmentPackagePath(context: AttachmentContext): string {
  if (![context.userId, context.noteId, context.transferId].every(id => UUID.test(id)))
    throw new Error("معرف حزمة المرفقات غير صالح.");
  return context.userId + "/" + context.transferId + ".mfa";
}

async function readBody(blob: Blob): Promise<ArrayBuffer> {
  if (!(blob instanceof Blob) || blob.size > MAX_VAULT_PACKAGE_BYTES)
    throw new Error("حجم حزمة المرفقات غير صالح.");
  return blob.arrayBuffer();
}

function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  return x.every((value, i) => value === y[i]);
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
  const expected = await readBody(body);
  // Do not upload an invalid or foreign prepared package.
  clearAttachmentBytes(await decryptAttachments(decodeAttachmentPackage(expected), context, key));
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
  const actual = await readBody(stored);
  if (!sameBytes(expected, actual)) throw new Error("تعارض في الحزمة المخزنة؛ لم تُستبدل ولم يُحذف الأصل.");
  const recovered = await decryptAttachments(decodeAttachmentPackage(actual), context, key);
  try {
    await port.assertActive();
    return { path, verifiedFileCount: recovered.length };
  } finally { clearAttachmentBytes(recovered); }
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
  const files = await decryptAttachments(decodeAttachmentPackage(await readBody(stored)), snapshot, key);
  try { await port.assertActive(); return files; }
  catch(error) { clearAttachmentBytes(files); throw error; }
}
