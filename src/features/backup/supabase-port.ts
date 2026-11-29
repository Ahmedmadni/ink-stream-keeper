import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { BackupPort } from "./service";
import type { VersionedBackupPort } from "./versioned-service";
import { MAX_VAULT_PACKAGE_BYTES } from "../notebook/vault-attachment-format";
import { VAULT_ATTACHMENT_BUCKET } from "../notebook/vault-attachment-transfer";
import { MAX_ATTACHMENT_BYTES } from "./format";
import { callUntypedRpc } from "./rpc";

export function backupError(error: unknown): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error && "message" in error
        ? String(error.message)
        : "";
  if (/MF_VAULT_KEY_CONFLICT/.test(message))
    return "إعداد تشفير الخزنة الحالية مختلف عن النسخة. اختر نسخة أحدث أُنشئت بعد آخر تغيير للرمز؛ توقفت الاستعادة لحماية كلمات المرور.";
  if (/MF_ACCOUNT_CHANGED|MF_AUTH_REQUIRED/.test(message))
    return "تغير الحساب أو انتهت الجلسة. سجّل الدخول مجددًا.";
  if (/MF_VAULT_PACKAGE_BACKUP_V2_REQUIRED/.test(message))
    return "توجد مرفقات مشفّرة تتطلب إصدارًا أحدث للنسخ الاحتياطي. لم تُنشأ نسخة ناقصة.";
  if (/MF_TOO_LARGE/.test(message)) return "حجم البيانات يتجاوز الحد المدعوم لهذه النسخة.";
  if (/MF_|constraint|permission|row-level|duplicate key/i.test(message))
    return "تعذر استعادة البيانات بسبب تعارض أو علاقة غير صالحة. لم تتغير سجلاتك الحالية.";
  if (/PGRST202|Could not find the function|does not exist/i.test(message))
    return "ميزة النسخ الاحتياطي تحتاج تفعيل تحديث قاعدة البيانات أولًا.";
  if (/^[\u0600-\u06ff]/.test(message)) return message;
  return "تعذرت العملية. تحقق من الاتصال وصلاحية الملف ثم حاول مجددًا. إعادة الاستعادة لا تكرر العناصر.";
}
export function createBackupPort(accountId: string, stillActive: () => boolean): VersionedBackupPort {
  const assertAccount = async () => {
    if (!stillActive()) throw new Error("تغير الحساب أو أُغلقت الشاشة.");
    const { data, error } = await supabase.auth.getUser();
    if (error || data.user?.id !== accountId || !stillActive())
      throw new Error("تغير الحساب أو انتهت الجلسة.");
  };
  return {
    assertAccount,
    async supportsV2() {
      await assertAccount();
      const {data,error}=await callUntypedRpc(supabase,"memoflow_backup_v2_ready");
      await assertAccount();
      if(error) {
        if(error.code==="PGRST202")return false;
        throw error;
      }
      if(data!==true)throw Error("تحديث النسخ الاحتياطي غير مكتمل.");
      return true;
    },
    async snapshotV2() {
      await assertAccount();
      const {data,error}=await callUntypedRpc(supabase,"memoflow_export_v2");
      await assertAccount();
      if(error)throw error;
      return data;
    },
    vaultPackages:{
      assertAccount,
      async download(path) {
        if(!path.startsWith(accountId+"/"))throw Error("Invalid package path");
        await assertAccount();
        const {data,error}=await supabase.storage.from(VAULT_ATTACHMENT_BUCKET).download(path);
        await assertAccount();
        if(error) {
          const status="statusCode" in error?String(error.statusCode):"";
          if(status==="404"||(status==="400"&&error.message==="Object not found"))return null;
          throw error;
        }
        if(data.size>MAX_VAULT_PACKAGE_BYTES)throw Error("حجم حزمة المرفقات غير صالح.");
        return new Uint8Array(await data.arrayBuffer());
      },
      async uploadNew(path,bytes) {
        if(!path.startsWith(accountId+"/")||bytes.length>MAX_VAULT_PACKAGE_BYTES)throw Error("Invalid package");
        await assertAccount();
        const {error}=await supabase.storage.from(VAULT_ATTACHMENT_BUCKET).upload(path,bytes,{contentType:"application/octet-stream",upsert:false,cacheControl:"0"});
        await assertAccount();
        if(error)throw error;
      },
    },
    async restoreV2(backup) {
      await assertAccount();
      const {data,error}=await callUntypedRpc(supabase,"memoflow_restore_v2",{
        expected_account:accountId,
        payload:{version:2,accountId,tables:backup.tables,vaultPackages:backup.vaultPackages} as unknown as Json,
      });
      await assertAccount();
      if(error)throw error;
      return data;
    },
    async snapshot() {
      const { data, error } = await callUntypedRpc(supabase, "memoflow_export_v1");
      if (error) throw error;
      return data as unknown as Awaited<ReturnType<BackupPort["snapshot"]>>;
    },
    async download(path) {
      const { data, error } = await supabase.storage.from("note-attachments").download(path);
      if (error) {
        // Network/auth errors must never be mistaken for an absent object.
        const status = "statusCode" in error ? String(error.statusCode) : "";
        if (status === "404" || (status === "400" && error.message === "Object not found"))
          return null;
        throw error;
      }
      if (data.size > MAX_ATTACHMENT_BYTES)
        throw new Error("حجم أحد المرفقات يتجاوز الحد المدعوم.");
      return new Uint8Array(await data.arrayBuffer());
    },
    async upload(path, bytes, mime) {
      const { error } = await supabase.storage
        .from("note-attachments")
        .upload(path, bytes, { contentType: mime, upsert: false });
      if (error) throw error;
    },
    async restore(backup) {
      const { data, error } = await callUntypedRpc(supabase, "memoflow_restore_v1", {
        expected_account: accountId,
        payload: { version: 1, accountId, tables: backup.tables } as unknown as Json,
      });
      if (error) throw error;
      return data;
    },
  };
}
