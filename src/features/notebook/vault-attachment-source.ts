import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_COUNT, clearAttachmentBytes, type AttachmentInput, type AttachmentContext } from "./vault-attachments";
import { attachmentPackagePath, prepareAttachmentPackage, type PreparedAttachmentPackage } from "./vault-attachment-transfer";

export type SourceNote = { id: string; user_id: string; updated_at: string; title: string; content: string };
export type SourceAttachment = { id: string; user_id: string; note_id: string; name: string; mime_type: string; size_bytes: number; storage_path: string; created_at: string };
export interface SourceInventoryPort {
  assertActive(): Promise<void>;
  readNote(noteId: string): Promise<SourceNote | null>;
  listAttachments(noteId: string): Promise<SourceAttachment[]>;
  download(path: string, expectedSize: number): Promise<Blob>;
}
const encoder = new TextEncoder();
async function digest(bytes: BufferSource): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2,"0")).join("");
}
function fail(): never { throw new Error("تغيرت المذكرة أو مرفقاتها، أو تعذر التحقق منها. الأصل محفوظ."); }

async function readInventory(userId: string, noteId: string, port: SourceInventoryPort) {
  await port.assertActive();
  const note = await port.readNote(noteId);
  await port.assertActive();
  if (!note || note.id !== noteId || note.user_id !== userId ||
      typeof note.updated_at !== "string" || !note.updated_at ||
      typeof note.title !== "string" || typeof note.content !== "string") fail();
  const noteSnapshot = { ...note };
  const rows = await port.listAttachments(noteId);
  await port.assertActive();
  if (!Array.isArray(rows) || rows.length > MAX_ATTACHMENT_COUNT) fail();
  const attachments = rows.map(a => ({ ...a })).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  let total = 0;
  const ids = new Set<string>(), paths = new Set<string>();
  for (const a of attachments) {
    if (a.user_id !== userId || a.note_id !== noteId || typeof a.id !== "string" || !a.id || a.id.length > 128 || ids.has(a.id) ||
        typeof a.storage_path !== "string" || !a.storage_path.startsWith(userId + "/") ||
        a.storage_path.split("/").some(p => !p || p === "." || p === "..") || paths.has(a.storage_path) ||
        typeof a.name !== "string" || !a.name || a.name.length > 512 ||
        typeof a.mime_type !== "string" || !a.mime_type || a.mime_type.length > 256 ||
        typeof a.created_at !== "string" || !a.created_at ||
        !Number.isSafeInteger(a.size_bytes) || a.size_bytes < 0) fail();
    ids.add(a.id); paths.add(a.storage_path); total += a.size_bytes;
    if (total > MAX_ATTACHMENT_BYTES) fail();
  }
  const metadata = JSON.stringify([
    noteSnapshot.id,noteSnapshot.user_id,noteSnapshot.updated_at,noteSnapshot.title,noteSnapshot.content,
    attachments.map(a => [a.id,a.user_id,a.note_id,a.name,a.mime_type,a.size_bytes,a.storage_path,a.created_at]),
  ]);
  return { note:noteSnapshot, attachments, metadata };
}

/** Fresh authoritative reads, not query-cache data or signed URLs. SHA-256
 * includes actual bytes, not just row count or note updated_at. */
export async function captureAttachmentSource(userId: string, noteId: string, port: SourceInventoryPort) {
  attachmentPackagePath({userId,noteId,transferId:noteId});
  const first = await readInventory(userId,noteId,port);
  const files: AttachmentInput[] = [];
  const hashes: string[] = [];
  try {
  for (const a of first.attachments) {
    await port.assertActive();
    const blob = await port.download(a.storage_path,a.size_bytes);
    await port.assertActive();
    if (!(blob instanceof Blob) || blob.size !== a.size_bytes) fail();
    const bytes = await blob.arrayBuffer();
    files.push({id:a.id,name:a.name,mime:a.mime_type,bytes});
    hashes.push(await digest(bytes));
  }
  const last = await readInventory(userId,noteId,port);
  if (last.metadata !== first.metadata) fail();
  const revision = await digest(encoder.encode(JSON.stringify(["memoflow-source-v1",first.metadata,hashes])));
  await port.assertActive();
  return { note:first.note, files, revision };
  } catch(error) { clearAttachmentBytes(files); throw error; }
}

export async function prepareVerifiedSource(context: AttachmentContext,key:CryptoKey,port:SourceInventoryPort): Promise<{prepared:PreparedAttachmentPackage;sourceRevision:string;note:SourceNote}> {
  const snapshot={...context};
  const source=await captureAttachmentSource(snapshot.userId,snapshot.noteId,port);
  try {
    const prepared=await prepareAttachmentPackage(source.files,snapshot,key);
    await port.assertActive();
    return {prepared,sourceRevision:source.revision,note:source.note};
  } finally { clearAttachmentBytes(source.files); }
}
export async function assertAttachmentSourceRevision(userId:string,noteId:string,revision:string,port:SourceInventoryPort):Promise<void> {
  const current=await captureAttachmentSource(userId,noteId,port);
  try { if (current.revision!==revision) fail(); await port.assertActive(); }
  finally { clearAttachmentBytes(current.files); }
}
