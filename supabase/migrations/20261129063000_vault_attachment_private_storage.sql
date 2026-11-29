-- Private, write-once ciphertext staging. No source or vault entry mutation.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('vault-attachment-packages', 'vault-attachment-packages', false, 17302629, ARRAY['application/octet-stream']::text[])
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Restrictive policies are ANDed with permissive policies, including any
-- unrelated broader policies added to storage.objects in the future.
-- Paths: account UUID / random transfer UUID .mfa (no source names).
CREATE POLICY mf_vault_package_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING (bucket_id <> 'vault-attachment-packages' OR (
    auth.uid() IS NOT NULL AND split_part(name, '/', 1) = auth.uid()::text
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]mfa$'
  ));
CREATE POLICY mf_vault_package_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO PUBLIC
  WITH CHECK (bucket_id <> 'vault-attachment-packages' OR (
    auth.uid() IS NOT NULL AND split_part(name, '/', 1) = auth.uid()::text
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.]mfa$'
  ));
CREATE POLICY mf_vault_package_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO PUBLIC
  USING (bucket_id <> 'vault-attachment-packages')
  WITH CHECK (bucket_id <> 'vault-attachment-packages');
CREATE POLICY mf_vault_package_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO PUBLIC
  USING (bucket_id <> 'vault-attachment-packages');

CREATE POLICY mf_vault_package_read_own ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'vault-attachment-packages');
CREATE POLICY mf_vault_package_insert_own ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'vault-attachment-packages');
