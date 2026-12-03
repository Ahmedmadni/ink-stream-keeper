import { decryptVaultField } from "../../lib/vault-crypto";
import { digest } from "../backup/format";
import { attachmentPackagePath,type AttachmentStoragePort } from "./vault-attachment-transfer";
import { readPreparedAttachment,type JournalRecord,type DiscoverableAttachmentJournal } from "./vault-attachment-journal";
import { parseVaultNoteCopy } from "./vault-note";
import { verifyStoredVaultNoteCopy } from "./verify-vault-copy";
import { readLinkedAttachments,clearAttachmentBytes } from "./vault-attachment-reader";
import type { LinkedNoteCommitPort } from "./linked-note-copy";

export interface CleanableAttachmentJournal extends DiscoverableAttachmentJournal {
  /** Compare the immutable record identity inside a single local transaction. */
  removeIfUnchanged(expected:JournalRecord,isActive:()=>boolean):Promise<boolean>;
}

/** Only local staging is removed, after fresh read-back of a committed copy.
 * The source need not still match: the saved snapshot is independently recoverable.
 * Never uploads, deletes remote objects, archives the source, or trusts a local success flag. */
export async function cleanCommittedJournal(userId:string,noteId:string,transferId:string,key:CryptoKey,
  journal:CleanableAttachmentJournal,registry:Pick<LinkedNoteCommitPort,"assertActive"|"read">,storage:AttachmentStoragePort,isActive:()=>boolean) {
  const active=async()=>{if(!isActive())throw Error("أُغلقت جلسة الخزنة.");await registry.assertActive();await storage.assertActive();if(!isActive())throw Error("أُغلقت جلسة الخزنة.");};
  const id=attachmentPackagePath({userId,noteId,transferId});
  const fail=()=>new Error("لم يُحذف سجل النقل: لم نتأكد من وجود نسخة كاملة في الخزنة.");
  await active();
  const record=await journal.get(id);
  if(!record)throw fail();
  const {prepared}=await readPreparedAttachment(userId,transferId,key,{get:async()=>record,add:async()=>{throw fail();}},active);
  if(prepared.context.noteId!==noteId)throw fail();
  const saved=await registry.read(transferId);
  await active();
  if(!saved||saved.row.id!==transferId||saved.row.user_id!==userId)throw fail();
  const field=await decryptVaultField(saved.row.notes,"notes",key);
  const copy=parseVaultNoteCopy(field.value);
  if(!field.encrypted||!copy||copy.version!==2||copy.attachments.noteId!==noteId||
    copy.attachments.transferId!==transferId||copy.attachments.size!==prepared.body.size||
    copy.attachments.sha256!==await digest(new Uint8Array(await prepared.body.arrayBuffer())))throw fail();
  await verifyStoredVaultNoteCopy(saved.row,{id:transferId,userId,label:"مذكرة محمية",notes:field.value},key);
  const files=await readLinkedAttachments(userId,transferId,copy,key,registry,storage);
  clearAttachmentBytes(files);
  await active();
  if(!await journal.removeIfUnchanged(record,isActive))throw fail();
  await active();
}
