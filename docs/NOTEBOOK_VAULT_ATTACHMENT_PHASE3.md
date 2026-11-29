# Vault attachment phase 3 — private staging bucket

Adds a Supabase migration for a private binary-only bucket with size bound matching the MFA1 envelope. Paths use account UUID and transfer UUID only. Restrictive RLS guards deny foreign and anonymous reads/inserts, malformed names, updates and deletes even if a broader permissive policy exists. Existing buckets are unaffected. Service-role/admin access is outside client RLS; encryption is still essential.

PGlite tests exercise real PostgreSQL RLS semantics against a minimal storage schema. This does not test the hosted Storage HTTP gateway, MIME enforcement, deployment, retention, or backup integration. No application code uploads to this bucket yet. Server-side orphan cleanup and a durable transfer record must precede production use; user-side deletion is intentionally blocked. Do not deploy or advertise automatic moves until the actual Supabase environment and backups have been verified.
