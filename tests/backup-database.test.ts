import { beforeAll, beforeEach, afterAll, describe, test, expect } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { parseBackup } from "../src/features/backup/format";
import { TABLES } from "../src/features/backup/rows";
import { ACCOUNT, OTHER, NOTE } from "./backup-fixture";
let db: PGlite;
const TASK = "55555555-5555-4555-8555-555555555555";
const WORKSPACE = "66666666-6666-4666-8666-666666666666";
const PLAN = "77777777-7777-4777-8777-777777777777";
const CHILD = "88888888-8888-4888-8888-888888888888";
async function asUser(id = ACCOUNT) {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec("SET ROLE authenticated");
}
async function snapshot() {
  return (
    await db.query<{
      data: {
        version: number;
        accountId: string;
        tables: Record<string, Record<string, unknown>[]>;
      };
    }>("SELECT public.memoflow_export_v1() AS data")
  ).rows[0].data;
}
async function restore(data: unknown, id = ACCOUNT) {
  return (
    await db.query<{ data: { inserted: number; skipped: number } }>(
      "SELECT public.memoflow_restore_v1($1::jsonb, $2::uuid) AS data",
      [JSON.stringify(data), id],
    )
  ).rows[0].data;
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth, public, storage TO authenticated, anon, service_role;
    CREATE TABLE storage.objects (id uuid, name text, bucket_id text, metadata jsonb);
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL, file_size_limit bigint, allowed_mime_types text[]);
    CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array($1, '/') $$;`);
  for (const file of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
}, 60_000);
beforeEach(async () => {
  await db.exec("RESET ROLE; TRUNCATE storage.objects");
  await db.exec(`TRUNCATE ${TABLES.map((t) => `public.${t}`).join(", ")}, auth.users CASCADE`);
  await db.query(
    "INSERT INTO auth.users(id,email) VALUES ($1,'one@example.test'),($2,'two@example.test')",
    [ACCOUNT, OTHER],
  );
  await asUser();
  await db.query(
    "INSERT INTO public.notes(id,user_id,title,content) VALUES ($1,$2,'مذكرة','<p>محفوظ</p>')",
    [NOTE, ACCOUNT],
  );
  await db.query("INSERT INTO public.tasks(id,user_id,title) VALUES ($1,$2,'مهمة')", [
    TASK,
    ACCOUNT,
  ]);
  await db.query("INSERT INTO public.workspaces(id,user_id,name) VALUES ($1,$2,'مشروع')", [
    WORKSPACE,
    ACCOUNT,
  ]);
  await db.query(
    "INSERT INTO public.plans(id,user_id,title,workspace_id) VALUES ($1,$2,'خطة',$3)",
    [PLAN, ACCOUNT, WORKSPACE],
  );
  await db.query(
    "INSERT INTO public.sub_items(id,user_id,parent_type,parent_id,title) VALUES ($1,$2,'task',$3,'بند')",
    [CHILD, ACCOUNT, TASK],
  );
  await db.query(
    "INSERT INTO public.sub_items(user_id,parent_type,parent_id,parent_item_id,title,depth) VALUES ($1,'task',$2,$3,'بند داخلي',1)",
    [ACCOUNT, TASK, CHILD],
  );
  await db.query(
    "INSERT INTO public.vault_settings(user_id,kdf_salt,verifier_iv,verifier_ct) VALUES ($1,'salt','iv','ct')",
    [ACCOUNT],
  );
  await db.query("INSERT INTO public.vault_categories(user_id,name) VALUES ($1,'حسابات')", [
    ACCOUNT,
  ]);
  await db.query(
    "INSERT INTO public.vault_entries(user_id,category_id,label,password_iv,password_ct) SELECT $1,id,'حساب','iv','ct' FROM public.vault_categories WHERE user_id=$1",
    [ACCOUNT],
  );
});
afterAll(async () => {
  await db?.close();
});
describe("offline notebook CAS PostgreSQL and RLS",()=>{
  test("readiness requires authenticated caller and installed executable CAS RPC",async()=>{
    const readiness=async()=>(await db.query<{ready:boolean}>("SELECT public.memoflow_offline_note_sync_ready_v1() AS ready")).rows[0].ready;
    const before=await db.query("SELECT * FROM public.notes WHERE id=$1",[NOTE]);
    expect(await readiness()).toBe(true);
    await asUser(OTHER);expect(await readiness()).toBe(true);
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(readiness()).rejects.toThrow();
    await asUser();
    expect((await db.query("SELECT * FROM public.notes WHERE id=$1",[NOTE])).rows).toEqual(before.rows);
  });
  const sql="SELECT public.memoflow_offline_note_cas_v1($1::uuid,$2::uuid,$3::timestamptz,$4,$5,$6,$7) AS changed";
  const read=async()=>(await db.query<{title:string;content:string;updated_at:string;favorite:boolean}>(
    "SELECT title,content,updated_at::text AS updated_at,favorite FROM public.notes WHERE id=$1",[NOTE])).rows[0];
  const update=async(args:unknown[])=>(await db.query<{changed:boolean}>(sql,args)).rows[0].changed;
  test("matches exact timestamp and text; preserves unrelated fields and rejects stale replays",async()=>{
    const original=await read();
    const args=[ACCOUNT,NOTE,original.updated_at,original.title,original.content,"عنوان جديد","<p>محتوى جديد</p>"];
    expect(await update([...args.slice(0,3),"wrong title",...args.slice(4)])).toBe(false);
    expect(await update([...args.slice(0,4),"<p>different</p>",...args.slice(5)])).toBe(false);
    expect(await update([ACCOUNT,NOTE,"2000-01-01T00:00:00Z",...args.slice(3)])).toBe(false);
    expect(await read()).toEqual(original);
    expect(await update(args)).toBe(true);
    const saved=await read();
    expect(saved.title).toBe(args[5]);expect(saved.content).toBe(args[6]);expect(saved.favorite).toBe(original.favorite);
    expect(await update(args)).toBe(false);
    expect(await read()).toEqual(saved);
  });
  test("foreign caller, mismatched owner, anonymous access and no-op cannot change data",async()=>{
    const original=await read(),args=[ACCOUNT,NOTE,original.updated_at,original.title,original.content,"عنوان جديد","<p>محتوى جديد</p>"];
    await asUser(OTHER);
    await expect(update(args)).rejects.toThrow("MF_ACCOUNT_CHANGED");
    expect(await update([OTHER,...args.slice(1)])).toBe(false);
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(update(args)).rejects.toThrow();
    await asUser();
    expect(await update([ACCOUNT,NOTE,original.updated_at,original.title,original.content,original.title,original.content])).toBe(false);
    expect(await read()).toEqual(original);
  });
  test("concurrent changed content cannot be overwritten even with the latest timestamp",async()=>{
    const original=await read();
    await db.query("UPDATE public.notes SET content=$1 WHERE id=$2",["<p>تعديل متزامن</p>",NOTE]);
    const current=await read();
    expect(await update([ACCOUNT,NOTE,current.updated_at,original.title,original.content,"محلي","<p>نسخة محلية</p>"])).toBe(false);
    expect(await read()).toEqual(current);
  });
});
describe("backup PostgreSQL transactions and RLS", () => {
  test("vault PIN settings compare-and-swap rejects stale changes and other accounts without touching entries", async () => {
    const sql =
      "UPDATE public.vault_settings SET kdf_salt=$1,verifier_iv=$2,verifier_ct=$3 WHERE user_id=$4 AND kdf_salt=$5 AND verifier_iv=$6 AND verifier_ct=$7 RETURNING user_id";
    const args = ["new-salt", "new-iv", "wrapped-key", ACCOUNT, "salt", "iv", "ct"];
    const before = await db.query("SELECT * FROM public.vault_entries WHERE user_id=$1", [ACCOUNT]);
    await asUser(OTHER);
    expect((await db.query(sql, args)).rows).toHaveLength(0);
    await asUser();
    expect((await db.query(sql, args)).rows).toHaveLength(1);
    expect((await db.query(sql, args)).rows).toHaveLength(0);
    expect(
      (await db.query("SELECT * FROM public.vault_entries WHERE user_id=$1", [ACCOUNT])).rows,
    ).toEqual(before.rows);
    const saved = await db.query<{ verifier_ct: string }>(
      "SELECT verifier_ct FROM public.vault_settings WHERE user_id=$1",
      [ACCOUNT],
    );
    expect(saved.rows[0].verifier_ct).toBe("wrapped-key");
  });
  test("all 25 tables match the file schema and restore without losing rows or relationships", async () => {
    await db.query("INSERT INTO public.purchase_lists(user_id,title) VALUES ($1,'قائمة')", [
      ACCOUNT,
    ]);
    await db.query(
      "INSERT INTO public.purchase_items(user_id,purchase_list_id,title,quantity,expected_price) SELECT $1,id,'شراء',1.5,12.25 FROM public.purchase_lists WHERE user_id=$1",
      [ACCOUNT],
    );
    await db.query("INSERT INTO public.plan_stages(user_id,plan_id,name) VALUES ($1,$2,'مرحلة')", [
      ACCOUNT,
      PLAN,
    ]);
    await db.query(
      "INSERT INTO public.plan_steps(user_id,plan_id,stage_id,name) SELECT $1,$2,id,'خطوة' FROM public.plan_stages WHERE plan_id=$2",
      [ACCOUNT, PLAN],
    );
    await db.query(
      "INSERT INTO public.plan_links(user_id,plan_id,item_type,item_id) VALUES ($1,$2,'note',$3)",
      [ACCOUNT, PLAN, NOTE],
    );
    await db.query("INSERT INTO public.subtasks(user_id,task_id,title) VALUES ($1,$2,'تفصيل')", [
      ACCOUNT,
      TASK,
    ]);
    await db.query(
      "INSERT INTO public.task_checklist(user_id,task_id,text) VALUES ($1,$2,'بند قديم')",
      [ACCOUNT, TASK],
    );
    await db.query(
      "INSERT INTO public.attachments(user_id,note_id,name,mime_type,size_bytes,storage_path) VALUES ($1,$2,'ملف','text/plain',1,$3)",
      [ACCOUNT, NOTE, `${ACCOUNT}/file.txt`],
    );
    await db.query(
      "INSERT INTO public.item_attachments(user_id,item_type,item_id,name,mime_type,size_bytes,storage_path) VALUES ($1,'task',$2,'ملف','text/plain',1,$3)",
      [ACCOUNT, TASK, `${ACCOUNT}/task.txt`],
    );
    await db.query(
      "INSERT INTO public.item_comments(user_id,item_type,item_id,body) VALUES ($1,'task',$2,'تعليق')",
      [ACCOUNT, TASK],
    );
    await db.query(
      "INSERT INTO public.item_activity(user_id,item_type,item_id,action) VALUES ($1,'task',$2,'created')",
      [ACCOUNT, TASK],
    );
    await db.query(
      "INSERT INTO public.workspace_links(user_id,workspace_id,title,url) VALUES ($1,$2,'رابط','https://example.test')",
      [ACCOUNT, WORKSPACE],
    );
    await db.query(
      "INSERT INTO public.smart_collections(user_id,workspace_id,name,item_type) VALUES ($1,$2,'مجموعة','task')",
      [ACCOUNT, WORKSPACE],
    );
    await db.query(
      "INSERT INTO public.workspace_activity(user_id,workspace_id,action) VALUES ($1,$2,'created')",
      [ACCOUNT, WORKSPACE],
    );
    const b = await snapshot();
    for (const rows of Object.values(b.tables)) expect(rows.length).toBeGreaterThan(0);
    parseBackup({
      ...b,
      format: "memoflow-backup",
      files: ["file.txt", "task.txt"].map((path) => ({
        path: `${ACCOUNT}/${path}`,
        size: 1,
        mime: "text/plain",
        sha256: "0".repeat(64),
        data: "YQ==",
      })),
    });
    await db.exec("RESET ROLE");
    await db.exec(
      `TRUNCATE ${TABLES.filter((t) => !["profiles", "categories"].includes(t))
        .map((t) => `public.${t}`)
        .join(",")} CASCADE`,
    );
    await asUser();
    await restore(b);
    expect((await snapshot()).tables).toEqual(b.tables);
  });

  test("snapshot includes exactly supported tables and only the current account", async () => {
    const b = await snapshot();
    expect(Object.keys(b.tables).sort()).toEqual([...TABLES].sort());
    for (const [t, rows] of Object.entries(b.tables))
      for (const row of rows) expect(t === "profiles" ? row.id : row.user_id).toBe(ACCOUNT);
    await asUser(OTHER);
    expect((await snapshot()).tables.notes).toHaveLength(0);
  });
  test("deleted records and nested relationships round trip; explicit workspace link IDs survive", async () => {
    const b = await snapshot();
    await db.exec(
      "DELETE FROM public.notes; DELETE FROM public.tasks; DELETE FROM public.sub_items; DELETE FROM public.plans; DELETE FROM public.workspaces; DELETE FROM public.vault_entries; DELETE FROM public.vault_categories; DELETE FROM public.vault_settings;",
    );
    const result = await restore(b);
    expect(result.inserted).toBeGreaterThan(0);
    expect((await snapshot()).tables).toEqual(b.tables);
    const second = await restore(b);
    expect(second.inserted).toBe(0);
  });
  test("existing edits are preserved and a lost-response retry does not duplicate", async () => {
    const b = await snapshot();
    await db.query("UPDATE public.notes SET title='أحدث تعديل' WHERE id=$1", [NOTE]);
    expect((await restore(b)).inserted).toBe(0);
    expect((await snapshot()).tables.notes[0].title).toBe("أحدث تعديل");
  });
  test("invalid late row rolls back earlier inserted rows", async () => {
    const b = await snapshot();
    await db.query("DELETE FROM public.notes WHERE id=$1", [NOTE]);
    b.tables.vault_entries[0].password_ct = null;
    await db.exec("DELETE FROM public.vault_entries");
    await expect(restore(b)).rejects.toThrow();
    expect((await snapshot()).tables.notes).toHaveLength(0);
  });
  test("foreign ownership and expected account mismatch cause no mutation", async () => {
    const b = await snapshot();
    b.tables.notes[0].user_id = OTHER;
    await expect(restore(b)).rejects.toThrow("MF_INVALID_ROW");
    await expect(restore(await snapshot(), OTHER)).rejects.toThrow("MF_ACCOUNT_CHANGED");
  });
  test("foreign FK target is rejected even when PostgreSQL FK itself would permit it", async () => {
    const b = await snapshot();
    await db.exec("RESET ROLE");
    const target = (
      await db.query<{ id: string }>("SELECT id FROM public.categories WHERE user_id=$1 LIMIT 1", [
        OTHER,
      ])
    ).rows[0].id;
    await asUser();
    await db.query("DELETE FROM public.notes WHERE id=$1", [NOTE]);
    b.tables.notes[0].category_id = target;
    await expect(restore(b)).rejects.toThrow("MF_INVALID_RELATION");
    expect((await snapshot()).tables.notes).toHaveLength(0);
  });
  test("vault key conflict aborts missing-note restore", async () => {
    const b = await snapshot();
    await db.query("DELETE FROM public.notes WHERE id=$1", [NOTE]);
    b.tables.vault_settings[0].kdf_salt = "different";
    await expect(restore(b)).rejects.toThrow("MF_VAULT_KEY_CONFLICT");
    expect((await snapshot()).tables.notes).toHaveLength(0);
  });
  test("unknown columns, duplicate IDs and unsupported table names rejected", async () => {
    const b = await snapshot();
    b.tables.notes[0].unexpected = true;
    await expect(restore(b)).rejects.toThrow("MF_INVALID_ROW");
    delete b.tables.notes[0].unexpected;
    b.tables.notes.push(b.tables.notes[0]);
    await expect(restore(b)).rejects.toThrow("MF_DUPLICATE_ID");
    b.tables.secrets = [];
    await expect(restore(b)).rejects.toThrow("MF_INVALID_TABLES");
  });
  test("anonymous role cannot call export or restore", async () => {
    const b = await snapshot();
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(snapshot()).rejects.toThrow("permission denied");
    await expect(restore(b)).rejects.toThrow("permission denied");
  });
});

describe("task categories and checklist rollup in PostgreSQL", () => {
  test("finishing every checklist item completes its task; reopening one reopens the task", async () => {
    await db.query("DELETE FROM public.sub_items WHERE parent_type='task' AND parent_id=$1", [
      TASK,
    ]);
    const first = "99999999-9999-4999-8999-999999999991";
    const second = "99999999-9999-4999-8999-999999999992";
    await db.query(
      "INSERT INTO public.sub_items(id,user_id,parent_type,parent_id,title,position) VALUES ($1,$2,'task',$3,'الأول',0),($4,$2,'task',$3,'الثاني',1)",
      [first, ACCOUNT, TASK, second],
    );
    await db.query("UPDATE public.sub_items SET done=true,status='done',progress=100 WHERE id=$1", [
      first,
    ]);
    let task = (
      await db.query<{ done: boolean; status: string; progress: number }>(
        "SELECT done,status,progress FROM public.tasks WHERE id=$1",
        [TASK],
      )
    ).rows[0];
    expect(task).toEqual({ done: false, status: "todo", progress: 50 });
    await db.query("UPDATE public.sub_items SET done=true,status='done',progress=100 WHERE id=$1", [
      second,
    ]);
    task = (await db.query("SELECT done,status,progress FROM public.tasks WHERE id=$1", [TASK]))
      .rows[0] as typeof task;
    expect(task).toEqual({ done: true, status: "done", progress: 100 });
    await db.query("UPDATE public.sub_items SET done=false,status='todo',progress=0 WHERE id=$1", [
      first,
    ]);
    task = (await db.query("SELECT done,status,progress FROM public.tasks WHERE id=$1", [TASK]))
      .rows[0] as typeof task;
    expect(task).toEqual({ done: false, status: "todo", progress: 50 });
  });

  test("adding an unfinished item reopens a previously completed task", async () => {
    await db.query("DELETE FROM public.sub_items WHERE parent_type='task' AND parent_id=$1", [
      TASK,
    ]);
    await db.query("UPDATE public.tasks SET done=true,status='done',progress=100 WHERE id=$1", [
      TASK,
    ]);
    await db.query(
      "INSERT INTO public.sub_items(user_id,parent_type,parent_id,title) VALUES ($1,'task',$2,'بند جديد')",
      [ACCOUNT, TASK],
    );
    expect(
      (await db.query("SELECT done,status,progress FROM public.tasks WHERE id=$1", [TASK])).rows[0],
    ).toEqual({ done: false, status: "todo", progress: 0 });
  });

  test("direct parent completion cannot bypass unfinished checklist items", async () => {
    await db.query("UPDATE public.sub_items SET done=true,status='done',progress=100 WHERE id=$1", [
      CHILD,
    ]);
    await db.query("UPDATE public.tasks SET done=true,status='done',progress=100 WHERE id=$1", [
      TASK,
    ]);
    expect(
      (await db.query("SELECT done,status,progress FROM public.tasks WHERE id=$1", [TASK])).rows[0],
    ).toEqual({ done: false, status: "todo", progress: 50 });
  });

  test("tasks without checklist items remain manually completable", async () => {
    await db.query("DELETE FROM public.sub_items WHERE parent_type='task' AND parent_id=$1", [
      TASK,
    ]);
    await db.query("UPDATE public.tasks SET done=true,status='done',progress=100 WHERE id=$1", [
      TASK,
    ]);
    expect(
      (await db.query("SELECT done,status,progress FROM public.tasks WHERE id=$1", [TASK])).rows[0],
    ).toEqual({ done: true, status: "done", progress: 100 });
  });

  test("legacy checklist rows also prevent premature parent completion", async () => {
    await db.query("DELETE FROM public.sub_items WHERE parent_type='task' AND parent_id=$1", [
      TASK,
    ]);
    await db.query(
      "INSERT INTO public.task_checklist(user_id,task_id,text,done) VALUES ($1,$2,'قديم مكتمل',true),($1,$2,'قديم مفتوح',false)",
      [ACCOUNT, TASK],
    );
    await db.query("UPDATE public.tasks SET done=true,status='done',progress=100 WHERE id=$1", [
      TASK,
    ]);
    expect(
      (await db.query("SELECT done,status,progress FROM public.tasks WHERE id=$1", [TASK])).rows[0],
    ).toEqual({ done: false, status: "todo", progress: 50 });
  });

  test("parent-completion readiness probe verifies the installed trigger", async () => {
    expect(
      (
        await db.query<{ ready: boolean }>(
          "SELECT public.memoflow_task_completion_guard_v1() AS ready",
        )
      ).rows[0].ready,
    ).toBe(true);
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(db.query("SELECT public.memoflow_task_completion_guard_v1()")).rejects.toThrow(
      "permission denied",
    );
  });

  test("deleting the last checklist item leaves the task open with zero progress", async () => {
    await db.query("DELETE FROM public.sub_items WHERE parent_type='task' AND parent_id=$1", [
      TASK,
    ]);
    await db.query(
      "INSERT INTO public.sub_items(user_id,parent_type,parent_id,title,done,status,progress) VALUES ($1,'task',$2,'وحيد',true,'done',100)",
      [ACCOUNT, TASK],
    );
    await db.query("DELETE FROM public.sub_items WHERE parent_type='task' AND parent_id=$1", [
      TASK,
    ]);
    expect(
      (await db.query("SELECT done,status,progress FROM public.tasks WHERE id=$1", [TASK])).rows[0],
    ).toEqual({ done: false, status: "todo", progress: 0 });
  });

  test("a recurring task advances once and resets its checklist for the next occurrence", async () => {
    await db.query("DELETE FROM public.sub_items WHERE parent_type='task' AND parent_id=$1", [
      TASK,
    ]);
    const due = "2026-10-31T06:30:00.000Z";
    const reminder = "2026-10-31T05:30:00.000Z";
    await db.query(
      "UPDATE public.tasks SET recurrence='monthly',due_at=$2,reminder_at=$3 WHERE id=$1",
      [TASK, due, reminder],
    );
    await db.query(
      "INSERT INTO public.sub_items(user_id,parent_type,parent_id,title,done,status,progress) VALUES ($1,'task',$2,'دورة',true,'done',100)",
      [ACCOUNT, TASK],
    );
    const task = (
      await db.query<{
        done: boolean;
        progress: number;
        due_at: string;
        reminder_at: string;
      }>("SELECT done,progress,due_at,reminder_at FROM public.tasks WHERE id=$1", [TASK])
    ).rows[0];
    expect(task.done).toBe(false);
    expect(task.progress).toBe(0);
    expect(new Date(task.due_at).toISOString()).toBe("2026-11-30T06:30:00.000Z");
    expect(new Date(task.reminder_at).toISOString()).toBe("2026-11-30T05:30:00.000Z");
    expect(
      (
        await db.query<{ done: boolean }>(
          "SELECT done FROM public.sub_items WHERE parent_type='task' AND parent_id=$1",
          [TASK],
        )
      ).rows[0].done,
    ).toBe(false);
  });

  test("cross-account categories, task parents and nested parents are rejected", async () => {
    const noteItem = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab";
    await db.exec("RESET ROLE");
    const otherCategory = (
      await db.query<{ id: string }>("SELECT id FROM public.categories WHERE user_id=$1 LIMIT 1", [
        OTHER,
      ])
    ).rows[0].id;
    await asUser();
    await expect(
      db.query("UPDATE public.tasks SET category_id=$2 WHERE id=$1", [TASK, otherCategory]),
    ).rejects.toThrow("MF_INVALID_TASK_CATEGORY");
    await expect(
      db.query(
        "INSERT INTO public.sub_items(user_id,parent_type,parent_id,title) VALUES ($1,'task',$2,'غير صالح')",
        [ACCOUNT, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
      ),
    ).rejects.toThrow("MF_INVALID_TASK_PARENT");
    await db.query(
      "INSERT INTO public.sub_items(id,user_id,parent_type,parent_id,title) VALUES ($1,$2,'note',$3,'بند مذكرة')",
      [noteItem, ACCOUNT, NOTE],
    );
    await expect(
      db.query(
        "INSERT INTO public.sub_items(user_id,parent_type,parent_id,parent_item_id,depth,title) VALUES ($1,'task',$2,$3,1,'غير صالح')",
        [ACCOUNT, TASK, noteItem],
      ),
    ).rejects.toThrow("MF_INVALID_SUB_ITEM_PARENT");
  });

  test("deleting a task removes its polymorphic checklist rows", async () => {
    expect(
      (
        await db.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM public.sub_items WHERE parent_type='task' AND parent_id=$1",
          [TASK],
        )
      ).rows[0].count,
    ).toBeGreaterThan(0);
    await db.query("DELETE FROM public.tasks WHERE id=$1", [TASK]);
    expect(
      (
        await db.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM public.sub_items WHERE parent_type='task' AND parent_id=$1",
          [TASK],
        )
      ).rows[0].count,
    ).toBe(0);
  });
});


describe("vault package reference registry", () => {
  const transfer = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  async function entryId() {
    await asUser();
    return (await db.query<{id:string}>("SELECT id FROM public.vault_entries WHERE user_id=$1 LIMIT 1",[ACCOUNT])).rows[0].id;
  }
  async function seedReference(entry:string,owner=ACCOUNT,size=100,hash="a".repeat(64)) {
    await db.exec("RESET ROLE");
    return db.query("INSERT INTO public.vault_attachment_references(transfer_id,user_id,vault_entry_id,size_bytes,sha256) VALUES($1,$2,$3,$4,$5)",[transfer,owner,entry,size,hash]);
  }
  test("owner reads registry; other account cannot; client cannot insert or mutate",async()=>{
    const entry=await entryId();
    await expect(db.query("INSERT INTO public.vault_attachment_references(transfer_id,user_id,vault_entry_id,size_bytes,sha256) VALUES($1,$2,$3,100,$4)",[transfer,ACCOUNT,entry,"a".repeat(64)])).rejects.toThrow("permission denied");
    await seedReference(entry);
    await asUser();
    expect((await db.query("SELECT transfer_id FROM public.vault_attachment_references")).rows).toEqual([{transfer_id:transfer}]);
    await expect(db.query("DELETE FROM public.vault_attachment_references")).rejects.toThrow("permission denied");
    await expect(db.query("UPDATE public.vault_attachment_references SET size_bytes=101")).rejects.toThrow("permission denied");
    await asUser(OTHER);
    expect((await db.query("SELECT transfer_id FROM public.vault_attachment_references")).rows).toHaveLength(0);
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(db.query("SELECT * FROM public.vault_attachment_references")).rejects.toThrow("permission denied");
  });
  test("rejects cross-account linkage, bad size and invalid digest",async()=>{
    const entry=await entryId();
    await expect(seedReference(entry,OTHER)).rejects.toThrow();
    await expect(seedReference(entry,ACCOUNT,0)).rejects.toThrow();
    await expect(seedReference(entry,ACCOUNT,17302630)).rejects.toThrow();
    await expect(seedReference(entry,ACCOUNT,100,"bad")).rejects.toThrow();
    await seedReference(entry);
    await expect(db.query("INSERT INTO public.vault_attachment_references(transfer_id,user_id,vault_entry_id,size_bytes,sha256) VALUES(gen_random_uuid(),$1,$2,100,$3)",[ACCOUNT,entry,"a".repeat(64)])).rejects.toThrow();
  });
  test("protects linked vault entry from deletion and prevents incomplete legacy exports",async()=>{
    const entry=await entryId();
    await seedReference(entry);
    await asUser();
    await expect(snapshot()).rejects.toThrow("MF_VAULT_PACKAGE_BACKUP_V2_REQUIRED");
    await expect(db.query("DELETE FROM public.vault_entries WHERE id=$1",[entry])).rejects.toThrow();
    expect((await db.query("SELECT id FROM public.vault_entries WHERE id=$1",[entry])).rows).toHaveLength(1);
    await asUser(OTHER);
    expect((await snapshot()).tables.vault_entries).toHaveLength(0);
  });
});

describe("version 2 backup snapshot",()=>{
  test("includes same-account reference and linked entry while legacy export blocks",async()=>{
    const transfer="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const entry=(await db.query<{id:string}>("SELECT id FROM public.vault_entries WHERE user_id=$1",[ACCOUNT])).rows[0].id;
    await db.exec("RESET ROLE");
    await db.query("INSERT INTO public.vault_attachment_references(transfer_id,user_id,vault_entry_id,size_bytes,sha256) VALUES($1,$2,$3,100,$4)",[transfer,ACCOUNT,entry,"a".repeat(64)]);
    await asUser();
    const v=(await db.query<{data:{version:number;accountId:string;vaultPackages:{transferId:string;vaultEntryId:string;size:number}[];tables:Record<string,unknown[]>}}>("SELECT public.memoflow_export_v2() AS data")).rows[0].data;
    expect(v.version).toBe(2);expect(v.accountId).toBe(ACCOUNT);
    expect(v.vaultPackages).toHaveLength(1);
    expect(v.vaultPackages[0]).toMatchObject({transferId:transfer,vaultEntryId:entry,size:100});
    expect(v.tables.vault_entries).toHaveLength(1);
    await expect(snapshot()).rejects.toThrow("MF_VAULT_PACKAGE_BACKUP_V2_REQUIRED");
    await asUser(OTHER);
    const other=(await db.query<{data:{vaultPackages:unknown[]}}>("SELECT public.memoflow_export_v2() AS data")).rows[0].data;
    expect(other.vaultPackages).toEqual([]);
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(db.query("SELECT public.memoflow_export_v2()")).rejects.toThrow("permission denied");
  });
  test("v2 snapshot blocks oversized combined attachments",async()=>{
    const entry=(await db.query<{id:string}>("SELECT id FROM public.vault_entries WHERE user_id=$1",[ACCOUNT])).rows[0].id;
    await db.exec("RESET ROLE");
    await db.query("INSERT INTO public.vault_attachment_references(transfer_id,user_id,vault_entry_id,size_bytes,sha256) VALUES(gen_random_uuid(),$1,$2,17000000,$3)",[ACCOUNT,entry,"a".repeat(64)]);
    await asUser();
    await db.query("INSERT INTO public.attachments(user_id,note_id,name,mime_type,size_bytes,storage_path) VALUES($1,$2,'large','application/octet-stream',17000000,$3)",[ACCOUNT,NOTE,ACCOUNT+"/large"]);
    await expect(db.query("SELECT public.memoflow_export_v2()")).rejects.toThrow("MF_TOO_LARGE");
  });
});

describe("version 2 transactional vault restore",()=>{
  const transfer="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  async function payload() {
    const b=await snapshot();
    const entry=String(b.tables.vault_entries[0].id);
    return {...b,version:2,vaultPackages:[{transferId:transfer,vaultEntryId:entry,size:100,sha256:"a".repeat(64),createdAt:"2026-11-29T00:00:00Z"}]};
  }
  async function stage(size=100) {
    await db.exec("RESET ROLE");
    await db.query("INSERT INTO storage.objects(id,name,bucket_id,metadata) VALUES(gen_random_uuid(),$1,'vault-attachment-packages',jsonb_build_object('size',$2::integer))",[ACCOUNT+"/"+transfer+".mfa",size]);
    await asUser();
  }
  async function runV2(b:unknown,id=ACCOUNT) {
    return (await db.query<{data:{inserted:number;skipped:number}}>("SELECT public.memoflow_restore_v2($1::jsonb,$2::uuid) AS data",[JSON.stringify(b),id])).rows[0].data;
  }
  test("restores linked entry and reference together; retries insert nothing",async()=>{
    const b=await payload();
    await stage();
    await db.query("DELETE FROM public.vault_entries");
    const first=await runV2(b);
    expect(first.inserted).toBe(2);
    expect((await runV2(b)).inserted).toBe(0);
    expect((await db.query("SELECT transfer_id FROM public.vault_attachment_references")).rows).toEqual([{transfer_id:transfer}]);
  });
  test("missing or wrong-size storage rolls back ordinary row restoration",async()=>{
    const b=await payload();
    await db.query("DELETE FROM public.notes");
    await expect(runV2(b)).rejects.toThrow("MF_VAULT_PACKAGE_MISSING");
    expect((await db.query("SELECT id FROM public.notes")).rows).toHaveLength(0);
    await stage(99);
    await expect(runV2(b)).rejects.toThrow("MF_VAULT_PACKAGE_MISSING");
    expect((await db.query("SELECT id FROM public.notes")).rows).toHaveLength(0);
  });
  test("changed existing vault ciphertext and conflicting references are rejected",async()=>{
    const b=await payload();await stage();
    const original=b.tables.vault_entries[0].password_ct;
    await db.query("UPDATE public.vault_entries SET password_ct='changed'");
    await expect(runV2(b)).rejects.toThrow("MF_VAULT_PACKAGE_ENTRY_CONFLICT");
    await db.query("UPDATE public.vault_entries SET password_ct=$1",[original]);
    await runV2(b);
    const bad=structuredClone(b);bad.vaultPackages[0].sha256="b".repeat(64);
    await expect(runV2(bad)).rejects.toThrow("MF_VAULT_PACKAGE_CONFLICT");
    const duplicate=structuredClone(b);duplicate.vaultPackages.push(duplicate.vaultPackages[0]);
    await expect(runV2(duplicate)).rejects.toThrow("MF_INVALID_PACKAGE");
  });
  test("rejects a linked backup if any existing encrypted metadata differs even with the same password ciphertext",async()=>{
    const b=await payload();await stage();
    for(const field of ["label","username","url","notes"] as const) {
      const changed=structuredClone(b);
      changed.tables.vault_entries[0][field]="different-ciphertext";
      await expect(runV2(changed)).rejects.toThrow("MF_VAULT_PACKAGE_ENTRY_CONFLICT");
      expect((await db.query("SELECT transfer_id FROM public.vault_attachment_references")).rows).toHaveLength(0);
    }
    await runV2(b);
    expect((await db.query("SELECT transfer_id FROM public.vault_attachment_references")).rows).toHaveLength(1);
  });
  test("foreign or anonymous caller cannot restore references",async()=>{
    const b=await payload();await stage();
    await asUser(OTHER);
    await expect(runV2(b,OTHER)).rejects.toThrow("MF_INVALID_BACKUP");
    await expect(runV2(b)).rejects.toThrow("MF_ACCOUNT_CHANGED");
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(runV2(b)).rejects.toThrow("permission denied");
  });
});

describe("linked note copy database commit",()=>{
  const transfer="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const field="memoflow:vault:v2:"+"A".repeat(16)+"."+"B".repeat(22)+"==";
  const row={id:transfer,user_id:ACCOUNT,label:field,username:field,url:field,notes:field,password_iv:"A".repeat(16),password_ct:"B".repeat(22)+"=="};
  const link={transferId:transfer,vaultEntryId:transfer,size:100,sha256:"a".repeat(64),createdAt:"2026-11-29T00:00:00Z"};
  async function stage(){
    await db.exec("RESET ROLE");
    await db.query("INSERT INTO storage.objects(id,name,bucket_id,metadata) VALUES(gen_random_uuid(),$1,'vault-attachment-packages',jsonb_build_object('size',100))",[ACCOUNT+"/"+transfer+".mfa"]);
    await asUser();
  }
  async function commit(entry=row,ref=link,actor=ACCOUNT){
    return (await db.query<{data:unknown}>("SELECT public.memoflow_commit_linked_note_copy($1::jsonb,$2::jsonb,$3::uuid) AS data",[JSON.stringify(entry),JSON.stringify(ref),actor])).rows[0].data;
  }
  async function read(actor=ACCOUNT){
    return (await db.query<{data:unknown}>("SELECT public.memoflow_read_linked_note_copy($1,$2) AS data",[transfer,actor])).rows[0].data;
  }
  test("missing package rolls back entry; successful commit and exact retry are idempotent",async()=>{
    expect(await read()).toBeNull();
    await expect(commit()).rejects.toThrow("MF_VAULT_PACKAGE_MISSING");
    expect(await read()).toBeNull();
    await stage();
    const first=await commit();
    expect(first).toEqual(await read());
    expect(await commit()).toEqual(first);
    expect((await db.query("SELECT id FROM public.vault_entries WHERE id=$1",[transfer])).rows).toHaveLength(1);
    expect((await db.query("SELECT transfer_id FROM public.vault_attachment_references WHERE transfer_id=$1",[transfer])).rows).toHaveLength(1);
    expect((await db.query("SELECT id FROM public.notes WHERE id=$1",[NOTE])).rows).toHaveLength(1);
  });
  test("rejects changed ciphertext, invalid reference and plaintext; linked copy remains read-only",async()=>{
    await stage();
    await expect(commit({...row,notes:"plaintext"})).rejects.toThrow("MF_INVALID_PACKAGE");
    await expect(commit(row,{...link,vaultEntryId:NOTE})).rejects.toThrow("MF_INVALID_PACKAGE");
    await commit();
    await expect(commit({...row,notes:field.replace("BBBB","CCCC")})).rejects.toThrow("MF_VAULT_PACKAGE_CONFLICT");
    await expect(db.query("UPDATE public.vault_entries SET notes='changed' WHERE id=$1",[transfer])).rejects.toThrow("MF_VAULT_PACKAGE_READ_ONLY");
    expect(await read()).not.toBeNull();
  });
  test("rejects cross-account and anonymous requests",async()=>{
    await stage();await commit();await asUser(OTHER);
    expect(await read(OTHER)).toBeNull();
    await expect(commit(row,link,OTHER)).rejects.toThrow("MF_INVALID_PACKAGE");
    await expect(read()).rejects.toThrow("MF_ACCOUNT_CHANGED");
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(read()).rejects.toThrow("permission denied");
  });
});

describe("read-only vault storage diagnostics",()=>{
  async function usage(id=ACCOUNT){
    return (await db.query<{data:Record<string,unknown>}>("SELECT public.memoflow_vault_storage_usage($1) AS data",[id])).rows[0].data;
  }
  test("isolates account aggregates and distinguishes staged, missing and mismatched objects",async()=>{
    const entry=(await db.query<{id:string}>("SELECT id FROM public.vault_entries WHERE user_id=$1",[ACCOUNT])).rows[0].id;
    const transfer="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",stage="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    await db.exec("RESET ROLE");
    await db.query("INSERT INTO public.vault_attachment_references(transfer_id,user_id,vault_entry_id,size_bytes,sha256) VALUES($1,$2,$3,100,$4)",[transfer,ACCOUNT,entry,"a".repeat(64)]);
    await db.query("INSERT INTO storage.objects(id,name,bucket_id,metadata) VALUES(gen_random_uuid(),$1,'vault-attachment-packages',jsonb_build_object('size',99)),(gen_random_uuid(),$2,'vault-attachment-packages',jsonb_build_object('size',25)),(gen_random_uuid(),$3,'vault-attachment-packages',jsonb_build_object('size','invalid'))",[ACCOUNT+"/"+transfer+".mfa",ACCOUNT+"/"+stage+".mfa",OTHER+"/"+stage+".mfa"]);
    await asUser();
    expect(await usage()).toMatchObject({accountId:ACCOUNT,committedCount:1,committedBytes:100,stagedCount:1,stagedKnownBytes:25,sizeConflictCount:1,missingCount:0,unknownSizeCount:0});
    await asUser(OTHER);
    expect(await usage(OTHER)).toMatchObject({committedCount:0,stagedCount:1,stagedKnownBytes:0,unknownSizeCount:1});
    await expect(usage()).rejects.toThrow("MF_ACCOUNT_CHANGED");
    await db.exec("RESET ROLE");
    await db.query("DELETE FROM storage.objects WHERE name=$1",[ACCOUNT+"/"+transfer+".mfa"]);
    await asUser();expect(await usage()).toMatchObject({missingCount:1,sizeConflictCount:0});
    await db.exec("RESET ROLE; SET ROLE anon");
    await expect(usage()).rejects.toThrow("permission denied");
  });
});
