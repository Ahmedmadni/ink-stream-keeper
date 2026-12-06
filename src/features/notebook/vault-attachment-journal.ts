import { encryptString, decryptString } from "../../lib/vault-crypto";
import { attachmentPackagePath, uploadAndVerifyAttachmentPackage, type PreparedAttachmentPackage, type AttachmentStoragePort } from "./vault-attachment-transfer";
import { MAX_VAULT_PACKAGE_BYTES } from "./vault-attachment-format";

export type JournalRecord = { version: 1; id: string; userId: string; transferId: string; iv: string; ct: string; body: Blob };
export interface AttachmentJournalStore {
  // Atomic insert only. Duplicate IDs must never replace existing ciphertext.
  add(record: JournalRecord, isActive?:()=>boolean): Promise<void>;
  get(id: string): Promise<JournalRecord | undefined>;
}
type Active = () => Promise<void>;
function idFor(userId: string, transferId: string) {
  // Reuse canonical UUID/path validation without exposing the source note ID.
  return attachmentPackagePath({ userId, transferId, noteId: transferId });
}
const aad = (id: string) => "memoflow-vault-attachment-journal-v1:" + id;
function validateRevision(revision: unknown): asserts revision is string {
  if (typeof revision !== "string" || revision.length < 1 || revision.length > 256)
    throw new Error("إصدار المذكرة غير صالح.");
}

export async function savePreparedAttachment(
  prepared: PreparedAttachmentPackage, sourceRevision: string, key: CryptoKey,
  store: AttachmentJournalStore, assertActive: Active,
): Promise<void> {
  const context = { ...prepared.context };
  const body = prepared.body;
  const id = attachmentPackagePath(context);
  validateRevision(sourceRevision);
  if (!(body instanceof Blob) || body.size > MAX_VAULT_PACKAGE_BYTES || body.type !== "application/octet-stream")
    throw new Error("حزمة المرفقات غير صالحة.");
  await assertActive();
  const metadata = await encryptString(JSON.stringify({ noteId: context.noteId, sourceRevision }), key, aad(id));
  await assertActive();
  await store.add({ version: 1, id, userId: context.userId, transferId: context.transferId, ...metadata, body });
  await assertActive();
}

export async function readPreparedAttachment(
  userId: string, transferId: string, key: CryptoKey, store: AttachmentJournalStore, assertActive: Active,
): Promise<{ prepared: PreparedAttachmentPackage; sourceRevision: string }> {
  const id = idFor(userId, transferId);
  await assertActive();
  const record = await store.get(id);
  await assertActive();
  if (!record || record.version !== 1 || record.id !== id || record.userId !== userId || record.transferId !== transferId ||
    typeof record.iv !== "string" || record.iv.length !== 16 || typeof record.ct !== "string" || record.ct.length > 4096 ||
    !(record.body instanceof Blob) || record.body.type !== "application/octet-stream" || record.body.size > MAX_VAULT_PACKAGE_BYTES)
    throw new Error("سجل النقل غير موجود أو غير صالح.");
  const metadata = JSON.parse(await decryptString(record.iv, record.ct, key, aad(id))) as { noteId: string; sourceRevision: string };
  validateRevision(metadata.sourceRevision);
  const context = { userId, transferId, noteId: metadata.noteId };
  attachmentPackagePath(context);
  await assertActive();
  return { prepared: { context, body: record.body }, sourceRevision: metadata.sourceRevision };
}

/** Resume only against the original revision. Recheck after read-back as well.
 * This is not a server-side CAS; never archive/delete the source on this result. */
export async function resumePreparedAttachment(
  userId: string, transferId: string, key: CryptoKey, store: AttachmentJournalStore, port: AttachmentStoragePort,
  assertSourceRevision: (noteId: string, revision: string) => Promise<void>,
): Promise<{ path: string; verifiedFileCount: number }> {
  const { prepared, sourceRevision } = await readPreparedAttachment(userId, transferId, key, store, () => port.assertActive());
  await assertSourceRevision(prepared.context.noteId, sourceRevision);
  await port.assertActive();
  const result = await uploadAndVerifyAttachmentPackage(prepared, key, port);
  await assertSourceRevision(prepared.context.noteId, sourceRevision);
  await port.assertActive();
  return result;
}

/** Discover only transfer IDs for the active account. A journal record is not
 * proof of a committed upload, and no metadata is decrypted during discovery. */
export interface DiscoverableAttachmentJournal extends AttachmentJournalStore {
  listKeys(accountPrefix: string): Promise<IDBValidKey[]>;
}
export async function listPreparedAttachmentIds(
  userId: string, store: DiscoverableAttachmentJournal, assertActive: Active,
): Promise<string[]> {
  const prefix = idFor(userId, userId).split("/")[0] + "/";
  await assertActive();
  const keys = await store.listKeys(prefix);
  await assertActive();
  const ids: string[] = [];
  for (const key of keys) {
    if (typeof key !== "string" || !key.startsWith(prefix) || !key.endsWith(".mfa")) continue;
    const transferId = key.slice(prefix.length, -4);
    try { if (idFor(userId, transferId) === key) ids.push(transferId); } catch { /* invalid local key */ }
  }
  return [...new Set(ids)].sort();
}
