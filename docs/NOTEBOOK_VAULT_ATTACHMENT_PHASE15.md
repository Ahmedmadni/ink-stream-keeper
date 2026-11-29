# Phase 15 — linked encrypted note copy coordinator

Adds a V2 encrypted note payload containing source note ID, stable transfer ID, ciphertext SHA-256, size and attachment count. Legacy V1 payloads remain readable. The coordinator stages the journal, verifies source bytes, uploads and decrypts the package, creates the encrypted note and commits a reference through a narrow port. Entry ID equals the transfer ID; retries read and verify the existing pair, and ambiguous commit responses are accepted only after authenticated read-back. Four mock-port tests.

The atomic commit port is a contract, not yet a hosted implementation. The user-facing button remains text-only until the commit RPC, reader, browser tests, and deployment are complete. Source changes after commit can leave an intact encrypted snapshot that is not approved as current. Original data is never deleted, and external embedded resources are outside scope.
