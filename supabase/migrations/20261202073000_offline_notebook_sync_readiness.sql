BEGIN;
-- Read-only readiness signal. Clients must not enable upload if this RPC is
-- missing, returns false, or cannot be reached. No note data is read or written.
CREATE OR REPLACE FUNCTION public.memoflow_offline_note_sync_ready_v1()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $fn$
  SELECT auth.uid() IS NOT NULL AND coalesce(
    pg_catalog.has_function_privilege(
      current_user,
      pg_catalog.to_regprocedure('public.memoflow_offline_note_cas_v1(uuid,uuid,timestamptz,text,text,text,text)'),
      'EXECUTE'
    ),false
  );
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_offline_note_sync_ready_v1() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_offline_note_sync_ready_v1() TO authenticated;
COMMIT;
