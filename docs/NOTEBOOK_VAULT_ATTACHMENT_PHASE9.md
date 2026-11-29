# Vault attachment phase 9 — committed reference registry

Adds a private metadata registry keyed by transfer UUID, linking to a vault entry with a composite account/entry foreign key. It stores ciphertext size and digest only; no note ID, name, plaintext, or key. Authenticated clients have read-only access to their own rows. Service-role writes are reserved for future backend operations; a linked vault entry cannot be deleted until the reference is explicitly handled.

The legacy v1 export now fails closed when the caller has package references, rather than silently omitting their bytes. Other accounts and ordinary v1 exports remain unchanged. Tests cover tenant isolation, client mutation denial, constraints, linked-entry deletion and backup guard.

No application commit path, hosted migration, actual storage validation, or v2 backup is enabled yet. The next stage must add v2 export/restore and verify the storage object with the committed reference. Direct service-role access can bypass RLS; the client must still authenticate and verify bytes. Never delete the source based on the registry alone.
