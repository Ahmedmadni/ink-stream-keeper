BEGIN;
CREATE OR REPLACE FUNCTION public.memoflow_backup_v2_ready()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $fn$
  SELECT auth.uid() IS NOT NULL
    AND to_regprocedure('public.memoflow_export_v2()') IS NOT NULL
    AND to_regprocedure('public.memoflow_restore_v2(jsonb,uuid)') IS NOT NULL
    AND to_regclass('public.vault_attachment_references') IS NOT NULL;
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_backup_v2_ready() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_backup_v2_ready() TO authenticated;
COMMIT;
