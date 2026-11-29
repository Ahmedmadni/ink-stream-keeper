# Phase 11 — authenticated backup v2 envelope

Adds version-bound AES-256-GCM encryption and PBKDF2-SHA256 (600,000 iterations) with fresh salt/IV for the v2 backup payload. Existing v1 encryption/decryption keeps exactly the original AAD and format. Legacy restoration refuses v2 files; new account-bound preview can read both versions. All ordinary and vault package bytes are validated before encryption and after decryption; malformed, incomplete, foreign-account and downgraded files fail closed.

Three additional regression tests cover backward compatibility, version tampering, password/account mismatch and incomplete packages. This remains a library foundation, not an activated export/restore workflow. The transactional restore RPC, storage integration, actual hosted deployment, and UI must still follow. No source deletion.
