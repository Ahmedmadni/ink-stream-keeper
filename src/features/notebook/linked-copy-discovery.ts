import { listPreparedAttachmentIds, readPreparedAttachment, type DiscoverableAttachmentJournal } from "./vault-attachment-journal";

/** Discover only journal records for this source note while vault is unlocked.
 * Do not trust an unverified local marker as proof of completed transfer. */
export async function listNoteTransferIds(userId:string,noteId:string,key:CryptoKey,store:DiscoverableAttachmentJournal,assertActive:()=>Promise<void>) {
  const ids=await listPreparedAttachmentIds(userId,store,assertActive);
  const matches:string[]=[];
  for(const id of ids) {
    await assertActive();
    const record=await readPreparedAttachment(userId,id,key,store,assertActive);
    if(record.prepared.context.noteId===noteId)matches.push(id);
  }
  await assertActive();
  return matches;
}
