BEGIN;
-- Read-only version 2 snapshot. All rows and references share one MVCC statement.
CREATE OR REPLACE FUNCTION public.memoflow_export_v2()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE
  actor uuid := auth.uid(); tbl text; owner_col text; rows jsonb;
  result jsonb := '{}'::jsonb; total bigint := 0; packages jsonb; package_count bigint; package_bytes bigint; ordinary_bytes bigint;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'MF_AUTH_REQUIRED'; END IF;
  FOREACH tbl IN ARRAY public.memoflow_backup_tables_v1() LOOP
    owner_col := CASE WHEN tbl = 'profiles' THEN 'id' ELSE 'user_id' END;
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY %I), ''[]''::jsonb) FROM public.%I t WHERE %I = $1',
      CASE WHEN tbl = 'vault_settings' THEN 'user_id' ELSE 'id' END, tbl, owner_col) INTO rows USING actor;
    total := total + jsonb_array_length(rows);
    IF total > 10000 THEN RAISE EXCEPTION 'MF_TOO_LARGE'; END IF;
    result := result || jsonb_build_object(tbl, rows);
  END LOOP;
  SELECT count(*), coalesce(sum(size_bytes),0) INTO package_count, package_bytes
    FROM public.vault_attachment_references WHERE user_id = actor;
  SELECT coalesce(sum(s),0) INTO ordinary_bytes FROM (
    SELECT storage_path, max(size_bytes) AS s FROM (
      SELECT storage_path,size_bytes FROM public.attachments WHERE user_id = actor
      UNION ALL SELECT storage_path,size_bytes FROM public.item_attachments WHERE user_id = actor
    ) f GROUP BY storage_path
  ) deduplicated;
  IF package_count > 1000 OR total + package_count > 10000
    OR package_bytes + ordinary_bytes > 33554432 THEN RAISE EXCEPTION 'MF_TOO_LARGE'; END IF;
  IF package_count > 0 AND jsonb_array_length(result->'vault_settings') <> 1
    THEN RAISE EXCEPTION 'MF_VAULT_SETTINGS_MISSING'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'transferId', transfer_id, 'vaultEntryId', vault_entry_id,
    'size', size_bytes, 'sha256', sha256, 'createdAt', created_at
  ) ORDER BY transfer_id), '[]'::jsonb) INTO packages
    FROM public.vault_attachment_references WHERE user_id = actor;
  IF octet_length(result::text) + octet_length(packages::text) > 12582912 THEN RAISE EXCEPTION 'MF_TOO_LARGE'; END IF;
  RETURN jsonb_build_object('version', 2, 'accountId', actor, 'createdAt', now(), 'tables', result, 'vaultPackages', packages);
END;
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_export_v2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_export_v2() TO authenticated;

COMMIT;
