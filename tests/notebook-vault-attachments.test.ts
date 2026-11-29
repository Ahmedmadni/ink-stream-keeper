import { describe, expect, test } from "bun:test";
import { encryptAttachments, decryptAttachments, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_COUNT, type AttachmentInput } from "../src/features/notebook/vault-attachments";

const context = { userId: "account-a", noteId: "note-a", transferId: "transfer-a" };
const key = () => crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
const sample = (): AttachmentInput[] => [
  { id: "a", name: "فاتورة.pdf", mime: "application/pdf", bytes: new Uint8Array([0, 255, 12, 3]).buffer },
  { id: "b", name: "empty.txt", mime: "text/plain", bytes: new ArrayBuffer(0) },
];
describe("vault attachment cryptographic package", () => {
  test("round trips binary bytes, Arabic names and empty files without plaintext metadata", async () => {
    const k = await key();
    const files = sample();
    const pack = await encryptAttachments(files, context, k);
    expect(await decryptAttachments(pack, context, k)).toEqual(files);
    expect(JSON.stringify(pack)).not.toContain("فاتورة");
    expect(Object.keys(pack).sort()).toEqual(["files", "manifest", "version", "wrappedKey"]);
    const again = await encryptAttachments(files, context, k);
    expect(again.wrappedKey.ciphertext).not.toEqual(pack.wrappedKey.ciphertext);
  });
  test("rejects wrong key, account, note or transfer", async () => {
    const k = await key();
    const pack = await encryptAttachments(sample(), context, k);
    await expect(decryptAttachments(pack, context, await key())).rejects.toThrow();
    for (const field of ["userId", "noteId", "transferId"] as const)
      await expect(decryptAttachments(pack, { ...context, [field]: "other" }, k)).rejects.toThrow();
  });
  test("rejects missing, extra, swapped or tampered files and tampered manifest", async () => {
    const k = await key();
    const pack = await encryptAttachments(sample(), context, k);
    for (const files of [pack.files.slice(1), [...pack.files, pack.files[0]], [...pack.files].reverse()])
      await expect(decryptAttachments({ ...pack, files }, context, k)).rejects.toThrow();
    for (const part of ["manifest", "wrappedKey"] as const) {
      const ciphertext = pack[part].ciphertext.slice(0);
      new Uint8Array(ciphertext)[0] ^= 1;
      await expect(decryptAttachments({ ...pack, [part]: { ...pack[part], ciphertext } }, context, k)).rejects.toThrow();
    }
    const ciphertext = pack.files[0].ciphertext.slice(0);
    new Uint8Array(ciphertext)[0] ^= 1;
    await expect(decryptAttachments({ ...pack, files: [{ ...pack.files[0], ciphertext }, pack.files[1]] }, context, k)).rejects.toThrow();
  });
  test("limits count, total bytes and duplicate identifiers; accepts zero attachments", async () => {
    const k = await key();
    const [f] = sample();
    await expect(encryptAttachments([f, f], context, k)).rejects.toThrow();
    await expect(encryptAttachments(Array.from({ length: MAX_ATTACHMENT_COUNT + 1 }, (_, i) => ({ ...f, id: String(i) })), context, k)).rejects.toThrow();
    await expect(encryptAttachments([{ ...f, bytes: new ArrayBuffer(MAX_ATTACHMENT_BYTES + 1) }], context, k)).rejects.toThrow();
    expect(await decryptAttachments(await encryptAttachments([], context, k), context, k)).toEqual([]);
  });
  test("takes an independent snapshot before asynchronous encryption", async () => {
    const k = await key();
    const files = sample();
    const expected = sample();
    const operation = encryptAttachments(files, context, k);
    files[0].name = "changed";
    new Uint8Array(files[0].bytes).fill(0);
    expect(await decryptAttachments(await operation, context, k)).toEqual(expected);
  });
});
