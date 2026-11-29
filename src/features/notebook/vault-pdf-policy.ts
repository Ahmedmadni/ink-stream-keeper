export const MAX_PDF_PAGES=200;
export const MAX_PDF_PIXELS=2_000_000;
export function pdfPreviewScale(width:number,height:number) {
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width>100000||height>100000)
    throw Error("Invalid PDF page dimensions");
  return Math.min(2,1000/width,1600/height,Math.sqrt(MAX_PDF_PIXELS/(width*height)));
}
