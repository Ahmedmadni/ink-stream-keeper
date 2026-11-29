BEGIN;
CREATE OR REPLACE FUNCTION public.memoflow_linked_copy_ready()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $fn$
  SELECT public.memoflow_backup_v2_ready()
    AND to_regprocedure('public.memoflow_commit_linked_note_copy(jsonb,jsonb,uuid)') IS NOT NULL
    AND to_regprocedure('public.memoflow_read_linked_note_copy(uuid,uuid)') IS NOT NULL;
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_linked_copy_ready() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_linked_copy_ready() TO authenticated;
COMMIT;
