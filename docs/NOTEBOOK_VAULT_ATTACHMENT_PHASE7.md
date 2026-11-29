# Vault attachment phase 7 — authoritative source inventory

Reads the source note and attachment metadata directly from Supabase with account and note filters, validates ownership/path/count/size, downloads bytes without signed URLs, and computes a deterministic SHA-256 revision across note content, metadata and attachment byte hashes. Re-reads metadata after downloads; the journal resume caller can use assertAttachmentSourceRevision before and after upload. Five regression tests cover ordering, actual bytes, additions/removals/renames, foreign rows and concurrent changes.

Not an atomic snapshot: a concurrent storage update after the final check can still race, and embedded/linked HTML resources and item attachments are not included. Only the note attachments table is in scope. This does not authorize archival or deletion. The adapter is not wired into the user-facing flow. Backup integration, hosted storage verification, and transactional source protection remain required.
