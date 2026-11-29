# Phase 13 — version-aware backup application integration

Manual and automatic backup choose v2 only when the explicit backend capability RPC succeeds; legacy fallback requires the precise missing-function code. Other failures stop rather than creating an incomplete file. Preview supports both versions, displays vault package count, and v2 restore validates all bytes, checks conflicts, stages immutable ciphertext and read-back verified ordinary files, then invokes the transactional v2 RPC. No changes to the v1 file format. Four mock-port workflow tests and legacy browser mock update.

Hosted deployment is not performed. The existing v1 browser test remains in place; a v2 browser scenario and real Supabase storage validation are still required. Storage staging can survive a failed database transaction; do not delete staged objects automatically. V2 does not yet enable the original-note transfer UI or source deletion.
