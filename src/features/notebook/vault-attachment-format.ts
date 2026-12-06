import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_COUNT, type EncryptedAttachments } from "./vault-attachments";

// MFA1: magic, count (u8), then wrapped key, manifest and ordered files.
// Each part has a 12-byte IV, big-endian u32 ciphertext length and ciphertext.
const MAGIC = [0x4d, 0x46, 0x41, 0x31];
const HEADER = 5;
const FRAME = 16;
const TAG = 16;
const MANIFEST_LIMIT = 512 * 1024;
export const MAX_VAULT_PACKAGE_BYTES = HEADER + (MAX_ATTACHMENT_COUNT + 2) * FRAME +
  48 + MANIFEST_LIMIT + TAG + MAX_ATTACHMENT_BYTES + MAX_ATTACHMENT_COUNT * TAG;
type Part = EncryptedAttachments["manifest"];

function valid(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid vault attachment binary format");
}

function checkLength(index: number, length: number) {
  valid(Number.isSafeInteger(length) && length >= TAG);
  if (index === 0) valid(length === 48);
  else if (index === 1) valid(length <= MANIFEST_LIMIT + TAG);
  else valid(length <= MAX_ATTACHMENT_BYTES + TAG);
}

/** Only ciphertext and IVs are serialized; this format does not authenticate
 * content by itself. Always decrypt and verify after reading it back. */
export function encodeAttachmentPackage(pack: EncryptedAttachments): ArrayBuffer {
  valid(pack?.version === 1 && Array.isArray(pack.files) && pack.files.length <= MAX_ATTACHMENT_COUNT);
  const parts = [pack.wrappedKey, pack.manifest, ...pack.files];
  let total = HEADER;
  let fileBytes = 0;
  for (const [i, part] of parts.entries()) {
    valid(part?.iv instanceof Uint8Array && part.iv.byteLength === 12 && part.ciphertext instanceof ArrayBuffer);
    const length = part.ciphertext.byteLength;
    checkLength(i, length);
    if (i >= 2) fileBytes += length - TAG;
    total += FRAME + length;
  }
  valid(fileBytes <= MAX_ATTACHMENT_BYTES && total <= MAX_VAULT_PACKAGE_BYTES);
  const buffer = new ArrayBuffer(total);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  bytes.set(MAGIC);
  bytes[4] = pack.files.length;
  let offset = HEADER;
  for (const part of parts) {
    bytes.set(part.iv, offset);
    view.setUint32(offset + 12, part.ciphertext.byteLength, false);
    bytes.set(new Uint8Array(part.ciphertext), offset + FRAME);
    offset += FRAME + part.ciphertext.byteLength;
  }
  return buffer;
}

/** Strict bounded parser: reject truncation, unknown versions, excessive
 * allocations, extra bytes and invalid counts before returning ciphertext. */
export function decodeAttachmentPackage(buffer: ArrayBuffer): EncryptedAttachments {
  valid(buffer instanceof ArrayBuffer && buffer.byteLength >= HEADER && buffer.byteLength <= MAX_VAULT_PACKAGE_BYTES);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  valid(MAGIC.every((byte, index) => bytes[index] === byte));
  const count = bytes[4];
  valid(count <= MAX_ATTACHMENT_COUNT);
  let offset = HEADER;
  let fileBytes = 0;
  const parts: Part[] = [];
  for (let i = 0; i < count + 2; i++) {
    valid(buffer.byteLength - offset >= FRAME);
    const length = view.getUint32(offset + 12, false);
    checkLength(i, length);
    valid(length <= buffer.byteLength - offset - FRAME);
    if (i >= 2) fileBytes += length - TAG;
    valid(fileBytes <= MAX_ATTACHMENT_BYTES);
    parts.push({ iv: bytes.slice(offset, offset + 12), ciphertext: buffer.slice(offset + FRAME, offset + FRAME + length) });
    offset += FRAME + length;
  }
  valid(offset === buffer.byteLength);
  return { version: 1, wrappedKey: parts[0], manifest: parts[1], files: parts.slice(2) };
}

/** Read MFA1 frames directly from an immutable Blob, without allocating a
 * second complete package buffer. Ciphertext is still authenticated by the
 * caller; this parser only validates the binary structure. */
export async function decodeAttachmentBlob(blob:Blob,assertActive:()=>Promise<void>):Promise<EncryptedAttachments>{
  await assertActive();
  valid(blob instanceof Blob&&blob.size>=HEADER&&blob.size<=MAX_VAULT_PACKAGE_BYTES);
  const read=async(start:number,end:number)=>{
    await assertActive();
    const part=await blob.slice(start,end).arrayBuffer();
    await assertActive();
    valid(part.byteLength===end-start);
    return part;
  };
  const header=new Uint8Array(await read(0,HEADER));
  valid(MAGIC.every((byte,index)=>header[index]===byte));
  const count=header[4];
  valid(count<=MAX_ATTACHMENT_COUNT);
  let offset=HEADER,fileBytes=0;
  // Validate every frame before allocating its ciphertext.
  const frames:{iv:Uint8Array<ArrayBuffer>;start:number;end:number}[]=[];
  for(let i=0;i<count+2;i++){
    valid(blob.size-offset>=FRAME);
    const frame=await read(offset,offset+FRAME);
    const length=new DataView(frame).getUint32(12,false);
    checkLength(i,length);
    valid(length<=blob.size-offset-FRAME);
    if(i>=2)fileBytes+=length-TAG;
    valid(fileBytes<=MAX_ATTACHMENT_BYTES);
    const start=offset+FRAME,end=start+length;
    frames.push({iv:new Uint8Array(frame.slice(0,12)),start,end});
    offset=end;
  }
  valid(offset===blob.size);
  const parts:Part[]=[];
  for(const frame of frames){
    parts.push({iv:frame.iv,ciphertext:await read(frame.start,frame.end)});
  }
  await assertActive();
  return {version:1,wrappedKey:parts[0],manifest:parts[1],files:parts.slice(2)};
}
