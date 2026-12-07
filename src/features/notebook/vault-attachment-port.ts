import { supabase } from "@/integrations/supabase/client";
import { vaultSession } from "@/features/vault/session";
import { VAULT_ATTACHMENT_BUCKET, type AttachmentStoragePort } from "./vault-attachment-transfer";
import { MAX_VAULT_PACKAGE_BYTES } from "./vault-attachment-format";

/** Not wired into the UI until a durable transfer journal and backup coverage
 * exist. All requests use the current authenticated account and vault key. */
export function createVaultAttachmentPort(userId: string, key: CryptoKey, stillActive: () => boolean): AttachmentStoragePort {
  const assertLocalActive = async () => {
    if (!stillActive()) throw new Error("أُغلقت شاشة النقل.");
    vaultSession.assertCurrent(userId, key);
  };
  const assertActive = async () => {
    await assertLocalActive();
    const { data, error } = await supabase.auth.getUser();
    if (error || data.user?.id !== userId || !stillActive()) throw new Error("تغير الحساب أو انتهت الجلسة.");
    vaultSession.assertCurrent(userId, key);
  };
  function assertPath(path: string) {
    if (!path.startsWith(userId + "/") || !/^[0-9a-f-]{36}[/][0-9a-f-]{36}[.]mfa$/.test(path))
      throw new Error("مسار الحزمة غير صالح.");
  }
  return {
    assertActive,assertLocalActive,
    async download(path) {
      assertPath(path);
      await assertActive();
      const { data, error } = await supabase.storage.from(VAULT_ATTACHMENT_BUCKET).download(path);
      await assertActive();
      if (error) {
        const status = "statusCode" in error ? String(error.statusCode) : "";
        if (status === "404" || (status === "400" && error.message === "Object not found")) return null;
        throw error;
      }
      if (data.size > MAX_VAULT_PACKAGE_BYTES) throw new Error("حجم الحزمة غير صالح.");
      return data;
    },
    async uploadNew(path, body) {
      assertPath(path);
      await assertActive();
      if (body.size > MAX_VAULT_PACKAGE_BYTES || body.type !== "application/octet-stream")
        throw new Error("نوع أو حجم الحزمة غير صالح.");
      const { error } = await supabase.storage.from(VAULT_ATTACHMENT_BUCKET).upload(path, body, {
        upsert: false, contentType: "application/octet-stream", cacheControl: "0",
      });
      await assertActive();
      if (error) throw error;
    },
  };
}
