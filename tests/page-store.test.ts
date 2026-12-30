import { describe, expect, test } from "bun:test";
import {
  PAGE_IMAGE_MIME,
  createPageCache,
  deletePageImages,
  isPageRef,
  makePageRef,
  pageObjectPath,
  pageRefsInHtml,
  parsePageRef,
  replacePageRefs,
  storePageImages,
  uploadPageImages,
  registerPageImages,
  type PageStorePort,
} from "../src/features/notebook/page-store";

const UID = "11111111-2222-4333-8444-555555555555";
const BATCH = "batch-0001-abcd";
const NOTE = "note-1";

function fakePort() {
  const uploads: { path: string; size: number }[] = [];
  const rows: { id: string; noteId: string; storagePath: string }[] = [];
  const removed: string[] = [];
  let nextId = 0;
  const port: PageStorePort = {
    async upload(path, blob) {
      uploads.push({ path, size: blob.size });
    },
    async remove(paths) {
      removed.push(...paths);
    },
    async insertRows(input) {
      for (const row of input) rows.push({ id: `row-${++nextId}`, noteId: row.noteId, storagePath: row.storagePath });
    },
    async listRows(noteId) {
      return rows.filter((row) => row.noteId === noteId);
    },
    async deleteRows(ids) {
      for (const id of ids) {
        const at = rows.findIndex((row) => row.id === id);
        if (at >= 0) rows.splice(at, 1);
      }
    },
  };
  return { port, uploads, rows, removed };
}

describe("page references", () => {
  test("round-trips a reference and its object path", () => {
    const ref = makePageRef(BATCH, 7);
    expect(ref).toBe(`mf-page:notebook-pages/${BATCH}/7.jpg`);
    expect(parsePageRef(ref)).toEqual({ batchId: BATCH, index: 7 });
    expect(pageObjectPath(UID, ref)).toBe(`${UID}/notebook-pages/${BATCH}/7.jpg`);
    expect(isPageRef(ref)).toBe(true);
  });

  test("rejects anything that is not a page reference", () => {
    expect(isPageRef("data:image/jpeg;base64,AAA")).toBe(false);
    expect(parsePageRef("mf-page:notebook-pages/../etc/passwd")).toBeNull();
    expect(parsePageRef("mf-page:notebook-pages/short/1.jpg")).toBeNull();
    expect(parsePageRef(`mf-page:notebook-pages/${BATCH}/0.jpg`)).toBeNull();
    expect(() => makePageRef("bad", 1)).toThrow();
    expect(() => makePageRef(BATCH, 0)).toThrow();
  });

  test("finds and rewrites references inside page HTML only", () => {
    const ref = makePageRef(BATCH, 1);
    const html = `<p>مقدمة</p><img src="${ref}" alt="صفحة 1"><img src="data:image/jpeg;base64,AAA">`;
    expect(pageRefsInHtml(html)).toEqual([ref]);
    const rewritten = replacePageRefs(html, new Map([[ref, "blob:page-1"]]));
    expect(rewritten).toContain('src="blob:page-1"');
    expect(rewritten).toContain("data:image/jpeg;base64,AAA");
    // An unresolved reference stays untouched so the reader can retry.
    expect(replacePageRefs(html, new Map())).toBe(html);
  });
});

describe("storing spilled pages", () => {
  test("uploads every page, then registers rows for backup and accounting", async () => {
    const { port, uploads, rows } = fakePort();
    const pages = [
      { index: 6, blob: new Blob([new Uint8Array(10)]) },
      { index: 7, blob: new Blob([new Uint8Array(20)]) },
    ];
    const refs = await storePageImages(port, { uid: UID, batchId: BATCH, noteId: NOTE, pages });
    expect(refs).toEqual([makePageRef(BATCH, 6), makePageRef(BATCH, 7)]);
    expect(uploads).toEqual([
      { path: `${UID}/notebook-pages/${BATCH}/6.jpg`, size: 10 },
      { path: `${UID}/notebook-pages/${BATCH}/7.jpg`, size: 20 },
    ]);
    expect(rows.map((row) => row.storagePath)).toEqual(uploads.map((entry) => entry.path));
    expect(PAGE_IMAGE_MIME).toBe("image/x-notebook-page");
  });

  test("writes no rows when an upload fails", async () => {
    const { port, rows } = fakePort();
    port.upload = async () => {
      throw new Error("network");
    };
    await expect(storePageImages(port, { uid: UID, batchId: BATCH, noteId: NOTE, pages: [{ index: 6, blob: new Blob(["x"]) }] }))
      .rejects.toThrow("network");
    expect(rows).toHaveLength(0);
  });

  test("deleting a note removes its page objects and rows", async () => {
    const { port, rows, removed } = fakePort();
    await storePageImages(port, {
      uid: UID,
      batchId: BATCH,
      noteId: NOTE,
      pages: [{ index: 1, blob: new Blob(["a"]) }, { index: 2, blob: new Blob(["b"]) }],
    });
    expect(rows).toHaveLength(2);
    expect(await deletePageImages(port, NOTE)).toBe(2);
    expect(removed).toHaveLength(2);
    expect(rows).toHaveLength(0);
    expect(await deletePageImages(port, NOTE)).toBe(0);
  });
});

describe("page cache", () => {
  test("loads a page once and reuses the object URL", async () => {
    let loads = 0;
    const cache = createPageCache(async () => {
      loads += 1;
      return new Blob(["x"]);
    });
    const [a, b] = await Promise.all([cache.resolve("ref-a"), cache.resolve("ref-a")]);
    expect(loads).toBe(1);
    expect(a).toBe(b);
    expect(cache.get("ref-a")).toBe(a);
  });

  test("a failed load is retried and reports null", async () => {
    let attempts = 0;
    const cache = createPageCache(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("offline");
      return new Blob(["x"]);
    });
    expect(await cache.resolve("ref-b")).toBeNull();
    expect(await cache.resolve("ref-b")).toStartWith("blob:");
    expect(attempts).toBe(2);
  });
});

describe("editor round-trip", () => {
  test("display swaps references for object URLs and restore puts them back", async () => {
    const { createPageRefResolver } = await import("../src/features/notebook/page-store");
    const ref = makePageRef(BATCH, 3);
    const resolver = createPageRefResolver(async () => new Blob(["page"]));
    expect(await resolver.resolveAll([ref])).toBe(1);
    const stored = `<img src="${ref}" alt="صفحة 3">`;
    const displayed = resolver.display(stored);
    expect(displayed).not.toContain("mf-page:");
    expect(displayed).toContain("blob:");
    expect(resolver.restore(displayed)).toBe(stored);
    resolver.clear();
  });

  test("an unresolved reference is left as a reference, never saved as a blob URL", async () => {
    const { createPageRefResolver } = await import("../src/features/notebook/page-store");
    const ref = makePageRef(BATCH, 4);
    const resolver = createPageRefResolver(async () => {
      throw new Error("offline");
    });
    expect(await resolver.resolveAll([ref])).toBe(0);
    const stored = `<img src="${ref}">`;
    expect(resolver.display(stored)).toBe(stored);
    expect(resolver.restore(stored)).toBe(stored);
    resolver.clear();
  });
});

describe("spilling one import", () => {
  test("uploading is separate from registering, so the note is created last", async () => {
    const { port, uploads, rows } = fakePort();
    const pages = [{ index: 6, blob: new Blob([new Uint8Array(5)]) }];
    const refs = await uploadPageImages(port, { uid: UID, batchId: BATCH, pages });
    expect(refs).toEqual([makePageRef(BATCH, 6)]);
    expect(uploads).toHaveLength(1);
    expect(rows).toHaveLength(0);
    await registerPageImages(port, { uid: UID, batchId: BATCH, noteId: NOTE, pages });
    expect(rows).toHaveLength(1);
    expect(rows[0].storagePath).toBe(`${UID}/notebook-pages/${BATCH}/6.jpg`);
  });

  test("sequential imports acknowledge every page with independent paths", async () => {
    const { port, uploads, rows } = fakePort();
    const pages = [1, 2, 3].map((index) => ({ index, blob: new Blob([String(index)]) }));
    const progress: number[][] = [];
    for (const [batchId, noteId] of [[BATCH, NOTE], ["batch-0002-abcd", "note-2"]]) {
      await uploadPageImages(port, { uid: UID, batchId, pages, onProgress: (done, total) => progress.push([done, total]) });
      await registerPageImages(port, { uid: UID, batchId, noteId, pages });
    }
    expect(new Set(uploads.map((entry) => entry.path)).size).toBe(6);
    expect(rows.filter((row) => row.noteId === NOTE)).toHaveLength(3);
    expect(rows.filter((row) => row.noteId === "note-2")).toHaveLength(3);
    expect(progress).toEqual([[1, 3], [2, 3], [3, 3], [1, 3], [2, 3], [3, 3]]);
  });

  test("a missing second acknowledgement releases the import without registering or sending later pages", async () => {
    const { port, uploads, rows } = fakePort();
    const upload = port.upload;
    let release!: () => void;
    port.upload = async (path, blob) => {
      await upload(path, blob);
      if (path.endsWith("/2.jpg")) await new Promise<void>((resolve) => { release = resolve; });
    };
    const pages = [1, 2, 3].map((index) => ({ index, blob: new Blob([String(index)]) }));
    const progress: number[] = [];
    await expect(uploadPageImages(port, { uid: UID, batchId: BATCH, pages, timeoutMs: 20, onProgress: (done) => progress.push(done) })).rejects.toThrow("انتهت مهلة رفع");
    expect(progress).toEqual([1]);
    expect(uploads).toHaveLength(2);
    expect(rows).toHaveLength(0);
    release();
    await Promise.resolve();
    port.upload = upload;
    await uploadPageImages(port, { uid: UID, batchId: "batch-retry-abcd", pages });
    expect(uploads).toHaveLength(5);
    expect(progress).toEqual([1]);
  });

  test("cancelling an awaiting upload cannot resume the abandoned batch", async () => {
    const { port, uploads } = fakePort();
    const upload = port.upload;
    const controller = new AbortController();
    let release!: () => void;
    port.upload = async (path, blob) => {
      await upload(path, blob);
      await new Promise<void>((resolve) => { release = resolve; controller.abort(); });
    };
    const pages = [1, 2].map((index) => ({ index, blob: new Blob([String(index)]) }));
    await expect(uploadPageImages(port, { uid: UID, batchId: BATCH, pages, signal: controller.signal })).rejects.toThrow();
    release();
    await Promise.resolve();
    expect(uploads).toHaveLength(1);
  });

  test("registering nothing writes nothing", async () => {
    const { port, rows } = fakePort();
    await registerPageImages(port, { uid: UID, batchId: BATCH, noteId: NOTE, pages: [] });
    expect(rows).toHaveLength(0);
  });
});

describe("spill switch and budget", () => {
  test("spilling is on unless a device opts out", async () => {
    const { pageSpillEnabled, PAGE_SPILL_FLAG } = await import("../src/features/notebook/page-store");
    const store = new Map();
    const previous = globalThis.window;
    globalThis.window = { localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
    } } as unknown as Window & typeof globalThis;
    try {
      expect(pageSpillEnabled()).toBe(true);
      store.set(PAGE_SPILL_FLAG, "0");
      expect(pageSpillEnabled()).toBe(false);
    } finally {
      if (previous === undefined) delete (globalThis as { window?: unknown }).window;
      else globalThis.window = previous;
    }
  });

  test("the inline budget can be lowered but never raised past the default", async () => {
    const { pageInlineBudget, PAGE_BUDGET_FLAG, MIN_INLINE_BUDGET } = await import("../src/features/notebook/page-store");
    const store = new Map();
    const previous = globalThis.window;
    globalThis.window = { localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
    } } as unknown as Window & typeof globalThis;
    try {
      expect(pageInlineBudget(700_000)).toBe(700_000);
      store.set(PAGE_BUDGET_FLAG, "120000");
      expect(pageInlineBudget(700_000)).toBe(120_000);
      store.set(PAGE_BUDGET_FLAG, "900000");
      expect(pageInlineBudget(700_000)).toBe(700_000);
      store.set(PAGE_BUDGET_FLAG, String(MIN_INLINE_BUDGET - 1));
      expect(pageInlineBudget(700_000)).toBe(700_000);
    } finally {
      if (previous === undefined) delete (globalThis as { window?: unknown }).window;
      else globalThis.window = previous;
    }
  });
});
