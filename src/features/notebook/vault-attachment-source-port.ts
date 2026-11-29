import { supabase } from "@/integrations/supabase/client";
import type { SourceInventoryPort } from "./vault-attachment-source";
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_COUNT } from "./vault-attachments";
import { createVaultAttachmentPort } from "./vault-attachment-port";

/** Source reads only. No source deletion, update or signed URL creation. */
export function createAttachmentSourcePort(userId:string,key:CryptoKey,stillActive:()=>boolean):SourceInventoryPort {
  const {assertActive}=createVaultAttachmentPort(userId,key,stillActive);
  return {
    assertActive,
    async readNote(noteId) {
      await assertActive();
      const {data,error}=await supabase.from("notes").select("id,user_id,updated_at,title,content").eq("id",noteId).eq("user_id",userId).maybeSingle();
      await assertActive();
      if(error)throw error;
      return data;
    },
    async listAttachments(noteId) {
      await assertActive();
      const {data,error}=await supabase.from("attachments").select("id,user_id,note_id,name,mime_type,size_bytes,storage_path,created_at").eq("note_id",noteId).eq("user_id",userId).limit(MAX_ATTACHMENT_COUNT+1);
      await assertActive();
      if(error)throw error;
      return data??[];
    },
    async download(path,expectedSize) {
      await assertActive();
      if(!path.startsWith(userId+"/")||!Number.isSafeInteger(expectedSize)||expectedSize<0||expectedSize>MAX_ATTACHMENT_BYTES)throw new Error("Invalid attachment source");
      const {data,error}=await supabase.storage.from("note-attachments").download(path);
      await assertActive();
      if(error)throw error;
      if(data.size!==expectedSize)throw new Error("Attachment size changed");
      return data;
    },
  };
}
