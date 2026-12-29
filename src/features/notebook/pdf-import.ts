import { createPage, serializeNotebook, type NotebookPage } from "./model";
import { pdfPreviewScale } from "./vault-pdf-policy";
import { makePageRef, pageInlineBudget, pageSpillEnabled, type PageImage } from "./page-store";

export const MAX_IMPORT_PDF_BYTES = 8 * 1024 * 1024;
export const MAX_IMPORT_PDF_PAGES = 8;
const MAX_RASTER_DATA = 2_000_000; // Leave notebook space for handwriting and later edits.

/** Ceilings that apply only when pages can spill to storage instead of the note text. */
export const MAX_IMPORT_PDF_BYTES_SPILLED = 64 * 1024 * 1024;
export const MAX_IMPORT_PDF_PAGES_SPILLED = 500;
/**
 * When pages can spill, keep the inline part small on purpose: the note text is
 * also copied into the local draft store, whose quota is about 5 MB per origin.
 * Two dense pages inline already make a draft record that cannot be written.
 */
const INLINE_BUDGET_SPILLED = 700_000;

export type PdfImportResult = {
  content: string;
  /** Pages that did not fit the note text; the caller uploads them to storage. */
  spill: { batchId: string; pages: PageImage[] };
};

/** Rasterize locally; persist ordinary v1 pages so older clients can open
 * them. Never persist PDF actions, links, attachments, or the source bytes. */
export async function importPdfAsNotebook(file: File, signal: AbortSignal, onPage: (done: number, total: number) => void): Promise<PdfImportResult> {
  const spillAllowed = pageSpillEnabled();
  const byteCeiling = spillAllowed ? MAX_IMPORT_PDF_BYTES_SPILLED : MAX_IMPORT_PDF_BYTES;
  const pageCeiling = spillAllowed ? MAX_IMPORT_PDF_PAGES_SPILLED : MAX_IMPORT_PDF_PAGES;
  const inlineBudget = spillAllowed ? pageInlineBudget(INLINE_BUDGET_SPILLED) : MAX_RASTER_DATA;
  const batchId = crypto.randomUUID();
  const spilled: PageImage[] = [];
  if (file.size > byteCeiling) throw new Error(`حجم الملف أكبر من ${byteCeiling / (1024 * 1024)} ميجابايت. قسّمه إلى أجزاء أصغر ثم استورد كل جزء.`);
  const header = await file.slice(0, 1024).text();
  if (!header.includes("%PDF-")) throw new Error("الملف المختار ليس PDF صالحًا.");
  const [pdf, worker] = await Promise.all([
    import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdf.getDocument({ data: bytes, disableAutoFetch: true, disableRange: true,
    disableStream: true, isEvalSupported: false, enableXfa: false,
    useSystemFonts: true, useWorkerFetch: false, useWasm: false, maxImageSize: 8_000_000,
    stopAtErrors: true, verbosity: 0 });
  let disposal: Promise<void> | undefined;
  const dispose = () => { disposal ??= task.destroy().catch(() => {}); };
  signal.addEventListener("abort", dispose, { once: true });
  try {
    const documentProxy = await task.promise;
    const count = documentProxy.numPages;
    if (count < 1 || count > pageCeiling)
      throw new Error(`الملف ${count} صفحة، والحد ${pageCeiling} صفحة. قسّمه إلى أجزاء أصغر ثم استورد كل جزء.`);
    const pages: NotebookPage[] = [];
    let storage = 0;
    for (let number = 1; number <= count; number++) {
      signal.throwIfAborted();
      const page = await documentProxy.getPage(number);
      const canvas = document.createElement("canvas");
      try {
        const source = page.getViewport({ scale: 1 });
        const landscape = source.width > source.height;
        const viewport = page.getViewport({ scale: Math.min(pdfPreviewScale(source.width, source.height), 1180 / Math.max(source.width, source.height)) });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("تعذر عرض الصفحة على هذا الجهاز.");
        await page.render({ canvas, canvasContext: context, viewport, annotationMode: 0, background: "#ffffff" }).promise;
        signal.throwIfAborted();
        const image = canvas.toDataURL("image/jpeg", 0.87);
        if (!image.startsWith("data:image/jpeg;base64,")) throw new Error("تعذر تجهيز صورة الصفحة.");
        // The note text keeps room for handwriting: once the inline budget is
        // spent, the page spills to storage instead of failing the import.
        let imageSource = image;
        if (storage + image.length > inlineBudget) {
          if (!spillAllowed)
            throw new Error(`امتلأت مساحة صور الاستيراد عند الصفحة ${number} من ${count}. لم يتغيّر ملفك الأصلي؛ جرّب ملفًا أصغر أو اقسمه إلى أجزاء.`);
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((value) => resolve(value), "image/jpeg", 0.87));
          if (!blob) throw new Error("تعذر تجهيز صورة الصفحة.");
          spilled.push({ index: number, blob });
          imageSource = makePageRef(batchId, number);
        } else {
          storage += image.length;
        }
        const width = Math.max(1, Math.floor(Math.min(landscape ? 900 : 650, (landscape ? 580 : 845) * source.width / source.height)));
        pages.push({
          ...createPage({ paper: "plain", orientation: landscape ? "landscape" : "portrait", tint: "white" }),
          html: `<img src="${imageSource}" alt="صفحة PDF ${number}" width="${width}"><p></p>`,
        });
        onPage(number, count);
      } finally {
        page.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
    }
    return { content: serializeNotebook({ version: 1, pages }), spill: { batchId, pages: spilled } };
  } finally {
    signal.removeEventListener("abort", dispose);
    dispose();
    await disposal;
  }
}
