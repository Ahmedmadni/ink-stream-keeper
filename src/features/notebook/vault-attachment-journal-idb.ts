import type { JournalRecord } from "./vault-attachment-journal";
import type { CleanableAttachmentJournal } from "./vault-journal-cleanup";
import { MAX_VAULT_PACKAGE_BYTES } from "./vault-attachment-format";

const DB = "memoflow-vault-attachment-journal";
const STORE = "prepared";
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("التخزين المحلي غير متاح.")); return; }
    const request = indexedDB.open(DB, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE))
        request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onblocked = () => { blocked = true; reject(new Error("تعذر فتح سجل النقل المحلي.")); };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (blocked) { request.result.close(); return; }
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}
async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      // Success means the transaction committed, not just the request.
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onabort = () => { db.close(); reject(tx.error ?? new Error("لم يُحفظ سجل النقل.")); };
    } catch (error) { db.close(); reject(error); }
  });
}
export const browserAttachmentJournal: CleanableAttachmentJournal = {
  async add(record,isActive=()=>true) {
    if(!isActive())throw Error("أُغلقت جلسة الخزنة.");
    const db=await openDB();
    if(!isActive()){db.close();throw Error("أُغلقت جلسة الخزنة.");}
    return new Promise<void>((resolve,reject)=>{
      try{
        const tx=db.transaction(STORE,"readwrite");
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onabort=()=>{db.close();reject(tx.error??Error("لم يُحفظ سجل النقل."));};
        const request=tx.objectStore(STORE).add(record);
        request.onsuccess=()=>{if(!isActive())tx.abort();};
      }catch(error){db.close();reject(error);}
    });
  },
  async get(id) { return transact<JournalRecord | undefined>("readonly", store => store.get(id)); },
  async removeIfUnchanged(expected,isActive) {
    if(!isActive())return false;
    if(!(expected.body instanceof Blob)||expected.body.size>MAX_VAULT_PACKAGE_BYTES)return false;
    // Read the expected immutable Blob before opening the transaction.
    const bytes=new Uint8Array(await expected.body.arrayBuffer());
    if(!isActive())return false;
    const db=await openDB();
    if(!isActive()){db.close();return false;}
    return new Promise<boolean>((resolve,reject)=>{
      try{
        const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);
        let removed=false;
        const req=store.get(expected.id);
        req.onsuccess=()=>{
          if(!isActive()){tx.abort();return;}
          const current=req.result as JournalRecord|undefined;
          if(!current||current.version!==expected.version||current.userId!==expected.userId||current.transferId!==expected.transferId||
            current.id!==expected.id||current.iv!==expected.iv||current.ct!==expected.ct||!(current.body instanceof Blob)||
            current.body.size!==bytes.length||current.body.type!==expected.body.type)return;
          // Blob I/O is asynchronous. Keep this readwrite transaction alive
          // with requests, so a competing writer cannot replace the record
          // between the byte comparison and deletion.
          let equal:boolean|undefined,failed=false;
          const deadline=Date.now()+15000;
          void current.body.arrayBuffer().then(buffer=>{
            const actual=new Uint8Array(buffer);
            equal=actual.length===bytes.length&&actual.every((value,index)=>value===bytes[index]);
          }).catch(()=>{failed=true;});
          const check=()=>{
            if(!isActive()||failed||Date.now()>deadline){tx.abort();return;}
            if(equal===false)return;
            if(equal===true){
              const deletion=store.delete(expected.id);
              deletion.onsuccess=()=>{
                if(!isActive()){tx.abort();return;}
                const verify=store.getKey(expected.id);
                verify.onsuccess=()=>{if(!isActive()||verify.result!==undefined){tx.abort();return;}removed=true;};
              };
              return;
            }
            store.getKey(expected.id).onsuccess=check;
          };
          check();
        };
        tx.oncomplete=()=>{db.close();resolve(removed);};
        tx.onabort=()=>{db.close();reject(tx.error??Error("Local cleanup failed"));};
      }catch(error){db.close();reject(error);}
    });
  },
  async listKeys(prefix) {
    if (!/^[0-9a-f-]{36}[/]$/.test(prefix)) throw new Error("Invalid journal account prefix");
    const range = IDBKeyRange.bound(prefix, prefix.slice(0, -1) + "0", false, true);
    return transact<IDBValidKey[]>("readonly", store => store.getAllKeys(range));
  },
};
