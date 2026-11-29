import {test,expect} from "bun:test";
import {pdfPreviewScale,MAX_PDF_PIXELS} from "../src/features/notebook/vault-pdf-policy";
test("PDF canvas size is bounded for extreme aspect ratios",()=>{
  for(const [w,h] of [[612,792],[100000,1],[1,100000],[10000,10000]]){
    const s=pdfPreviewScale(w,h);
    expect(w*s).toBeLessThanOrEqual(1000.00001);
    expect(h*s).toBeLessThanOrEqual(1600.00001);
    expect(w*h*s*s).toBeLessThanOrEqual(MAX_PDF_PIXELS);
  }
  for(const invalid of [0,-1,Infinity,NaN,100001])expect(()=>pdfPreviewScale(invalid,100)).toThrow();
});
