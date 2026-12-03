import { encryptString, encryptVaultField, decryptVaultField } from "../../lib/vault-crypto";
import { digest } from "../backup/format";
import { captureAttachmentSource, type SourceInventoryPort } from "./vault-attachment-source";
import { prepareAttachmentPackage, uploadAndVerifyAttachmentPackage, type AttachmentStoragePort } from "./vault-attachment-transfer";
import { savePreparedAttachment, readPreparedAttachment, type AttachmentJournalStore } from "./vault-attachment-journal";
import { serializeLinkedVaultNoteCopy, parseVaultNoteCopy, type LinkedVaultNoteCopy } from "./vault-note";
import { verifyStoredVaultNoteCopy, type EncryptedNoteCopyRow } from "./verify-vault-copy";
import { clearAttachmentBytes, type AttachmentContext } from "./vault-attachments";

export type CopyReference = { transferId: string; vaultEntryId: string; size: number; sha256: string; createdAt: string };
export type CommittedCopy = { row: EncryptedNoteCopyRow; reference: CopyReference };
export interface LinkedNoteCommitPort {
  assertActive(): Promise<void>;
  read(transferId: string): Promise<CommittedCopy | null>;
  /** Atomically insert the entry and reference, never replace existing data. */
  commit(row: EncryptedNoteCopyRow, reference: CopyReference): Promise<void>;
}
export interface LinkedCopyPorts {
  source: SourceInventoryPort; storage: AttachmentStoragePort; journal: AttachmentJournalStore; registry: LinkedNoteCommitPort;
}
const label="مذكرة محمية";
async function active(p:LinkedCopyPorts) { await p.registry.assertActive(); await p.storage.assertActive(); }
function conflict():never { throw Error("تعارض في النسخة المشفرة. المذكرة الأصلية محفوظة."); }

export async function startLinkedNoteCopy(context:AttachmentContext,key:CryptoKey,p:LinkedCopyPorts) {
  const ctx={...context};
  await active(p);
  const source=await captureAttachmentSource(ctx.userId,ctx.noteId,p.source);
  const prepared=await (async()=>{try{return await prepareAttachmentPackage(source.files,ctx,key);}finally{clearAttachmentBytes(source.files);}})();
  await savePreparedAttachment(prepared,source.revision,key,p.journal,()=>active(p));
  return resumeLinkedNoteCopy(ctx.userId,ctx.transferId,key,p);
}

export async function resumeLinkedNoteCopy(userId:string,transferId:string,key:CryptoKey,p:LinkedCopyPorts) {
  await active(p);
  const {prepared,sourceRevision}=await readPreparedAttachment(userId,transferId,key,p.journal,()=>active(p));
  const ctx=prepared.context;
  const source=await captureAttachmentSource(userId,ctx.noteId,p.source);
  clearAttachmentBytes(source.files);
  if(source.revision!==sourceRevision)conflict();
  const verified=await uploadAndVerifyAttachmentPackage(prepared,key,p.storage);
  if(verified.verifiedFileCount!==source.files.length)conflict();
  const sha256=await digest(new Uint8Array(await prepared.body.arrayBuffer()));
  const metadata={noteId:ctx.noteId,transferId,sha256,count:verified.verifiedFileCount,size:prepared.body.size};
  const verify=async(saved:CommittedCopy|null) => {
    if(!saved||saved.reference.transferId!==transferId||saved.reference.vaultEntryId!==transferId||
      saved.reference.size!==metadata.size||saved.reference.sha256!==sha256)conflict();
    const decrypted=await decryptVaultField(saved.row.notes,"notes",key);
    const parsed=parseVaultNoteCopy(decrypted.value);
    if(!parsed||parsed.version!==2||Date.parse(parsed.copiedAt)!==Date.parse(saved.reference.createdAt))conflict();
    const expected=serializeLinkedVaultNoteCopy({version:2,title:source.note.title||"مذكرة",content:source.note.content,copiedAt:parsed.copiedAt,attachments:metadata});
    await verifyStoredVaultNoteCopy(saved.row,{id:transferId,userId,label,notes:expected},key);
    await active(p);
  };
  const existing=await p.registry.read(transferId);
  await active(p);
  if(existing) {
    await verify(existing);
  } else {
    const copy:LinkedVaultNoteCopy={version:2,title:source.note.title||"مذكرة",content:source.note.content,copiedAt:new Date().toISOString(),attachments:metadata};
    const [enc,labelCt,username,url,notes]=await Promise.all([
      encryptString("",key),encryptVaultField(label,"label",key),encryptVaultField("","username",key),
      encryptVaultField("","url",key),encryptVaultField(serializeLinkedVaultNoteCopy(copy),"notes",key),
    ]);
    const row:EncryptedNoteCopyRow={id:transferId,user_id:userId,label:labelCt,username,url,notes,password_iv:enc.iv,password_ct:enc.ct};
    const reference:CopyReference={transferId,vaultEntryId:transferId,size:metadata.size,sha256,createdAt:copy.copiedAt};
    const finalSource=await captureAttachmentSource(userId,ctx.noteId,p.source);
    clearAttachmentBytes(finalSource.files);
    if(finalSource.revision!==sourceRevision)conflict();
    await active(p);
    try { await p.registry.commit(row,reference); } catch { /* ambiguous response: only read-back proves commit */ }
    await active(p);
    await verify(await p.registry.read(transferId));
  }
  const final=await captureAttachmentSource(userId,ctx.noteId,p.source);
  clearAttachmentBytes(final.files);
  if(final.revision!==sourceRevision)conflict();
  await active(p);
  return {entryId:transferId,verifiedFileCount:metadata.count};
}
