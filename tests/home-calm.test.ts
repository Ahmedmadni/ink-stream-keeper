import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const home = readFileSync(
  join(import.meta.dir, "..", "src/routes/_authenticated/index.tsx"),
  "utf8",
);

/**
 * Ahmed's design direction (2026-12-16): the home page must stay calm and
 * uncluttered, like professional tablet notes apps — notes are the content,
 * navigation lives in the app shell, sizes stay comfortable.
 */
describe("calm home page", () => {
  test("no duplicated section tiles, stats row or category grid", () => {
    expect(home).not.toContain("الأقسام الرئيسية");
    expect(home).not.toContain("ملخص اليوم");
    expect(home).not.toContain("التصنيفات");
    expect(home).not.toContain("useCategories");
  });

  test("recent notes and nearest tasks remain, with quiet plans/shopping links", () => {
    expect(home).toContain("آخر المذكرات");
    expect(home).toContain("المهام القريبة");
    expect(home).toContain('to="/plans"');
    expect(home).toContain('to="/purchases"');
  });

  test("comfortable professional sizes", () => {
    expect(home).toContain("text-[22px]"); // greeting
    expect(home).toContain("text-[15px]"); // note/task titles
    expect(home).toContain("text-[13px]"); // excerpts
    expect(home).not.toContain("min-h-44"); // oversized note cards
    expect(home).not.toContain("h-24"); // oversized tiles
  });
});

describe("calm notes page", () => {
  const notes = readFileSync(
    join(import.meta.dir, "..", "src/routes/_authenticated/notes.index.tsx"),
    "utf8",
  );

  test("short rounded cards with comfortable text sizes", () => {
    expect(notes).toContain("min-h-32");
    expect(notes).not.toContain("min-h-48");
    expect(notes).toContain("rounded-2xl");
    expect(notes).toContain("text-[15px]");
    expect(notes).toContain("text-[13px]");
  });

  test("search stays, as a quiet pill", () => {
    expect(notes).toContain("بحث في المذكرات");
    expect(notes).toContain("rounded-full border border-border bg-card px-4 py-2.5");
  });
});

describe("calm tasks, plans and purchases lists", () => {
  const read = (file: string) =>
    readFileSync(join(import.meta.dir, "..", "src/routes/_authenticated", file), "utf8");

  test("task cards are short and rounded with 15/13 text", () => {
    const tasks = read("tasks.index.tsx");
    expect(tasks).toContain("min-h-28");
    expect(tasks).not.toContain("min-h-40");
    expect(tasks).toContain("text-[15px]");
    expect(tasks).toContain("text-[13px]");
  });

  test("plan and purchase cards use borders, not heavy shadows", () => {
    for (const file of ["plans.index.tsx", "purchases.index.tsx"]) {
      const page = read(file);
      expect(page).toContain("rounded-2xl border border-border bg-card");
      expect(page).toContain("text-[15px] font-semibold");
    }
  });
});

describe("calm note page", () => {
  test("recorder and sub-items are collapsed, title is calm", () => {
    const note = readFileSync(
      join(import.meta.dir, "..", "src/routes/_authenticated/notes.$id.tsx"), "utf8");
    expect(note).toContain("<details");
    expect(note).toContain("تسجيل وتفريغ صوتي");
    expect(note).toContain("بنود الملاحظة");
    expect(note).toContain("text-[20px] font-semibold");
    expect(note).not.toContain("font-extrabold");
  });

  test("paper settings stay one icon away in the top bar", () => {
    const workspace = readFileSync(
      join(import.meta.dir, "..", "src/features/notebook/NotebookWorkspace.tsx"), "utf8");
    for (const label of ["خلفية الورقة", "حجم الورقة", "الاتجاه", "لون الخامة"]) {
      expect(workspace).toContain(label);
    }
    expect(workspace).toContain('["paper", "ورق", Layers]');
  });
});

describe("instant note, paper ready", () => {
  const read = (rel: string) => readFileSync(join(import.meta.dir, "..", rel), "utf8");

  test("add button creates the note immediately, no name/category form", () => {
    const list = read("src/routes/_authenticated/notes.index.tsx");
    expect(list).toContain("createNoteNow");
    expect(list).toContain('title: ""');
    expect(list).not.toContain('search={{ kind: "note" }}');
  });

  test("title is the first line and category is a menu on the note page", () => {
    const note = read("src/routes/_authenticated/notes.$id.tsx");
    expect(note).toContain('placeholder="العنوان"');
    expect(note).toContain('aria-label="تصنيف المذكرة"');
    expect(note).toContain("بدون تصنيف");
  });

  test("the notebook drawing tools are in the editor layout, not a floating panel", () => {
    const workspace = read("src/features/notebook/NotebookWorkspace.tsx");
    expect(workspace).toContain("data-notebook-drawing-strip");
    expect(workspace).toContain("flex-nowrap");
    expect(read("src/styles.css")).not.toContain('[data-notebook-dock="top"] > [data-tool-panel]');
  });
});

describe("paper ready instantly, no setup screen", () => {
  test("new notes are created as a ready lined A4 paper page", async () => {
    const { newNoteContent, parseNotebook } = await import("../src/features/notebook/model");
    const book = parseNotebook(newNoteContent());
    expect(book?.pages).toHaveLength(1);
    expect(book?.pages[0].paper).toBe("lined");
    expect(book?.pages[0].size).toBe("a4");
    const list = readFileSync(join(import.meta.dir, "..", "src/routes/_authenticated/notes.index.tsx"), "utf8");
    expect(list).toContain("content: newNoteContent()");
  });

  test("empty notes skip the conversion setup screen", () => {
    const workspace = readFileSync(join(import.meta.dir, "..", "src/features/notebook/NotebookWorkspace.tsx"), "utf8");
    expect(workspace).toContain("autoPaperStarted");
    expect(workspace).toContain('commit(fromLegacyNote(""))');
  });
});
