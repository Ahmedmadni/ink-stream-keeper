# Vault attachment phase 8 — backup staging foundation

Adds a strict, account-scoped ciphertext backup helper. Inputs are explicit authoritative committed references (transfer UUID, byte size, SHA-256), not a bucket listing. Missing, unexpected, duplicate, malformed or altered files fail closed. Packages share the existing 32 MiB attachment budget. Restore validates all input and preflights conflicts before uploading any bytes, never overwrites, and verifies read-back after an ambiguous response.

This module is not yet wired into version 1 backups, automated backup, or restore RPCs. The existing format remains untouched. A durable committed reference and versioned backup schema, server-side matching vault-settings checks and transactional reference restore are prerequisites. Framing and ciphertext digest are not a substitute for authenticated decryption with the vault key. Tests use a mock storage port; no hosted migration or user-visible transfer is enabled.
