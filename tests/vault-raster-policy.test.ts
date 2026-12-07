import {expect,test} from "bun:test";
import {rasterPreviewDimensions,MAX_RASTER_EDGE} from "../src/features/notebook/vault-raster-policy";
function png(width:number,height:number){
 const b=new Uint8Array(33);b.set([137,80,78,71,13,10,26,10]);
 const v=new DataView(b.buffer);v.setUint32(8,13);b.set([73,72,68,82],12);
 v.setUint32(16,width);v.setUint32(20,height);return b.buffer;
}
function jpeg(width:number,height:number,marker=0xc0){
 return new Uint8Array([255,216,255,224,0,4,1,2,255,marker,0,11,8,height>>8,height&255,width>>8,width&255,1,1,17,0,255,217]).buffer;
}
test("PNG dimension policy accepts normal previews and bounds large or invalid sizes",()=>{
 expect(rasterPreviewDimensions(png(1920,1080),"image/png")).toEqual({width:1920,height:1080});
 for(const [w,h] of [[0,1],[MAX_RASTER_EDGE+1,1],[3000,3000],[0xffffffff,1]])expect(rasterPreviewDimensions(png(w,h),"image/png")).toBeNull();
 const invalid=png(1,1);new DataView(invalid).setUint32(8,12);
 expect(rasterPreviewDimensions(invalid,"image/png")).toBeNull();
 expect(rasterPreviewDimensions(png(1,1).slice(0,24),"image/png")).toBeNull();
});
test("JPEG baseline and progressive headers are accepted within preview limits",()=>{
 for(const marker of [0xc0,0xc2])expect(rasterPreviewDimensions(jpeg(1024,768,marker),"image/jpeg")).toEqual({width:1024,height:768});
 expect(rasterPreviewDimensions(jpeg(4000,4000),"image/jpeg")).toBeNull();
 expect(rasterPreviewDimensions(jpeg(0,1),"image/jpeg")).toBeNull();
 expect(rasterPreviewDimensions(jpeg(1,1).slice(0,15),"image/jpeg")).toBeNull();
 const invalid=jpeg(1,1);new DataView(invalid).setUint16(4,65535);
 expect(rasterPreviewDimensions(invalid,"image/jpeg")).toBeNull();
 expect(rasterPreviewDimensions(jpeg(1,1),"image/png")).toBeNull();
 expect(rasterPreviewDimensions(png(1,1),"image/svg+xml")).toBeNull();
});
