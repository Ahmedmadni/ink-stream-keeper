/**
 * Storage-backed notebook page images.
 *
 * A dense PDF page is ~291 KB of JPEG. Inline (base64 inside the page HTML) that
 * becomes ~397 KB and the whole note is capped at 2 MB, so a study book cannot
 * fit. Pages that do not fit stay in the private `note-attachments` bucket and
 * the page HTML only carries a reference: `mf-page:<relative path>`.
 *
 * Stage 1 keeps every page inline while it fits (so existing notes and older
 * clients are untouched) and spills only the overflow.
 */

export const PAGE_IMAGE_MIME = "image/x-notebook-page";

/**
 * Pages beyond the inline budget spill to storage. This is on by default: the
 * editor keeps references intact even in older builds, so a note written here
 * survives an old client (it shows the page blank, it does not destroy the
 * reference). An escape hatch stays for a device that must not spill:
 * localStorage["memoflow.page-spill.v1"] = "0".
 */
export const PAGE_SPILL_FLAG = "memoflow.page-spill.v1";

/**
 * Optional override for how much of the note text a single import may fill
 * before spilling, so a device with little local space can keep drafts small.
 */
export const PAGE_BUDGET_FLAG = "memoflow.page-spill-budget.v1";
export const MIN_INLINE_BUDGET = 40_000;

export function pageInlineBudget(fallback: number): number {
  try {
    const raw = Number(window.localStorage.getItem(PAGE_BUDGET_FLAG));
    if (Number.isFinite(raw) && raw >= MIN_INLINE_BUDGET && raw <= fallback) return Math.floor(raw);
    return fallback;
  } catch {
    return fallback;
  }
}

export function pageSpillEnabled(): boolean {
  try {
    return window.localStorage.getItem(PAGE_SPILL_FLAG) !== "0";
  } catch {
    return true;
  }
}
export const PAGE_REF_PREFIX = "mf-page:";
export const PAGE_FOLDER = "notebook-pages";

export type PageRef = { batchId: string; index: number };

const BATCH = /^[0-9a-zA-Z-]{8,64}$/;

export function makePageRef(batchId: string, index: number): string {
  if (!BATCH.test(batchId)) throw new Error("معرّف دفعة الصفحات غير صالح.");
  if (!Number.isInteger(index) || index < 1) throw new Error("رقم الصفحة غير صالح.");
  return `${PAGE_REF_PREFIX}${PAGE_FOLDER}/${batchId}/${index}.jpg`;
}

export function isPageRef(src: string): boolean {
  return typeof src === "string" && src.startsWith(PAGE_REF_PREFIX);
}

/** Parses a reference, or returns null for anything that is not one. */
export function parsePageRef(src: string): PageRef | null {
  if (!isPageRef(src)) return null;
  const rest = src.slice(PAGE_REF_PREFIX.length);
  const match = new RegExp(`^${PAGE_FOLDER}/([0-9a-zA-Z-]{8,64})/(\\d{1,4})\\.jpg$`).exec(rest);
  if (!match) return null;
  const index = Number(match[2]);
  if (!Number.isInteger(index) || index < 1) return null;
  return { batchId: match[1], index };
}

/** The object name inside the bucket. Storage RLS requires the first folder to be the user id. */
export function pageObjectPath(uid: string, ref: string): string {
  const parsed = parsePageRef(ref);
  if (!parsed) throw new Error("مرجع صفحة غير صالح.");
  return `${uid}/${PAGE_FOLDER}/${parsed.batchId}/${parsed.index}.jpg`;
}

/** Every distinct page reference used by a page's HTML. */
export function pageRefsInHtml(html: string): string[] {
  const found = new Set<string>();
  const pattern = /<img\b[^>]*\bsrc\s*=\s*"([^"]*)"/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    if (isPageRef(match[1])) found.add(match[1]);
  }
  return [...found];
}

/** Rewrites references to resolved URLs; unresolved references are left alone. */
export function replacePageRefs(html: string, urls: Map<string, string>): string {
  if (urls.size === 0) return html;
  return html.replace(/(<img\b[^>]*\bsrc\s*=\s*")([^"]*)(")/gi, (all, head: string, src: string, tail: string) => {
    const url = isPageRef(src) ? urls.get(src) : undefined;
    return url ? `${head}${url}${tail}` : all;
  });
}

export type PageImage = { index: number; blob: Blob };

export type PageRow = { id?: string; noteId: string; name: string; sizeBytes: number; storagePath: string };

export type PageStorePort = {
  upload(path: string, blob: Blob): Promise<void>;
  remove(paths: string[]): Promise<void>;
  insertRows(rows: Omit<PageRow, "id">[]): Promise<void>;
  listRows(noteId: string): Promise<{ id: string; storagePath: string }[]>;
  deleteRows(ids: string[]): Promise<void>;
};

export const PAGE_UPLOAD_TIMEOUT_MS = 60_000;

/** Bound each acknowledgement, not the whole book. The SDK does not expose a
 * request abort option for upload; a timed-out/cancelled request might finish
 * on the server. Never continue that batch or create a note from it. A retry
 * uses a new batch ID, so a late acknowledgement cannot affect the new note. */
function awaitPageUpload(upload: () => Promise<void>, signal?: AbortSignal, timeoutMs = PAGE_UPLOAD_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const onAbort = () => finish(() => reject(signal?.reason ?? new DOMException("Aborted", "AbortError")));
    const timer = setTimeout(() => finish(() => reject(new Error("انتهت مهلة رفع صورة الصفحة. تحقق من الاتصال وأعد الاستيراد؛ ملفك الأصلي كما هو."))), timeoutMs);
    function finish(settle: () => void) {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      settle();
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    Promise.resolve().then(() => {
      signal?.throwIfAborted();
      return upload();
    }).then(() => finish(resolve), (error) => finish(() => reject(error)));
  });
}

/** Uploads spilled pages. Returns the reference for each acknowledged page, in order. */
export async function uploadPageImages(
  port: PageStorePort,
  input: { uid: string; batchId: string; pages: PageImage[]; signal?: AbortSignal; onProgress?: (done: number, total: number) => void; timeoutMs?: number },
): Promise<string[]> {
  const refs: string[] = [];
  for (const page of input.pages) {
    input.signal?.throwIfAborted();
    const ref = makePageRef(input.batchId, page.index);
    await awaitPageUpload(() => port.upload(pageObjectPath(input.uid, ref), page.blob), input.signal, input.timeoutMs);
    input.signal?.throwIfAborted();
    refs.push(ref);
    input.onProgress?.(refs.length, input.pages.length);
  }
  return refs;
}

/**
 * Registers uploaded pages as attachment rows, so backup, restore and storage
 * accounting see them like any other attachment.
 */
export async function registerPageImages(
  port: PageStorePort,
  input: { uid: string; batchId: string; noteId: string; pages: PageImage[] },
): Promise<void> {
  if (input.pages.length === 0) return;
  await port.insertRows(
    input.pages.map((page) => ({
      noteId: input.noteId,
      name: `page-${String(page.index).padStart(4, "0")}.jpg`,
      sizeBytes: page.blob.size,
      storagePath: pageObjectPath(input.uid, makePageRef(input.batchId, page.index)),
    })),
  );
}

/**
 * Uploads and registers in one call. Rows are written only after every upload
 * succeeded: a failed import must not leave a note pointing at objects that do
 * not exist.
 */
export async function storePageImages(
  port: PageStorePort,
  input: { uid: string; batchId: string; noteId: string; pages: PageImage[] },
): Promise<string[]> {
  const refs = await uploadPageImages(port, input);
  await registerPageImages(port, input);
  return refs;
}

/** Removes a note's page images from storage and the registry. Returns how many went. */
export async function deletePageImages(port: PageStorePort, noteId: string): Promise<number> {
  const rows = await port.listRows(noteId);
  if (rows.length === 0) return 0;
  await port.remove(rows.map((row) => row.storagePath));
  await port.deleteRows(rows.map((row) => row.id));
  return rows.length;
}

/** Rewrites resolved object URLs back to references before anything is saved. */
export function restoreRefs(html: string, urlToRef: Map<string, string>): string {
  if (urlToRef.size === 0) return html;
  return html.replace(/(<img\b[^>]*\bsrc\s*=\s*")([^"]*)(")/gi, (all, head: string, src: string, tail: string) => {
    const ref = urlToRef.get(src);
    return ref ? `${head}${ref}${tail}` : all;
  });
}

/**
 * Two-way resolver for one editor session: references become object URLs for
 * rendering, and object URLs go back to references on the way out, so the
 * stored note never holds a blob URL that dies with the tab.
 */
export function createPageRefResolver(load: (ref: string) => Promise<Blob>) {
  const cache = createPageCache(load);
  const refToUrl = new Map<string, string>();
  const urlToRef = new Map<string, string>();
  return {
    async resolveAll(refs: string[]): Promise<number> {
      let resolved = 0;
      await Promise.all(
        refs.map(async (ref) => {
          const url = await cache.resolve(ref);
          if (!url) return;
          refToUrl.set(ref, url);
          urlToRef.set(url, ref);
          resolved += 1;
        }),
      );
      return resolved;
    },
    display(html: string): string {
      return replacePageRefs(html, refToUrl);
    },
    restore(html: string): string {
      return restoreRefs(html, urlToRef);
    },
    clear(): void {
      cache.clear();
      refToUrl.clear();
      urlToRef.clear();
    },
  };
}

/**
 * Object-URL cache for resolved page images. Re-opening a book in the same
 * session must not download the same page twice.
 */
export function createPageCache(load: (ref: string) => Promise<Blob>) {
  const urls = new Map<string, string>();
  const pending = new Map<string, Promise<string | null>>();
  return {
    get(ref: string): string | undefined {
      return urls.get(ref);
    },
    resolve(ref: string): Promise<string | null> {
      const cached = urls.get(ref);
      if (cached) return Promise.resolve(cached);
      const inFlight = pending.get(ref);
      if (inFlight) return inFlight;
      const next = load(ref).then(
        (blob) => {
          const url = URL.createObjectURL(blob);
          urls.set(ref, url);
          pending.delete(ref);
          return url;
        },
        () => {
          pending.delete(ref);
          return null;
        },
      );
      pending.set(ref, next);
      return next;
    },
    clear(): void {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
      pending.clear();
    },
  };
}
