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

/** Read-only verification of the committed snapshot, independent of the live
 * source. Never uploads, removes staging, or modifies the source. */
async function verifyJournalSnapshot(userId:string,noteId:string,transferId:string,key:CryptoKey,
  journal:DiscoverableAttachmentJournal,registry:Pick<LinkedNoteCommitPort,"assertActive"|"read">,storage:AttachmentStoragePort,isActive:()=>boolean) {
  const active=async()=>{if(!isActive())throw Error("أُغلقت جلسة الخزنة.");await registry.assertActive();await storage.assertActive();if(!isActive())throw Error("أُغلقت جلسة الخزنة.");};
  const id=attachmentPackagePath({userId,noteId,transferId});
  const fail=()=>new Error("تعذر تأكيد وجود نسخة كاملة في الخزنة.");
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
  return {record,verifiedFileCount:files.length};
}

/** Verify a saved copy without resuming or deleting any part of the transfer. */
export async function verifyCommittedJournal(userId:string,noteId:string,transferId:string,key:CryptoKey,
  journal:DiscoverableAttachmentJournal,registry:Pick<LinkedNoteCommitPort,"assertActive"|"read">,storage:AttachmentStoragePort,isActive:()=>boolean) {
  const {verifiedFileCount}=await verifyJournalSnapshot(userId,noteId,transferId,key,journal,registry,storage,isActive);
  return {verifiedFileCount};
}

/** Only remove the exact verified local staging record. */
export async function cleanCommittedJournal(userId:string,noteId:string,transferId:string,key:CryptoKey,
  journal:CleanableAttachmentJournal,registry:Pick<LinkedNoteCommitPort,"assertActive"|"read">,storage:AttachmentStoragePort,isActive:()=>boolean) {
  const {record}=await verifyJournalSnapshot(userId,noteId,transferId,key,journal,registry,storage,isActive);
  if(!isActive()||!await journal.removeIfUnchanged(record,isActive))throw Error("لم يُعتمد تنظيف سجل النقل المحلي.");
  await registry.assertActive();await storage.assertActive();
  if(!isActive())throw Error("أُغلقت جلسة الخزنة.");
}
