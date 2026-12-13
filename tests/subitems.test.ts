import { describe, expect, test } from "bun:test";
import { MAX_SUBITEM_DEPTH, parseOutline, buildTree, nodeProgress, subItemProgressPatch, subItemDetailsPatch, subItemLocalDate, subItemSchedulePatch, type SubItem , subItemWeightPatch} from "../src/lib/subitems";

describe("sub-item outlines", () => {
  test("preserves hierarchy for item types that support it", () => {
    expect(parseOutline("رئيسي\n  فرعي\n\tأعمق")).toEqual([
      { depth: 0, title: "رئيسي" },
      { depth: 1, title: "فرعي" },
      { depth: 1, title: "أعمق" },
    ]);
    expect(parseOutline(`${" ".repeat(30)}نهاية`)[0]?.depth).toBe(MAX_SUBITEM_DEPTH);
  });

  test("flattens task checklists and removes common checklist markers", () => {
    expect(parseOutline("- الأول\n  • الثاني\n\t[x] الثالث", true)).toEqual([
      { depth: 0, title: "الأول" },
      { depth: 0, title: "الثاني" },
      { depth: 0, title: "الثالث" },
    ]);
  });
});

describe("task checklist order", () => {
  const item = (
    id: string,
    priority: string,
    done: boolean,
    position: number,
    parent: string | null = null,
  ) =>
    ({
      id,
      priority,
      done,
      position,
      parent_item_id: parent,
      created_at: "2026-10-18T00:00:00Z",
    }) as SubItem;
  test("keeps incomplete items above completed items and orders each by priority", () => {
    const rows = [
      item("done-high", "high", true, 0),
      item("low", "low", false, 1),
      item("med", "med", false, 2),
      item("high", "high", false, 3),
      item("same-high", "high", false, 4),
    ];
    expect(buildTree(rows, true).map((row) => row.id)).toEqual([
      "high",
      "same-high",
      "med",
      "low",
      "done-high",
    ]);
    expect(rows.map((row) => row.id)).toEqual(["done-high", "low", "med", "high", "same-high"]);
    expect(
      buildTree(
        rows.map((row) => (row.id === "high" ? { ...row, done: true } : row)),
        true,
      ).map((row) => row.id),
    ).toEqual(["same-high", "med", "low", "done-high", "high"]);
  });
  test("preserves parent-child relationships and other modules' manual order", () => {
    const rows = [
      item("parent", "med", false, 0),
      item("child-done", "high", true, 0, "parent"),
      item("child-open", "low", false, 1, "parent"),
    ];
    expect(buildTree(rows, true)[0].children.map((row) => row.id)).toEqual([
      "child-open",
      "child-done",
    ]);
    expect(buildTree(rows)[0].children.map((row) => row.id)).toEqual(["child-done", "child-open"]);
  });
});

 test("detail patches preserve hierarchy and completion by editing descriptive fields only", () => {
  expect(subItemDetailsPatch(" وصف ", " ملاحظات ")).toEqual({ description: "وصف", notes: "ملاحظات" });
  expect(subItemDetailsPatch(" ", "")).toEqual({ description: null, notes: null });
});

 test("schedule edits preserve unchanged timestamps and reject reversed dates", () => {
  const item = { priority: "med", start_at: "2026-12-10T08:00:23Z", end_at: "2026-12-11T08:00:45Z" };
  const start = subItemLocalDate(item.start_at);
  const end = subItemLocalDate(item.end_at);
  expect(subItemSchedulePatch(item, "high", start, end)).toEqual({ ...item, priority: "high" });
  expect(subItemSchedulePatch(item, "med", "", "")).toEqual({ priority: "med", start_at: null, end_at: null });
  expect(() => subItemSchedulePatch(item, "med", end, start)).toThrow();
  expect(() => subItemSchedulePatch(item, "med", "invalid", end)).toThrow();
  expect(() => subItemSchedulePatch(item, "invalid", start, end)).toThrow();
});

 test("nested progress includes partial leaves without counting parents", () => {
  const row = (id: string, parent_item_id: string | null, progress: number, done = false) => ({ id, parent_item_id, progress, done }) as SubItem;
  const rows = [row("root", null, 0), row("branch", "root", 0), row("a", "branch", 50), row("b", "branch", 0, true), row("c", "root", 20)];
  expect(nodeProgress(rows, "root")).toEqual({ pct: 57, done: 1, total: 3 });
  expect(nodeProgress(rows, "branch")).toEqual({ pct: 75, done: 1, total: 2 });
  expect(nodeProgress([row("a", "b", 0), row("b", "a", 0)], "a")).toEqual({ pct: 0, done: 0, total: 0 });
  expect(nodeProgress([row("a", null, 150)], "a").pct).toBe(100);
});

 test("explicit progress synchronizes completion and preserves unchanged values", () => {
  const item = { progress: 0, done: false, done_at: null };
  expect(subItemProgressPatch(item, 40)).toEqual({ progress: 40, done: false, status: "in_progress", done_at: null });
  expect(subItemProgressPatch(item, 100, "now")).toEqual({ progress: 100, done: true, status: "done", done_at: "now" });
  expect(subItemProgressPatch({ progress: 100, done: true, done_at: "old" }, 100)).toEqual({});
  expect(() => subItemProgressPatch(item, 101)).toThrow();
  expect(() => subItemProgressPatch(item, 2.5)).toThrow();
});

 test("weighted leaves preserve counts and default to equal weights", () => {
  const row = (id: string, parent_item_id: string | null, progress: number, weight: number, parent_type = "note") => ({ id, parent_item_id, progress, done: false, meta: { progress_weight: weight }, parent_type }) as SubItem;
  const rows = [row("root", null, 0, 99), row("a", "root", 100, 3), row("b", "root", 0, 1)];
  expect(nodeProgress(rows, "root")).toEqual({ pct: 75, done: 0, total: 2 });
  expect(nodeProgress(rows.map(r => ({ ...r, parent_type: "task" })), "root").pct).toBe(50);
  expect(nodeProgress([rows[0], row("a", "root", 100, -1), rows[2]], "root").pct).toBe(50);
});

 test("weight editing preserves metadata and rejects invalid values", () => {
  const item = { parent_type: "note", meta: { custom: true } };
  expect(subItemWeightPatch(item, 1)).toEqual({});
  expect(subItemWeightPatch(item, 3)).toEqual({ meta: { custom: true, progress_weight: 3 } });
  expect(() => subItemWeightPatch(item, 0)).toThrow();
  expect(() => subItemWeightPatch(item, 101)).toThrow();
  expect(() => subItemWeightPatch({ ...item, parent_type: "task" }, 3)).toThrow();
});
