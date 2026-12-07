// Limits apply to inline preview only; encrypted storage and authentication
// remain unchanged. Inspect dimensions before handing bytes to the image decoder.
export const MAX_RASTER_PIXELS=8_000_000;
export const MAX_RASTER_EDGE=8192;
const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
export function rasterPreviewDimensions(bytes:ArrayBuffer,mime:string):{width:number;height:number}|null{
 const b=new Uint8Array(bytes),view=new DataView(bytes);
 const bounded=(width:number,height:number)=>width>0&&height>0&&width<=MAX_RASTER_EDGE&&height<=MAX_RASTER_EDGE&&width*height<=MAX_RASTER_PIXELS?{width,height}:null;
 if(mime==="image/png"){
  if(b.length<33||![137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)||view.getUint32(8)!==13||![73,72,68,82].every((v,i)=>b[12+i]===v))return null;
  return bounded(view.getUint32(16),view.getUint32(20));
 }
 if(mime!=="image/jpeg"||b.length<4||b[0]!==255||b[1]!==216)return null;
 let offset=2;
 // JPEG segment headers, never entropy-coded scan data.
 while(offset<b.length){
  if(b[offset++]!==255)return null;
  while(offset<b.length&&b[offset]===255)offset++;
  if(offset>=b.length)return null;
  const marker=b[offset++];
  if(marker===0xda||marker===0xd9||marker===0||marker===0xd8)return null;
  if(marker===1||(marker>=0xd0&&marker<=0xd7))continue;
  if(offset+2>b.length)return null;
  const size=view.getUint16(offset);
  if(size<2||size>b.length-offset)return null;
  if(sof.has(marker)){
   if(size<8)return null;
   const components=b[offset+7];
   if(!components||size!==8+3*components)return null;
   return bounded(view.getUint16(offset+5),view.getUint16(offset+3));
  }
  offset+=size;
 }
 return null;
}
