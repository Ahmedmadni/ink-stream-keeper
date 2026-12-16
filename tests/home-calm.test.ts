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
