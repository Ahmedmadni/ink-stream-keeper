BEGIN;
-- Only the narrowly scoped registry write is privileged. Legacy row restore
-- continues to execute as the invoking user, preserving its existing RLS.
CREATE SCHEMA IF NOT EXISTS memoflow_private;
REVOKE ALL ON SCHEMA memoflow_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA memoflow_private TO authenticated;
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

CREATE OR REPLACE FUNCTION public.memoflow_restore_v2(payload jsonb, expected_account uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE
  actor uuid := auth.uid(); links jsonb; link jsonb; entry jsonb; result jsonb;
  inserted integer := 0; skipped integer := 0; package_bytes bigint := 0; ordinary_bytes bigint;
  row_count bigint; transfer_ids text[] := ARRAY[]::text[]; entry_ids text[] := ARRAY[]::text[];
BEGIN
  IF actor IS NULL OR actor IS DISTINCT FROM expected_account THEN RAISE EXCEPTION 'MF_ACCOUNT_CHANGED'; END IF;
  IF jsonb_typeof(payload) IS DISTINCT FROM 'object' OR payload->>'version' IS DISTINCT FROM '2'
    OR payload->>'accountId' IS DISTINCT FROM actor::text OR octet_length(payload::text)>12582912
    OR jsonb_typeof(payload->'tables') IS DISTINCT FROM 'object'
    OR jsonb_typeof(payload->'vaultPackages') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'MF_INVALID_BACKUP'; END IF;
  links := payload->'vaultPackages';
  IF jsonb_array_length(links)>1000 THEN RAISE EXCEPTION 'MF_TOO_LARGE'; END IF;
  -- Validate ordinary rows and restore using invoker RLS. Any subsequent
  -- exception rolls back these writes and every reference in this statement.
  result := public.memoflow_restore_v1(jsonb_build_object('version',1,'accountId',actor,'tables',payload->'tables'),actor);
  SELECT coalesce(sum(jsonb_array_length(value)),0) INTO row_count FROM jsonb_each(payload->'tables');
  SELECT coalesce(sum(s),0) INTO ordinary_bytes FROM (
    SELECT value->>'storage_path', max((value->>'size_bytes')::bigint) AS s FROM (
      SELECT value FROM jsonb_array_elements(payload->'tables'->'attachments')
      UNION ALL SELECT value FROM jsonb_array_elements(payload->'tables'->'item_attachments')
    ) f GROUP BY value->>'storage_path'
  ) deduplicated;
  IF row_count+jsonb_array_length(links)>10000 OR ordinary_bytes<0 THEN RAISE EXCEPTION 'MF_TOO_LARGE'; END IF;
  FOR link IN SELECT value FROM jsonb_array_elements(links) LOOP
    IF link->>'transferId' IS NULL OR link->>'vaultEntryId' IS NULL OR link->>'transferId'=ANY(transfer_ids)
      OR link->>'vaultEntryId'=ANY(entry_ids) THEN RAISE EXCEPTION 'MF_INVALID_PACKAGE'; END IF;
    transfer_ids:=array_append(transfer_ids,link->>'transferId');
    entry_ids:=array_append(entry_ids,link->>'vaultEntryId');
    SELECT value INTO entry FROM jsonb_array_elements(payload->'tables'->'vault_entries')
      WHERE value->>'id'=link->>'vaultEntryId';
    IF NOT FOUND THEN RAISE EXCEPTION 'MF_INVALID_PACKAGE'; END IF;
    IF memoflow_private.restore_vault_package_reference(link,entry,actor) THEN inserted:=inserted+1;
    ELSE skipped:=skipped+1; END IF;
    package_bytes:=package_bytes+(link->>'size')::bigint;
    IF package_bytes+ordinary_bytes>33554432 THEN RAISE EXCEPTION 'MF_TOO_LARGE'; END IF;
  END LOOP;
  RETURN jsonb_build_object('inserted',(result->>'inserted')::bigint+inserted,'skipped',(result->>'skipped')::bigint+skipped);
END;
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_restore_v2(jsonb,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_restore_v2(jsonb,uuid) TO authenticated;
COMMIT;
