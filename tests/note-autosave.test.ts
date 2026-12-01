import { describe, expect, test } from "bun:test";
import {
  NoteAutosave,
  NoteConflict,
  type NoteDraftStore,
  type NoteVersion,
  type StoredNoteDraft,
} from "../src/features/notes/autosave";
import { createNoteDraftStore } from "../src/features/notes/draft-store";

const base: NoteVersion = {
  title: "العنوان",
  content: "النص الأصلي",
  updated_at: "2026-10-11T00:00:00Z",
};
const version = (content: string, n: number): NoteVersion => ({
  ...base,
  content,
  updated_at: `2026-10-11T00:00:0${n}Z`,
});
class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() {
    return this.values.size;
  }
  key(index: number) {
    return [...this.values.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
  clear() {
    this.values.clear();
  }
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}
function setup(initial = base) {
  const storage = new MemoryStorage();
  const store = createNoteDraftStore(storage, "user-a", "note-a", "tab-a");
  const calls: {
    draft: { title: string; content: string };
    expected: NoteVersion;
    response: ReturnType<typeof deferred<NoteVersion>>;
  }[] = [];
  const controller = new NoteAutosave(
    initial,
    store,
    (draft, expected) => {
      const response = deferred<NoteVersion>();
      calls.push({ draft, expected, response });
      return response.promise;
    },
    60_000,
  );
  controller.start();
  return { controller, store, storage, calls };
}

describe("note autosave integrity", () => {
  test("edits during a save are serialized and an old response cannot replace newer input", async () => {
    const { controller, store, calls } = setup();
    controller.edit({ content: "أول تعديل" });
    const pending = controller.flush();
    controller.edit({ content: "آخر تعديل" });
    expect(calls).toHaveLength(1);
    calls[0].response.resolve(version("أول تعديل", 1));
    await Promise.resolve();
    expect(calls).toHaveLength(2);
    expect(calls[1].expected.updated_at).toBe(version("أول تعديل", 1).updated_at);
    expect(controller.getSnapshot().draft.content).toBe("آخر تعديل");
    expect(store.read()?.draft.content).toBe("آخر تعديل");
    calls[1].response.resolve(version("آخر تعديل", 2));
    await pending;
    expect(controller.getSnapshot().state).toBe("saved");
    expect(store.read()).toBeNull();
    controller.stop();
  });
  test("reverting text while a different write is pending still saves the final intention", async () => {
    const { controller, calls } = setup();
    controller.edit({ content: "تعديل مؤقت" });
    const pending = controller.flush();
    controller.edit({ content: base.content });
    calls[0].response.resolve(version("تعديل مؤقت", 1));
    await Promise.resolve();
    expect(calls[1].draft.content).toBe(base.content);
    calls[1].response.resolve(version(base.content, 2));
    await pending;
    controller.stop();
  });
  test("failed saves survive closing and a subsequent editor restores the draft", async () => {
    const { controller, storage, calls } = setup();
    controller.edit({ title: "عنوان محلي", content: "مسودة بلا شبكة" });
    const pending = controller.flush();
    calls[0].response.reject(new Error("offline"));
    await pending;
    controller.stop();
    const restored = new NoteAutosave(
      base,
      createNoteDraftStore(storage, "user-a", "note-a", "tab-new"),
      async () => base,
    );
    expect(restored.getSnapshot().draft).toEqual({
      title: "عنوان محلي",
      content: "مسودة بلا شبكة",
    });
    expect(restored.getSnapshot().recovered).toBe(true);
    expect(restored.getSnapshot().state).toBe("dirty");
  });
  test("a detached save acknowledgement cannot delete a newer reopened draft", async () => {
    const { controller, calls, storage } = setup();
    controller.edit({ content: "مسودة أولى" });
    const pending = controller.flush();
    controller.stop();
    const newer = createNoteDraftStore(storage, "user-a", "note-a", "tab-new");
    newer.write({ base, draft: { ...base, content: "مسودة أحدث" } });
    calls[0].response.resolve(version("مسودة أولى", 1));
    await pending;
    expect(newer.read()?.draft.content).toBe("مسودة أحدث");
  });
  test("conflicts retain the original base through another local edit and reload", async () => {
    const { controller, calls, store, storage } = setup();
    controller.edit({ content: "نسختي" });
    const pending = controller.flush();
    const remote = version("نسخة جهاز آخر", 1);
    calls[0].response.reject(new NoteConflict(remote));
    await pending;
    controller.edit({ content: "نسختي بعد التنبيه" });
    await controller.flush();
    expect(calls).toHaveLength(1);
    expect(store.read()?.base.content).toBe(base.content);
    controller.stop();
    const restored = new NoteAutosave(
      remote,
      createNoteDraftStore(storage, "user-a", "note-a", "next"),
      async () => remote,
    );
    expect(restored.getSnapshot().state).toBe("conflict");
    expect(restored.getSnapshot().draft.content).toBe("نسختي بعد التنبيه");
  });
  test("explicit conflict resolution writes against the latest server revision", async () => {
    const { controller, calls } = setup();
    controller.edit({ content: "نسختي" });
    const pending = controller.flush();
    const remote = version("نسخة أخرى", 1);
    calls[0].response.reject(new NoteConflict(remote));
    await pending;
    controller.keepDraft();
    expect(calls[1].expected).toEqual(remote);
    calls[1].response.resolve(version("نسختي", 2));
    await controller.flush();
    controller.stop();
  });
  test("refetches update metadata revisions without erasing dirty input", () => {
    const { controller } = setup();
    controller.edit({ content: "مسودتي" });
    controller.receiveRemote({ ...base, updated_at: version("", 1).updated_at });
    expect(controller.getSnapshot().draft.content).toBe("مسودتي");
    expect(controller.getSnapshot().state).toBe("dirty");
    controller.receiveRemote(version("نص جهاز آخر", 2));
    expect(controller.getSnapshot().state).toBe("conflict");
    controller.stop();
  });
  test("storage quota errors never report successful local persistence", () => {
    const unavailable = () => {
      throw new Error("quota");
    };
    const store: NoteDraftStore = {
      read: () => null,
      write: unavailable,
      clearSaved: () => {},
      discard: () => {},
    };
    const controller = new NoteAutosave(base, store, async () => base);
    controller.start();
    controller.edit({ content: "غير محفوظ محليًا" });
    expect(controller.getSnapshot().localError).toBe(true);
    expect(controller.getSnapshot().draft.content).toBe("غير محفوظ محليًا");
    controller.stop();
  });
});

describe("local note draft isolation", () => {
  test("saving a modified recovered draft also clears its superseded source", () => {
    const storage = new MemoryStorage();
    createNoteDraftStore(storage, "a", "n", "closed-tab").write({
      base,
      draft: { ...base, content: "مسودة مستعادة" },
    });
    const next = createNoteDraftStore(storage, "a", "n", "new-tab");
    next.read();
    const saved = { ...base, content: "تعديل المسودة المستعادة" };
    next.write({ base, draft: saved });
    next.clearSaved(saved);
    expect(createNoteDraftStore(storage, "a", "n", "again").read()).toBeNull();
  });
  test("accounts and notes cannot load each other's draft", () => {
    const storage = new MemoryStorage();
    createNoteDraftStore(storage, "a", "n", "tab").write({
      base,
      draft: { ...base, content: "خاص" },
    });
    expect(createNoteDraftStore(storage, "b", "n", "tab").read()).toBeNull();
    expect(createNoteDraftStore(storage, "a", "other", "tab").read()).toBeNull();
  });
  test("recovering one revision never removes another tab's newer edit", () => {
    const storage = new MemoryStorage();
    const first = createNoteDraftStore(storage, "a", "n", "one");
    first.write({ base, draft: { ...base, content: "أول" } });
    const second = createNoteDraftStore(storage, "a", "n", "two");
    expect(second.read()?.draft.content).toBe("أول");
    second.write({ base, draft: { ...base, content: "أول" } });
    first.write({ base, draft: { ...base, content: "أحدث" } });
    second.clearSaved({ ...base, content: "أول" });
    expect(createNoteDraftStore(storage, "a", "n", "three").read()?.draft.content).toBe("أحدث");
  });
  test("a failed local write keeps the previous persisted revision", () => {
    const storage = new MemoryStorage();
    const store = createNoteDraftStore(storage, "a", "n", "one");
    store.write({ base, draft: { ...base, content: "آخر حفظ ناجح" } });
    storage.setItem = () => {
      throw new Error("quota");
    };
    expect(() => store.write({ base, draft: { ...base, content: "لم يحفظ" } })).toThrow();
    expect(store.read()?.draft.content).toBe("آخر حفظ ناجح");
  });
});

describe("autosave avoids duplicate editor work without weakening recovery",()=>{
  function countedStore(){
    let writes=0, fail=false, stored:StoredNoteDraft|null=null;
    const store:NoteDraftStore={
      read:()=>stored,
      write:value=>{writes++;if(fail)throw Error("quota");stored=value;},
      clearSaved:()=>{stored=null;},
      discard:()=>{stored=null;},
    };
    return {store,writes:()=>writes,fail:(value:boolean)=>{fail=value;}};
  }
  test("unchanged clean and dirty emissions do not write or notify",()=>{
    const counted=countedStore(),controller=new NoteAutosave(base,counted.store,async()=>base,60000);
    controller.start();let notifications=0;controller.subscribe(()=>{notifications++;});
    controller.edit({content:base.content});expect(counted.writes()).toBe(0);expect(notifications).toBe(0);
    controller.edit({content:"large draft"});expect(counted.writes()).toBe(1);expect(notifications).toBe(1);
    const snapshot=controller.getSnapshot();
    controller.edit({content:"large draft"});controller.edit({title:base.title});
    expect(counted.writes()).toBe(1);expect(notifications).toBe(1);expect(controller.getSnapshot()).toBe(snapshot);
    expect(counted.store.read()?.draft.content).toBe("large draft");controller.stop();
  });
  test("real edits publish the correct local failure status in a single notification",()=>{
    const counted=countedStore(),controller=new NoteAutosave(base,counted.store,async()=>base,60000);
    controller.start();const notifications:boolean[]=[];controller.subscribe(()=>notifications.push(controller.getSnapshot().localError));
    counted.fail(true);controller.edit({content:"unsaved"});expect(notifications).toEqual([true]);
    expect(controller.getSnapshot().draft.content).toBe("unsaved");
    counted.fail(false);controller.edit({content:"unsaved"});
    expect(notifications).toEqual([true,false]);expect(counted.writes()).toBe(2);expect(counted.store.read()?.draft.content).toBe("unsaved");
    controller.stop();
  });
  test("duplicate emissions during an in-flight write preserve the acknowledgement and do not rewrite",async()=>{
    const counted=countedStore(),response=deferred<NoteVersion>();
    const controller=new NoteAutosave(base,counted.store,()=>response.promise,60000);controller.start();
    controller.edit({content:"pending"});const pending=controller.flush();
    const snapshot=controller.getSnapshot();controller.edit({content:"pending"});
    expect(counted.writes()).toBe(1);expect(controller.getSnapshot()).toBe(snapshot);expect(snapshot.state).toBe("saving");
    response.resolve(version("pending",1));await pending;expect(controller.getSnapshot().state).toBe("saved");
    expect(counted.store.read()).toBeNull();controller.stop();
  });
  test("duplicate conflict edits keep their conflict and original durable base",async()=>{
    const counted=countedStore(),controller=new NoteAutosave(base,counted.store,async()=>{throw new NoteConflict(version("remote",1));},60000);
    controller.start();controller.edit({content:"mine"});await controller.flush();
    const snapshot=controller.getSnapshot();controller.edit({content:"mine"});
    expect(controller.getSnapshot()).toBe(snapshot);expect(snapshot.state).toBe("conflict");expect(counted.writes()).toBe(1);
    expect(counted.store.read()?.base).toEqual(base);controller.stop();
  });
});

describe("draft readback integrity",()=>{
  test("a silently failed write retains the previous verified revision",()=>{
    const storage=new MemoryStorage(),store=createNoteDraftStore(storage,"a","n","tab");
    store.write({base,draft:{...base,content:"verified"}});
    const key=storage.key(0),raw=storage.getItem(key!);
    storage.setItem=()=>{};
    expect(()=>store.write({base,draft:{...base,content:"unverified"}})).toThrow("readback");
    expect(storage.getItem(key!)).toBe(raw);
    expect(store.read()?.draft.content).toBe("verified");
  });
  test("changed same-key recovered bytes are never deleted on acknowledgement",()=>{
    const storage=new MemoryStorage(),first=createNoteDraftStore(storage,"a","n","one");
    first.write({base,draft:{...base,content:"recovered"}});
    const next=createNoteDraftStore(storage,"a","n","two");next.read();
    const key=storage.key(0)!;const record=JSON.parse(storage.getItem(key)!);
    record.draft.content="modified same key";storage.setItem(key,JSON.stringify(record));
    const saved={...base,content:"explicit save"};next.write({base,draft:saved});next.clearSaved(saved);
    expect(JSON.parse(storage.getItem(key)!).draft.content).toBe("modified same key");
  });
  test("mismatched revision key fails closed without removing data",()=>{
    const storage=new MemoryStorage(),store=createNoteDraftStore(storage,"a","n","one");
    store.write({base,draft:{...base,content:"original"}});
    const key=storage.key(0)!,raw=storage.getItem(key)!;
    storage.setItem(key+"-wrong",raw);
    expect(()=>createNoteDraftStore(storage,"a","n","two").read()).toThrow("Invalid local draft revision");
    expect(storage.getItem(key)).toBe(raw);expect(storage.getItem(key+"-wrong")).toBe(raw);
  });
});

describe("recovery read failures remain visible and retry safely",()=>{
  function recoveryStore(value:StoredNoteDraft|null){
    let fail=true,clears=0,writes=0;
    const store:NoteDraftStore={read:()=>{if(fail)throw Error("read unavailable");return value;},write:()=>{writes++;},clearSaved:()=>{clears++;},discard:()=>{}};
    return {store,allow:()=>{fail=false;},clears:()=>clears,writes:()=>writes};
  }
  test("startup does not hide a failed recovery read or clear unread revisions",()=>{
    const f=recoveryStore({base,draft:{title:base.title,content:"recovered"}});
    const controller=new NoteAutosave(base,f.store,async()=>base,60000);
    controller.start();expect(controller.getSnapshot().recoveryReadError).toBe(true);expect(f.clears()).toBe(0);
    controller.retryRecovery();expect(controller.getSnapshot().recoveryReadError).toBe(true);
    f.allow();controller.retryRecovery();expect(controller.getSnapshot().draft.content).toBe("recovered");
    expect(controller.getSnapshot().state).toBe("dirty");expect(controller.getSnapshot().recovered).toBe(true);
    expect(controller.getSnapshot().recoveryReadError).toBe(false);expect(f.writes()).toBe(0);controller.stop();
  });
  test("retry retains conflict with the original base when remote differs",()=>{
    const f=recoveryStore({base,draft:{title:base.title,content:"mine"}});
    const remote=version("remote",1),controller=new NoteAutosave(remote,f.store,async()=>remote,60000);
    controller.start();f.allow();controller.retryRecovery();
    expect(controller.getSnapshot().state).toBe("conflict");expect(controller.getSnapshot().remote).toEqual(remote);
    expect(controller.getSnapshot().draft.content).toBe("mine");expect(f.writes()).toBe(0);controller.stop();
  });
  test("new edits permanently disable recovery retry in the current session",async()=>{
    const f=recoveryStore({base,draft:{title:base.title,content:"old local"}});
    const controller=new NoteAutosave(base,f.store,async()=>version("new edit",1),60000);
    controller.start();controller.edit({content:"new edit"});f.allow();controller.retryRecovery();
    expect(controller.getSnapshot().draft.content).toBe("new edit");expect(controller.getSnapshot().canRetryRecovery).toBe(false);
    await controller.flush();controller.retryRecovery();
    expect(controller.getSnapshot().draft.content).toBe("new edit");expect(controller.getSnapshot().recoveryReadError).toBe(true);controller.stop();
  });
});

describe("note lifecycle checkpoints",()=>{
  test("background and resume events share one in-flight save without changing newer input",async()=>{
    const {controller,calls,store}=setup();
    controller.edit({content:"first"});
    const pending=controller.checkpoint();
    expect(controller.checkpoint()).toBe(pending);expect(calls).toHaveLength(1);
    controller.edit({content:"newer"});
    expect(store.read()?.draft.content).toBe("newer");
    calls[0].response.resolve(version("first",1));await Promise.resolve();
    expect(calls[1].draft.content).toBe("newer");
    calls[1].response.resolve(version("newer",2));await pending;
    expect(controller.getSnapshot().state).toBe("saved");controller.stop();
  });
  test("checkpoint retries a failed synchronous local write before remote save",async()=>{
    let failing=true,writes=0,stored:StoredNoteDraft|null=null;
    const store:NoteDraftStore={read:()=>stored,write:v=>{writes++;if(failing)throw Error("quota");stored=v;},clearSaved:()=>{},discard:()=>{}};
    const response=deferred<NoteVersion>();const controller=new NoteAutosave(base,store,()=>response.promise,60000);controller.start();
    controller.edit({content:"draft"});expect(controller.getSnapshot().localError).toBe(true);
    failing=false;const pending=controller.checkpoint();expect(writes).toBe(2);expect(store.read()?.draft.content).toBe("draft");
    expect(controller.getSnapshot().localError).toBe(false);response.resolve(version("draft",1));await pending;controller.stop();
  });
  test("unread recovery and stopped editors are not cleared or uploaded by lifecycle",async()=>{
    let clears=0,saves=0;
    const store:NoteDraftStore={read:()=>{throw Error("unread");},write:()=>{},clearSaved:()=>{clears++;},discard:()=>{}};
    const controller=new NoteAutosave(base,store,async()=>{saves++;return base;},60000);
    controller.start();await controller.checkpoint();expect(clears).toBe(0);expect(saves).toBe(0);expect(controller.getSnapshot().recoveryReadError).toBe(true);
    controller.edit({content:"dirty"});controller.stop();await controller.checkpoint();expect(saves).toBe(0);
  });
  test("checkpoint does not upload an unresolved conflict",async()=>{
    const {controller,calls,store}=setup();controller.edit({content:"mine"});const pending=controller.flush();
    calls[0].response.reject(new NoteConflict(version("remote",1)));await pending;
    await controller.checkpoint();expect(calls).toHaveLength(1);expect(controller.getSnapshot().state).toBe("conflict");
    expect(store.read()?.draft.content).toBe("mine");controller.stop();
  });
});

describe("remote revision reconciliation after an in-flight save",()=>{
 test("newest remote version is reconciled after acknowledgement and stale arrivals are ignored",async()=>{
   const {controller,calls}=setup();
   controller.edit({content:"mine"});const pending=controller.flush();
   controller.receiveRemote(version("latest",3));controller.receiveRemote(version("older",2));
   expect(controller.getSnapshot().draft.content).toBe("mine");
   calls[0].response.resolve(version("mine",1));await pending;
   expect(controller.getSnapshot().draft.content).toBe("latest");
   expect(controller.getSnapshot().state).toBe("clean");controller.stop();
 });
 test("deferred remote older than save acknowledgement cannot roll back saved data",async()=>{
   const {controller,calls}=setup();controller.edit({content:"mine"});const pending=controller.flush();
   controller.receiveRemote(version("stale",1));calls[0].response.resolve(version("mine",2));await pending;
   expect(controller.getSnapshot().draft.content).toBe("mine");
   expect(controller.getSnapshot().state).toBe("saved");controller.stop();
 });
 test("failed save plus deferred divergent remote preserves local input and exposes conflict",async()=>{
   const {controller,calls,store}=setup();controller.edit({content:"mine"});const pending=controller.flush();
   controller.receiveRemote(version("remote",3));calls[0].response.reject(Error("offline"));await pending;
   expect(controller.getSnapshot().state).toBe("conflict");
   expect(controller.getSnapshot().remote?.content).toBe("remote");
   expect(store.read()?.draft.content).toBe("mine");
   controller.receiveRemote(version("older",2));expect(controller.getSnapshot().remote?.content).toBe("remote");controller.stop();
 });
 test("detached controller never applies a queued remote revision",async()=>{
   const {controller,calls,store}=setup();controller.edit({content:"mine"});const pending=controller.flush();
   controller.receiveRemote(version("other",3));controller.stop();
   calls[0].response.resolve(version("mine",1));await pending;
   expect(controller.getSnapshot().draft.content).toBe("mine");
   expect(store.read()?.draft.content).toBe("mine");
 });
});

describe("offline-aware note autosave",()=>{
  test("offline edits persist immediately and reconnect sends only the latest draft",async()=>{
    const {controller,calls,store}=setup();
    await controller.setOnline(false);
    controller.edit({content:"offline one"});controller.edit({content:"offline two"});
    await controller.flush();await controller.checkpoint();
    expect(calls).toHaveLength(0);expect(controller.getSnapshot().online).toBe(false);
    expect(store.read()?.draft.content).toBe("offline two");
    const pending=controller.setOnline(true);
    expect(calls).toHaveLength(1);expect(calls[0].draft.content).toBe("offline two");
    calls[0].response.resolve(version("offline two",1));await pending;
    expect(controller.getSnapshot().state).toBe("saved");controller.stop();
  });
  test("offline during CAS accepts acknowledgement but defers the newer edit",async()=>{
    const {controller,calls,store}=setup();
    controller.edit({content:"first"});const pending=controller.flush();
    const offline=controller.setOnline(false);controller.edit({content:"later"});
    calls[0].response.resolve(version("first",1));await pending;await offline;
    expect(calls).toHaveLength(1);expect(controller.getSnapshot().state).toBe("dirty");
    expect(store.read()?.draft.content).toBe("later");expect(store.read()?.base.content).toBe("first");
    const retry=controller.setOnline(true);expect(calls[1].expected.content).toBe("first");
    calls[1].response.resolve(version("later",2));await retry;controller.stop();
  });
  test("initial offline recovery does not upload before connectivity resumes",async()=>{
    const {controller,storage}=setup();controller.edit({content:"recovered offline"});controller.stop();
    let saves=0;const restored=new NoteAutosave(base,createNoteDraftStore(storage,"user-a","note-a","next"),async()=>{saves++;return version("recovered offline",1);},1);
    await restored.setOnline(false);restored.start();await restored.flush();
    expect(saves).toBe(0);expect(restored.getSnapshot().draft.content).toBe("recovered offline");
    await restored.setOnline(true);expect(saves).toBe(1);restored.stop();
  });
  test("reconnecting never uploads an unresolved conflict",async()=>{
    const {controller,calls,store}=setup();controller.edit({content:"mine"});const pending=controller.flush();
    calls[0].response.reject(new NoteConflict(version("remote",1)));await pending;
    await controller.setOnline(false);await controller.setOnline(true);
    expect(calls).toHaveLength(1);expect(controller.getSnapshot().state).toBe("conflict");
    expect(store.read()?.draft.content).toBe("mine");controller.stop();
  });
});
