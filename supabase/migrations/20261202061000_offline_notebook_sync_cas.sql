BEGIN;
-- Atomic conditional update, executed with caller privileges and existing RLS.
-- Expected content travels in a POST body rather than a potentially huge URL.
CREATE OR REPLACE FUNCTION public.memoflow_offline_note_cas_v1(
  expected_account uuid, expected_note uuid, expected_updated_at timestamptz,
  expected_title text, expected_content text, next_title text, next_content text
) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE changed integer;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM expected_account THEN
    RAISE EXCEPTION 'MF_ACCOUNT_CHANGED';
  END IF;
  IF expected_note IS NULL OR expected_updated_at IS NULL OR NOT isfinite(expected_updated_at)
    OR expected_title IS NULL OR expected_content IS NULL OR next_title IS NULL OR next_content IS NULL
    OR char_length(expected_title)>2000 OR char_length(next_title)>2000
    OR char_length(expected_content)>5000000 OR char_length(next_content)>5000000
    THEN RAISE EXCEPTION 'MF_INVALID_NOTE_SYNC'; END IF;
  IF expected_title COLLATE pg_catalog."C" = next_title COLLATE pg_catalog."C"
     AND expected_content COLLATE pg_catalog."C" = next_content COLLATE pg_catalog."C" THEN
    RETURN false;
  END IF;
  UPDATE public.notes AS n SET title=next_title, content=next_content, updated_at=clock_timestamp()
    WHERE n.id=expected_note AND n.user_id=expected_account
      AND n.updated_at=expected_updated_at
      AND n.title COLLATE pg_catalog."C"=expected_title COLLATE pg_catalog."C"
      AND n.content COLLATE pg_catalog."C"=expected_content COLLATE pg_catalog."C";
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed=1;
END;
$fn$;
REVOKE ALL ON FUNCTION public.memoflow_offline_note_cas_v1(uuid,uuid,timestamptz,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.memoflow_offline_note_cas_v1(uuid,uuid,timestamptz,text,text,text,text) TO authenticated;
COMMIT;
