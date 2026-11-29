BEGIN;
-- Reference registry only. No client-side commit is enabled until a versioned
-- backup/restore transaction and actual storage verification are implemented.
ALTER TABLE public.vault_entries ADD CONSTRAINT mf_vault_entry_owner_unique UNIQUE (user_id,id);
CREATE TABLE public.vault_attachment_references (
  transfer_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  vault_entry_id uuid NOT NULL UNIQUE,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 17302629),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mf_vault_package_entry_owner FOREIGN KEY (user_id,vault_entry_id)
    REFERENCES public.vault_entries(user_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX mf_vault_package_owner_idx ON public.vault_attachment_references(user_id);
ALTER TABLE public.vault_attachment_references ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vault_attachment_references FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.vault_attachment_references TO authenticated;
GRANT ALL ON public.vault_attachment_references TO service_role;
CREATE POLICY mf_vault_package_reference_read ON public.vault_attachment_references
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.memoflow_export_v1()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE
  actor uuid := auth.uid(); tbl text; owner_col text; rows jsonb;
  result jsonb := '{}'::jsonb; total bigint := 0;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'MF_AUTH_REQUIRED'; END IF;
  -- Version 1 has no package manifest; never silently export an incomplete vault.
  IF EXISTS (SELECT 1 FROM public.vault_attachment_references WHERE user_id = actor)
    THEN RAISE EXCEPTION 'MF_VAULT_PACKAGE_BACKUP_V2_REQUIRED'; END IF;
  FOREACH tbl IN ARRAY public.memoflow_backup_tables_v1() LOOP
    owner_col := CASE WHEN tbl = 'profiles' THEN 'id' ELSE 'user_id' END;
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY %I), ''[]''::jsonb) FROM public.%I t WHERE %I = $1',
      CASE WHEN tbl = 'vault_settings' THEN 'user_id' ELSE 'id' END, tbl, owner_col) INTO rows USING actor;
    total := total + jsonb_array_length(rows);
    IF total > 10000 THEN RAISE EXCEPTION 'MF_TOO_LARGE'; END IF;
    result := result || jsonb_build_object(tbl, rows);
  END LOOP;
  IF octet_length(result::text) > 12582912 THEN RAISE EXCEPTION 'MF_TOO_LARGE'; END IF;
  RETURN jsonb_build_object('version', 1, 'accountId', actor, 'createdAt', now(), 'tables', result);
END;
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_export_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_export_v1() TO authenticated;


COMMIT;
