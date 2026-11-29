# Phase 16 — atomic linked note copy RPC and adapter

Adds account-scoped invoker-RLS read/commit RPCs for a linked encrypted copy. Stable entry/transfer ID, exact ciphertext retries, private registry write and storage presence/size checks in one database transaction. Failed reference insert rolls back the new entry. Linked note ciphertext becomes read-only; no source mutation or removal. Adapter verifies active vault/session before and after each operation and validates read-back shape. Three PGlite tests.

The server verifies ciphertext syntax and storage metadata, not the plaintext or a cryptographic digest of stored bytes; the coordinator still performs authenticated read-back. The RPC is not deployed and the button is not activated. Actual hosted storage tests, backup size management, secure attachment reader and explicit retention policy are still needed.
