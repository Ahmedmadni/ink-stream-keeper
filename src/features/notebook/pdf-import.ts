import { createPage, serializeNotebook, type NotebookPage } from "./model";
import { pdfPreviewScale } from "./vault-pdf-policy";

export const MAX_IMPORT_PDF_BYTES = 8 * 1024 * 1024;
export const MAX_IMPORT_PDF_PAGES = 8;
const MAX_RASTER_DATA = 2_000_000; // Leave notebook space for handwriting and later edits.

/** Rasterize locally; persist ordinary v1 pages so older clients can open
 * them. Never persist PDF actions, links, attachments, or the source bytes. */
export async function importPdfAsNotebook(file: File, signal: AbortSignal, onPage: (done: number, total: number) => void) {
  if (file.size > MAX_IMPORT_PDF_BYTES) throw new Error(`حجم الملف أكبر من ${MAX_IMPORT_PDF_BYTES / (1024 * 1024)} ميجابايت. قسّمه إلى أجزاء أصغر ثم استورد كل جزء.`);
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
    if (count < 1 || count > MAX_IMPORT_PDF_PAGES)
      throw new Error(`الملف ${count} صفحة، والحد ${MAX_IMPORT_PDF_PAGES} صفحات. قسّمه إلى أجزاء أصغر ثم استورد كل جزء.`);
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
        storage += image.length;
        if (storage > MAX_RASTER_DATA)
          throw new Error(`امتلأت مساحة صور الاستيراد عند الصفحة ${number} من ${count}. لم يتغيّر ملفك الأصلي؛ جرّب ملفًا أصغر أو اقسمه إلى أجزاء.`);
        const width = Math.max(1, Math.floor(Math.min(landscape ? 900 : 650, (landscape ? 580 : 845) * source.width / source.height)));
        pages.push({
          ...createPage({ paper: "plain", orientation: landscape ? "landscape" : "portrait", tint: "white" }),
          html: `<img src="${image}" alt="صفحة PDF ${number}" width="${width}"><p></p>`,
        });
        onPage(number, count);
      } finally {
        page.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
    }
    return serializeNotebook({ version: 1, pages });
  } finally {
    signal.removeEventListener("abort", dispose);
    dispose();
    await disposal;
  }
}
