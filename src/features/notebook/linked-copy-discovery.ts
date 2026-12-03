import { listPreparedAttachmentIds, readPreparedAttachment, type DiscoverableAttachmentJournal } from "./vault-attachment-journal";

export type NoteTransferDiscovery={matches:string[];unreadableCount:number};

/** Authenticate each journal's metadata independently. A failed metadata read
 * must not conceal other recoverable transfers, nor authorize a new copy.
 * Storage failures and invalidated sessions still fail the whole scan. */
export async function discoverNoteTransfers(userId:string,noteId:string,key:CryptoKey,store:DiscoverableAttachmentJournal,assertActive:()=>Promise<void>):Promise<NoteTransferDiscovery> {
  const ids=await listPreparedAttachmentIds(userId,store,assertActive);
  const matches:string[]=[];
  let unreadableCount=0;
  for(const id of ids) {
    await assertActive();
    // Keep storage I/O outside the per-record error boundary.
    const snapshot=await store.get(userId+"/"+id+".mfa");
    await assertActive();
    try {
      const record=await readPreparedAttachment(userId,id,key,{
        get:async()=>snapshot,
        add:async()=>{throw Error("Read-only journal discovery");}
      },assertActive);
      if(record.prepared.context.noteId===noteId)matches.push(id);
    } catch {
      // A lock/account change or connectivity failure is not corruption.
      await assertActive();
      unreadableCount++;
    }
  }
  await assertActive();
  return {matches,unreadableCount};
}

/** Strict compatibility path for callers requiring complete discovery. */
export async function listNoteTransferIds(userId:string,noteId:string,key:CryptoKey,store:DiscoverableAttachmentJournal,assertActive:()=>Promise<void>) {
  const result=await discoverNoteTransfers(userId,noteId,key,store,assertActive);
  if(result.unreadableCount)throw Error("تعذر التحقق من جميع سجلات النقل.");
  return result.matches;
}
