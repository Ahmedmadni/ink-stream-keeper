BEGIN;
-- Read and commit only account-owned encrypted copies. No source mutation.
CREATE OR REPLACE FUNCTION public.memoflow_read_linked_note_copy(transfer uuid, expected_account uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE actor uuid := auth.uid(); ref public.vault_attachment_references%ROWTYPE; entry public.vault_entries%ROWTYPE;
BEGIN
  IF actor IS NULL OR actor IS DISTINCT FROM expected_account THEN RAISE EXCEPTION 'MF_ACCOUNT_CHANGED'; END IF;
  SELECT * INTO ref FROM public.vault_attachment_references WHERE user_id=actor AND transfer_id=transfer;
  IF NOT FOUND THEN
    IF EXISTS(SELECT 1 FROM public.vault_entries WHERE user_id=actor AND id=transfer)
      THEN RAISE EXCEPTION 'MF_VAULT_PACKAGE_ENTRY_CONFLICT'; END IF;
    RETURN NULL;
  END IF;
  SELECT * INTO entry FROM public.vault_entries WHERE user_id=actor AND id=ref.vault_entry_id;
  IF NOT FOUND OR entry.id IS DISTINCT FROM transfer THEN RAISE EXCEPTION 'MF_VAULT_PACKAGE_ENTRY_CONFLICT'; END IF;
  RETURN jsonb_build_object('row',jsonb_build_object('id',entry.id,'user_id',entry.user_id,
    'label',entry.label,'username',entry.username,'url',entry.url,'notes',entry.notes,
    'password_iv',entry.password_iv,'password_ct',entry.password_ct),
    'reference',jsonb_build_object('transferId',ref.transfer_id,'vaultEntryId',ref.vault_entry_id,
    'size',ref.size_bytes,'sha256',ref.sha256,'createdAt',ref.created_at));
END;
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_read_linked_note_copy(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_read_linked_note_copy(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.memoflow_commit_linked_note_copy(entry_payload jsonb, link jsonb, expected_account uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE actor uuid := auth.uid(); entry_id uuid; existing jsonb; field text;
BEGIN
  IF actor IS NULL OR actor IS DISTINCT FROM expected_account THEN RAISE EXCEPTION 'MF_ACCOUNT_CHANGED'; END IF;
  IF jsonb_typeof(entry_payload) IS DISTINCT FROM 'object'
    OR NOT (entry_payload ?& ARRAY['id','user_id','label','username','url','notes','password_iv','password_ct'])
    OR (SELECT count(*) FROM jsonb_object_keys(entry_payload))<>8
    OR entry_payload->>'user_id' IS DISTINCT FROM actor::text
    OR octet_length(entry_payload::text)>12582912
    OR jsonb_typeof(link) IS DISTINCT FROM 'object'
    OR NOT (link ?& ARRAY['transferId','vaultEntryId','size','sha256','createdAt'])
    OR (SELECT count(*) FROM jsonb_object_keys(link))<>5
    THEN RAISE EXCEPTION 'MF_INVALID_PACKAGE'; END IF;
  entry_id:=(entry_payload->>'id')::uuid;
  IF entry_id IS NULL OR entry_id::text IS DISTINCT FROM link->>'transferId'
    OR entry_id::text IS DISTINCT FROM link->>'vaultEntryId'
    THEN RAISE EXCEPTION 'MF_INVALID_PACKAGE'; END IF;
  FOREACH field IN ARRAY ARRAY['label','username','url','notes'] LOOP
    IF jsonb_typeof(entry_payload->field) IS DISTINCT FROM 'string'
      OR entry_payload->>field !~ '^memoflow:vault:v2:[A-Za-z0-9+/]{16}[.][A-Za-z0-9+/]+=*$'
      THEN RAISE EXCEPTION 'MF_INVALID_PACKAGE'; END IF;
  END LOOP;
  IF entry_payload->>'password_iv' IS NULL OR entry_payload->>'password_iv' !~ '^[A-Za-z0-9+/]{16}$'
    OR entry_payload->>'password_ct' IS NULL OR entry_payload->>'password_ct' !~ '^[A-Za-z0-9+/]{22}==$'
    THEN RAISE EXCEPTION 'MF_INVALID_PACKAGE'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,7311));
  existing:=public.memoflow_read_linked_note_copy(entry_id,actor);
  IF existing IS NOT NULL THEN
    IF existing->'row' IS DISTINCT FROM entry_payload
      OR existing->'reference'->>'sha256' IS DISTINCT FROM link->>'sha256'
      OR (existing->'reference'->>'size')::integer IS DISTINCT FROM (link->>'size')::integer
      OR (existing->'reference'->>'createdAt')::timestamptz IS DISTINCT FROM (link->>'createdAt')::timestamptz
      THEN RAISE EXCEPTION 'MF_VAULT_PACKAGE_CONFLICT'; END IF;
    PERFORM memoflow_private.restore_vault_package_reference(link,entry_payload,actor);
    RETURN existing;
  END IF;
  -- RLS on vault_entries is retained; a failed reference write rolls back the entry.
  INSERT INTO public.vault_entries(id,user_id,label,username,url,notes,password_iv,password_ct)
    VALUES(entry_id,actor,entry_payload->>'label',entry_payload->>'username',entry_payload->>'url',
    entry_payload->>'notes',entry_payload->>'password_iv',entry_payload->>'password_ct');
  PERFORM memoflow_private.restore_vault_package_reference(link,entry_payload,actor);
  RETURN public.memoflow_read_linked_note_copy(entry_id,actor);
END;
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_commit_linked_note_copy(jsonb,jsonb,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_commit_linked_note_copy(jsonb,jsonb,uuid) TO authenticated;

-- A linked copy is read-only. Prevent generic entry edits from invalidating its
-- encrypted reference. Category changes are allowed; original notes unaffected.
CREATE OR REPLACE FUNCTION public.memoflow_protect_linked_note_copy()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $fn$
BEGIN
  IF (NEW.label,NEW.username,NEW.url,NEW.notes,NEW.password_iv,NEW.password_ct)
    IS DISTINCT FROM (OLD.label,OLD.username,OLD.url,OLD.notes,OLD.password_iv,OLD.password_ct)
    AND EXISTS (SELECT 1 FROM public.vault_attachment_references WHERE user_id=OLD.user_id AND vault_entry_id=OLD.id)
    THEN RAISE EXCEPTION 'MF_VAULT_PACKAGE_READ_ONLY'; END IF;
  RETURN NEW;
END;
$fn$;
CREATE TRIGGER mf_linked_note_read_only BEFORE UPDATE ON public.vault_entries
  FOR EACH ROW EXECUTE FUNCTION public.memoflow_protect_linked_note_copy();
COMMIT;
