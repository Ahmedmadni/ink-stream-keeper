const { chromium } = require("playwright");
const { readFileSync, mkdirSync, writeFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const root = resolve(__dirname, "..");
const artifacts = resolve(root, ".qa-results");
mkdirSync(artifacts, { recursive: true });
const baseUrl = "http://127.0.0.1:4174";
const url = readFileSync(resolve(root, ".env"), "utf8").match(
  /^VITE_SUPABASE_URL=["']?([^"'\n]+)/m,
)[1];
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
  .map((value) =>
    Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url"),
  )
  .join(".");
const session = {
  access_token: jwt,
  refresh_token: "fixture-refresh",
  token_type: "bearer",
  expires_at: exp,
  expires_in: 3600,
  user,
};
let serverNote = {
  id: "note-a",
  user_id: user.id,
  title: "عنوان المذكرة",
  content: "<p>النص الأصلي</p>",
  pinned: false,
  favorite: false,
  category_id: null,
  emoji: null,
  archived: false,
  created_at: "2026-10-11T00:00:00Z",
  updated_at: "2026-10-11T00:00:00Z",
};
const created = [];
const favorite = { ...serverNote, id: "note-favorite", favorite: true, title: "دفتر المراجعة", content: "<p>مراجعة محاضرة الاقتصاد</p>" };
function twoPagePdf() {
  const streams = [
    "0.12 0.4 0.7 rg 20 165 160 50 re f 0 0 0 rg BT /F1 16 Tf 20 260 Td (Study notes) Tj ET",
    "0.8 0.2 0.2 rg 30 80 100 50 re f 0 0 0 rg BT /F1 16 Tf 30 160 Td (Page two) Tj ET",
  ];
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>",
    ...streams.map((stream) => `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  return Buffer.from(pdf + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}
const decodeNotebook = (content) => JSON.parse(Buffer.from(/data-json="([^"]+)/.exec(content)[1], "base64").toString());
let revision = 0;
const nextTime = () => new Date(Date.UTC(2026, 9, 11, 0, 0, ++revision)).toISOString();
const patchCalls = [];
let mode = "hold",
  activeUser = user,
  holdPdfSave,
  releaseFirst;
const firstResponse = new Promise((resolve) => {
  releaseFirst = resolve;
});
const until = async (predicate) => {
  const deadline = Date.now() + 15000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error("Condition timed out");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

(async () => {
  const app = spawn(
    process.execPath,
    [
      resolve(root, "node_modules/vite/bin/vite.js"),
      "dev",
      "--host",
      "127.0.0.1",
      "--port",
      "4174",
      "--strictPort",
    ],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"] },
  );
  let logs = "",
    browser, page;
  app.stdout.on("data", (data) => (logs += data));
  app.stderr.on("data", (data) => (logs += data));
  try {
    const deadline = Date.now() + 30000;
    while (true) {
      try {
        if ((await fetch(baseUrl)).ok) break;
      } catch {}
      if (Date.now() > deadline) throw Error("Dev server did not start");
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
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
      viewport: { width: 390, height: 844 },
      timezoneId: "Asia/Riyadh",
    });
    await context.addInitScript(
      ({ key, session }) => localStorage.setItem(key, JSON.stringify(session)),
      { key: `sb-${new URL(url).hostname.split(".")[0]}-auth-token`, session },
    );
    await context.route("**/*", async (route) => {
      const request = route.request(),
        parsed = new URL(request.url());
      if (parsed.origin === baseUrl) return route.continue();
      if (parsed.origin !== origin) return route.abort();
      if (parsed.pathname.startsWith("/auth/v1/"))
        return route.fulfill({ json: parsed.pathname.endsWith("/user") ? activeUser : session });
      if (parsed.pathname.startsWith("/rest/v1/")) {
        const table = parsed.pathname.split("/").pop();
        if (table === "profiles")
          return route.fulfill({ json: { id: user.id, display_name: "أحمد", theme: "light" } });
        if (table === "notes") {
          if (request.method() === "POST") {
            const note = { ...serverNote, ...request.postDataJSON(), pinned: false, id: `note-created-${created.length + 1}` };
            created.push(note);
            if (holdPdfSave && note.title === "ورقة دراسة") await holdPdfSave;
            return route.fulfill({ json: note });
          }
          if (request.method() === "PATCH") {
            const patch = request.postDataJSON();
            patchCalls.push({ patch, expected: parsed.searchParams.get("updated_at") });
            assert.equal(parsed.searchParams.get("user_id"), `eq.${user.id}`);
            if (mode === "hold" && patchCalls.length === 1) await firstResponse;
            if (mode === "fail") return route.abort("failed");
            const createdNote = created.find((note) => `eq.${note.id}` === parsed.searchParams.get("id"));
            if (createdNote) {
              if (parsed.searchParams.get("updated_at") !== `eq.${createdNote.updated_at}`) return route.fulfill({ json: null });
              Object.assign(createdNote, patch, { updated_at: nextTime() });
              return route.fulfill({ json: { title: createdNote.title, content: createdNote.content, updated_at: createdNote.updated_at } });
            }
            if (parsed.searchParams.get("updated_at") !== `eq.${serverNote.updated_at}`)
              return route.fulfill({ json: null });
            serverNote = { ...serverNote, ...patch, updated_at: nextTime() };
            return route.fulfill({
              json: {
                title: serverNote.title,
                content: serverNote.content,
                updated_at: serverNote.updated_at,
              },
            });
          }
          const id = parsed.searchParams.get("id")?.slice(3);
          const list = [serverNote, favorite, ...created];
          return route.fulfill({ json: id ? list.find((n) => n.id === id) ?? null : list });
        }
        return route.fulfill({ json: [] });
      }
      return route.abort();
    });
    page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(baseUrl + "/notes/note-a");
    const editor = page.locator('.tiptap[contenteditable="true"]');
    await editor.waitFor();
    await editor.fill("التعديل الأول");
    await until(() => patchCalls.length === 1);
    await editor.fill("التعديل الأحدث أثناء الحفظ");
    await page.getByRole("textbox", { name: "عنوان الملاحظة" }).fill("عنوان أحدث");
    await page.waitForTimeout(900); // More than debounce: there must still be only one in-flight write.
    assert.equal(patchCalls.length, 1);
    mode = "ok";
    releaseFirst();
    await page.getByText("تم الحفظ في الخادم", { exact: true }).waitFor();
    assert.equal(patchCalls.length, 2);
    assert.ok(serverNote.content.includes("التعديل الأحدث أثناء الحفظ"));
    assert.equal(serverNote.title, "عنوان أحدث");
    assert.equal(await editor.innerText(), "التعديل الأحدث أثناء الحفظ");

    mode = "fail";
    await editor.fill("مسودة تستعاد بعد انقطاع الاتصال");
    await page.getByRole("button", { name: "إعادة محاولة الحفظ" }).waitFor();
    await page.reload();
    await editor.waitFor();
    assert.equal(await editor.innerText(), "مسودة تستعاد بعد انقطاع الاتصال");
    await page.getByRole("button", { name: "إعادة محاولة الحفظ" }).waitFor();
    await page.screenshot({ path: resolve(artifacts, "note-local-draft.png"), fullPage: true });
    mode = "ok";
    await page.getByRole("button", { name: "إعادة محاولة الحفظ" }).click();
    await page.getByText("تم الحفظ في الخادم", { exact: true }).waitFor();
    assert.ok(serverNote.content.includes("مسودة تستعاد بعد انقطاع الاتصال"));
    assert.equal(
      await page.evaluate(
        () =>
          Object.keys(localStorage).filter((key) => key.startsWith("memoflow.note-draft.v1:"))
            .length,
      ),
      0,
    );

    serverNote = {
      ...serverNote,
      title: "عنوان من جهاز آخر",
      content: "<p>نسخة جهاز آخر</p>",
      updated_at: nextTime(),
    };
    await editor.fill("نسختي التي لا أريد فقدانها");
    await page.getByRole("heading", { name: "تغيّرت نسخة المذكرة على الخادم" }).waitFor();
    assert.equal(serverNote.content, "<p>نسخة جهاز آخر</p>");
    await page.reload();
    await editor.waitFor();
    await page.getByRole("heading", { name: "تغيّرت نسخة المذكرة على الخادم" }).waitFor();
    assert.equal(await editor.innerText(), "نسختي التي لا أريد فقدانها");
    await page.getByText("عرض نسخة الخادم", { exact: true }).click();
    assert.ok(await page.getByText("نسخة جهاز آخر", { exact: true }).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: resolve(artifacts, "note-conflict.png"), fullPage: true });
    await page.getByRole("button", { name: "استبدال نسخة الخادم بمسودتي" }).click();
    await page.getByText("تم الحفظ في الخادم", { exact: true }).waitFor();
    assert.ok(serverNote.content.includes("نسختي التي لا أريد فقدانها"));

    serverNote = { ...serverNote, pinned: true, updated_at: nextTime() };
    const beforeMetadata = patchCalls.length;
    await page.getByRole("textbox", { name: "عنوان الملاحظة" }).fill("عنوان بعد تحديث التثبيت");
    await page.getByText("تم الحفظ في الخادم", { exact: true }).waitFor();
    assert.equal(patchCalls.length, beforeMetadata + 2);
    assert.equal(serverNote.pinned, true);

    await editor.fill("نص آخر محفوظ");
    await page.getByText("تم الحفظ في الخادم", { exact: true }).waitFor();
    serverNote = { ...serverNote, content: "<p>نسختي التي لا أريد فقدانها</p>", updated_at: nextTime() };
    await editor.fill("تعديل محلي سأختار تجاهله");
    await page.getByRole("heading", { name: "تغيّرت نسخة المذكرة على الخادم" }).waitFor();
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "استخدام نسخة الخادم" }).click();
    await page.getByText("محفوظة في الخادم", { exact: true }).waitFor();
    assert.equal(await editor.innerText(), "نسختي التي لا أريد فقدانها");
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("memoflow.note-draft.v1:")).length), 0);

    // An identity change during the debounce must not write using another account.
    activeUser = { ...user, id: "22222222-2222-4222-8222-222222222222" };
    const beforeIdentity = patchCalls.length;
    await editor.fill("مسودة الحساب الأول فقط");
    await page.getByRole("button", { name: "إعادة محاولة الحفظ" }).waitFor();
    assert.equal(patchCalls.length, beforeIdentity);
    assert.equal(await editor.innerText(), "مسودة الحساب الأول فقط");
    activeUser = user;
    mode = "fail";
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("memoflow.note-draft.v1:"))
          throw new DOMException("quota", "QuotaExceededError");
        return original.call(this, key, value);
      };
    });
    await editor.fill("نص يبقى ظاهرًا عند امتلاء التخزين");
    await page.getByText(/تعذر حفظ المسودة على هذا الجهاز/).waitFor();
    assert.equal(await editor.innerText(), "نص يبقى ظاهرًا عند امتلاء التخزين");
    page.once("dialog", dialog => dialog.dismiss());
    await page.getByRole("link", { name: "العودة للمذكرات", exact: true }).click();
    assert.equal(new URL(page.url()).pathname, "/notes/note-a");
    assert.equal(await editor.innerText(), "نص يبقى ظاهرًا عند امتلاء التخزين");
    assert.deepEqual(errors, []);

    // Use a fresh page so the previous quota and unload fixtures aren't reused.
    page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    mode = "ok";
    await page.goto(baseUrl + "/notes");
    const search = page.getByRole("searchbox", { name: "بحث في المذكرات" });
    const cards = page.getByRole("link").filter({ has: page.getByRole("heading", { name: "دفتر المراجعة" }) });
    await cards.waitFor();
    await page.screenshot({ path: resolve(artifacts, "freenotes-library-mobile.png") });
    await page.getByRole("button", { name: "عرض القائمة" }).click();
    assert.equal(await page.getByText("مراجعة محاضرة الاقتصاد", { exact: true }).count(), 1);
    await page.getByRole("button", { name: "المفضلة", exact: true }).click();
    await page.getByText("1 مذكرة", { exact: true }).waitFor();
    await search.fill("اقتصاد");
    assert.equal(await cards.count(), 1);
    await search.fill("شيء لا يطابق");
    await page.getByText("لا توجد مذكرات مفضلة مطابقة.", { exact: true }).waitFor();
    await search.fill("");
    await page.getByRole("button", { name: "المفضلة", exact: true }).click();
    await page.getByRole("button", { name: "قوالب الورق" }).click();
    await page.screenshot({ path: resolve(artifacts, "freenotes-templates-mobile.png"), animations: "disabled" });
    await page.getByRole("button", { name: "قالب نقاط" }).click();
    await page.waitForURL("**/notes/note-created-1");
    await page.locator('[data-notebook-paper="dots"]').waitFor();
    assert.equal(decodeNotebook(created[0].content).pages[0].paper, "dots");
    await page.getByRole("link", { name: "العودة للمذكرات", exact: true }).click();
    await page.getByRole("button", { name: "استيراد PDF", exact: true }).click();
    const input = page.getByLabel("ملف PDF", { exact: true });
    // Delay the first module load so cancellation is deterministic.
    let pdfModuleRequested = false;
    let releasePdfModule;
    const pdfModuleGate = new Promise((resolve) => { releasePdfModule = resolve; });
    await page.route(/\/features\/notebook\/pdf-import\.ts(?:\?|$)/, async (route) => {
      pdfModuleRequested = true;
      await pdfModuleGate;
      await route.continue();
    }, { times: 1 });
    await input.setInputFiles({ name: "ملف ملغى.pdf", mimeType: "application/pdf", buffer: twoPagePdf() });
    const importDialog = page.getByRole("dialog", { name: "استيراد PDF للكتابة عليه" });
    await until(() => pdfModuleRequested);
    await importDialog.getByText("جارٍ تجهيز الملف…", { exact: true }).waitFor();
    assert.ok(await importDialog.getByText("ملف ملغى.pdf", { exact: true }).isVisible());
    await page.mouse.click(5, 5); // A stray tap must not cancel work in progress.
    assert.ok(await importDialog.isVisible());
    const cancelPdf = importDialog.getByRole("button", { name: "إلغاء الاستيراد" });
    await cancelPdf.waitFor();
    await page.screenshot({ path: resolve(artifacts, "pdf-import-mobile-preparing.png"), animations: "disabled" });
    await cancelPdf.click();
    await importDialog.waitFor({ state: "hidden" });
    releasePdfModule();

    await page.getByRole("button", { name: "استيراد PDF", exact: true }).click();
    await input.waitFor();
    assert.ok(await input.isEnabled());
    await input.setInputFiles({ name: "invalid.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") });
    await page.getByText("الملف المختار ليس PDF صالحًا.", { exact: true }).waitFor();
    assert.equal(created.length, 1);
    let releasePdfSave;
    holdPdfSave = new Promise((resolve) => { releasePdfSave = resolve; });
    await input.setInputFiles({ name: "ورقة دراسة.pdf", mimeType: "application/pdf", buffer: twoPagePdf() });
    await importDialog.getByText("جارٍ حفظ المذكرة…", { exact: true }).waitFor();
    assert.ok(await importDialog.getByText("ورقة دراسة.pdf", { exact: true }).isVisible());
    await until(() => created.some((note) => note.title === "ورقة دراسة"));
    assert.deepEqual(created.map((note) => note.title), ["", "ورقة دراسة"]);
    assert.ok(await cancelPdf.isDisabled());
    await page.keyboard.press("Escape");
    assert.ok(await importDialog.isVisible());
    await page.screenshot({ path: resolve(artifacts, "pdf-import-mobile-saving.png"), animations: "disabled" });
    releasePdfSave();
    await page.waitForURL("**/notes/note-created-2");
    const images = decodeNotebook(created[1].content).pages;
    assert.equal(created[1].title, "ورقة دراسة");
    assert.deepEqual(images.map((p) => p.orientation), ["portrait", "landscape"]);
    const image = page.getByAltText("صفحة PDF 1", { exact: true });
    await image.waitFor();
    assert.ok(await image.evaluate(async (img) => { await img.decode(); return img.naturalWidth > 100; }));
    assert.equal(await page.getByText(/النص يتجاوز مساحة هذه الورقة/).count(), 0);
    const hasDarkText = await image.evaluate((img) => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const context = canvas.getContext("2d");
      context.drawImage(img, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, Math.floor(canvas.height / 5));
      return data.some((red, index) => index % 4 === 0 && red < 95 && data[index + 1] < 95 && data[index + 2] < 95);
    });
    assert.ok(hasDarkText, "unembedded standard font survives rasterization");
    const focus = page.getByRole("button", { name: "وضع التركيز", exact: true });
    await page.getByRole("button", { name: "مظلل مباشر", exact: true }).click();
    await focus.click();
    const toolbar = page.getByRole("group", { name: "أدوات الرسم", exact: true });
    const tool = (name) => toolbar.getByRole("button", { name, exact: true });
    const strip = toolbar.locator("[data-notebook-drawing-strip]");
    const assertIconLayout = async (width, mustScroll) => {
      await page.setViewportSize({ width, height: 900 });
      const layout = await strip.evaluate((el) => {
        const buttons = [...el.querySelectorAll("button")];
        const center = (button) => { const box = button.getBoundingClientRect(); return box.y + box.height / 2; };
        return {
          direction: getComputedStyle(el).direction,
          oneRow: buttons.every((button) => Math.abs(center(button) - center(buttons[0])) < 2),
          iconTargets: buttons.every((button) => !button.textContent.trim() && button.querySelector("svg") &&
            button.offsetWidth >= 44 && button.offsetHeight >= 44 && button.getAttribute("aria-label")),
          scrolls: el.scrollWidth > el.clientWidth + 2,
        };
      });
      assert.deepEqual(layout, { direction: "rtl", oneRow: true, iconTargets: true, scrolls: mustScroll },
        `single icon row with 44px targets at ${width}px`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.ok((await tool("قلم").boundingBox()).x > (await tool("تحديد وتحريك").boundingBox()).x);
    };
    const panel = page.locator("[data-pen-panel]");
    const paper = page.locator("[data-notebook-page-column]");
    const assertInFlow = async () => {
      const stripHeader = strip.locator("xpath=ancestor::header");
      const paperTop = (await paper.boundingBox()).y;
      assert.equal(await stripHeader.count(), 1, "drawing strip is part of the editor header");
      if (await panel.isVisible()) {
        assert.equal(await panel.evaluate((el) => getComputedStyle(el).position), "static");
        const details = await panel.boundingBox();
        assert.ok(details.y + details.height <= paperTop + 1, "expanded controls do not overlay the paper");
      }
    };
    await assertIconLayout(320, true);
    await assertInFlow();
    await tool("قلم").click();
    assert.equal(await tool("إظهار إعدادات القلم").getAttribute("aria-expanded"), "false");
    assert.ok(await tool("تراجع الرسم").isDisabled());
    assert.ok(await tool("إعادة الرسم").isDisabled());
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.mouse.move(2, 2);
    await page.screenshot({ path: resolve(artifacts, "notebook-strip-320.png"), animations: "disabled" });
    await assertIconLayout(390, true);
    await page.screenshot({ path: resolve(artifacts, "notebook-strip-390-start.png"), animations: "disabled" });
    const clipped = (el) => {
      const button = el.getBoundingClientRect(), rail = el.closest("[data-notebook-drawing-strip]").getBoundingClientRect();
      return button.left < rail.left + 1 || button.right > rail.right - 1;
    };
    const palette = tool("فتح باليتة ألوان القلم");
    assert.ok(await palette.evaluate(clipped), "palette starts beyond the visible portion at 390px");
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    const hit = await strip.boundingBox();
    const swipe = async (from, to) => {
      const y = Math.round(hit.y + hit.height / 2), x = (ratio) => Math.round(hit.x + hit.width * ratio);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x(from), y }] });
      for (let i = 1; i <= 9; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x(from + (to - from) * i / 9), y }] });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await swipe(.14, .91);
    await tool("العودة لبداية أدوات الرسم").waitFor({ timeout: 5000 });
    assert.ok(!(await palette.evaluate(clipped)), "a native RTL swipe reveals the palette icon");
    assert.equal(await palette.getAttribute("aria-expanded"), "false", "a swipe does not activate a control");
    await page.screenshot({ path: resolve(artifacts, "notebook-strip-390-swiped.png"), animations: "disabled" });
    await swipe(.91, .14);
    await page.waitForFunction(() => Math.abs(document.querySelector("[data-notebook-drawing-strip]").scrollLeft) < 2);
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await cdp.detach();
    const pen = tool("قلم");
    await page.getByRole("button", { name: "تصدير صفحات الدفتر PDF", exact: true }).focus();
    await page.keyboard.press("Tab");
    assert.equal(await pen.evaluate(el => el === document.activeElement), true);
    await page.getByRole("tooltip", { name: "قلم", exact: true }).waitFor({ timeout: 5000 });
    await page.keyboard.press("Escape");
    for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    assert.equal(await tool("تحديد وتحريك").getAttribute("aria-pressed"), "true");
    await page.keyboard.press("Tab"); // Disabled undo/redo are skipped.
    await page.keyboard.press("Tab"); // Settings, clipped at the initial scroll position.
    assert.equal(await tool("إظهار إعدادات القلم").evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("Enter");
    assert.equal(await tool("طي إعدادات القلم").getAttribute("aria-expanded"), "true");
    await page.getByLabel("تفعيل عتامة الحبر التجريبية", { exact: true }).scrollIntoViewIfNeeded();
    await assertInFlow();
    await tool("طي إعدادات القلم").click();
    await palette.click();
    const colors = page.getByRole("region", { name: "باليتة ألوان القلم", exact: true });
    await colors.getByRole("group", { name: "عائلات ألوان القلم" }).waitFor();
    assert.equal(await colors.evaluate(el => getComputedStyle(el).position), "static");
    await assertInFlow();
    await colors.getByRole("button", { name: "أسود #000000", exact: true }).click();
    assert.equal(await palette.getAttribute("aria-expanded"), "false");
    assert.equal(await palette.evaluate(el => el === document.activeElement), true);
    await tool("العودة لبداية أدوات الرسم").click();
    await page.waitForFunction(() => Math.abs(document.querySelector("[data-notebook-drawing-strip]").scrollLeft) < 2);
    await assertIconLayout(1280, false);
    await tool("قلم").click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await assertInFlow();
    await page.mouse.move(2, 2);
    await page.screenshot({ path: resolve(artifacts, "notebook-strip-wide.png"), animations: "disabled" });
    const dock = tool("لوحة أدوات جانبية");
    await dock.click();
    assert.equal(await dock.getAttribute("aria-pressed"), "true");
    await page.locator('[data-notebook-dock="side"]').waitFor();
    await assertIconLayout(1280, true);
    await dock.click();
    await page.setViewportSize({ width: 390, height: 844 });
    await focus.click();
    await page.getByRole("button", { name: "مظلل مباشر" }).click();
    const drawing = page.getByRole("img", { name: "مساحة الرسم بالقلم" });
    await drawing.waitFor();
    await drawing.scrollIntoViewIfNeeded();
    const box = await drawing.boundingBox();
    await page.mouse.move(box.x + box.width * .22, box.y + box.height * .30);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .73, box.y + box.height * .32, { steps: 10 });
    await page.mouse.up();
    await page.getByText("تم الحفظ في الخادم", { exact: true }).waitFor();
    assert.equal(decodeNotebook(created[1].content).pages[0].strokes[0].tool, "highlighter");
    assert.equal(await page.getByRole("button", { name: "مظلل مباشر" }).getAttribute("aria-pressed"), "true");
    await page.screenshot({ path: resolve(artifacts, "freenotes-editor-mobile.png"), animations: "disabled" });
    await page.getByRole("button", { name: "الصفحة التالية" }).click();
    await page.getByAltText("صفحة PDF 2", { exact: true }).waitFor();
    assert.equal(await page.getByText(/النص يتجاوز مساحة هذه الورقة/).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: resolve(artifacts, "freenotes-editor-desktop.png"), animations: "disabled" });
    await page.reload();
    await page.getByAltText("صفحة PDF 1", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS: Freenotes-inspired library, templates, PDF cancel/save isolation, invalid PDF rejection, two-page raster import, editor toolbar, pagination, responsive layout, and reopen.");
    console.log(
      "PASS: note editor — serialized delayed writes, newer input retained, failed write/reload/retry, conflict/reload/explicit resolution, metadata CAS retry, identity guard, quota warning.",
    );
  } catch (error) {
    if (page) { await page.screenshot({ path: resolve(artifacts, "note-failure.png"), fullPage: true }).catch(() => {}); writeFileSync(resolve(artifacts, "note-failure.html"), await page.content().catch(() => "")); }
    throw error;
  } finally {
    await browser?.close();
    app.kill("SIGTERM");
    writeFileSync(resolve(artifacts, "note-server.log"), logs);
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
