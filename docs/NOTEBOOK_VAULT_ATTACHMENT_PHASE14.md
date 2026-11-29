# Phase 14 — V2 backup browser regression

Extends the existing settings Playwright scenario to exercise the production V2 encrypted file path using a genuine encrypted package fixture. The mocked Supabase routes assert the exact binary upload and account-bound RPC payload. Tests V2 download, package count preview, conflict rejection, recovery from an ambiguous upload response, and retry without duplicate upload. Retains all legacy V1 scenarios, including account changes and password/tamper rejection.

This is a browser integration test with a mocked backend, not verification of hosted Supabase or real Android/Windows devices. The migration must still be applied and storage tested in a deployed environment. Original source-note transfer and deletion are not enabled.
