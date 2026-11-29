import type { AttachmentJournalStore, JournalRecord } from "./vault-attachment-journal";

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
export const browserAttachmentJournal: AttachmentJournalStore = {
  async add(record) { await transact("readwrite", store => store.add(record)); },
  async get(id) { return transact<JournalRecord | undefined>("readonly", store => store.get(id)); },
};
