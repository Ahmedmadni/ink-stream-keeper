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
