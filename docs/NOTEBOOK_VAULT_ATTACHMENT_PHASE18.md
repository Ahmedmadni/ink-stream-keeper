# Phase 18 — linked note copy dialog

Adds a single dialog under the existing toolbar action. Users can copy the full saved note and direct attachments, or explicitly select the legacy text-only option. Full copy is gated on a dedicated server readiness RPC (which requires backup v2). It flushes autosave, verifies editor/server text, refuses changed drafts or inactive sessions, and discovers encrypted local journal IDs for the current account and note so users can resume or verify rather than duplicate a copy. Original note remains accessible; no delete/archive. Two discovery tests.

The dialog is not enabled on a server without the migration. The journal remains encrypted and may contain completed copies; retention/cleanup is not yet implemented. No physical-device or hosted end-to-end verification. Sub-items, linked resources and unsupported PDF previews are out of scope.
