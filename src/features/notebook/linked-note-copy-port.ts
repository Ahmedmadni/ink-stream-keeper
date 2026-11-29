import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { callUntypedRpc } from "../backup/rpc";
import { createVaultAttachmentPort } from "./vault-attachment-port";
import { createAttachmentSourcePort } from "./vault-attachment-source-port";
import { browserAttachmentJournal } from "./vault-attachment-journal-idb";
import type { LinkedCopyPorts } from "./linked-note-copy";
import { attachmentPackagePath } from "./vault-attachment-transfer";
import { MAX_VAULT_PACKAGE_BYTES } from "./vault-attachment-format";

const response=z.object({
  row:z.object({id:z.string().uuid(),user_id:z.string().uuid(),label:z.string(),username:z.string(),url:z.string(),notes:z.string(),password_iv:z.string(),password_ct:z.string()}).strict(),
  reference:z.object({transferId:z.string().uuid(),vaultEntryId:z.string().uuid(),size:z.number().int().positive().max(MAX_VAULT_PACKAGE_BYTES),sha256:z.string().regex(/^[0-9a-f]{64}$/),createdAt:z.string().datetime({offset:true})}).strict(),
}).strict();
export function createLinkedCopyPorts(userId:string,key:CryptoKey,stillActive:()=>boolean):LinkedCopyPorts {
  const storage=createVaultAttachmentPort(userId,key,stillActive);
  const {assertActive}=storage;
  const validate=(transferId:string)=>attachmentPackagePath({userId,noteId:transferId,transferId});
  return {
    source:createAttachmentSourcePort(userId,key,stillActive),storage,journal:browserAttachmentJournal,
    registry:{
      assertActive,
      async read(transferId){
        validate(transferId);await assertActive();
        const {data,error}=await callUntypedRpc(supabase,"memoflow_read_linked_note_copy",{transfer:transferId,expected_account:userId});
        await assertActive();if(error)throw error;if(data===null)return null;
        const result=response.parse(data);
        if(result.row.id!==transferId||result.row.user_id!==userId||result.reference.transferId!==transferId||result.reference.vaultEntryId!==transferId)
          throw Error("تعارض في سجل الخزنة.");
        return result;
      },
      async commit(row,reference){
        validate(reference.transferId);
        if(row.user_id!==userId||row.id!==reference.transferId||reference.vaultEntryId!==row.id)throw Error("تعارض في سجل الخزنة.");
        await assertActive();
        const {error}=await callUntypedRpc(supabase,"memoflow_commit_linked_note_copy",{entry_payload:row,link:reference,expected_account:userId});
        await assertActive();if(error)throw error;
      },
    },
  };
}
