import { describe, expect, test } from "bun:test";
import { encryptAttachments, decryptAttachments, type EncryptedAttachments } from "../src/features/notebook/vault-attachments";
import { encodeAttachmentPackage, decodeAttachmentPackage, MAX_VAULT_PACKAGE_BYTES } from "../src/features/notebook/vault-attachment-format";

const context = { userId: "account", noteId: "note", transferId: "transfer" };
const files = [{ id: "1", name: "فاتورة.pdf", mime: "application/pdf", bytes: new Uint8Array([0, 255, 1]).buffer }];
async function setup() {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const pack = await encryptAttachments(files, context, key);
  return { key, pack, buffer: encodeAttachmentPackage(pack) };
}
describe("vault attachment binary format", () => {
  test("restores exact encrypted bytes and authenticated original after binary persistence", async () => {
    const { key, pack, buffer } = await setup();
    const persisted = await new Blob([buffer]).arrayBuffer();
    const decoded = decodeAttachmentPackage(persisted);
    expect(decoded).toEqual(pack);
    expect(encodeAttachmentPackage(decoded)).toEqual(buffer);
    expect(await decryptAttachments(decoded, context, key)).toEqual(files);
    expect(new TextDecoder().decode(buffer)).not.toContain("فاتورة.pdf");
  });
  test("rejects every truncated prefix and appended bytes", async () => {
    const { buffer } = await setup();
    for (let n = 0; n < buffer.byteLength; n++)
      expect(() => decodeAttachmentPackage(buffer.slice(0, n))).toThrow();
    const extra = new Uint8Array(buffer.byteLength + 1);
    extra.set(new Uint8Array(buffer));
    expect(() => decodeAttachmentPackage(extra.buffer)).toThrow();
  });
  test("rejects invalid magic, count, lengths and oversized input", async () => {
    const { buffer } = await setup();
    for (const [offset, byte] of [[0, 0], [4, 255], [17, 255]]) {
      const copy = buffer.slice(0);
      new Uint8Array(copy)[offset] = byte;
      expect(() => decodeAttachmentPackage(copy)).toThrow();
    }
    expect(() => decodeAttachmentPackage(new ArrayBuffer(MAX_VAULT_PACKAGE_BYTES + 1))).toThrow();
  });
  test("requires authenticated decryption even when framing is valid", async () => {
    const { buffer, key } = await setup();
    const bytes = new Uint8Array(buffer);
    bytes[bytes.length - 1] ^= 1;
    await expect(decryptAttachments(decodeAttachmentPackage(buffer), context, key)).rejects.toThrow();
  });
  test("encoder rejects malformed parts and parser owns independent bytes", async () => {
    const { buffer, pack, key } = await setup();
    const decoded = decodeAttachmentPackage(buffer);
    new Uint8Array(buffer).fill(0);
    expect(await decryptAttachments(decoded, context, key)).toEqual(files);
    const malformed = { ...pack, wrappedKey: { ...pack.wrappedKey, ciphertext: new ArrayBuffer(16) } };
    expect(() => encodeAttachmentPackage(malformed)).toThrow();
    expect(() => encodeAttachmentPackage({ ...pack, version: 2 } as unknown as EncryptedAttachments)).toThrow();
  });
});
