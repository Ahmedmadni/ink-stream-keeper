# Vault attachment phase 4 — read-back verified staging

The client port creates immutable binary ciphertext and a fixed account/transfer path. The same prepared Blob must be retained for a retry. It validates before upload, uses upsert=false, reads back even after an ambiguous upload error, requires byte-for-byte equality and authenticated full recovery, and checks active vault/account before and after requests. No source mutation or plaintext URLs. Six mock-port tests cover retry, ambiguous completion, failure, conflict, lock and invalid payloads.

This is not a production feature: persistent journal, source revision verification, private bucket deployment, backup inclusion, orphan cleanup, and UI still need implementation. The port cannot prevent an already in-flight request from reaching the server after a lock; only its subsequent acceptance is blocked. A newly encrypted Blob for an existing transfer ID is deliberately rejected rather than replacing it.
