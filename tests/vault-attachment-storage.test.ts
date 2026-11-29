import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { MAX_VAULT_PACKAGE_BYTES } from "../src/features/notebook/vault-attachment-format";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const transfer = "33333333-3333-4333-8333-333333333333";
const bucket = "vault-attachment-packages";
const object = owner + "/" + transfer + ".mfa";
let db: PGlite;
async function as(id: string, role = "authenticated") {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec("SET ROLE " + role);
}
const insert = (name: string, b = bucket) => db.query("INSERT INTO storage.objects (bucket_id, name) VALUES ($1,$2)", [b,name]);
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon;
    CREATE SCHEMA storage; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects(bucket_id text NOT NULL, name text NOT NULL, PRIMARY KEY(bucket_id,name));
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage, auth TO authenticated, anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated, anon;
    CREATE POLICY unrelated_broad_policy ON storage.objects FOR ALL TO PUBLIC USING (true) WITH CHECK (true);`);
  await db.exec(readFileSync("supabase/migrations/20261129063000_vault_attachment_private_storage.sql", "utf8"));
}, 60_000);
beforeEach(async () => {
  await db.exec("RESET ROLE; TRUNCATE storage.objects");
  await as(owner);
});
afterAll(async () => { await db?.close(); });
describe("private vault package storage RLS", () => {
  test("bucket is private with binary MIME and matching size bound", async () => {
    await db.exec("RESET ROLE");
    const result = await db.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>("SELECT public,file_size_limit,allowed_mime_types FROM storage.buckets WHERE id=$1",[bucket]);
    expect(result.rows[0].public).toBe(false);
    expect(Number(result.rows[0].file_size_limit)).toBe(MAX_VAULT_PACKAGE_BYTES);
    expect(result.rows[0].allowed_mime_types).toEqual(["application/octet-stream"]);
  });
  test("owner can create and read; other account and anonymous cannot", async () => {
    await insert(object);
    expect((await db.query("SELECT name FROM storage.objects")).rows).toHaveLength(1);
    await as(other);
    expect((await db.query("SELECT name FROM storage.objects")).rows).toHaveLength(0);
    await expect(insert(object)).rejects.toThrow();
    await as("", "anon");
    expect((await db.query("SELECT name FROM storage.objects")).rows).toHaveLength(0);
    await expect(insert(other + "/" + transfer + ".mfa")).rejects.toThrow();
  });
  test("rejects filenames, nested paths and foreign prefixes", async () => {
    for (const name of [owner + "/فاتورة.pdf", owner + "/nested/" + transfer + ".mfa", other + "/" + transfer + ".mfa", owner + "/" + transfer + ".mfa/"])
      await expect(insert(name)).rejects.toThrow();
  });
  test("blocks overwrite, rename, delete and moving other objects into bucket", async () => {
    await insert(object);
    await expect(insert(object)).rejects.toThrow();
    expect((await db.query("UPDATE storage.objects SET name='changed' WHERE bucket_id=$1 RETURNING name",[bucket])).rows).toHaveLength(0);
    expect((await db.query("DELETE FROM storage.objects WHERE bucket_id=$1 RETURNING name",[bucket])).rows).toHaveLength(0);
    await insert(owner + "/ordinary", "note-attachments");
    await expect(db.query("UPDATE storage.objects SET bucket_id=$1,name=$2 WHERE bucket_id='note-attachments'",[bucket,owner + "/44444444-4444-4444-8444-444444444444.mfa"])).rejects.toThrow();
    expect((await db.query("DELETE FROM storage.objects WHERE bucket_id='note-attachments' RETURNING name")).rows).toHaveLength(1);
  });
});
