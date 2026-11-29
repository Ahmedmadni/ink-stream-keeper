import { digest } from "../backup/format";
import { decryptVaultField } from "../../lib/vault-crypto";
import { decodeAttachmentPackage } from "./vault-attachment-format";
import { decryptAttachments, type AttachmentInput } from "./vault-attachments";
import { attachmentPackagePath, type AttachmentStoragePort } from "./vault-attachment-transfer";
import { serializeLinkedVaultNoteCopy, type LinkedVaultNoteCopy } from "./vault-note";
import type { LinkedNoteCommitPort } from "./linked-note-copy";

export function clearAttachmentBytes(files: readonly AttachmentInput[]) {
  for (const file of files) new Uint8Array(file.bytes).fill(0);
}
export async function readLinkedAttachments(userId:string,entryId:string,copy:LinkedVaultNoteCopy,key:CryptoKey,
  registry:Pick<LinkedNoteCommitPort,"assertActive"|"read">,storage:AttachmentStoragePort):Promise<AttachmentInput[]> {
  const expected=serializeLinkedVaultNoteCopy(copy);
  const meta={...copy.attachments};
  const context={userId,noteId:meta.noteId,transferId:meta.transferId};
  const path=attachmentPackagePath(context);
  const fail=()=>new Error("تعذر التحقق من المرفقات المشفرة. لم يتم تعديل النسخة.");
  if(entryId!==meta.transferId)throw fail();
  await registry.assertActive();
  const saved=await registry.read(entryId);
  await registry.assertActive();
  if(!saved||saved.row.id!==entryId||saved.row.user_id!==userId||
    saved.reference.transferId!==entryId||saved.reference.vaultEntryId!==entryId||
    saved.reference.size!==meta.size||saved.reference.sha256!==meta.sha256||
    Date.parse(saved.reference.createdAt)!==Date.parse(copy.copiedAt))throw fail();
  const field=await decryptVaultField(saved.row.notes,"notes",key);
  if(!field.encrypted||field.value!==expected)throw fail();
  await storage.assertActive();
  const body=await storage.download(path);
  await storage.assertActive();
  if(!body||body.size!==meta.size)throw fail();
  const bytes=await body.arrayBuffer();
  if(await digest(new Uint8Array(bytes))!==meta.sha256)throw fail();
  await storage.assertActive();
  const files=await decryptAttachments(decodeAttachmentPackage(bytes),context,key);
  try {
    if(files.length!==meta.count)throw fail();
    await registry.assertActive();await storage.assertActive();
    return files;
  } catch(error) {clearAttachmentBytes(files);throw error;}
}
/** Explicit MIME and signature allowlist. PDF is canvas-only; never embed a document. */
export function attachmentPreviewKind(file:AttachmentInput):"image"|"text"|"pdf"|"audio"|"unsupported" {
  const b=new Uint8Array(file.bytes);
  const starts=(prefix:number[])=>prefix.every((n,i)=>b[i]===n);
  if(file.mime==="image/png"&&starts([137,80,78,71,13,10,26,10]))return "image";
  if(file.mime==="image/jpeg"&&starts([255,216,255]))return "image";
  if(file.mime==="text/plain"&&b.length<=256*1024)return "text";
  if(file.mime==="application/pdf"&&starts([37,80,68,70,45]))return "pdf";
  if(["audio/wav","audio/x-wav","audio/wave"].includes(file.mime)&&starts([82,73,70,70])&&[87,65,86,69].every((v,i)=>b[8+i]===v))return "audio";
  if(file.mime==="audio/ogg"&&starts([79,103,103,83]))return "audio";
  if(file.mime==="audio/webm"&&starts([26,69,223,163]))return "audio";
  if(file.mime==="audio/mpeg"&&(starts([73,68,51])||(b.length>=4&&b[0]===255&&(b[1]&224)===224&&(b[1]&24)!==8&&(b[1]&6)!==0)))return "audio";
  if(["audio/mp4","audio/m4a","audio/x-m4a"].includes(file.mime)&&b.length>=12&&[102,116,121,112].every((v,i)=>b[4+i]===v))return "audio";
  return "unsupported";
}
