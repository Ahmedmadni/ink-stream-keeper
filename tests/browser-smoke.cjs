const { chromium } = require("playwright");
const { readFileSync, mkdirSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const root = resolve(__dirname, "..");
const artifacts = resolve(root, ".qa-results");
mkdirSync(artifacts, { recursive: true });
const nativeBundle = process.env.MEMOFLOW_BROWSER_NATIVE_BUNDLE === "1";
const baseUrl = "http://127.0.0.1:" + (nativeBundle ? 4174 : 4173);
const env = readFileSync(root + "/.env", "utf8");
const url = env.match(/^VITE_SUPABASE_URL=["']?([^"'\n]+)/m)[1];
const origin = new URL(url).origin;
const user = {
  id: "11111111-1111-4111-8111-111111111111",
  aud: "authenticated",
  role: "authenticated",
  email: "fixture@example.test",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = [
  { alg: "HS256", typ: "JWT" },
  { sub: user.id, exp, aud: "authenticated", role: "authenticated" },
  "test-signature",
]
  .map((x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url"))
  .join(".");
const session = {
  access_token: jwt,
  refresh_token: "fixture-refresh",
  token_type: "bearer",
  expires_at: exp,
  expires_in: 3600,
  user,
};
const tasks = [
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    user_id: user.id,
    title: "مراجعة الحسابات",
    done: false,
    status: "todo",
    due_at: "2026-10-10T12:00:00Z",
    reminder_at: null,
    priority: "high",
    recurrence: "none",
    category_id: "category-work",
    progress: 0,
    created_at: "2026-10-10T00:00:00Z",
    updated_at: "2026-10-10T00:00:00Z",
  },
  {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    user_id: user.id,
    title: "شراء المستلزمات",
    done: false,
    status: "todo",
    due_at: null,
    reminder_at: null,
    priority: "med",
    recurrence: "none",
    category_id: "category-work",
    progress: 50,
    created_at: "2026-10-10T00:00:00Z",
    updated_at: "2026-10-10T00:00:00Z",
  },
];
const categories = [
  {
    id: "category-work",
    user_id: user.id,
    name: "العمل",
    icon: "ListChecks",
    color: "primary",
    locked: false,
    sort_order: 0,
    created_at: "2026-10-10T00:00:00Z",
  },
];
const taskItems = [
  {
    id: "sub-a",
    user_id: user.id,
    parent_type: "task",
    parent_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    parent_item_id: null,
    depth: 0,
    title: "أرشفة الملفات",
    description: null,
    notes: null,
    status: "done",
    priority: "med",
    progress: 100,
    done: true,
    done_at: "2026-10-10T00:00:00Z",
    start_at: null,
    end_at: null,
    reminder_at: null,
    position: 0,
    converted_task_id: null,
    meta: {},
    created_at: "2026-10-10T00:00:00Z",
    updated_at: "2026-10-10T00:00:00Z",
  },
  {
    id: "sub-b",
    user_id: user.id,
    parent_type: "task",
    parent_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    parent_item_id: null,
    depth: 0,
    title: "إرسال الإيميلات",
    description: null,
    notes: null,
    status: "todo",
    priority: "med",
    progress: 0,
    done: false,
    done_at: null,
    start_at: null,
    end_at: null,
    reminder_at: null,
    position: 1,
    converted_task_id: null,
    meta: {},
    created_at: "2026-10-10T00:00:00Z",
    updated_at: "2026-10-10T00:00:00Z",
  },
];
const notes = [
  {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    user_id: user.id,
    title: "أفكار الأسبوع",
    content: "<p>مساحة هادئة لأفكاري الجديدة</p>",
    pinned: true,
    favorite: false,
    category_id: null,
    created_at: "2026-10-10T00:00:00Z",
    updated_at: "2026-10-10T00:00:00Z",
  },
];
let profile = { id: user.id, display_name: "أحمد", theme: "light" };
let patchSeen = false;
const { pbkdf2Sync, randomBytes, createCipheriv } = require("node:crypto");
const salt = randomBytes(16),
  key = pbkdf2Sync("123456", salt, 150000, 32, "sha256");
function encrypt(plain) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return { iv: iv.toString("base64"), ct: ct.toString("base64") };
}
const verifier = encrypt("MEMOFLOW_VAULT_OK_v1"),
  secret = encrypt("Fixture-Password-Only");
const vaultSettings = {
  user_id: user.id,
  kdf_salt: salt.toString("base64"),
  verifier_iv: verifier.iv,
  verifier_ct: verifier.ct,
};
const vaultEntries = [
  {
    id: "entry-a",
    user_id: user.id,
    label: "حساب تجريبي",
    username: "fixture@example.test",
    url: "https://example.test",
    notes: "",
    category_id: null,
    password_iv: secret.iv,
    password_ct: secret.ct,
  },
];
let allowNoteCopy = false;
let linkedReady=false, linkedCopy=null, linkedBytes=null, linkedUploads=0, linkedCommits=0;
// Two real PDF pages with different solid rectangles. No font or external asset dependency.
function fixturePdf(){
  const stream=(data)=>"<< /Length "+Buffer.byteLength(data)+" >>\nstream\n"+data+"\nendstream";
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> /Contents 5 0 R >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> /Contents 6 0 R >>",
    stream("1 0 0 rg 10 10 80 80 re f"),stream("0 0 1 rg 10 10 80 80 re f")];
  let data="%PDF-1.4\n",offsets=[0];
  objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(data));data+=(i+1)+" 0 obj\n"+o+"\nendobj\n";});
  const offset=Buffer.byteLength(data);
  data+="xref\n0 7\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n"+offset+"\n%%EOF\n";
  return Buffer.from(data);
}
function fixtureWav(){
  const b=Buffer.alloc(44+16000);b.write("RIFF",0);b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(16000,40);return b;
}
const sourceFiles=[{name:"protected-fixture.pdf",mime:"application/pdf",bytes:fixturePdf()},{name:"protected-fixture.wav",mime:"audio/wav",bytes:fixtureWav()},{name:"protected-fixture.txt",mime:"text/plain",bytes:Buffer.from("نص مرفق محمي")}].map((f,i)=>({...f,id:"55555555-5555-4555-8555-55555555555"+i,path:user.id+"/"+notes[0].id+"/"+f.name}));
const attachmentRows=sourceFiles.map(f=>({id:f.id,user_id:user.id,note_id:notes[0].id,name:f.name,mime_type:f.mime,size_bytes:f.bytes.length,storage_path:f.path,created_at:notes[0].created_at}));
let failVaultPinWrite = false;
const vaultPinWrites = [];
let offlineSyncWrites=0,offlineSyncLoseAck=false,offlineSyncReady=false;

(async () => {
  const serverToken = require("node:crypto").randomUUID();
  const server = spawn(
    process.execPath,
    process.env.MEMOFLOW_BROWSER_NATIVE_BUNDLE === "1" ? [resolve(root, "tests/serve-native-bundle.cjs")] : [
      resolve(root, "node_modules/vite/bin/vite.js"),
      "dev",
      "--host",
      "127.0.0.1",
      "--port",
      "4173",
      "--strictPort",
    ],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, MEMOFLOW_BROWSER_SERVER_TOKEN: serverToken } },
  );
  let logs = "";
  server.stdout.on("data", (chunk) => (logs += chunk));
  server.stderr.on("data", (chunk) => (logs += chunk));
  let browser, page;
  try {
    const deadline = Date.now() + 30000;
    while (true) {
      if (server.exitCode !== null) throw Error("Acceptance server exited: " + logs);
      try {
        const response = await fetch(baseUrl);
        if (response.ok && (!nativeBundle || response.headers.get("X-MemoFlow-Test-Server") === serverToken)) break;
      } catch {}
      if (Date.now() > deadline) throw Error("Dev server did not start");
      await new Promise((r) => setTimeout(r, 250));
    }
    if (nativeBundle) console.log("Verified generated native SPA server identity on port 4174.");
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
      args: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
        ? [
            "--no-sandbox",
            "--disable-gpu",
            "--disable-dev-shm-usage",
            "--no-zygote",
            "--single-process",
          ]
        : [],
    });
    const context = await browser.newContext({
      acceptDownloads: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      timezoneId: "Asia/Riyadh",
    });
    await context.addInitScript(
      ({ key, session }) => localStorage.setItem(key, JSON.stringify(session)),
      { key: "sb-" + new URL(url).hostname.split(".")[0] + "-auth-token", session },
    );
    await context.route("**/*", async (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (u.origin === baseUrl) return route.continue();
      if (u.origin !== origin) return route.abort();
      if (u.pathname.startsWith("/auth/v1/"))
        return route.fulfill({ json: u.pathname.endsWith("/user") ? user : session });
      if (u.pathname.endsWith("/rpc/memoflow_linked_copy_ready"))
        return route.fulfill(linkedReady?{json:true}:{status:404,json:{code:"PGRST202",message:"Could not find the function"}});
      if(u.pathname.endsWith("/rpc/memoflow_read_linked_note_copy")){
        const args=req.postDataJSON();assert.equal(args.expected_account,user.id);
        return route.fulfill({json:linkedCopy?.reference.transferId===args.transfer?linkedCopy:null});
      }
      if(u.pathname.endsWith("/rpc/memoflow_commit_linked_note_copy")){
        const args=req.postDataJSON();assert.equal(args.expected_account,user.id);assert.equal(args.entry_payload.id,args.link.transferId);
        assert.equal(args.entry_payload.user_id,user.id);assert.ok(linkedBytes);
        assert.equal(args.link.size,linkedBytes.length);
        assert.equal(args.link.sha256,require("node:crypto").createHash("sha256").update(linkedBytes).digest("hex"));
        assert(!args.entry_payload.notes.includes("أفكار الأسبوع"));
        assert(!args.entry_payload.notes.includes("protected-fixture"));
        assert.equal(linkedCopy,null);linkedCommits++;
        linkedCopy={row:args.entry_payload,reference:args.link};
        vaultEntries.push({...args.entry_payload,category_id:null,created_at:args.link.createdAt,updated_at:args.link.createdAt});
        return route.fulfill({json:linkedCopy});
      }
      if(u.pathname.includes("/vault-attachment-packages/")){
        const path=decodeURIComponent(u.pathname);assert.ok(path.includes("/"+user.id+"/"));
        if(req.method()==="POST"){
          assert.equal(linkedBytes,null);assert.notEqual(req.headers()["x-upsert"],"true");
          const raw=req.postDataBuffer(),contentType=req.headers()["content-type"]||"";
          if(contentType.startsWith("multipart/form-data")){
            const form=await new Response(raw,{headers:{"content-type":contentType}}).formData();
            const file=[...form.values()].find(v=>typeof v!=="string");assert.ok(file);
            linkedBytes=Buffer.from(await file.arrayBuffer());
          }else linkedBytes=Buffer.from(raw);
          linkedUploads++;assert.equal(linkedBytes.subarray(0,4).toString(),"MFA1");
          return route.fulfill({json:{Key:path}});
        }
        if(!linkedBytes)return route.fulfill({status:404,json:{statusCode:"404",message:"Object not found",error:"Not Found"}});
        return route.fulfill({body:linkedBytes,contentType:"application/octet-stream"});
      }
      if(u.pathname.includes("/note-attachments/")){
        const file=sourceFiles.find(f=>decodeURIComponent(u.pathname).endsWith("/"+f.path));
        if(file)return route.fulfill({body:file.bytes,contentType:file.mime});
      }
      if (u.pathname.startsWith("/rest/v1/")) {
        const table = u.pathname.split("/").pop();
        let result = [];
        if (table === "profiles") {
          if (req.method() === "PATCH") profile = { ...profile, ...req.postDataJSON() };
          result = profile;
        }
        if(table==="memoflow_offline_note_sync_ready_v1"){
          assert.ok(u.pathname.includes("/rpc/"));
          if(!offlineSyncReady)return route.fulfill({status:404,json:{code:"PGRST202",message:"fixture migration unavailable"}});
          return route.fulfill({json:true});
        }
        if(table==="memoflow_offline_note_cas_v1"){
          assert.equal(req.method(),"POST");assert.ok(u.pathname.includes("/rpc/"));
          const args=req.postDataJSON();assert.equal(args.expected_account,user.id);offlineSyncWrites++;
          const row=notes.find(n=>n.id===args.expected_note&&n.user_id===args.expected_account);
          if(!row||row.updated_at!==args.expected_updated_at||row.title!==args.expected_title||row.content!==args.expected_content)return route.fulfill({json:false});
          Object.assign(row,{title:args.next_title,content:args.next_content,updated_at:new Date(Date.parse(row.updated_at)+1000).toISOString()});
          if(offlineSyncLoseAck)return route.fulfill({status:503,json:{message:"fixture lost acknowledgement"}});
          return route.fulfill({json:true});
        }
        if (table === "notes") {
          if (req.method() === "PATCH") {
            const patch = req.postDataJSON();
            if (u.searchParams.get("updated_at") !== "eq." + notes[0].updated_at)
              return route.fulfill({ json: null });
            Object.assign(notes[0], patch, {
              updated_at: new Date(Date.parse(notes[0].updated_at) + 1000).toISOString(),
            });
            result = { title: notes[0].title, content: notes[0].content, updated_at: notes[0].updated_at };
          } else if(u.searchParams.get("select")==="id,user_id,title,content,updated_at"&&u.searchParams.has("id")){
            assert.equal(req.method(),"GET");
            assert.equal(u.searchParams.get("user_id"),"eq."+user.id);
            result=notes.filter(n=>"eq."+n.id===u.searchParams.get("id")&&"eq."+n.user_id===u.searchParams.get("user_id")).map(({id,user_id,title,content,updated_at})=>({id,user_id,title,content,updated_at}));
          } else result = u.searchParams.has("id") ? notes[0] : notes;
        }
        if (table === "attachments" && linkedReady) result=attachmentRows;
        if (table === "categories") result = categories;
        if (table === "tasks") {
          if (req.method() === "PATCH") {
            const p = req.postDataJSON();
            const id = u.searchParams.get("id")?.replace("eq.", "");
            const index = tasks.findIndex((task) => task.id === id);
            assert.notEqual(index, -1);
            tasks[index] = { ...tasks[index], ...p };
            if (id === "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa") {
              assert.equal(p.done, true);
              assert.equal(p.status, "done");
              patchSeen = true;
            }
          }
          result = u.searchParams.has("id")
            ? tasks.find((t) => u.searchParams.get("id") === "eq." + t.id)
            : tasks;
        }
        if (table === "sub_items") {
          if (req.method() === "PATCH") {
            const id = u.searchParams.get("id")?.replace("eq.", "");
            const index = taskItems.findIndex((item) => item.id === id);
            assert.notEqual(index, -1);
            taskItems[index] = { ...taskItems[index], ...req.postDataJSON() };
          }
          const parent = u.searchParams.get("parent_id")?.replace("eq.", "");
          result = parent ? taskItems.filter((item) => item.parent_id === parent) : taskItems;
        }
        if (table === "vault_settings") {
          if (req.method() === "PATCH") {
            const patch = req.postDataJSON();
            assert.deepEqual(Object.keys(patch).sort(), ["kdf_salt", "verifier_ct", "verifier_iv"]);
            assert.equal(u.searchParams.get("user_id"), "eq." + user.id);
            assert.equal(u.searchParams.get("kdf_salt"), "eq." + vaultSettings.kdf_salt);
            assert.equal(u.searchParams.get("verifier_iv"), "eq." + vaultSettings.verifier_iv);
            assert.equal(u.searchParams.get("verifier_ct"), "eq." + vaultSettings.verifier_ct);
            if (failVaultPinWrite) {
              failVaultPinWrite = false;
              return route.fulfill({ status: 500, json: { message: "Fixture PIN write failure" } });
            }
            Object.assign(vaultSettings, patch);
            vaultPinWrites.push(patch);
            result = { user_id: user.id };
          } else result = vaultSettings;
        }
        if (table === "vault_entries") {
          if (req.method() === "POST") {
            if (!allowNoteCopy)
              return route.fulfill({ status: 500, json: { message: "Fixture write failure" } });
            allowNoteCopy = false;
            const row = req.postDataJSON();
            assert.equal(row.user_id, user.id);
            assert.ok(!row.notes.includes("data-mf-notebook-v1"));
            assert.ok(!row.notes.includes("أفكار الأسبوع"));
            vaultEntries.push({
              ...row, id: row.id || "77777777-7777-4777-8777-777777777777",
              created_at: "2026-11-15T04:00:00.000Z",
              updated_at: "2026-11-15T04:00:00.000Z",
            });
            return route.fulfill({ status: 201, json: [] });
          }
          result = vaultEntries;
        }
        return route.fulfill({ json: result });
      }
      return route.abort();
    });
    page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${baseUrl}/notes`);
    await page.getByText("أفكار الأسبوع", { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      await page.getByRole("navigation", { name: "التنقل الرئيسي" }).getByRole("link").count(),
      5,
    );
    await page.evaluate(() =>
      document.fonts.load('400 16px "IBM Plex Sans Arabic"', "مذكرات MemoFlow"),
    );
    assert.ok(
      await page.evaluate(() =>
        document.fonts.check('400 16px "IBM Plex Sans Arabic"', "مذكرات MemoFlow"),
      ),
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.documentElement).fontSize),
      "16px",
    );
    await page.screenshot({ path: artifacts + "/notes-mobile.png", fullPage: true });
    await page
      .getByRole("navigation", { name: "التنقل الرئيسي" })
      .getByRole("link", { name: "المهام" })
      .click();
    await page.getByText("مراجعة الحسابات", { exact: true }).waitFor();
    await page.getByRole("heading", { name: "العمل", exact: true }).waitFor();
    await page.getByText("1 من 2", { exact: true }).waitFor();
    const preview = page.getByRole("list", { name: "بنود شراء المستلزمات", exact: true });
    assert.deepEqual(await preview.getByRole("listitem").allTextContents(), [
      "إرسال الإيميلات",
      "أرشفة الملفات",
    ]);
    assert.ok(
      await preview.evaluate(
        (node) =>
          parseFloat(getComputedStyle(node).fontSize) <
          parseFloat(getComputedStyle(node.previousElementSibling).fontSize),
      ),
    );
    // A previously verified tab can navigate among cached lists while offline.
    await page
      .getByRole("navigation", { name: "التنقل الرئيسي" })
      .getByRole("link", { name: "المذكرات" })
      .click();
    await page.getByText("أفكار الأسبوع", { exact: true }).waitFor();
    await context.setOffline(true);
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    await page
      .getByRole("navigation", { name: "التنقل الرئيسي" })
      .getByRole("link", { name: "المهام" })
      .click();
    await page.getByText("مراجعة الحسابات", { exact: true }).waitFor();
    await page.getByText("وضع دون اتصال:", { exact: false }).waitFor();
    await context.setOffline(false);
    await page.getByText("وضع دون اتصال:", { exact: false }).waitFor({ state: "hidden" });
    assert.equal(await page.getByRole("button", { name: "المكتملة", exact: true }).count(), 0);
    const filterButton = page.getByRole("button", { name: "خيارات البحث والتصفية", exact: true });
    await filterButton.click();
    await page.getByRole("combobox", { name: "أولوية المهام" }).selectOption("high");
    assert.equal(await page.getByText("شراء المستلزمات", { exact: true }).count(), 0);
    await page.getByRole("dialog", { name: "تصفية المهام", exact: true }).evaluate(async (node) => {
      await Promise.all(
        node.getAnimations().map((animation) => animation.finished.catch(() => {})),
      );
    });
    await page.screenshot({ path: artifacts + "/task-search-filters-mobile.png", fullPage: true });
    await page.getByRole("button", { name: "إعادة ضبط", exact: true }).click();
    await page.keyboard.press("Escape");
    await page
      .getByRole("dialog", { name: "تصفية المهام", exact: true })
      .waitFor({ state: "hidden" });
    await page.getByText("شراء المستلزمات", { exact: true }).waitFor();
    for (const width of [320, 360, 390, 430, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const bar = page.getByLabel("التصنيفات والإضافة", { exact: true });
      const add = page.getByRole("link", { name: "مهمة جديدة", exact: true });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const [barRect, addRect] = await Promise.all([bar.boundingBox(), add.boundingBox()]);
      assert.ok(addRect.x >= 0 && addRect.x + addRect.width <= width);
      assert.ok(Math.abs(barRect.y + barRect.height / 2 - addRect.y - addRect.height / 2) <= 1);
      if (width === 1280)
        await page.screenshot({ path: artifacts + "/tasks-desktop.png", fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page
        .getByRole("checkbox", {
          name: "تكتمل شراء المستلزمات تلقائيًا بعد إنجاز جميع البنود",
        })
        .isDisabled(),
      true,
    );
    assert.equal(await page.getByText("التقسيم الهرمي", { exact: true }).count(), 0);
    await page.getByRole("searchbox", { name: "بحث في المهام" }).fill("الحسابات");
    assert.equal(await page.getByText("شراء المستلزمات", { exact: true }).count(), 0);
    await page.getByRole("searchbox", { name: "بحث في المهام" }).fill("");
    await page.getByRole("checkbox", { name: "إنجاز مراجعة الحسابات" }).click();
    await filterButton.click();
    await page.getByRole("button", { name: "المكتملة", exact: true }).click();
    await page.keyboard.press("Escape");
    await page
      .getByRole("dialog", { name: "تصفية المهام", exact: true })
      .waitFor({ state: "hidden" });
    await page.getByRole("checkbox", { name: "إلغاء إنجاز مراجعة الحسابات" }).waitFor();
    assert.ok(patchSeen);
    await filterButton.click();
    await page.getByRole("button", { name: "غير المكتملة", exact: true }).click();
    await page.keyboard.press("Escape");
    await page
      .getByRole("dialog", { name: "تصفية المهام", exact: true })
      .waitFor({ state: "hidden" });
    await page.screenshot({ path: artifacts + "/tasks-mobile.png", fullPage: true });
    await page.getByRole("link", { name: /شراء المستلزمات/ }).click();
    await page.getByRole("textbox", { name: "عنوان المهمة" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "تكرار", exact: true }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByText("المواعيد وتفاصيل إضافية", { exact: true }).click();
    assert.ok(await page.getByLabel("موعد التذكير", { exact: true }).isVisible());
    await page.getByLabel("موعد التذكير", { exact: true }).fill("2026-10-24T18:30");
    await page.getByText("24 أكتوبر 2026", { exact: false }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByText("بنود المهمة", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("إنجاز المهمة").isDisabled(), true);
    const checklist = page.getByRole("list", { name: "قائمة بنود المهمة" });
    assert.deepEqual(
      await checklist
        .getByRole("checkbox")
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label"))),
      ["إنجاز إرسال الإيميلات", "إنجاز أرشفة الملفات"],
    );
    await page.getByRole("combobox", { name: "أولوية إرسال الإيميلات" }).selectOption("high");
    await page.getByRole("checkbox", { name: "إنجاز إرسال الإيميلات", exact: true }).click();
    await page
      .getByText("تم الحفظ", { exact: false })
      .count()
      .catch(() => 0);
    await page.waitForTimeout(300);
    assert.equal(tasks[1].done, true);
    assert.equal(tasks[1].progress, 100);
    await page.screenshot({ path: artifacts + "/task-detail-mobile.png", fullPage: true });
    await page.getByRole("link", { name: "العودة للمهام", exact: true }).click();
    await page.getByRole("link", { name: "مهمة جديدة", exact: true }).click();
    await page.getByRole("heading", { name: "مهمة جديدة" }).waitFor();
    assert.ok(await page.getByRole("button", { name: "إنشاء وفتح المهمة" }).isDisabled());
    await page.getByPlaceholder("اسم المهمة").fill("مهمة تجريبية");
    await page.getByLabel("تصنيف المهمة").selectOption("category-work");
    await page
      .getByLabel("بنود المهمة الفرعية")
      .fill("أرشفة الملفات\nإعداد المحاضر\nإرسال الإيميلات");
    assert.equal(await page.getByLabel("تصنيف المهمة").inputValue(), "category-work");
    assert.ok(await page.getByRole("button", { name: "إنشاء وفتح المهمة" }).isEnabled());
    await page.screenshot({ path: artifacts + "/task-create-mobile.png", fullPage: true });
    await page
      .getByRole("link", { name: "الإعدادات", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await page.getByRole("switch", { name: "الوضع الداكن" }).click();
    await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
    await page.screenshot({ path: artifacts + "/settings-dark.png", fullPage: true });
    assert.equal(await page.getByRole("button", { name: "تصدير البيانات" }).count(), 0);
    assert.equal(await page.getByText("الأقسام السابقة", { exact: true }).count(), 0);
    // Encrypted offline archive: actual IndexedDB ciphertext, wrong password,
    // reload persistence, account-bound content, and read-only access offline.
    const archivePassword = "safe encrypted offline phrase 2026!";
    const archivedStroke="88888888-8888-4888-8888-888888888888";
    const archivedBook={version:1,pages:[
      {id:"66666666-6666-4666-8666-666666666666",html:'<p>صفحة أولى</p><img src="https://offline-image.invalid/test.png">',paper:"ledger",size:"a4",orientation:"portrait",tint:"ivory",strokes:[{id:archivedStroke,tool:"pen",color:"#123456",width:4,points:[[100,100],[250,200]]}],stickers:[]},
      {id:"77777777-7777-4777-8777-777777777777",html:'<p><a href="https://offline-image.invalid/link">صفحة ثانية</a></p>',paper:"grid",size:"a4",orientation:"landscape",tint:"white",strokes:[],stickers:[]}
    ]};
    const archivedNote={...notes[0],id:"99999999-9999-4999-8999-999999999999",title:"دفتر مرئي للأرشيف",
      content:'<div data-mf-notebook-v1="1" data-json="'+Buffer.from(JSON.stringify(archivedBook),"utf8").toString("base64")+'"><p>صفحة أولى<br><br>صفحة ثانية</p></div>'};
    notes.push(archivedNote);
    await page.getByRole("heading", { name: "أرشيف محلي اختياري" }).waitFor();
    await page.getByLabel("كلمة مرور النسخة (12 حرفًا على الأقل)").fill(archivePassword);
    await page.getByLabel("تأكيد كلمة المرور").fill(archivePassword);
    await page.getByRole("button", { name: "حفظ نسخة مشفّرة للقراءة دون إنترنت" }).click();
    await page.getByText("حُفظت نسخة مشفّرة تضم", { exact: false }).waitFor({ timeout: 25000 });
    const locallyStored = await page.evaluate(() => new Promise((resolve, reject) => {
      const request = indexedDB.open("memoflow-encrypted-offline-archive");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("snapshots", "readonly");
        const get = transaction.objectStore("snapshots").get("11111111-1111-4111-8111-111111111111");
        get.onsuccess = () => resolve(get.result?.encrypted ?? "");
        get.onerror = () => reject(get.error);
        transaction.oncomplete = () => db.close();
      };
    }));
    assert.ok(locallyStored.includes("memoflow-offline-snapshot"));
    assert.ok(!locallyStored.includes("أفكار الأسبوع"));
    assert.ok(!locallyStored.includes("مراجعة الحسابات"));
    await page.getByRole("link", { name: "فتح الأرشيف المشفّر" }).click();
    await page.getByRole("heading", { name: "الأرشيف المحلي المشفّر" }).waitFor();
    await page.reload();
    const passwordField = page.getByLabel("كلمة مرور النسخة المحلية");
    await passwordField.fill("wrong offline password 2026");
    await page.getByRole("button", { name: "فتح النسخة المشفّرة" }).click();
    await page.getByText("كلمة مرور النسخة غير صحيحة أو محتواها تالف.").waitFor({ timeout: 20000 });
    await context.setOffline(true);
    await passwordField.fill(archivePassword);
    await page.getByRole("button", { name: "فتح النسخة المشفّرة" }).click();
    await page.getByRole("button", { name: /أفكار الأسبوع/ }).click();
    await page.locator("article").getByText("مساحة هادئة لأفكاري الجديدة", { exact: true }).waitFor({ timeout: 20000 });
    await page.getByRole("button",{name:/دفتر مرئي للأرشيف/}).click();
    const visual=page.getByRole("region",{name:"قراءة الدفتر دون اتصال"});
    await visual.locator('[data-stroke-id="'+archivedStroke+'"]').waitFor();
    assert.equal(await visual.locator("[data-notebook-paper]").getAttribute("data-notebook-paper"),"ledger");
    assert.equal(await visual.locator('img[src*="offline-image.invalid"]').count(),0);
    await visual.getByRole("button",{name:"التالية",exact:true}).click();
    await visual.getByText("صفحة ثانية",{exact:true}).waitFor();
    assert.equal(await visual.locator("[data-notebook-paper]").getAttribute("data-notebook-paper"),"grid");
    assert.equal(await visual.locator("a[href]").count(),0);
    assert.equal(await visual.locator('[data-stroke-id="'+archivedStroke+'"]').count(),0);
    await visual.getByRole("button",{name:"السابقة",exact:true}).click();
    await visual.locator('[data-stroke-id="'+archivedStroke+'"]').waitFor();
    await page.getByRole("button",{name:"تحرير محلي محدود",exact:true}).click();
    const localEditor=page.getByRole("region",{name:"التحرير المحلي المشفر"});
    const beforeEditorViewport=page.viewportSize();
    const editorLayout=localEditor.locator("[data-offline-editor-layout]");
    const columnCount=()=>editorLayout.evaluate(el=>getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length);
    await page.setViewportSize({width:390,height:844});
    assert.equal(await columnCount(),1);
    assert.ok(await localEditor.evaluate(el=>el.scrollWidth<=el.clientWidth+2),"mobile editor has no horizontal overflow");
    await page.setViewportSize({width:1280,height:800});
    assert.equal(await columnCount(),2,"wide landscape editor uses two columns");
    await localEditor.getByLabel("عنوان التعديل المحلي").fill("عنوان محلي جديد");
    const focus=localEditor.getByRole("button",{name:"تركيز على التحرير",exact:true});
    await focus.click();
    assert.equal(await columnCount(),1);
    assert.equal(await localEditor.locator("#offline-revision-management").isVisible(),false);
    assert.equal(await localEditor.getByLabel("عنوان التعديل المحلي").inputValue(),"عنوان محلي جديد");
    await localEditor.getByRole("button",{name:"عرض إدارة النسخ",exact:true}).click();
    assert.equal(await columnCount(),2);
    assert.equal(await localEditor.locator("#offline-revision-management").isVisible(),true);
    assert.equal(await localEditor.getByLabel("عنوان التعديل المحلي").inputValue(),"عنوان محلي جديد");
    if(beforeEditorViewport)await page.setViewportSize(beforeEditorViewport);
    await localEditor.getByLabel("نص صفحة إضافية").fill("إضافة محلية <اختبار>");
    await localEditor.getByRole("button",{name:"إضافة صفحة رسم محلية",exact:true}).click();
    const pad=localEditor.getByRole("img",{name:"مساحة الرسم المحلي"});
    const penMode=localEditor.getByRole("checkbox",{name:"استخدام القلم الإلكتروني فقط",exact:true});
    const penWidth=localEditor.getByLabel("سمك القلم المحلي");
    const penColor=localEditor.getByLabel("لون القلم المحلي");
    await penWidth.press("End");
    await penColor.fill("#123456");
    await localEditor.getByRole("button",{name:"تمييز محلي",exact:true}).click();
    assert.equal(await penWidth.inputValue(),"16");
    assert.equal(await penColor.inputValue(),"#f2c94c");
    await penWidth.press("End");
    await penColor.fill("#abcdef");
    await localEditor.getByRole("button",{name:"قلم محلي",exact:true}).click();
    assert.equal(await penWidth.inputValue(),"10");
    assert.equal(await penColor.inputValue(),"#123456");
    await localEditor.getByRole("button",{name:"تمييز محلي",exact:true}).click();
    assert.equal(await penWidth.inputValue(),"40");
    assert.equal(await penColor.inputValue(),"#abcdef");
    await localEditor.getByRole("button",{name:"قلم محلي",exact:true}).click();
    await penWidth.press("Home");
    for(let i=0;i<3;i++)await penWidth.press("ArrowUp");
    await penColor.fill("#293648");
    assert.equal(await penWidth.inputValue(),"4");
    const stabilization=localEditor.getByLabel("تثبيت القلم المحلي");
    const response=localEditor.getByLabel("استجابة ضغط القلم المحلي");
    assert.equal(await stabilization.inputValue(),"0");
    assert.equal(await response.inputValue(),"1");
    await stabilization.press("End");
    await response.press("End");
    await localEditor.getByRole("button",{name:"تمييز محلي",exact:true}).click();
    assert.equal(await stabilization.count(),0);
    await localEditor.getByRole("button",{name:"قلم محلي",exact:true}).click();
    assert.equal(await stabilization.inputValue(),"1");
    assert.equal(await response.inputValue(),"1.5");
    await localEditor.getByRole("button",{name:"حفظ إعدادات الأدوات محليًا",exact:true}).click();
    await localEditor.getByText("حُفظت إعدادات الأدوات على هذا الجهاز.",{exact:true}).waitFor();
    const storedPen=await page.evaluate(()=>JSON.parse(localStorage.getItem("memoflow.offline-pen-preferences.v1")));
    assert.equal(storedPen.strength,1);
    assert.equal(storedPen.pressureResponse,1.5);
    assert.equal(storedPen.highlighter.width,40);
    assert.equal(Object.hasOwn(storedPen,"penOnly"),false);
    await localEditor.getByRole("button",{name:"إنهاء الرسم الإضافي",exact:true}).click();
    await localEditor.getByRole("button",{name:"إضافة صفحة رسم محلية",exact:true}).click();
    assert.equal(await stabilization.inputValue(),"1");
    assert.equal(await response.inputValue(),"1.5");
    assert.equal(await penMode.isChecked(),false);
    await localEditor.getByRole("button",{name:"استعادة إعدادات الأدوات الافتراضية",exact:true}).click();
    assert.equal(await stabilization.inputValue(),"0");
    assert.equal(await response.inputValue(),"1");
    assert.equal(await page.evaluate(()=>localStorage.getItem("memoflow.offline-pen-preferences.v1")),null);
    await stabilization.press("End");
    await response.press("End");
    const favorites=localEditor.getByRole("region",{name:"حقيبة الأقلام المفضلة"});
    await favorites.getByLabel("خانة القلم المفضل").selectOption({value:"1"});
    assert.equal(await favorites.getByLabel("خانة القلم المفضل").inputValue(),"1");
    await penColor.fill("#123456");
    await penWidth.press("End");
    await favorites.getByRole("button",{name:"حفظ الأداة في الخانة"}).click();
    await favorites.getByText("حُفظ القلم المفضل في الخانة 2.",{exact:true}).waitFor();
    await favorites.getByRole("button",{name:"استخدام القلم المفضل 4",exact:true}).click();
    assert.equal(await penWidth.inputValue(),"16");
    await favorites.getByRole("button",{name:"استخدام القلم المفضل 2",exact:true}).click();
    assert.equal(await penColor.inputValue(),"#123456");
    assert.equal(await penWidth.inputValue(),"10");
    assert.equal(await stabilization.inputValue(),"1");
    await localEditor.getByRole("button",{name:"إنهاء الرسم الإضافي",exact:true}).click();
    await localEditor.getByRole("button",{name:"إضافة صفحة رسم محلية",exact:true}).click();
    await favorites.getByRole("button",{name:"استخدام القلم المفضل 2",exact:true}).click();
    assert.equal(await penColor.inputValue(),"#123456");
    await favorites.getByLabel("خانة القلم المفضل").selectOption({value:"1"});
    assert.equal(await favorites.getByLabel("خانة القلم المفضل").inputValue(),"1");
    await favorites.getByRole("button",{name:"إفراغ الخانة"}).click();
    assert.equal(await favorites.getByRole("button",{name:"استخدام القلم المفضل 2",exact:true}).isDisabled(),true);
    await favorites.getByRole("button",{name:"استخدام القلم المفضل 1",exact:true}).click();
    await stabilization.press("End");await response.press("End");
    await localEditor.getByRole("button",{name:"اختبار ومعاينة ضغط القلم",exact:true}).click();
    const calibration=localEditor.getByRole("region",{name:"معاينة استجابة القلم"});
    const calibrationSurface=calibration.getByRole("region",{name:"سطح اختبار ضغط القلم"});
    await calibration.getByLabel("استجابة ضغط الاختبار").press("Home");
    assert.equal(await response.inputValue(),"1.5","preview alone must not change pen response");
    await calibration.getByRole("button",{name:"اعتماد استجابة الاختبار للقلم",exact:true}).click();
    assert.equal(await response.inputValue(),"0.5");
    await response.press("End");
    await calibrationSurface.click();
    assert.equal(await calibration.getByTestId("pen-pressure-count").count(),0);
    await calibrationSurface.evaluate(el=>el.scrollIntoView({block:"center"}));
    const cb=await calibrationSurface.boundingBox(),cx=cb.x+cb.width*.5,cy=cb.y+cb.height*.5;
    const pressureCDP=await context.newCDPSession(page);
    try{
     await pressureCDP.send("Input.dispatchMouseEvent",{type:"mousePressed",x:cx,y:cy,button:"left",buttons:1,clickCount:1,pointerType:"pen",force:.2});
     await pressureCDP.send("Input.dispatchMouseEvent",{type:"mouseMoved",x:cx+10,y:cy,button:"left",buttons:1,pointerType:"pen",force:.8});
     await pressureCDP.send("Input.dispatchMouseEvent",{type:"mouseReleased",x:cx+10,y:cy,button:"left",buttons:0,clickCount:1,pointerType:"pen",force:0});
     await calibration.getByTestId("pen-pressure-count").waitFor();
     assert.ok(Number(await calibration.getByTestId("pen-pressure-count").textContent())>=1);
     assert.equal(await pad.locator("[data-stroke-id]").count(),0,"test surface must not add ink to notebook");
    }finally{await pressureCDP.detach();}
    await calibration.getByRole("button",{name:"مسح عينات الاختبار",exact:true}).click();
    assert.equal(await calibration.getByTestId("pen-pressure-count").count(),0);
    await localEditor.getByRole("button",{name:"إغلاق اختبار ضغط القلم",exact:true}).click();
    const brushType=localEditor.getByLabel("نوع القلم المحلي");
    const opacity=localEditor.getByLabel("عتامة الحبر المحلي");
    assert.equal(await opacity.inputValue(),"100");
    await brushType.selectOption("pencil");
    await opacity.press("Home");
    await localEditor.getByRole("button",{name:"تمييز محلي",exact:true}).click();
    assert.equal(await opacity.inputValue(),"34");
    assert.equal(await brushType.count(),0);
    await localEditor.getByRole("button",{name:"قلم محلي",exact:true}).click();
    assert.equal(await brushType.inputValue(),"pencil");
    assert.equal(await opacity.inputValue(),"10");
    await pad.evaluate(el=>el.scrollIntoView({block:"center"}));
    const graphiteBox=await pad.boundingBox();
    await page.mouse.move(graphiteBox.x+graphiteBox.width*.25,graphiteBox.y+graphiteBox.height*.3);
    await page.mouse.down();await page.mouse.move(graphiteBox.x+graphiteBox.width*.35,graphiteBox.y+graphiteBox.height*.35,{steps:4});await page.mouse.up();
    const graphite=pad.locator('[data-ink-brush="pencil"]');
    await graphite.waitFor();
    assert.equal(await graphite.getAttribute("opacity"),"0.1");
    assert.equal(await pad.locator("[data-pencil-grain]").count(),1);
    const graphitePath=await graphite.getAttribute("d");
    await brushType.selectOption("solid");
    await opacity.press("End");
    assert.equal(await graphite.getAttribute("d"),graphitePath);
    assert.equal(await graphite.getAttribute("opacity"),"0.1","changing brush settings must not modify existing ink");
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.equal(await graphite.count(),0);
    await penMode.check();
    await pad.evaluate(el=>el.scrollIntoView({block:"center"}));
    const penBox=await pad.boundingBox();
    await page.mouse.move(penBox.x+penBox.width*.2,penBox.y+penBox.height*.3);
    await page.mouse.down();await page.mouse.move(penBox.x+penBox.width*.4,penBox.y+penBox.height*.4,{steps:4});await page.mouse.up();
    assert.equal(await pad.locator("[data-stroke-id]").count(),0,"stylus-only mode rejects mouse input");
    const cdp=await context.newCDPSession(page);
    try{
      const px=penBox.x+penBox.width*.25,py=penBox.y+penBox.height*.3;
      await cdp.send("Input.dispatchMouseEvent",{type:"mousePressed",x:px,y:py,button:"left",buttons:1,clickCount:1,pointerType:"pen",force:.4});
      await cdp.send("Input.dispatchMouseEvent",{type:"mouseMoved",x:px+penBox.width*.04,y:py+penBox.height*.025,button:"left",buttons:1,pointerType:"pen",force:.6});
      await cdp.send("Input.dispatchMouseEvent",{type:"mouseMoved",x:px+penBox.width*.1,y:py+penBox.height*.05,button:"left",buttons:1,pointerType:"pen",force:.8});
      const liveMark=pad.locator("[data-stroke-id]");
      await liveMark.waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const livePath=await liveMark.getAttribute("d");
      await cdp.send("Input.dispatchMouseEvent",{type:"mouseReleased",x:px+penBox.width*.1,y:py+penBox.height*.05,button:"left",buttons:0,clickCount:1,pointerType:"pen",force:0});
      await liveMark.waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await liveMark.getAttribute("d"),livePath,"stabilized preview matches committed pen geometry");
    }finally{await cdp.detach();}
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.equal(await pad.locator("[data-stroke-id]").count(),0);
    await penMode.uncheck();
    await stabilization.press("Home");
    await response.press("Home");
    for(let i=0;i<5;i++)await response.press("ArrowUp");
    assert.equal(await response.inputValue(),"1");
    await pad.evaluate(el=>el.scrollIntoView({block:"center"}));
    const box=await pad.boundingBox();
    const x=box.x+box.width*.25,y=box.y+box.height*.35;
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+box.width*.25,y+box.height*.1,{steps:6});await page.mouse.up();
    const newMark=pad.locator("[data-stroke-id]");
    await newMark.waitFor();const newInkId=await newMark.getAttribute("data-stroke-id"),newInkPath=await newMark.getAttribute("d");
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();assert.equal(await newMark.count(),0);
    await localEditor.getByRole("button",{name:"إعادة محلية",exact:true}).click();assert.equal(await newMark.getAttribute("d"),newInkPath);
    await localEditor.getByRole("button",{name:"ممحاة محلية",exact:true}).click();
    await localEditor.getByLabel("نوع الممحاة المحلية").selectOption("stroke");
    await pad.evaluate(el=>el.scrollIntoView({block:"center"}));
    const eraserBox=await pad.boundingBox();
    const eraseX=eraserBox.x+eraserBox.width*.375,eraseY=eraserBox.y+eraserBox.height*.4;
    await page.mouse.move(eraseX,eraseY-20);await page.mouse.down();
    await page.mouse.move(eraseX,eraseY+20,{steps:6});await page.mouse.up();
    assert.equal(await newMark.count(),0,"whole-stroke eraser removes the crossed local stroke");
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.equal(await newMark.getAttribute("d"),newInkPath);
    await localEditor.getByRole("button",{name:"إعادة محلية",exact:true}).click();
    assert.equal(await newMark.count(),0);
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.equal(await newMark.getAttribute("d"),newInkPath);
    await localEditor.getByLabel("نوع الممحاة المحلية").selectOption("segment");
    await pad.evaluate(el=>el.scrollIntoView({block:"center"}));
    const cutBox=await pad.boundingBox();
    await page.mouse.move(cutBox.x+cutBox.width*.375,cutBox.y+cutBox.height*.4-20);
    await page.mouse.down();await page.mouse.move(cutBox.x+cutBox.width*.375,cutBox.y+cutBox.height*.4+20,{steps:6});await page.mouse.up();
    assert.notEqual(await newMark.getAttribute("d"),newInkPath,"segment eraser changes only crossed geometry");
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.equal(await newMark.getAttribute("d"),newInkPath,"one undo restores the entire erase gesture");
    await localEditor.getByRole("button",{name:"تحديد محلي",exact:true}).click();
    await pad.evaluate(el=>el.scrollIntoView({block:"center"}));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const selectBox=await pad.boundingBox();
    await page.mouse.click(selectBox.x+selectBox.width*.375,selectBox.y+selectBox.height*.4);
    assert.equal(await localEditor.getByLabel("اختيار المسار المحلي").inputValue(),newInkId);
    await localEditor.getByRole("button",{name:"تحريك لليمين",exact:true}).click();
    const movedLocalPath=await newMark.getAttribute("d");assert.notEqual(movedLocalPath,newInkPath);
    await localEditor.getByRole("button",{name:"تكبير المسار",exact:true}).click();
    assert.notEqual(await newMark.getAttribute("d"),movedLocalPath);
    await localEditor.getByRole("button",{name:"تدوير يمينًا",exact:true}).click();
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.equal(await newMark.getAttribute("d"),movedLocalPath);
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.equal(await newMark.getAttribute("d"),newInkPath);
    await localEditor.getByLabel("اختيار المسار المحلي").selectOption("");
    await localEditor.getByRole("button",{name:"قلم محلي",exact:true}).click();
    await pad.evaluate(el=>el.scrollIntoView({block:"center"}));
    let groupBox=await pad.boundingBox();
    await page.mouse.move(groupBox.x+groupBox.width*.58,groupBox.y+groupBox.height*.53);
    await page.mouse.down();await page.mouse.move(groupBox.x+groupBox.width*.74,groupBox.y+groupBox.height*.59,{steps:5});await page.mouse.up();
    const groupMarks=pad.locator("[data-stroke-id]");
    assert.equal(await groupMarks.count(),2);
    const secondLocalId=await groupMarks.nth(1).getAttribute("data-stroke-id");
    const originalLocalPaths=await groupMarks.evaluateAll(items=>items.map(el=>el.getAttribute("d")));
    await localEditor.getByRole("button",{name:"تحديد محلي",exact:true}).click();
    await localEditor.getByLabel("تحديد متعدد",{exact:true}).check();
    await localEditor.getByRole("button",{name:"تحديد الكل محليًا",exact:true}).click();
    assert.equal(await localEditor.getByText("المحدد: 2",{exact:true}).count(),1);
    await pad.evaluate(el=>el.scrollIntoView({block:"center"}));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    groupBox=await pad.boundingBox();
    await page.mouse.move(groupBox.x+groupBox.width*.375,groupBox.y+groupBox.height*.4);
    await page.mouse.down();await page.mouse.move(groupBox.x+groupBox.width*.415,groupBox.y+groupBox.height*.44,{steps:5});await page.mouse.up();
    const groupMoved=await groupMarks.evaluateAll(items=>items.map(el=>el.getAttribute("d")));
    assert.ok(groupMoved.every((path,i)=>path!==originalLocalPaths[i]),"free drag moves all selected marks");
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.deepEqual(await groupMarks.evaluateAll(items=>items.map(el=>el.getAttribute("d"))),originalLocalPaths);
    await localEditor.getByRole("button",{name:"إعادة محلية",exact:true}).click();
    assert.deepEqual(await groupMarks.evaluateAll(items=>items.map(el=>el.getAttribute("d"))),groupMoved);
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.equal(await pad.locator('[data-stroke-id="'+secondLocalId+'"]').count(),0);
    assert.equal(await newMark.getAttribute("d"),newInkPath);
    await localEditor.getByLabel("تحديد متعدد",{exact:true}).uncheck();
    await localEditor.getByLabel("اختيار المسار المحلي").selectOption("");
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill("wrong offline password 2026");
    await localEditor.getByRole("button",{name:"حفظ تعديل مشفّر محليًا"}).click();
    await localEditor.getByRole("alert").waitFor({timeout:20000});
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:"حفظ تعديل مشفّر محليًا"}).click();
    await localEditor.getByText("حُفظ تعديل محلي مشفّر مستقل. النسخة الأصلية لم تتغير.",{exact:true}).waitFor({timeout:25000});
    assert.equal(notes.find(n=>n.id===archivedNote.id).content,archivedNote.content);
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:/فتح التعديل المحلي 1/}).click();
    await localEditor.getByRole("heading",{name:"عنوان محلي جديد"}).waitFor();
    const revisionReader=localEditor.getByRole("region",{name:"قراءة الدفتر دون اتصال"});
    await revisionReader.locator('[data-stroke-id="'+archivedStroke+'"]').waitFor();
    await revisionReader.getByRole("button",{name:"التالية",exact:true}).click();
    await revisionReader.getByRole("button",{name:"التالية",exact:true}).click();
    await revisionReader.getByText("إضافة محلية <اختبار>",{exact:true}).waitFor();
    await revisionReader.getByRole("button",{name:"التالية",exact:true}).click();
    assert.equal(await revisionReader.locator('[data-stroke-id="'+newInkId+'"]').getAttribute("d"),newInkPath);
    // Continue a decrypted revision, preserving both its archived base and its previous draft.
    await localEditor.getByRole("button",{name:"متابعة تحرير هذه النسخة",exact:true}).click();
    assert.equal(await localEditor.getByLabel("عنوان التعديل المحلي").inputValue(),"عنوان محلي جديد");
    assert.equal(await localEditor.getByLabel("نص صفحة إضافية").inputValue(),"");
    assert.equal(await localEditor.getByRole("button",{name:"حفظ تعديل مشفّر محليًا"}).isDisabled(),true);
    await localEditor.getByLabel("تحرير حبر صفحة موجودة").selectOption("66666666-6666-4666-8666-666666666666");
    const existingPad=localEditor.getByRole("img",{name:"مساحة الرسم المحلي"});
    const existingMark=existingPad.locator('[data-stroke-id="'+archivedStroke+'"]');
    await existingMark.waitFor();
    const backdrop=localEditor.locator('[aria-label="محتوى الصفحة المحفوظ للمعاينة"]');
    await backdrop.getByText("صفحة أولى",{exact:true}).waitFor();
    assert.equal(await backdrop.locator('img[src*="offline-image.invalid"]').count(),0);
    assert.equal(await backdrop.locator('[data-stroke-id]').count(),0);
    assert.equal(await backdrop.getAttribute("inert"),"");
    assert.equal(await localEditor.getByLabel("نص الصفحة الحالية",{exact:true}).count(),0);
    await localEditor.getByLabel("إضافة نص إلى الصفحة الحالية").fill("ملحق آمن <اختبار>");
    assert.equal(await localEditor.getByRole("button",{name:"إنهاء تحرير الصفحة"}).isDisabled(),true);
    await localEditor.getByRole("button",{name:"إلحاق النص بالصفحة"}).click();
    await backdrop.getByText("ملحق آمن <اختبار>",{exact:true}).waitFor();
    await localEditor.getByLabel("نوع الملصق الجديد").selectOption("calculator");
    await localEditor.getByRole("button",{name:"إضافة ملصق محلي",exact:true}).click();
    const localSticker=backdrop.locator('[aria-label="ملصق calculator"]');
    await localSticker.waitFor();
    await localEditor.getByRole("button",{name:"سحب الملصقات محليًا",exact:true}).click();
    await existingPad.evaluate(el=>el.scrollIntoView({block:"center"}));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const dragBox=await existingPad.boundingBox();
    const beforeStickerDrag=await localSticker.getAttribute("style");
    const inkBeforeStickerDrag=await existingMark.getAttribute("d");
    await page.mouse.move(dragBox.x+dragBox.width*.5,dragBox.y+dragBox.height*.5);
    await page.mouse.down();
    await page.mouse.move(dragBox.x+dragBox.width*.65,dragBox.y+dragBox.height*.6,{steps:5});
    await page.mouse.up();
    const afterStickerDrag=await localSticker.getAttribute("style");
    assert.notEqual(afterStickerDrag,beforeStickerDrag);
    assert.equal(await existingMark.getAttribute("d"),inkBeforeStickerDrag);
    await page.mouse.move(dragBox.x+dragBox.width*.65,dragBox.y+dragBox.height*.6);
    await page.mouse.down();
    await page.mouse.move(dragBox.x+dragBox.width*.75,dragBox.y+dragBox.height*.65,{steps:4});
    await existingPad.dispatchEvent("pointercancel",{pointerId:1,pointerType:"mouse",isPrimary:true});
    await page.mouse.up();
    assert.equal(await localSticker.getAttribute("style"),afterStickerDrag);
    await localEditor.getByRole("button",{name:"تراجع عن الملصقات",exact:true}).click();
    assert.equal(await localSticker.getAttribute("style"),beforeStickerDrag);
    assert.equal(await existingMark.getAttribute("d"),inkBeforeStickerDrag);
    await localEditor.getByRole("button",{name:"إعادة تعديل الملصقات",exact:true}).click();
    assert.equal(await localSticker.getAttribute("style"),afterStickerDrag);
    assert.equal(await localEditor.getByRole("button",{name:"إعادة تعديل الملصقات",exact:true}).isDisabled(),true);
    const initialStickerStyle=await localSticker.getAttribute("style");
    await localEditor.getByLabel("موضع الملصق أفقيًا").press("Home");
    const changedStickerStyle=await localSticker.getAttribute("style");
    assert.notEqual(changedStickerStyle,initialStickerStyle);
    await localEditor.getByLabel("دوران الملصق").press("End");
    assert.notEqual(await localSticker.getAttribute("style"),changedStickerStyle);
    const rotatedStickerStyle=await localSticker.getAttribute("style");
    const priorArchivedPath=await existingMark.getAttribute("d");
    await localEditor.getByRole("button",{name:"تحديد محلي",exact:true}).click();
    await localEditor.getByLabel("اختيار المسار المحلي").selectOption(archivedStroke);
    await localEditor.getByRole("button",{name:"تحريك لليمين",exact:true}).click();
    const editedArchivedPath=await existingMark.getAttribute("d");
    assert.notEqual(editedArchivedPath,priorArchivedPath);
    await localEditor.getByRole("button",{name:"تراجع محلي",exact:true}).click();
    assert.equal(await existingMark.getAttribute("d"),priorArchivedPath);
    await localEditor.getByRole("button",{name:"إعادة محلية",exact:true}).click();
    assert.equal(await existingMark.getAttribute("d"),editedArchivedPath);
    await localEditor.getByRole("button",{name:"إنهاء تحرير الصفحة",exact:true}).click();
    await localEditor.getByLabel("تحرير حبر صفحة موجودة").selectOption("77777777-7777-4777-8777-777777777777");
    assert.equal(await existingPad.locator("[data-stroke-id]").count(),0);
    await localEditor.getByRole("button",{name:"إنهاء تحرير الصفحة",exact:true}).click();
    await localEditor.getByLabel("تحرير حبر صفحة موجودة").selectOption("66666666-6666-4666-8666-666666666666");
    assert.equal(await existingMark.getAttribute("d"),editedArchivedPath);
    await localEditor.getByRole("button",{name:"تراجع عن الملصقات",exact:true}).click();
    assert.equal(await localSticker.getAttribute("style"),changedStickerStyle);
    assert.equal(await existingMark.getAttribute("d"),editedArchivedPath);
    await localEditor.getByRole("button",{name:"إعادة تعديل الملصقات",exact:true}).click();
    assert.equal(await localSticker.getAttribute("style"),rotatedStickerStyle);
    await localEditor.getByRole("button",{name:"إنهاء تحرير الصفحة",exact:true}).click();
    await localEditor.getByLabel("تحرير حبر صفحة موجودة").selectOption({label:"صفحة 3"});
    await backdrop.getByText("إضافة محلية <اختبار>",{exact:true}).waitFor();
    const existingTextEditor=localEditor.locator('textarea[aria-label="نص الصفحة الحالية"]');
    assert.equal(await existingTextEditor.count(),1,"plain-text page exposes the prefilled editor");
    assert.equal(await existingTextEditor.inputValue(),"إضافة محلية <اختبار>");
    await existingTextEditor.fill("نص محلي محرر <اختبار>");
    await backdrop.getByText("نص محلي محرر <اختبار>",{exact:true}).waitFor();
    await localEditor.getByRole("button",{name:"إنهاء تحرير الصفحة",exact:true}).click();
    await localEditor.getByLabel("عنوان التعديل المحلي").fill("عنوان متابعة محلية");
    await localEditor.getByLabel("نص صفحة إضافية").fill("صفحة متابعة مستقلة");
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:"حفظ تعديل مشفّر محليًا"}).click();
    await localEditor.getByText("حُفظ تعديل محلي مشفّر مستقل. النسخة الأصلية لم تتغير.",{exact:true}).waitFor({timeout:25000});
    await localEditor.getByRole("heading",{name:"التعديلات المحلية المحفوظة (2)",exact:true}).waitFor();
    assert.equal(notes.find(n=>n.id===archivedNote.id).content,archivedNote.content);
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:/فتح التعديل المحلي 1/}).click();
    await localEditor.getByRole("heading",{name:"عنوان متابعة محلية",exact:true}).waitFor();
    await revisionReader.locator('[data-stroke-id="'+archivedStroke+'"]').waitFor();
    assert.equal(await revisionReader.locator('[data-stroke-id="'+archivedStroke+'"]').getAttribute("d"),editedArchivedPath);
    await revisionReader.getByText("صفحة أولى",{exact:true}).waitFor();
    await revisionReader.getByText("ملحق آمن <اختبار>",{exact:true}).waitFor();
    await revisionReader.locator('[aria-label="ملصق calculator"]').waitFor();
    await revisionReader.getByRole("button",{name:"التالية",exact:true}).click();
    await revisionReader.getByRole("button",{name:"التالية",exact:true}).click();
    await revisionReader.getByText("نص محلي محرر <اختبار>",{exact:true}).waitFor();
    await revisionReader.getByRole("button",{name:"التالية",exact:true}).click();
    assert.equal(await revisionReader.locator('[data-stroke-id="'+newInkId+'"]').getAttribute("d"),newInkPath);
    await revisionReader.getByRole("button",{name:"التالية",exact:true}).click();
    await revisionReader.getByText("صفحة متابعة مستقلة",{exact:true}).waitFor();
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:/فتح التعديل المحلي 2/}).click();
    await localEditor.getByRole("heading",{name:"عنوان محلي جديد",exact:true}).waitFor();
    await revisionReader.getByText("صفحة 1 من 4",{exact:true}).waitFor();
    const comparison=localEditor.getByRole("region",{name:"مقارنة النسخ قبل المزامنة"});
    await context.setOffline(false);
    await comparison.getByRole("button",{name:"مقارنة مع نسخة الخادم",exact:true}).click();
    await comparison.getByText("النسخة البعيدة تطابق الأصل؛ يمكن التخطيط للمزامنة لاحقًا.",{exact:true}).waitFor({timeout:20000});
    await comparison.getByText("المزامنة غير متاحة حاليًا؛ لم يتم التحقق من جاهزية الخادم. يمكنك متابعة التحرير المحلي والمقارنة دون رفع البيانات.",{exact:true}).waitFor();
    assert.equal(await comparison.getByRole("button",{name:"مزامنة هذه النسخة الآن",exact:true}).count(),0);
    assert.equal(offlineSyncWrites,0);
    await comparison.getByRole("button",{name:"التعديل المحلي",exact:true}).click();
    await comparison.getByRole("heading",{name:"عنوان محلي جديد",exact:true}).waitFor();
    const remoteFixture=notes.find(n=>n.id===archivedNote.id),originalTitle=remoteFixture.title;
    remoteFixture.title="تعديل من جهاز آخر";
    await comparison.getByRole("button",{name:"مقارنة مع نسخة الخادم",exact:true}).click();
    await comparison.getByText("توجد تغييرات على الخادم؛ لم ندمج أو نستبدل أي نسخة.",{exact:true}).waitFor({timeout:20000});
    await comparison.getByRole("heading",{name:"تعديل من جهاز آخر",exact:true}).waitFor();
    assert.equal(remoteFixture.content,archivedNote.content);
    remoteFixture.title="تعديل أحدث بعد المقارنة";
    await comparison.getByLabel("كلمة مرور تشفير نسخة الحل").fill(archivePassword);
    await comparison.getByRole("button",{name:"حفظ نسخة الحل محليًا مشفّرة",exact:true}).click();
    await comparison.getByText("تغيرت نسخة الخادم منذ المقارنة. أعد المقارنة قبل حفظ الحل.",{exact:true}).waitFor({timeout:20000});
    await localEditor.getByRole("heading",{name:"التعديلات المحلية المحفوظة (2)",exact:true}).waitFor();
    remoteFixture.title="تعديل من جهاز آخر";
    await comparison.getByRole("button",{name:"مقارنة مع نسخة الخادم",exact:true}).click();
    await comparison.getByText("توجد تغييرات على الخادم؛ لم ندمج أو نستبدل أي نسخة.",{exact:true}).waitFor({timeout:20000});
    await comparison.getByLabel("مصدر العنوان").selectOption("remote");
    await comparison.getByLabel("مصدر محتوى الدفتر الكامل").selectOption("local");
    await comparison.getByLabel("كلمة مرور تشفير نسخة الحل").fill(archivePassword);
    await comparison.getByRole("button",{name:"حفظ نسخة الحل محليًا مشفّرة",exact:true}).click();
    await comparison.getByText("حُفظ حل التعارض كنسخة محلية مشفّرة جديدة. لم تتغير نسخة الخادم أو النسخ السابقة.",{exact:true}).waitFor({timeout:25000});
    assert.equal(remoteFixture.title,"تعديل من جهاز آخر");
    assert.equal(remoteFixture.content,archivedNote.content);
    await localEditor.getByRole("heading",{name:"التعديلات المحلية المحفوظة (3)",exact:true}).waitFor();
    await comparison.getByRole("button",{name:"إغلاق المقارنة",exact:true}).click();
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:/فتح التعديل المحلي 1/}).click();
    await localEditor.getByRole("heading",{name:"تعديل من جهاز آخر",exact:true}).waitFor();
    await revisionReader.getByRole("button",{name:"التالية",exact:true}).click();
    await revisionReader.getByRole("button",{name:"التالية",exact:true}).click();
    await revisionReader.getByText("إضافة محلية <اختبار>",{exact:true}).waitFor();
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:"مقارنة مع نسخة الخادم",exact:true}).click();
    await localEditor.getByText("النسخة البعيدة تطابق الأصل؛ يمكن التخطيط للمزامنة لاحقًا.",{exact:true}).waitFor({timeout:20000});
    await localEditor.getByRole("button",{name:"إغلاق المقارنة",exact:true}).click();
    await localEditor.getByRole("button",{name:"متابعة تحرير هذه النسخة",exact:true}).click();
    assert.equal(await localEditor.getByLabel("عنوان التعديل المحلي").inputValue(),"تعديل من جهاز آخر");
    await localEditor.getByLabel("نص صفحة إضافية").fill("استكمال نسخة الحل");
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:"حفظ تعديل مشفّر محليًا"}).click();
    await localEditor.getByText("حُفظ تعديل محلي مشفّر مستقل. النسخة الأصلية لم تتغير.",{exact:true}).waitFor({timeout:25000});
    await localEditor.getByRole("heading",{name:"التعديلات المحلية المحفوظة (4)",exact:true}).waitFor();
    assert.equal(remoteFixture.content,archivedNote.content);
    assert.equal(remoteFixture.title,"تعديل من جهاز آخر");
    remoteFixture.title=originalTitle;
    await context.setOffline(true);
    // Saving closes the preview; explicitly reopen the oldest immutable revision.
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:/فتح التعديل المحلي 4/}).click();
    await localEditor.getByRole("heading",{name:"عنوان محلي جديد",exact:true}).waitFor();
    await revisionReader.getByText("صفحة 1 من 4",{exact:true}).waitFor();
    assert.equal(await revisionReader.locator('[aria-label="ملصق calculator"]').count(),0);
    assert.equal(await revisionReader.locator('[data-stroke-id="'+archivedStroke+'"]').getAttribute("d"),priorArchivedPath);
    const revisionManager=localEditor.getByRole("region",{name:"إدارة النسخ المشفّرة"});
    await revisionManager.getByText("نسخ الحساب على هذا الجهاز: 4 / 32",{exact:true}).waitFor();
    assert.equal(await revisionManager.getByLabel("عدد النسخ المستخدمة").getAttribute("value"),"4");
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    const revisionDownload=page.waitForEvent("download",{timeout:25000});
    await localEditor.getByRole("button",{name:"تصدير التعديل المحلي 4",exact:true}).click();
    const downloadedRevision=await revisionDownload;
    assert.ok(downloadedRevision.suggestedFilename().endsWith(".mfrevision"));
    const revisionBytes=readFileSync(await downloadedRevision.path());
    const portableEnvelope=JSON.parse(revisionBytes.toString("utf8"));
    assert.equal(portableEnvelope.format,"memoflow-offline-notebook-edit");
    assert.equal(portableEnvelope.accountId,user.id);
    assert.equal(portableEnvelope.noteId,archivedNote.id);
    assert.ok(!revisionBytes.toString("utf8").includes("عنوان محلي جديد"));
    await localEditor.getByText("بدأ تنزيل ملف النسخة المشفّرة.",{exact:true}).waitFor();
    const revisionInput=revisionManager.getByLabel("ملف نسخة مشفّرة");
    await revisionInput.setInputFiles({name:"restored.mfrevision",mimeType:"application/json",buffer:revisionBytes});
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill("wrong password for file restore");
    await revisionManager.getByRole("button",{name:"استعادة ملف نسخة مشفّرة"}).click();
    await localEditor.getByText("تعذر استعادة الملف. تحقق من كلمة المرور وهوية الدفتر وسلامة الملف والسعة المتاحة.",{exact:true}).waitFor();
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await revisionManager.getByRole("button",{name:"استعادة ملف نسخة مشفّرة"}).click();
    await localEditor.getByText("هذه النسخة المشفّرة موجودة بالفعل؛ لم تُكرّر أو تُستبدل.",{exact:true}).waitFor();
    await localEditor.getByRole("heading",{name:"التعديلات المحلية المحفوظة (4)",exact:true}).waitFor();
    assert.equal(offlineSyncWrites,0);
    // Only the explicitly approved saved revision may be uploaded after backend readiness.
    offlineSyncReady=true;
    await context.setOffline(false);
    await comparison.getByRole("button",{name:"مقارنة مع نسخة الخادم",exact:true}).click();
    const syncButton=comparison.getByRole("button",{name:"مزامنة هذه النسخة الآن",exact:true});
    const consent=comparison.getByRole("checkbox",{name:"أوافق على رفع هذه النسخة إلى الخادم"});
    await syncButton.waitFor();
    assert.equal(await syncButton.isDisabled(),true);
    assert.equal(offlineSyncWrites,0);
    await consent.check();
    remoteFixture.title="تغيير بعد الموافقة";
    await syncButton.click();
    await comparison.getByText("تغيرت نسخة الخادم. أعد المقارنة؛ لم يُستبدل التعديل المتزامن.",{exact:true}).waitFor();
    assert.equal(offlineSyncWrites,0);
    assert.equal(remoteFixture.title,"تغيير بعد الموافقة");
    remoteFixture.title=originalTitle;
    await comparison.getByRole("button",{name:"مقارنة مع نسخة الخادم",exact:true}).click();
    await syncButton.waitFor();
    assert.equal(await consent.isChecked(),false);
    const originalRemoteContent=remoteFixture.content;
    offlineSyncLoseAck=true;
    await consent.check();
    await syncButton.click();
    await comparison.getByText("تم التحقق من تطابق المحتوى المحفوظ على الخادم. النسخة المحلية المشفّرة محفوظة.",{exact:true}).waitFor({timeout:25000});
    assert.equal(offlineSyncWrites,1);
    assert.equal(remoteFixture.title,"عنوان محلي جديد");
    assert.notEqual(remoteFixture.content,originalRemoteContent);
    assert.equal(await syncButton.isDisabled(),true);
    await comparison.getByRole("button",{name:"مقارنة مع نسخة الخادم",exact:true}).click();
    await comparison.getByText("المحتوى المحلي مطابق للمحتوى البعيد.",{exact:true}).waitFor();
    assert.equal(await syncButton.count(),0);
    assert.equal(offlineSyncWrites,1);
    await localEditor.getByRole("heading",{name:"التعديلات المحلية المحفوظة (4)",exact:true}).waitFor();
    await comparison.getByRole("button",{name:"إغلاق المقارنة",exact:true}).click();
    await context.setOffline(true);
    await localEditor.getByRole("button",{name:"إغلاق معاينة التعديل",exact:true}).click();
    await localEditor.getByRole("button",{name:"أرشفة التعديل المحلي 4",exact:true}).click();
    const archiveConfirm=localEditor.getByRole("region",{name:"تأكيد الأرشفة الخارجية"});
    const archiveButton=archiveConfirm.getByRole("button",{name:"تحقق وأزل النسخة المحلية",exact:true});
    const archiveConsent=archiveConfirm.getByRole("checkbox");
    const archiveFile=archiveConfirm.getByLabel("ملف الأرشفة الخارجي");
    assert.equal(await archiveButton.isDisabled(),true);
    await archiveFile.setInputFiles({name:"wrong.mfrevision",mimeType:"application/json",buffer:Buffer.concat([revisionBytes,Buffer.from(" ")])});
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    assert.equal(await archiveButton.isDisabled(),true);
    await archiveConsent.check();
    await archiveButton.click();
    await localEditor.getByText("تعذرت الأرشفة. تحقق من تطابق الملف وكلمة المرور؛ لم تُزل النسخة المحلية.",{exact:true}).waitFor();
    await localEditor.getByRole("heading",{name:"التعديلات المحلية المحفوظة (4)",exact:true}).waitFor();
    await archiveFile.setInputFiles({name:"verified.mfrevision",mimeType:"application/json",buffer:revisionBytes});
    assert.equal(await archiveConsent.isChecked(),false);
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await archiveConsent.check();
    await archiveButton.click();
    await localEditor.getByText("أُزيلت النسخة المحلية المحددة بعد التحقق من ملفها المشفّر. احتفظ بالملف وكلمة مروره للاستعادة.",{exact:true}).waitFor();
    await localEditor.getByRole("heading",{name:"التعديلات المحلية المحفوظة (3)",exact:true}).waitFor();
    await revisionManager.getByText("نسخ الحساب على هذا الجهاز: 3 / 32",{exact:true}).waitFor();
    await revisionInput.setInputFiles({name:"restore.mfrevision",mimeType:"application/json",buffer:revisionBytes});
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await revisionManager.getByRole("button",{name:"استعادة ملف نسخة مشفّرة"}).click();
    await localEditor.getByText("استُعيدت نسخة مشفّرة مستقلة؛ لم تتغير النسخ السابقة أو الخادم.",{exact:true}).waitFor();
    await localEditor.getByRole("heading",{name:"التعديلات المحلية المحفوظة (4)",exact:true}).waitFor();
    await localEditor.getByLabel("كلمة مرور التعديل المحلي").fill(archivePassword);
    await localEditor.getByRole("button",{name:/فتح التعديل المحلي 1/}).click();
    await localEditor.getByRole("heading",{name:"عنوان محلي جديد",exact:true}).waitFor();
    await revisionReader.getByText("صفحة 1 من 4",{exact:true}).waitFor();
    assert.equal(await revisionReader.locator('[data-stroke-id="'+archivedStroke+'"]').getAttribute("d"),priorArchivedPath);
    assert.equal(offlineSyncWrites,1);
    await localEditor.getByRole("button",{name:"العودة للأرشيف"}).click();
    await visual.locator('[data-stroke-id="'+archivedStroke+'"]').waitFor();
    assert.equal(await visual.getByText("صفحة 1 من 2",{exact:true}).count(),1);
    await page.getByRole("button",{name:"قفل النسخة",exact:true}).click();
    assert.equal(await page.locator("[data-offline-notebook-sheet]").count(),0);
    await passwordField.fill(archivePassword);
    await page.getByRole("button",{name:"فتح النسخة المشفّرة"}).click();
    notes.pop();
    await page.getByRole("button", { name: "المهام (2)" }).click();
    await page.getByRole("button", { name: /مراجعة الحسابات/ }).click();
    await page.getByRole("heading", { name: "مراجعة الحسابات" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "حفظ التعديل" }).count(), 0);
    await context.setOffline(false);
    await page.goto(baseUrl + "/settings");
    await page.getByRole("switch", { name: "الوضع الداكن" }).waitFor();

    // Legacy draft rescue: inspect ciphertext, protect only unchanged revisions,
    // reject wrong passwords and restore exact bytes after a full reload.
    const rescuePassword = "Safe legacy notes rescue 2026!";
    const rescueKey = "memoflow.note-draft.v1:" + user.id +
      ":33333333-3333-4333-8333-333333333333:synthetic-tab:44444444-4444-4444-8444-444444444444";
    const rescueRaw = JSON.stringify({
      version: 1, userId: user.id, noteId: "33333333-3333-4333-8333-333333333333",
      revision: "44444444-4444-4444-8444-444444444444",
      savedAt: Date.now(),
      draft: { title: "مسودة إنقاذ", content: "<p>محتوى سري لم يُرفع للخادم</p>" },
      base: { title: "مسودة", content: "<p>قديم</p>", updated_at: "2026-11-12T10:00:00.000Z" },
    });
    await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), {
      key: rescueKey, raw: rescueRaw,
    });
    await page.reload();
    await page.getByText("المسودات القديمة على الجهاز: 1", { exact: false }).waitFor();
    await page.getByLabel("كلمة مرور إنقاذ المسودات").fill(rescuePassword);
    await page.getByLabel("تأكيد كلمة مرور المسودات").fill(rescuePassword);
    await page.getByRole("button", { name: "تشفير المسودات القديمة" }).click();
    await page.getByText("تم تأمين 1 مسودة قديمة", { exact: false }).waitFor({ timeout: 25000 });
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), rescueKey), null);
    const archivedDraft = await page.evaluate((accountId) => new Promise((resolve, reject) => {
      const request = indexedDB.open("memoflow-encrypted-draft-rescue");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("rescue", "readonly");
        const get = tx.objectStore("rescue").get(accountId);
        get.onsuccess = () => resolve(get.result?.encrypted ?? "");
        get.onerror = () => reject(get.error);
        tx.oncomplete = () => db.close();
      };
    }), user.id);
    assert.ok(archivedDraft.includes("memoflow-draft-rescue"));
    assert.ok(!archivedDraft.includes("محتوى سري"));
    assert.ok(!archivedDraft.includes("مسودة إنقاذ"));
    await page.reload();
    await page.getByRole("button", { name: "استعادة المسودات المشفّرة" }).waitFor();
    await page.getByLabel("كلمة مرور إنقاذ المسودات").fill("Wrong rescue password 2026");
    await page.getByRole("button", { name: "استعادة المسودات المشفّرة" }).click();
    await page.getByText("كلمة المرور خاطئة أو بيانات المسودات تالفة.").waitFor({ timeout: 25000 });
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), rescueKey), null);
    // A distinct local edit must not be silently overwritten by a rescue restore.
    const conflictingDraft = rescueRaw.replace("محتوى سري لم يُرفع للخادم", "تعديل أحدث محفوظ على الجهاز");
    await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), {
      key: rescueKey, raw: conflictingDraft,
    });
    await page.getByLabel("كلمة مرور إنقاذ المسودات").fill(rescuePassword);
    await page.getByRole("button", { name: "استعادة المسودات المشفّرة" }).click();
    await page.getByText("توجد مسودة أحدث بالمفتاح نفسه؛ لم نستبدل أي بيانات.").waitFor({ timeout: 25000 });
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), rescueKey), conflictingDraft);
    await page.evaluate((key) => localStorage.removeItem(key), rescueKey);
    await page.getByLabel("كلمة مرور إنقاذ المسودات").fill(rescuePassword);
    await page.getByRole("button", { name: "استعادة المسودات المشفّرة" }).click();
    await page.getByText("استُعيدت 1 مسودة", { exact: false }).waitFor({ timeout: 25000 });
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), rescueKey), rescueRaw);
    // This is synthetic fixture data, not a real user draft.
    await page.evaluate((key) => localStorage.removeItem(key), rescueKey);

    assert.equal(await page.getByRole("link", { name: "مساحات العمل", exact: true }).count(), 0);
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(
        await page.evaluate(() => getComputedStyle(document.documentElement).fontSize),
        "16px",
      );
    }
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`${baseUrl}/notes`);
    await page.getByText("أفكار الأسبوع", { exact: true }).waitFor();
    assert.ok(await page.getByRole("navigation", { name: "التنقل الجانبي" }).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: artifacts + "/notes-tablet.png", fullPage: true });
    await page.getByRole("link", { name: /أفكار الأسبوع/ }).click();
    await page.getByRole("textbox", { name: "عنوان الملاحظة" }).waitFor();
    await page.reload();
    await page.getByRole("textbox", { name: "عنوان الملاحظة" }).waitFor();
    assert.equal(
      await page.getByRole("textbox", { name: "عنوان الملاحظة" }).inputValue(),
      "أفكار الأسبوع",
    );
    // Notebook Studio: paper, pen, licensed accounting stickers, PDF and reload.
    await page.getByRole("button", { name: "إنشاء دفتر بالصفحات" }).click();
    await page.getByRole("tab", { name: "ورق", exact: true }).click();
    for (const [label, value] of [["سادة", "plain"], ["مسطرة", "lined"], ["منقّطة", "dots"], ["كورنيل", "cornell"], ["جدول محاسبي", "ledger"]]) {
      await page.getByRole("button", { name: label, exact: true }).click();
      assert.equal(await page.locator("[data-notebook-paper]").getAttribute("data-notebook-paper"), value);
    }
    await page.getByRole("button", { name: "مربعات", exact: true }).click();
    await page.getByRole("tab", { name: "ملصقات", exact: true }).click();
    await page.getByRole("button", { name: "محاسبة وأعمال", exact: true }).click();
    await page.getByRole("button", { name: "إضافة ملصق آلة حاسبة" }).click();
    await page.getByRole("tab", { name: "أقلام", exact: true }).click();
    const drawing = page.getByRole("img", { name: "مساحة الرسم بالقلم" });
    await drawing.waitFor();
    await drawing.scrollIntoViewIfNeeded();
    const bounds = await drawing.boundingBox();
    assert.ok(bounds);
    const firstInkBar = await page.getByRole("navigation", { name: "شريط صفحات المذكرة", exact: true }).boundingBox();
    const firstInkY = Math.min(bounds.y + bounds.height * .57, firstInkBar.y - 50);
    await page.mouse.move(bounds.x + bounds.width * .42, firstInkY);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width * .47, firstInkY + 20, { steps: 8 });
    await page.mouse.up();
    await require("./notebook-browser-checks.cjs").checkInk(page);
    const partialInk = await require("./notebook-browser-checks.cjs").checkSegmentEraser(page, artifacts);
    let editedInk = await require("./notebook-browser-checks.cjs").checkInkEditing(page, artifacts, partialInk);
    editedInk = await require("./notebook-browser-checks.cjs").checkInkTransforms(page, artifacts, editedInk, () => notes[0].content);
    editedInk = await require("./notebook-transform-handle-checks.cjs").checkTransformHandles(page, artifacts, editedInk, () => notes[0].content);
    await require("./notebook-browser-checks.cjs").checkStudy(page, artifacts);
    await require("./notebook-studio-space.cjs").checkStudioSpace(page, artifacts, () => notes[0].content);
    await page.getByRole("button", { name: "إضافة صفحة", exact: true }).click();
    await page.getByRole("tab", { name: "صفحة 2", exact: true }).waitFor();
    const secondPageEditor = page.locator("[data-notebook-paper] .ProseMirror");
    await secondPageEditor.fill("نص زائد ".repeat(2000));
    await page.getByRole("status").filter({ hasText: "النص يتجاوز مساحة هذه الورقة" }).waitFor();
    await secondPageEditor.fill("");
    await page.getByRole("status").filter({ hasText: "النص يتجاوز مساحة هذه الورقة" }).waitFor({ state: "hidden" });
    const vaultPencil = await require("./notebook-pencil-checks.cjs").drawPencil(page);
    const vaultDot = await require("./notebook-stationary.cjs").drawStationaryDot(page);
    await require("./notebook-ink-style.cjs").stylePencilForVault(page);
    const vaultDotPath = await page.locator(`[data-notebook-paper] path[data-stroke-id="${vaultDot.id}"]`).getAttribute("d");
    await page.getByRole("tab", { name: "كتابة", exact: true }).click();
    assert.equal(await page.getByRole("tab", { name: /^صفحة [12]$/ }).count(), 2);
    await page.getByRole("button", { name: "تكرار الصفحة", exact: true }).click();
    await page.getByRole("tab", { name: "صفحة 3", exact: true }).waitFor();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "حذف الصفحة", exact: true }).click();
    assert.equal(await page.getByRole("tab", { name: /^صفحة [123]$/ }).count(), 2);
    await page.getByRole("tab", { name: "صفحة 1", exact: true }).click();
    const downloadPending = page.waitForEvent("download", { timeout: 25000 });
    await page.getByRole("button", { name: "تصدير صفحات الدفتر PDF" }).click();
    const pdf = await downloadPending;
    const pdfBytes = readFileSync(await pdf.path());
    writeFileSync(resolve(artifacts,"notebook-restyled-ui.pdf"),pdfBytes);
    require("./notebook-ink-style.cjs").assertStyledPdf(pdfBytes);
    require("./notebook-stationary.cjs").assertStationaryPdf(pdfBytes,vaultDotPath);
    assert.equal(pdfBytes.subarray(0, 8).toString("utf8"), "%PDF-1.7");
    assert.ok(pdfBytes.includes(Buffer.from("/Count 2")));
    assert.ok(!pdfBytes.includes(Buffer.from("/ToUnicode")), "default export remains image-only");
    await page.getByRole("tab", { name: "ورق", exact: true }).click();
    const searchableOption = page.getByLabel("تضمين نص الكيبورد للبحث والنسخ في PDF", { exact: true });
    assert.equal(await searchableOption.isChecked(), false);
    await searchableOption.check();
    const searchDownload = page.waitForEvent("download", { timeout: 25000 });
    await page.getByRole("button", { name: "تصدير صفحات الدفتر PDF" }).click();
    const searchBytes = readFileSync(await (await searchDownload).path());
    const searchablePages = await require("./pdf-text-reader.cjs").extractPdfText(searchBytes);
    assert.ok(searchablePages[0].text.includes("مساحة"), "opt-in PDF contains the keyboard text in source and native bundles");
    await searchableOption.uncheck();

    if (process.env.MEMOFLOW_BROWSER_NATIVE_BUNDLE !== "1") {
      await require("./notebook-browser-checks.cjs").checkPdf(page, artifacts);
      await require("./notebook-pencil-pdf.cjs").checkPencilPdf(page, artifacts);
    }
    const notebookDeadline = Date.now() + 20000;
    while (!notes[0].content.includes("data-mf-notebook-v1")) {
      if (Date.now() > notebookDeadline) throw Error("Notebook was not saved remotely");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await page.reload();
    await page.getByRole("tab", { name: "صفحة 2", exact: true }).waitFor();
    await page.getByRole("tab", { name: "صفحة 1", exact: true }).click();
    await page.getByRole("tab", { name: "ملصقات", exact: true }).click();
    assert.equal(await page.locator(`[data-notebook-paper] [data-stroke-id="${editedInk.id}"]`).getAttribute("d"), editedInk.path,
      "split, moved and edited fragments survive autosave and reload");
    assert.equal(await page.locator(`[data-notebook-paper] [data-stroke-id="${editedInk.sibling.id}"]`).getAttribute("d"), editedInk.sibling.d);
    assert.equal(await page.locator(`[data-notebook-paper] [data-stroke-id="${editedInk.sourceId}"]`).count(), 0);
    const retainedBook = JSON.parse(Buffer.from(notes[0].content.match(/data-json="([^"]+)"/)[1], "base64").toString("utf8"));
    const retained = retainedBook.pages[0].strokes.find((s) => s.id === editedInk.id);
    const sibling = retainedBook.pages[0].strokes.find((s) => s.id === editedInk.sibling.id);
    assert.equal(retained.controlPoints.length, editedInk.pointCount);
    assert.equal(retained.controlKnots.length, editedInk.pointCount);
    assert.deepEqual(retained.points, sibling.points, "topology changes preserve the original captured points");
    assert.deepEqual(retained.pressures, sibling.pressures);
    assert.deepEqual(retained.times, sibling.times);
    assert.equal(retained.controlPoints.length, retained.points.length + 1);
    assert.equal(await page.getByRole("button", { name: "ملصق calculator" }).count(), 1);
    const paperInk = await page.locator("[data-notebook-paper] .prose-mf").evaluate((element) => getComputedStyle(element).color);
    assert.equal(paperInk, "rgb(23, 38, 59)", "paper must have dark legible ink even in dark app theme");
    await page.screenshot({ path: artifacts + "/notebook-studio-tablet.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .getByRole("navigation", { name: "التنقل الرئيسي" })
      .getByRole("link", { name: "الخزنة" })
      .click();
    await page.getByRole("heading", { name: "فتح الخزنة", exact: true }).waitFor();
    const keyboardPin = page.getByLabel("رمز الخزنة", { exact: true });
    assert.equal(await keyboardPin.getAttribute("type"), "password");
    assert.equal(await keyboardPin.getAttribute("inputmode"), "numeric");
    await keyboardPin.pressSequentially("12a3");
    assert.equal(await keyboardPin.inputValue(), "123");
    await keyboardPin.press("Backspace");
    assert.equal(await keyboardPin.inputValue(), "12");
    await keyboardPin.fill("111111");
    await page
      .getByText("رمز الخزنة غير صحيح أو بيانات التشفير غير صالحة", { exact: true })
      .waitFor();
    await keyboardPin.fill("١٢٣٤٥٦");
    await page.getByText("حساب تجريبي", { exact: true }).waitFor();
    await page.getByRole("button", { name: "عرض", exact: true }).click();
    await page.getByText("Fixture-Password-Only", { exact: true }).waitFor();
    await page.getByRole("button", { name: "قفل", exact: true }).click();
    await page.getByRole("heading", { name: "فتح الخزنة", exact: true }).waitFor();
    assert.equal(await page.getByText("Fixture-Password-Only", { exact: true }).count(), 0);
    for (const digit of "123456")
      await page.getByRole("button", { name: digit, exact: true }).click();
    await page.getByText("حساب تجريبي", { exact: true }).waitFor();
    // Copy the paged note to the encrypted vault; the normal note is preserved.
    // Use in-app navigation: a full browser reload intentionally locks the
    // ephemeral vault key, which must never be persisted to storage.
    await page.getByRole("navigation", { name: "التنقل الرئيسي" })
      .getByRole("link", { name: "المذكرات" }).click();
    await page.getByRole("link", { name: /أفكار الأسبوع/ }).click();
    await page.getByRole("button", { name: "نسخ المذكرة إلى الخزنة" }).waitFor();
    allowNoteCopy = true;
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "نسخ المذكرة إلى الخزنة" }).click();
    await page.getByText("يتطلب نسخ المرفقات تحديث قاعدة البيانات.", { exact: false }).waitFor();
    assert.equal(await page.getByRole("button", {name:"نسخ المذكرة ومرفقاتها",exact:true}).count(),0);
    await page.getByRole("button", {name:"نسخ النص والصفحات فقط (بدون المرفقات)",exact:true}).click();
    await page.getByText("حُفظت نسخة مشفّرة في الخزنة.", { exact: false }).waitFor();
    assert.ok(notes[0].content.includes("data-mf-notebook-v1"));
    await page.getByRole("navigation", { name: "التنقل الرئيسي" })
      .getByRole("link", { name: "الخزنة" }).click();
    await page.getByRole("button", { name: "عرض المذكرة المحمية" }).click();
    await page.getByRole("tab", { name: "صفحة 2", exact: true }).waitFor();
    await page.getByRole("tab", { name: "صفحة 2", exact: true }).click();
    assert.equal(await page.locator('[data-notebook-paper] path[data-ink-brush="pencil"]').getAttribute("d"), vaultPencil.d,
      "pencil geometry survives real vault encrypt/decrypt and secure rendering");
    assert.equal(await page.locator(`[data-notebook-paper] path[data-stroke-id="${vaultDot.id}"]`).getAttribute("d"),vaultDotPath,
      "stationary pressure ink remains visible after vault encryption/decryption");
    assert.equal(await page.locator('[data-notebook-paper] path[data-ink-brush="pencil"]').getAttribute("stroke-width"),"12");
    assert.equal(await page.locator('[data-notebook-paper] pattern rect').first().getAttribute("fill"),"#f04372");
    assert.equal(await page.locator('[data-notebook-paper] pattern[data-pencil-grain="1"]').count(), 1);
    await page.getByRole("tab", { name: "صفحة 1", exact: true }).click();
    await page.getByText("مساحة هادئة لأفكاري الجديدة", { exact: false }).waitFor();
    assert.equal(await page.locator(`[data-notebook-paper] [data-stroke-id="${editedInk.id}"]`).getAttribute("d"), editedInk.path,
      "authenticated vault copy renders the same edited topology after encryption and decryption");
    // Full copy against the upgraded mocked backend, including genuine PDF and WAV.
    linkedReady=true;
    await page.getByRole("navigation",{name:"التنقل الرئيسي"}).getByRole("link",{name:"المذكرات"}).click();
    await page.getByRole("link",{name:/أفكار الأسبوع/}).click();
    await page.getByRole("button",{name:"نسخ المذكرة إلى الخزنة"}).click();
    await page.getByRole("button",{name:"نسخ المذكرة ومرفقاتها",exact:true}).click();
    await page.getByText("حُفظت نسخة مشفرة وتحققنا من 3 مرفق. الأصل محفوظ.",{exact:true}).waitFor({timeout:30000});
    assert.equal(linkedUploads,1);assert.equal(linkedCommits,1);
    const journalDownload=page.waitForEvent("download");
    await page.getByRole("button",{name:"تصدير سجل النقل المشفر",exact:true}).click();
    const journalFile=await journalDownload;
    assert.match(journalFile.suggestedFilename(),/^memoflow-transfer-.*\.mfj$/);
    const journalPath=await journalFile.path();
    assert.ok(journalPath);
    await page.getByRole("button",{name:"التحقق من النسخة المحفوظة فقط",exact:true}).click();
    await page.getByText("تحققنا من النسخة المشفرة المحفوظة و3 مرفق. لم نغير المذكرة أو سجل النقل.",{exact:true}).waitFor();
    assert.equal(linkedUploads,1);assert.equal(linkedCommits,1);
    await page.getByRole("button",{name:/استئناف النقل ·/}).click();
    await page.getByText("حُفظت نسخة مشفرة وتحققنا من 3 مرفق. الأصل محفوظ.",{exact:true}).waitFor();
    assert.equal(linkedUploads,1);assert.equal(linkedCommits,1);
    page.once("dialog",d=>d.accept());
    await page.getByRole("button",{name:"إزالة سجل الاستئناف المحلي بعد التحقق",exact:true}).click();
    await page.getByText("أُزيل سجل الاستئناف المحلي فقط. النسخة المشفرة والأصل محفوظان.",{exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:/استئناف النقل ·/}).count(),0);
    assert.equal(linkedUploads,1);assert.equal(linkedCommits,1);
    await page.getByLabel("استعادة سجل نقل مشفر",{exact:true}).setInputFiles(journalPath);
    await page.getByText("استُعيد سجل النقل المحلي المشفر. لم يُرفع أي مرفق.",{exact:true}).waitFor();
    await page.getByRole("button",{name:"التحقق من النسخة المحفوظة فقط",exact:true}).click();
    await page.getByText("تحققنا من النسخة المشفرة المحفوظة و3 مرفق. لم نغير المذكرة أو سجل النقل.",{exact:true}).waitFor();
    assert.equal(linkedUploads,1);assert.equal(linkedCommits,1);
    await page.getByRole("button",{name:"Close",exact:true}).click();
    await page.getByRole("navigation",{name:"التنقل الرئيسي"}).getByRole("link",{name:"الخزنة"}).click();
    const linkedRow=page.locator(".rounded-2xl.bg-card").filter({has:page.getByRole("heading",{name:"مذكرة محمية",exact:true})});
    await linkedRow.getByRole("button",{name:"عرض المذكرة المحمية",exact:true}).click();
    await linkedRow.getByRole("button",{name:"عرض المرفقات المحمية",exact:true}).click();
    const reader=page.getByRole("region",{name:"المرفقات المحمية"});
    await reader.getByRole("button",{name:/protected-fixture.pdf/}).click();
    const canvas=reader.locator("canvas");
    await canvas.waitFor({state:"visible",timeout:30000});
    const pixel=()=>canvas.evaluate(c=>Array.from(c.getContext("2d").getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data));
    assert.deepEqual(await pixel(),[255,0,0,255]);
    await reader.getByRole("button",{name:"التالي",exact:true}).click();
    await canvas.waitFor({state:"visible"});
    await page.waitForFunction(()=>{const c=document.querySelector('[aria-label="صفحة PDF 2"]');return c&&c.width>0&&c.getContext("2d").getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data[2]===255;});
    assert.deepEqual(await pixel(),[0,0,255,255]);
    await page.screenshot({path:artifacts+"/vault-linked-pdf.png",fullPage:true});
    await reader.getByRole("button",{name:/protected-fixture.txt/}).click();
    await reader.getByText("نص مرفق محمي",{exact:true}).waitFor();
    await reader.getByRole("button",{name:/protected-fixture.wav/}).click();
    const audio=reader.locator("audio");
    await audio.waitFor();
    await page.waitForFunction(()=>{const a=document.querySelector('[aria-label="تشغيل التسجيل المحمي"]');return a&&a.readyState>=1&&a.duration>0;});
    const firstAudioUrl=await audio.getAttribute("src");
    assert.ok(firstAudioUrl.startsWith("blob:"));
    // Switching previews must revoke the previous decrypted audio URL.
    await reader.getByRole("button",{name:/protected-fixture.txt/}).click();
    await reader.getByText("نص مرفق محمي",{exact:true}).waitFor();
    assert.equal(await audio.count(),0);
    assert.equal(await page.evaluate(async url=>{try{await fetch(url);return false;}catch{return true;}},firstAudioUrl),true);
    await reader.getByRole("button",{name:/protected-fixture.wav/}).click();
    await audio.waitFor();
    await page.waitForFunction(()=>{const a=document.querySelector('[aria-label="تشغيل التسجيل المحمي"]');return a&&a.readyState>=1&&a.duration>0;});
    const failedAudioUrl=await audio.getAttribute("src");
    assert.notEqual(failedAudioUrl,firstAudioUrl);
    await audio.evaluate(a=>a.dispatchEvent(new Event("error")));
    await reader.getByText("صيغة الصوت غير مدعومة على هذا الجهاز. المرفق الأصلي محفوظ.",{exact:true}).waitFor();
    assert.equal(await audio.getAttribute("src"),null);
    assert.equal(await page.evaluate(async url=>{try{await fetch(url);return false;}catch{return true;}},failedAudioUrl),true);
    await reader.getByRole("button",{name:/protected-fixture.wav/}).click();
    await audio.waitFor({state:"detached"});
    await reader.getByRole("button",{name:/protected-fixture.wav/}).click();
    await audio.waitFor();
    await page.waitForFunction(()=>{const a=document.querySelector('[aria-label="تشغيل التسجيل المحمي"]');return a&&a.readyState>=1&&a.duration>0;});
    const blobUrl=await audio.getAttribute("src");
    assert.ok(blobUrl.startsWith("blob:"));
    await page.getByRole("button",{name:"قفل",exact:true}).click();
    await page.getByRole("heading",{name:"فتح الخزنة",exact:true}).waitFor();
    assert.equal(await reader.count(),0);
    assert.equal(await page.locator('[aria-label="تشغيل التسجيل المحمي"]').count(),0);
    assert.equal(await page.evaluate(async url=>{try{await fetch(url);return false;}catch{return true;}},blobUrl),true);
    await page.getByLabel("رمز الخزنة",{exact:true}).fill("123456");
    await page.getByRole("heading",{name:"مذكرة محمية",exact:true}).waitFor();
    assert.equal(await page.getByText("protected-fixture.wav",{exact:false}).count(),0);
    await page.getByRole("button", { name: "حساب جديد", exact: true }).click();
    await page.getByLabel("العنوان", { exact: true }).fill("حساب محفوظ في النموذج");
    await page.getByPlaceholder("••••••••", { exact: true }).fill("Fixture-New-Secret");
    await page.getByRole("button", { name: "حفظ", exact: true }).click();
    await page
      .getByText("تعذر حفظ الحساب. بياناتك ما زالت في النموذج؛ حاول مجددًا.", { exact: true })
      .waitFor();
    assert.equal(
      await page.getByLabel("العنوان", { exact: true }).inputValue(),
      "حساب محفوظ في النموذج",
    );
    assert.ok(await page.getByRole("dialog").isVisible());
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.getByRole("heading", { name: "فتح الخزنة", exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Close toast", exact: true })
      .click()
      .catch(() => {});
    await page.waitForFunction(() =>
      [...document.querySelectorAll("main [style]")].every(
        (el) => getComputedStyle(el).opacity === "1",
      ),
    );
    await page.screenshot({ path: artifacts + "/vault-locked-mobile.png", fullPage: true });
    await page.evaluate(() => {
      delete document.hidden;
    });
    await page.goto(`${baseUrl}/settings`);
    await page.getByRole("heading", { name: "الأمان والرموز السرية", exact: true }).waitFor();
    await page.getByRole("button", { name: "تغيير رمز الخزنة", exact: true }).click();
    const pinForm = page.getByRole("form", { name: "تغيير رمز الخزنة", exact: true });
    const fillVaultPin = async (current, next, repeat = next) => {
      await pinForm.getByLabel("رمز الخزنة الحالي", { exact: true }).fill(current);
      await pinForm.getByLabel("رمز الخزنة الجديد", { exact: true }).fill(next);
      await pinForm.getByLabel("تأكيد رمز الخزنة الجديد", { exact: true }).fill(repeat);
    };
    const originalVaultSettings = { ...vaultSettings };
    const originalVaultEntries = JSON.stringify(vaultEntries);
    await fillVaultPin("123456", "654321", "654322");
    assert.equal(
      await pinForm
        .getByRole("button", { name: "حفظ رمز الخزنة الجديد", exact: true })
        .isDisabled(),
      true,
    );
    await fillVaultPin("111111", "654321");
    await pinForm.getByRole("button", { name: "حفظ رمز الخزنة الجديد", exact: true }).click();
    await pinForm.getByRole("alert").waitFor();
    assert.equal(vaultPinWrites.length, 0);
    await fillVaultPin("123456", "654321");
    failVaultPinWrite = true;
    await pinForm.getByRole("button", { name: "حفظ رمز الخزنة الجديد", exact: true }).click();
    await pinForm.getByRole("alert").waitFor();
    assert.deepEqual(vaultSettings, originalVaultSettings);
    await fillVaultPin("123456", "654321");
    await pinForm.getByRole("button", { name: "حفظ رمز الخزنة الجديد", exact: true }).click();
    await pinForm.getByText("تم تغيير رمز الخزنة بنجاح.", { exact: true }).waitFor();
    assert.equal(vaultPinWrites.length, 1);
    assert.equal(JSON.stringify(vaultEntries), originalVaultEntries);
    for (const input of await pinForm.locator("input").all())
      assert.equal(await input.inputValue(), "");
    await page.screenshot({ path: artifacts + "/vault-pin-settings-mobile.png", fullPage: true });
    await page.goto(`${baseUrl}/vault`);
    await page.getByRole("heading", { name: "فتح الخزنة", exact: true }).waitFor();
    for (const digit of "123456")
      await page.getByRole("button", { name: digit, exact: true }).click();
    await page
      .getByText("رمز الخزنة غير صحيح أو بيانات التشفير غير صالحة", { exact: true })
      .waitFor();
    await page.getByLabel("رمز الخزنة", { exact: true }).fill("۶۵۴۳۲۱");
    await page.getByText("حساب تجريبي", { exact: true }).waitFor();
    await page.getByRole("button", { name: "عرض", exact: true }).click();
    await page.getByText("Fixture-Password-Only", { exact: true }).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "فتح الخزنة", exact: true }).waitFor();
    for (const digit of "654321")
      await page.getByRole("button", { name: digit, exact: true }).click();
    await page.getByText("حساب تجريبي", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    // Exercise the installed-Android UI using a deterministic Capacitor bridge.
    // System permission screens themselves still require a real-device check.
    await context.addInitScript(() => {
      window.androidBridge = {};
      window.__nativeCalls = [];
      window.__nativeState = { display: "prompt", exact: false, overlay: false, floating: false };
      const plugins = {
        MemoFlowAppLock: ["getStatus", "lock", "unlock", "configure", "changePin"],
        MemoFlowAuth: ["getLaunchUrl", "addListener", "removeListener"],
        MemoFlowBackup: ["getStatus"],
        MemoFlowHandwriting: ["getStatus", "downloadModel", "deleteModel", "recognize", "cancel"],
        Filesystem: ["rmdir", "writeFile"],
        Share: ["canShare", "share"],
        MemoFlowFloating: ["checkPermission", "show", "hide"],
        MemoFlowDeviceSettings: ["openNotifications"],
        LocalNotifications: [
          "checkPermissions",
          "areEnabled",
          "requestPermissions",
          "checkExactNotificationSetting",
          "changeExactNotificationSetting",
          "getPending",
          "cancel",
          "schedule",
        ],
      };
      window.Capacitor = {
        PluginHeaders: Object.entries(plugins).map(([name, methods]) => ({
          name,
          methods: methods.map((method) => ({ name: method, rtype: "promise" })),
        })),
        nativePromise: async (plugin, method, options) => {
          window.__nativeCalls.push({ plugin, method, options });
          const state = window.__nativeState;
          if (plugin === "MemoFlowHandwriting") {
            if (method === "getStatus") return { supported: true, ready: state.inkReady || false, experimental: true, language: "ar" };
            if (method === "downloadModel") { state.inkReady = true; return {}; }
            if (method === "deleteModel") { state.inkReady = false; return {}; }
            if (method === "recognize") {
              if (state.holdInk) return new Promise((resolve) => { state.finishInk = resolve; });
              if (state.failInk) throw new Error("تعذر التعرف التجريبي");
              if (state.emptyInk) return { candidates: [], language: "ar" };
              return { candidates: ["قيد محاسبي ١٥٠٠ ريال", "قيد محاسبي 1500 ريال"], language: "ar" };
            }
            if (method === "cancel" && state.finishInk) { state.finishInk({ candidates: ["نتيجة متأخرة"], language: "ar" }); state.finishInk = null; }
            return {};
          }
          if (plugin === "Share" && method === "canShare") return { value: true };
          if (plugin === "Filesystem" && method === "writeFile") return { uri: "content://fixture/notebook.pdf" };
          if (plugin === "MemoFlowAppLock" && method === "changePin") {
            if (options.currentPin !== (state.appPin ?? "123456"))
              throw new Error("رمز التطبيق الحالي غير صحيح");
            state.appPin = options.newPin;
            return {};
          }
          if (plugin === "MemoFlowAppLock" && method === "getStatus")
            return { configured: true, unlocked: true, blockedUntil: 0 };
          if (plugin === "MemoFlowBackup") return { configured: false, enabled: false };
          if (plugin === "MemoFlowFloating") {
            if (method === "show") {
              state.overlay = true;
              state.floating = true;
            }
            if (method === "hide") state.floating = false;
            return { granted: state.overlay, running: state.floating };
          }
          if (plugin === "LocalNotifications") {
            if (method === "requestPermissions") state.display = "granted";
            if (method === "changeExactNotificationSetting") state.exact = true;
            if (method === "checkPermissions" || method === "requestPermissions")
              return { display: state.display };
            if (method === "areEnabled") return { value: state.display === "granted" };
            if (
              method === "checkExactNotificationSetting" ||
              method === "changeExactNotificationSetting"
            )
              return { exact_alarm: state.exact ? "granted" : "denied" };
            if (method === "getPending") return { notifications: [] };
          }
          return {};
        },
      };
    });
    await page.goto(`${baseUrl}/settings`);
    await page.bringToFront();
    await page.getByRole("heading", { name: "رمز فتح MemoFlow", exact: true }).waitFor();
    await page.getByRole("button", { name: "تغيير رمز التطبيق", exact: true }).click();
    const appPinForm = page.getByRole("form", { name: "تغيير رمز التطبيق", exact: true });
    await appPinForm.getByLabel("رمز التطبيق الحالي", { exact: true }).fill("123456");
    await appPinForm.getByLabel("رمز التطبيق الجديد", { exact: true }).fill("246810");
    await appPinForm.getByLabel("تأكيد رمز التطبيق الجديد", { exact: true }).fill("246810");
    await appPinForm.getByRole("button", { name: "حفظ رمز التطبيق الجديد", exact: true }).click();
    await appPinForm.getByText("تم تغيير رمز التطبيق بنجاح.", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__nativeState.appPin), "246810");
    assert.equal(
      await appPinForm.getByLabel("رمز التطبيق الحالي", { exact: true }).inputValue(),
      "",
    );
    await page.getByRole("button", { name: "تغيير رمز التطبيق", exact: true }).click();
    await page.evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    const notificationButton = page.getByRole("button", { name: /إشعارات التذكير/ });
    await notificationButton.click();
    await page.getByRole("button", { name: "تجربة إشعار", exact: true }).waitFor({ timeout: 5000 });
    await page.getByRole("button", { name: "تجربة إشعار", exact: true }).click();
    await page.waitForFunction(() =>
      window.__nativeCalls.some((call) => call.method === "schedule"),
    );
    assert.equal(
      await page.evaluate(
        () =>
          window.__nativeCalls.find((call) => call.method === "schedule").options.notifications[0]
            .isExactNotification,
      ),
      false,
    );
    await page
      .getByRole("button", { name: "السماح بالتذكير في موعده الدقيق", exact: true })
      .click();
    await page.waitForFunction(() => window.__nativeState.exact);
    await page.evaluate(() => {
      window.__nativeState.display = "denied";
      window.dispatchEvent(new Event("focus"));
    });
    await page.getByText("السماح بتنبيهات المهام على الهاتف", { exact: true }).waitFor();
    await notificationButton.click();
    await page.waitForFunction(() =>
      window.__nativeCalls.some(
        (call) => call.plugin === "MemoFlowDeviceSettings" && call.method === "openNotifications",
      ),
    );
    await page.getByRole("button", { name: "السماح وإظهار البطاقة", exact: true }).click();
    await page.getByRole("button", { name: "إخفاء البطاقة", exact: true }).waitFor();
    await page.getByRole("button", { name: "إخفاء البطاقة", exact: true }).click();
    await page.getByRole("button", { name: "إظهار البطاقة", exact: true }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "إضافة إلى الشاشة الرئيسية", exact: true }).count(),
      0,
    );
    await page.screenshot({ path: artifacts + "/settings-android-mobile.png", fullPage: true });
    await page
      .getByRole("navigation", { name: "التنقل الرئيسي" })
      .getByRole("link", { name: "المهام", exact: true })
      .click();
    await page.getByRole("button", { name: "خيارات البحث والتصفية", exact: true }).click();
    await page.getByRole("button", { name: "المكتملة", exact: true }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("list", { name: "بنود شراء المستلزمات", exact: true }).waitFor();
    await page
      .getByRole("dialog", { name: "تصفية المهام", exact: true })
      .waitFor({ state: "hidden" });
    await page.screenshot({ path: artifacts + "/tasks-android-mobile.png", fullPage: true });
    await page.goto(`${baseUrl}/vault`);
    await page.getByLabel("رمز الخزنة", { exact: true }).fill("654321");
    await page.getByText("حساب تجريبي", { exact: true }).waitFor();
    await page.goto(`${baseUrl}/notes/` + notes[0].id);
    await page.getByRole("button", { name: "تصدير صفحات الدفتر PDF", exact: true }).click();
    await page.waitForFunction(() => window.__nativeCalls.some((c) => c.plugin === "Share" && c.method === "share"));
    const pdfDelivery = await page.evaluate(() => ({
      file: window.__nativeCalls.find((c) => c.plugin === "Filesystem" && c.method === "writeFile").options,
      share: window.__nativeCalls.find((c) => c.plugin === "Share" && c.method === "share").options,
    }));
    assert.equal(Buffer.from(pdfDelivery.file.data, "base64").subarray(0, 8).toString(), "%PDF-1.7");
    assert.equal(pdfDelivery.file.encoding, undefined, "binary PDF must not be written as UTF-8 text");
    assert.deepEqual(pdfDelivery.share.files, ["content://fixture/notebook.pdf"]);
    assert.ok(!pdfDelivery.share.text.includes("مشفّرة"), "an ordinary exported PDF must not be described as encrypted");
    await page.getByRole("tab", { name: "أقلام", exact: true }).click();
    const originalStrokes = await page.locator("[data-notebook-paper] [data-stroke-id]").count();
    await page.getByRole("button", { name: "تحسين الخط والتعرف العربي", exact: true }).click();
    const handwritingDialog = page.getByRole("dialog");
    await handwritingDialog.getByRole("button", { name: "تنزيل نموذج العربية", exact: true }).click();
    await handwritingDialog.getByRole("button", { name: "اقتراح نص من الحبر", exact: true }).click();
    const reviewedInk=handwritingDialog.getByLabel("النص المقترح للكتابة", { exact: true });
    const reviewedValue="قيد محاسبي ١٥٠٠ ريال بعد المراجعة";
    await reviewedInk.fill(reviewedValue);
    const recognizeAgain=handwritingDialog.getByRole("button",{name:"اقتراح نص من الحبر",exact:true});
    for(const mode of ["failInk","emptyInk","holdInk"]){
      await page.evaluate(mode=>{window.__nativeState[mode]=true;},mode);
      page.once("dialog",dialog=>dialog.accept());
      await recognizeAgain.click();
      if(mode==="holdInk"){
        await page.waitForFunction(()=>typeof window.__nativeState.finishInk==="function");
        await handwritingDialog.getByRole("button",{name:"إلغاء التعرف الحالي",exact:true}).click();
      }
      await recognizeAgain.waitFor();
      assert.equal(await reviewedInk.inputValue(),reviewedValue,"unsuccessful recognition must preserve reviewed text");
      await page.evaluate(mode=>{window.__nativeState[mode]=false;},mode);
    }
    await handwritingDialog.getByRole("button",{name:"إزالة نموذج العربية من الجهاز",exact:true}).click();
    await handwritingDialog.getByRole("button",{name:"تنزيل نموذج العربية",exact:true}).waitFor();
    assert.equal(await reviewedInk.inputValue(),reviewedValue,"removing the model must not delete reviewed text");
    await handwritingDialog.getByRole("button",{name:"تنزيل نموذج العربية",exact:true}).click();
    await recognizeAgain.waitFor();
    await handwritingDialog.getByRole("button", { name: "حفظ صفحة بالنص المنسق", exact: true }).click();
    await page.getByRole("tab", { name: "صفحة 3", exact: true }).waitFor();
    await page.locator("[data-notebook-paper] .ProseMirror").getByText("قيد محاسبي ١٥٠٠ ريال بعد المراجعة", { exact: true }).waitFor();
    assert.ok(await page.locator("[data-notebook-paper] .ProseMirror span").evaluate((e) => getComputedStyle(e).fontFamily.includes("Aref Ruqaa")));
    await page.screenshot({ path: artifacts + "/handwriting-reviewed-native.png", fullPage: true });
    await page.getByRole("tab", { name: "صفحة 1", exact: true }).click();
    assert.equal(await page.locator("[data-notebook-paper] [data-stroke-id]").count(), originalStrokes, "reviewed text must preserve original ink");
    await page.getByRole("tab", { name: "أقلام", exact: true }).click();
    await page.getByRole("button", { name: "تحسين الخط والتعرف العربي", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "إزالة نموذج العربية من الجهاز", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "تنزيل نموذج العربية", exact: true }).click();
    await page.evaluate(() => { window.__nativeState.holdInk = true; });
    await page.getByRole("dialog").getByRole("button", { name: "اقتراح نص من الحبر", exact: true }).click();
    await page.getByRole("button", { name: "إغلاق التعرف على الخط", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.equal(await page.getByRole("tab", { name: /^صفحة [123]$/ }).count(), 3, "late recognition output cannot add a page after cancellation");
    await page.screenshot({ path: artifacts + "/handwriting-ink-preserved-native.png", fullPage: true });

    // This fixture changes a web SSR page into Android on the client. React's
    // expected SSR mismatch is absent from the real Android build (local SPA).
    assert.deepEqual(
      errors.filter(
        (message) => !message.startsWith("Hydration failed because the server rendered HTML"),
      ),
      [],
    );
    console.log(
      "PASS: mocked browser flows — navigation, readable sizes, bundled font, RTL dates, task order, settings, vault PIN change/wrong PIN/write failure/reload/data preservation, native app PIN change and vault security; no page errors.",
    );
  } catch (error) {
    if (page) {
      await page
        .screenshot({ path: artifacts + "/browser-failure.png", fullPage: true })
        .catch(() => {});
      console.error(
        "Browser state",
        await page
          .evaluate(() => ({
            platform: window.Capacitor?.getPlatform?.(),
            hidden: document.hidden,
            visibility: document.visibilityState,
            plugins: Object.keys(window.Capacitor?.Plugins || {}),
            state: window.__nativeState,
            calls: window.__nativeCalls
              ?.map(({ plugin, method }) => ({ plugin, method }))
              .slice(-20),
            messages: [...document.querySelectorAll("[data-sonner-toast]")].map(
              (node) => node.textContent,
            ),
          }))
          .catch(() => ({})),
      );
    }
    throw error;
  } finally {
    await browser?.close();
    server.kill("SIGTERM");
    writeFileSync(resolve(artifacts, "dev-server.log"), logs);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
