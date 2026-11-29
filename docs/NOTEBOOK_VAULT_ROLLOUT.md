# Linked-note vault rollout gate

Baseline: main after PRs #34–#53 (6e37d3e46c007e85aa90fe1b15b9252d6a59e2ce). CI success is not production deployment.

## Staging / deployment
- Record deployed application and DB migration versions. Take a verified encrypted backup and a provider database/storage recovery snapshot before changes; do not put service keys in the repository or CI logs.
- Replay all migrations in order on a separate staging project first; check the private vault-attachment-packages bucket, RLS and authenticated-only RPC grants. Keep memoflow_private outside the exposed API schemas. Confirm V1 remains usable for accounts without references and explicitly refuses incomplete exports for accounts with references.
- Verify real Supabase Blob upload, 404 handling, size metadata, exact digest read-back and denied cross-account operations with two isolated test accounts. No production data in test fixtures.
- Use a test account to create a notebook with PDF, WAV, PNG, text; copy, lock, reopen, retry after disconnect, export V2 and restore in an isolated recovery environment with the same test account identity. Validate source remains unchanged and package SHA-256 matches.
- Verify Android actual tablet / S Pen, background/foreground lock, offline asset worker, audio codecs, PDF pages, Windows installed bundle and browser. Test network failure, quota exhaustion and session change.
- Verify actual backup limits: 32 MiB combined attachments and metadata/row limits. Do not label a failed export as successful; no automatic purge of existing copies.
- Apply migrations in production only with authorized deployment access and a tested recovery plan. Do not roll back by dropping reference tables or deleting ciphertext. Older client builds cannot restore V2.

## Explicitly still outstanding
Hosted deployment, physical device tests, retention and safe cleanup of staged ciphertext and local journals, complete embedded/linked resources, and separate reversible source archive design. No automatic source deletion. Encrypted copies do not make the original private. Arabic ink recognition quality still needs the planned real samples.

## Additional hardening
The new migration verifies every encrypted field when registering a package against an existing vault entry. A mismatched label, username, URL or notes field now blocks the transaction even if password ciphertext matches. Server still checks object metadata, not the actual cryptographic digest; authenticated client verification remains essential.
