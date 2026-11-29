# Vault attachment transfer — cryptographic foundation

Phase 1 only. The existing note copy UI still excludes attachments, and never deletes the source. This module uses a fresh 256-bit AES-GCM key for each transfer, wraps it using the active vault key, encrypts the manifest and each binary file, and binds account, note, transfer, role and file index with authenticated additional data. Restore checks the complete manifest, count, size and SHA-256 for each file before returning any recovered files.

The initial in-memory limit is 32 files and 16 MiB total; larger transfers need streaming/chunking. Ciphertext lengths still expose approximate file sizes and the number of files. No private storage migration, server transaction, source revision check, UI or deletion is introduced by this phase. The next phase must implement durable ciphertext serialization, private bucket/RLS, idempotent upload and read-back verification, and source-version conflict protection. Only after that can an archival operation be considered. Existing backups and cached plaintext must be addressed separately. Do not claim attachments are protected by the current copy button.

Tests cover binary and Arabic metadata round trips, empty files, wrong contexts/keys, missing/extra/reordered/tampered content, bounds, and source mutation during encryption.
