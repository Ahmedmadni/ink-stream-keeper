BEGIN;
-- Bind the reference to the entire stored encrypted note, not just its password fields.
CREATE OR REPLACE FUNCTION memoflow_private.restore_vault_package_reference(
  link jsonb, incoming_entry jsonb, expected_account uuid
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  actor uuid := auth.uid(); transfer uuid; entry_id uuid; bytes integer; hash text; stamp timestamptz;
  existing public.vault_attachment_references%ROWTYPE; current_entry public.vault_entries%ROWTYPE;
BEGIN
  IF actor IS NULL OR actor IS DISTINCT FROM expected_account THEN RAISE EXCEPTION 'MF_ACCOUNT_CHANGED'; END IF;
  IF jsonb_typeof(link) IS DISTINCT FROM 'object' OR NOT (link ?& ARRAY['transferId','vaultEntryId','size','sha256','createdAt'])
    OR (SELECT count(*) FROM jsonb_object_keys(link)) <> 5
    OR jsonb_typeof(link->'size') IS DISTINCT FROM 'number'
    OR (link->>'size') !~ '^[0-9]+$'
    OR (link->>'sha256') !~ '^[0-9a-f]{64}$'
    THEN RAISE EXCEPTION 'MF_INVALID_PACKAGE'; END IF;
  transfer := (link->>'transferId')::uuid; entry_id := (link->>'vaultEntryId')::uuid;
  bytes := (link->>'size')::integer; hash := link->>'sha256'; stamp := (link->>'createdAt')::timestamptz;
  IF transfer IS NULL OR entry_id IS NULL OR bytes IS NULL OR bytes <= 0 OR bytes > 17302629 OR hash IS NULL OR stamp IS NULL
    THEN RAISE EXCEPTION 'MF_INVALID_PACKAGE'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text, 7311));
  IF NOT EXISTS (SELECT 1 FROM public.vault_settings WHERE user_id=actor)
    THEN RAISE EXCEPTION 'MF_VAULT_SETTINGS_MISSING'; END IF;
  SELECT * INTO current_entry FROM public.vault_entries WHERE user_id=actor AND id=entry_id FOR UPDATE;
  IF NOT FOUND OR incoming_entry->>'id' IS DISTINCT FROM entry_id::text
    OR incoming_entry->>'user_id' IS DISTINCT FROM actor::text
    OR incoming_entry->>'password_iv' IS DISTINCT FROM current_entry.password_iv
    OR incoming_entry->>'password_ct' IS DISTINCT FROM current_entry.password_ct
    OR incoming_entry->>'label' IS DISTINCT FROM current_entry.label
    OR incoming_entry->>'username' IS DISTINCT FROM current_entry.username
    OR incoming_entry->>'url' IS DISTINCT FROM current_entry.url
    OR incoming_entry->>'notes' IS DISTINCT FROM current_entry.notes
    THEN RAISE EXCEPTION 'MF_VAULT_PACKAGE_ENTRY_CONFLICT'; END IF;
  -- Storage metadata is not a server-side hash of bytes. Client read-back
  -- verification is mandatory; this additional check rejects absent objects.
  IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='vault-attachment-packages'
    AND o.name=actor::text || '/' || transfer::text || '.mfa'
    AND o.metadata->>'size'=bytes::text)
    THEN RAISE EXCEPTION 'MF_VAULT_PACKAGE_MISSING'; END IF;
  SELECT * INTO existing FROM public.vault_attachment_references
    WHERE transfer_id=transfer OR vault_entry_id=entry_id;
  IF FOUND THEN
    IF existing.user_id IS DISTINCT FROM actor OR existing.transfer_id IS DISTINCT FROM transfer
      OR existing.vault_entry_id IS DISTINCT FROM entry_id OR existing.size_bytes IS DISTINCT FROM bytes
      OR existing.sha256 IS DISTINCT FROM hash OR existing.created_at IS DISTINCT FROM stamp
      THEN RAISE EXCEPTION 'MF_VAULT_PACKAGE_CONFLICT'; END IF;
    RETURN false;
  END IF;
  INSERT INTO public.vault_attachment_references(transfer_id,user_id,vault_entry_id,size_bytes,sha256,created_at)
    VALUES(transfer,actor,entry_id,bytes,hash,stamp);
  RETURN true;
END;
$fn$;
REVOKE ALL ON FUNCTION memoflow_private.restore_vault_package_reference(jsonb,jsonb,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION memoflow_private.restore_vault_package_reference(jsonb,jsonb,uuid) TO authenticated;
COMMIT;
