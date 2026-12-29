import { supabase } from "@/integrations/supabase/client";
import { PAGE_IMAGE_MIME, pageObjectPath, type PageStorePort } from "./page-store";

const BUCKET = "note-attachments";

/** Downloads one stored page image for the signed-in user. */
export async function loadPageImage(ref: string): Promise<Blob> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("غير مسجل الدخول");
  const { data: file, error: downloadError } = await supabase.storage
    .from(BUCKET)
    .download(pageObjectPath(data.user.id, ref));
  if (downloadError || !file) throw downloadError ?? new Error("تعذر تنزيل صورة الصفحة.");
  return file;
}

/** Supabase port for the page store: private bucket plus the attachments registry. */
export function createSupabasePageStore(): PageStorePort {
  return {
    async upload(path, blob) {
      const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
        cacheControl: "3600",
        upsert: false,
        contentType: "image/jpeg",
      });
      if (error) throw error;
    },
    async remove(paths) {
      if (paths.length === 0) return;
      const { error } = await supabase.storage.from(BUCKET).remove(paths);
      if (error) throw error;
    },
    async insertRows(rows) {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) throw new Error("غير مسجل الدخول");
      const { error: insertError } = await supabase.from("attachments").insert(
        rows.map((row) => ({
          user_id: data.user!.id,
          note_id: row.noteId,
          name: row.name,
          mime_type: PAGE_IMAGE_MIME,
          size_bytes: row.sizeBytes,
          storage_path: row.storagePath,
        })),
      );
      if (insertError) throw insertError;
    },
    async listRows(noteId) {
      const { data, error } = await supabase
        .from("attachments")
        .select("id,storage_path")
        .eq("note_id", noteId)
        .eq("mime_type", PAGE_IMAGE_MIME);
      if (error) throw error;
      return (data ?? []).map((row) => ({ id: row.id as string, storagePath: row.storage_path as string }));
    },
    async deleteRows(ids) {
      if (ids.length === 0) return;
      const { error } = await supabase.from("attachments").delete().in("id", ids);
      if (error) throw error;
    },
  };
}
