import {z} from "zod";
import {encryptOfflineNotebookEdit,decryptOfflineNotebookEdit,validateOfflineNotebookEdit,type OfflineNotebookEdit,type OfflineEditIdentity} from "./notebook-edit-crypto";

const DATABASE="memoflow-encrypted-notebook-edits";
const STORE="revisions";
const ACCOUNT="accountId";
const uuid=z.string().uuid();
const MAX_RECORDS=32;
const MAX_ACCOUNT_CHARS=64*1024*1024;
const MAX_RECORD_CHARS=Math.ceil((12*1024*1024+16)/3)*4+4096;
export const OFFLINE_REVISION_LIMITS=Object.freeze({records:MAX_RECORDS,encryptedChars:MAX_ACCOUNT_CHARS,fileBytes:MAX_RECORD_CHARS});
export type OfflineEditMetadata=OfflineEditIdentity&{createdAt:string;encryptedChars:number};
type Row=OfflineEditMetadata&{version:1;key:string;encrypted:string};
const keyOf=(id:OfflineEditIdentity)=>[uuid.parse(id.accountId),uuid.parse(id.noteId),uuid.parse(id.editId)].join(":");
function checkedRow(input:unknown):Row{
 const row=z.object({version:z.literal(1),key:z.string().max(110),accountId:uuid,noteId:uuid,editId:uuid,
  createdAt:z.string().datetime({offset:true}),encryptedChars:z.number().int().positive().max(MAX_RECORD_CHARS),
  encrypted:z.string().min(1).max(MAX_RECORD_CHARS)}).strict().parse(input);
 if(row.key!==keyOf(row)||row.encryptedChars!==row.encrypted.length)throw Error("بيانات التعديل المحلي غير متطابقة.");
 return row;
}
function metadata(row:Row):OfflineEditMetadata{
 return {accountId:row.accountId,noteId:row.noteId,editId:row.editId,createdAt:row.createdAt,encryptedChars:row.encryptedChars};
}
function openDb():Promise<IDBDatabase>{
 if(typeof indexedDB==="undefined")return Promise.reject(Error("التخزين المشفر غير متاح."));
 return new Promise((resolve,reject)=>{
  let blocked=false;
  const request=indexedDB.open(DATABASE,1);
  request.onupgradeneeded=()=>{
   const store=request.result.createObjectStore(STORE,{keyPath:"key"});
   store.createIndex(ACCOUNT,"accountId",{unique:false});
  };
  request.onerror=()=>reject(request.error??Error("تعذر فتح تخزين التعديلات."));
  request.onblocked=()=>{blocked=true;reject(Error("أغلق نوافذ MemoFlow الأخرى."));};
  request.onsuccess=()=>{
   const db=request.result;
   if(blocked){db.close();return;}
   db.onversionchange=()=>db.close();resolve(db);
  };
 });
}
async function transaction<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore,done:(result:T)=>void,fail:(error:unknown)=>void)=>void):Promise<T>{
 const db=await openDb();
 return new Promise((resolve,reject)=>{
  let tx:IDBTransaction|undefined,outcome:T,reason:unknown;
  const fail=(error:unknown)=>{reason=error;try{tx?.abort();}catch{/* already settled */}};
  try{
   tx=db.transaction(STORE,mode);
   tx.oncomplete=()=>{db.close();resolve(outcome);};
   tx.onabort=()=>{db.close();reject(reason??tx?.error??Error("فشل حفظ التعديل المحلي."));};
   tx.onerror=()=>{reason??=tx?.error;};
   run(tx.objectStore(STORE),v=>{outcome=v;},fail);
  }catch(error){fail(error);db.close();reject(error);}
 });
}
async function getRow(id:OfflineEditIdentity):Promise<Row>{
 const key=keyOf(id);
 return transaction<Row>("readonly",(store,done,fail)=>{
  const request=store.get(key);
  request.onsuccess=()=>{try{
   const row=checkedRow(request.result);
   if(row.key!==key)throw Error("هوية التعديل غير مطابقة.");
   done(row);
  }catch(error){fail(error);}};
 });
}
/** Atomic append, optionally accepting only byte-identical existing ciphertext. */
async function insertRow(row:Row,allowIdentical:boolean,isActive=()=>true):Promise<"inserted"|"exists">{
 return transaction<"inserted"|"exists">("readwrite",(store,done,fail)=>{
  let count=0,chars=0;
  const request=store.index(ACCOUNT).openCursor(IDBKeyRange.only(row.accountId));
  request.onsuccess=()=>{try{
   if(!isActive())throw Error("توقف الاستيراد بسبب إغلاق المحرر.");
   const cursor=request.result;
   if(cursor){
    const prior=checkedRow(cursor.value);
    if(prior.accountId!==row.accountId)throw Error("تعديل يخص حسابًا مختلفًا.");
    if(prior.key===row.key){
     if(allowIdentical&&prior.encrypted===row.encrypted){done("exists");return;}
     throw Error("توجد نسخة بالهوية نفسها؛ لا يمكن استبدالها.");
    }
    count++;chars+=prior.encryptedChars;
    cursor.continue();return;
   }
   if(count>=MAX_RECORDS||chars+row.encryptedChars>MAX_ACCOUNT_CHARS)throw Error("بلغت سعة التعديلات المحلية؛ لا تُحذف النسخ السابقة تلقائيًا.");
   const add=store.add(row);
   add.onsuccess=()=>done("inserted");
  }catch(error){fail(error);}};
 });
}
/** Immutable per-revision add. Capacity checks and insert share one serialized
 * IndexedDB transaction; no eviction or overwrite of unsynchronized edits. */
export async function saveOfflineNotebookEdit(input:OfflineNotebookEdit,password:string):Promise<OfflineEditMetadata>{
 const edit=validateOfflineNotebookEdit(input);
 const encrypted=await encryptOfflineNotebookEdit(edit,password);
 const row=checkedRow({version:1,key:keyOf(edit),...metadataIdentity(edit),createdAt:new Date().toISOString(),encryptedChars:encrypted.length,encrypted});
 await insertRow(row,false);
 const stored=await getRow(edit);
 if(stored.encrypted!==encrypted||stored.createdAt!==row.createdAt)throw Error("تعذر التحقق من قراءة التعديل المشفر.");
 const verified=await decryptOfflineNotebookEdit(stored.encrypted,password,edit);
 if(verified.base.title!==edit.base.title||verified.base.content!==edit.base.content||verified.base.updated_at!==edit.base.updated_at||
    verified.draft.title!==edit.draft.title||verified.draft.content!==edit.draft.content)throw Error("محتوى التعديل المستعاد غير مطابق.");
 return metadata(stored);
}
function metadataIdentity(id:OfflineEditIdentity){return {accountId:id.accountId,noteId:id.noteId,editId:id.editId};}
export async function listOfflineNotebookEdits(accountId:string,noteId?:string):Promise<OfflineEditMetadata[]>{
 uuid.parse(accountId);if(noteId!==undefined)uuid.parse(noteId);
 return transaction<OfflineEditMetadata[]>("readonly",(store,done,fail)=>{
  const result:OfflineEditMetadata[]=[];let count=0,chars=0;
  const request=store.index(ACCOUNT).openCursor(IDBKeyRange.only(accountId));
  request.onsuccess=()=>{try{
   const cursor=request.result;
   if(!cursor){done(result.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.editId.localeCompare(b.editId)));return;}
   const row=checkedRow(cursor.value);
   if(row.accountId!==accountId)throw Error("تعديل يخص حسابًا مختلفًا.");
   count++;chars+=row.encryptedChars;
   if(count>MAX_RECORDS||chars>MAX_ACCOUNT_CHARS)throw Error("سعة التعديلات المحلية غير صالحة.");
   if(noteId===undefined||row.noteId===noteId)result.push(metadata(row));
   cursor.continue();
  }catch(error){fail(error);}};
 });
}
export async function openOfflineNotebookEdit(id:OfflineEditIdentity,password:string):Promise<OfflineNotebookEdit>{
 const row=await getRow(id);
 return decryptOfflineNotebookEdit(row.encrypted,password,id);
}

/** Portable export: only authenticated ciphertext is returned, never plaintext.
 * Password verification prevents exporting a damaged or mismatched revision.
 */
export async function exportOfflineNotebookEdit(id:OfflineEditIdentity,password:string):Promise<string>{
 const row=await getRow(id);
 await decryptOfflineNotebookEdit(row.encrypted,password,id);
 return row.encrypted;
}
/** Import a single encrypted revision for the currently unlocked account/note.
 * Authenticate the complete envelope before opening any write transaction.
 * An identical ciphertext is idempotent; a different existing revision with
 * the same identity is rejected. Never replace a stored version.
 */
export async function importOfflineNotebookEdit(raw:string,accountId:string,noteId:string,password:string,isActive=()=>true):Promise<{status:"inserted"|"exists";row:OfflineEditMetadata}>{
 uuid.parse(accountId);uuid.parse(noteId);
 if(typeof raw!=="string"||raw.length>MAX_RECORD_CHARS)throw Error("حجم ملف التعديل المشفر غير صالح.");
 const identity=z.object({accountId:uuid,noteId:uuid,editId:uuid}).parse(JSON.parse(raw));
 if(identity.accountId!==accountId||identity.noteId!==noteId)throw Error("الملف لا يخص الحساب والدفتر المحددين.");
 await decryptOfflineNotebookEdit(raw,password,identity);
 const row=checkedRow({version:1,key:keyOf(identity),...identity,createdAt:new Date().toISOString(),encryptedChars:raw.length,encrypted:raw});
 if(!isActive())throw Error("توقف الاستيراد بسبب إغلاق المحرر.");
 const status=await insertRow(row,true,isActive);
 const stored=await getRow(identity);
 if(stored.encrypted!==raw)throw Error("تعذر التحقق من النسخة المستوردة.");
 return {status,row:metadata(stored)};
}

/** Explicit local removal only after the caller has re-selected an independent
 * encrypted export. Verify exact ciphertext and password, then compare/delete
 * within a single transaction. Never modifies the archive or remote note.
 * A file check proves readable matching bytes, not future external durability.
 */
export async function archiveOfflineNotebookEdit(id:OfflineEditIdentity,externalRaw:string,password:string,isActive:()=>boolean):Promise<void>{
 const expected=metadataIdentity(id),key=keyOf(expected);
 if(!isActive())throw Error("توقف الأرشفة بسبب إغلاق المحرر.");
 if(typeof externalRaw!=="string"||externalRaw.length>MAX_RECORD_CHARS)throw Error("حجم ملف النسخة المشفرة غير صالح.");
 const initial=await getRow(expected);
 if(initial.encrypted!==externalRaw)throw Error("الملف الخارجي لا يطابق النسخة المحلية بالضبط.");
 await decryptOfflineNotebookEdit(externalRaw,password,expected);
 if(!isActive())throw Error("توقف الأرشفة بسبب إغلاق المحرر.");
 await transaction<void>("readwrite",(store,done,fail)=>{
  const get=store.get(key);
  get.onsuccess=()=>{try{
   if(!isActive())throw Error("توقف الأرشفة بسبب إغلاق المحرر.");
   const current=checkedRow(get.result);
   if(current.key!==key||current.encrypted!==externalRaw||current.createdAt!==initial.createdAt)
    throw Error("تغيرت النسخة المحلية أثناء التحقق؛ لم تُحذف.");
   const remove=store.delete(key);
   remove.onsuccess=()=>{try{
    if(!isActive())throw Error("توقف الأرشفة بسبب إغلاق المحرر.");
    const verify=store.get(key);
    verify.onsuccess=()=>{try{
     if(!isActive()||verify.result!==undefined)throw Error("تعذر التحقق من إزالة النسخة المحلية.");
     done(undefined);
    }catch(error){fail(error);}};
   }catch(error){fail(error);}};
  }catch(error){fail(error);}};
 });
}
