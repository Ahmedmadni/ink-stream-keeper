# Phase 22 — storage usage diagnostics

Adds a read-only, explicitly account-scoped aggregate RPC and on-demand settings report. Counts committed packages, unlinked staged objects, missing objects, invalid/unknown sizes and mismatches. Backup limit includes committed plus deduplicated ordinary attachment metadata, not staged objects. No object names are returned. Uses a tightly scoped SECURITY DEFINER function with empty search_path and explicit authenticated account check. No deletion or cleanup privilege added. Three tests.

This is metadata diagnostics, not cryptographic validation or actual billed storage usage. Unlinked objects can belong to active transfers; never assume safe deletion. The report is gated by availability of the new migration, and real hosted Storage verification remains pending.
