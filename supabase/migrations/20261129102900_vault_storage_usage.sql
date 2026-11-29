BEGIN;
-- Aggregate diagnostics only. Do not list paths, read bytes, or delete objects.
-- SECURITY DEFINER avoids reliance on Storage API list pagination; explicit
-- authenticated actor/path predicates are mandatory even for privileged callers.
CREATE OR REPLACE FUNCTION public.memoflow_vault_storage_usage(expected_account uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE actor uuid:=auth.uid(); result jsonb; ordinary_bytes bigint;
BEGIN
  IF actor IS NULL OR actor IS DISTINCT FROM expected_account THEN RAISE EXCEPTION 'MF_ACCOUNT_CHANGED'; END IF;
  SELECT coalesce(sum(s),0) INTO ordinary_bytes FROM (
    SELECT storage_path,max(size_bytes) AS s FROM (
      SELECT storage_path,size_bytes FROM public.attachments WHERE user_id=actor
      UNION ALL SELECT storage_path,size_bytes FROM public.item_attachments WHERE user_id=actor
    ) f GROUP BY storage_path
  ) deduplicated;
  WITH objects AS (
    SELECT name,CASE WHEN metadata->>'size' ~ '^[0-9]{1,8}$'
      THEN CASE WHEN (metadata->>'size')::bigint BETWEEN 1 AND 17302629 THEN (metadata->>'size')::bigint END
      ELSE NULL END AS bytes
    FROM storage.objects
    WHERE bucket_id='vault-attachment-packages'
      AND split_part(name,'/',1)=actor::text
      AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]mfa$'
  ), refs AS (
    SELECT actor::text||'/'||transfer_id::text||'.mfa' AS name,size_bytes
    FROM public.vault_attachment_references WHERE user_id=actor
  )
  SELECT jsonb_build_object(
    'accountId',actor,
    'committedCount',count(r.name),
    'committedBytes',coalesce(sum(r.size_bytes),0),
    'stagedCount',count(*) FILTER(WHERE r.name IS NULL AND o.name IS NOT NULL),
    'stagedKnownBytes',coalesce(sum(o.bytes) FILTER(WHERE r.name IS NULL),0),
    'unknownSizeCount',count(*) FILTER(WHERE o.name IS NOT NULL AND o.bytes IS NULL),
    'missingCount',count(*) FILTER(WHERE r.name IS NOT NULL AND o.name IS NULL),
    'sizeConflictCount',count(*) FILTER(WHERE r.name IS NOT NULL AND o.name IS NOT NULL AND o.bytes IS DISTINCT FROM r.size_bytes::bigint),
    'ordinaryBytes',ordinary_bytes,
    'backupLimitBytes',33554432
  ) INTO result FROM refs r FULL JOIN objects o USING(name);
  RETURN result;
END;
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_vault_storage_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_vault_storage_usage(uuid) TO authenticated;
COMMIT;
