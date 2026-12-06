import {readPreparedAttachment,type AttachmentJournalStore,type JournalRecord} from "./vault-attachment-journal";
import {attachmentPackagePath} from "./vault-attachment-transfer";
import {decodeAttachmentPackage,MAX_VAULT_PACKAGE_BYTES} from "./vault-attachment-format";
import {decryptAttachments,clearAttachmentBytes} from "./vault-attachments";

const MAGIC=[77,70,74,49]; // MFJ1
const HEADER=8,MAX_METADATA=8192;
export const MAX_JOURNAL_BACKUP_BYTES=HEADER+MAX_METADATA+MAX_VAULT_PACKAGE_BYTES;
type Active=()=>Promise<void>;
function fail():never{throw Error("نسخة سجل النقل غير صالحة أو غير مطابقة للحساب.");}
function path(userId:string,transferId:string){return attachmentPackagePath({userId,noteId:transferId,transferId});}
async function authenticate(record:JournalRecord,userId:string,key:CryptoKey,active:Active){
 const {prepared}=await readPreparedAttachment(userId,record.transferId,key,{get:async()=>record,add:async()=>{throw Error("Read only");}},active);
 const files=await decryptAttachments(decodeAttachmentPackage(await prepared.body.arrayBuffer()),prepared.context,key);
 try{await active();return {count:files.length,noteId:prepared.context.noteId};}finally{clearAttachmentBytes(files);}
}
/** Single-transfer portable backup. No plaintext note, filename or revision is exported.
 * Requires the same vault key and account on restore. Not a complete vault backup. */
export async function exportJournalBackup(userId:string,transferId:string,key:CryptoKey,store:AttachmentJournalStore,active:Active):Promise<Blob>{
 await active();
 const record=await store.get(path(userId,transferId));
 if(!record)fail();
 if(record.transferId!==transferId)fail();
 await authenticate(record,userId,key,active);
 const meta=new TextEncoder().encode(JSON.stringify({version:record.version,id:record.id,userId:record.userId,transferId:record.transferId,iv:record.iv,ct:record.ct}));
 if(meta.length>MAX_METADATA)fail();
 const header=new Uint8Array(HEADER);header.set(MAGIC);new DataView(header.buffer).setUint32(4,meta.length);
 await active();
 return new Blob([header,meta,record.body],{type:"application/octet-stream"});
}
export async function importJournalBackup(file:Blob,userId:string,key:CryptoKey,store:AttachmentJournalStore,active:Active,expectedNoteId?:string,isActive:()=>boolean=()=>true){
 await active();
 if(!(file instanceof Blob)||file.size<HEADER||file.size>MAX_JOURNAL_BACKUP_BYTES)fail();
 const header=new Uint8Array(await file.slice(0,HEADER).arrayBuffer());
 if(!MAGIC.every((v,i)=>header[i]===v))fail();
 const size=new DataView(header.buffer).getUint32(4);
 if(!size||size>MAX_METADATA||HEADER+size>=file.size)fail();
 const meta:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await file.slice(HEADER,HEADER+size).arrayBuffer()));
 if(!meta||typeof meta!=="object")fail();
 const m=meta as Omit<JournalRecord,"body">;
 if(Object.keys(m).sort().join(",")!=="ct,id,iv,transferId,userId,version"||m.userId!==userId||typeof m.transferId!=="string"||m.id!==path(userId,m.transferId)||m.version!==1)fail();
 const body=file.slice(HEADER+size,file.size,"application/octet-stream");
 const record:JournalRecord={...m,body};
 const verified=await authenticate(record,userId,key,active);
 if(expectedNoteId!==undefined&&verified.noteId!==expectedNoteId)fail();
 const verifiedFileCount=verified.count;
 await active();
 // Atomic insert only: concurrent or existing IDs must never be overwritten.
 if(await store.get(record.id))throw Error("سجل النقل موجود بالفعل؛ لم يُستبدل.");
 await active();
 if(!isActive())throw Error("أُغلقت جلسة الخزنة.");
 await store.add(record,isActive);
 await active();
 return {transferId:record.transferId,verifiedFileCount};
}
