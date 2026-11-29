# Phase 10 — read-only version 2 backup snapshot

The new version 2 export RPC returns the same 25 legacy table sets plus an account-scoped committed package reference list in one statement snapshot. It checks package count, total record count, combined ordinary and encrypted attachment bytes, vault settings and metadata limits. The v1 export guard and v1 restore remain unchanged. Client-side staging validates links, ownership, ciphertext completeness, hashes and the ordinary snapshot. Tests cover RLS, budget, orphan and duplicate links, mismatched snapshots and ciphertext completeness.

This is not yet a released backup format: the password-encrypted v2 envelope, actual export/restore service integration and atomic reference restore must follow. No production deployment or UI activation. The snapshot only contains database metadata; immutable storage bytes must still be downloaded and verified. No source deletion.
