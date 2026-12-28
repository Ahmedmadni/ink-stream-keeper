import { expect, test } from "bun:test";
import { clampPage, clearLastPage, pagePositionKey, readLastPage, writeLastPage } from "../src/features/notebook/page-position";

function store(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

test("the stopped page is remembered per account and note, not shared", () => {
  const storage = store();
  writeLastPage(storage, "user-1:note-a", 3);
  writeLastPage(storage, "user-1:note-b", 0);
  expect(readLastPage(storage, "user-1:note-a")).toBe(3);
  expect(readLastPage(storage, "user-1:note-b")).toBe(0);
  expect(readLastPage(storage, "user-2:note-a")).toBeNull();
  expect(pagePositionKey("user-1:note-a")).toBe("memoflow.page-position.v1:user-1:note-a");
});

test("a stored page beyond the current count falls back to the last page", () => {
  expect(clampPage(5, 2)).toBe(1);
  expect(clampPage(1, 2)).toBe(1);
  expect(clampPage(0, 1)).toBe(0);
  expect(clampPage(4, 0)).toBe(0);
});

test("damaged or foreign values are rejected instead of breaking the editor", () => {
  expect(() => readLastPage(store({ [pagePositionKey("s")]: "not json" }), "s")).toThrow();
  expect(() => readLastPage(store({ [pagePositionKey("s")]: '{"version":1,"page":-2}' }), "s")).toThrow();
  expect(() => readLastPage(store({ [pagePositionKey("s")]: '{"version":1,"page":1,"extra":true}' }), "s")).toThrow();
  expect(() => readLastPage(store({ [pagePositionKey("s")]: "x".repeat(80) }), "s")).toThrow();
  expect(() => readLastPage(store(), "")).toThrow();
  expect(() => writeLastPage(store(), "s", 1.5)).toThrow();
});

test("clearing forgets only that note's position", () => {
  const storage = store();
  writeLastPage(storage, "user-1:note-a", 2);
  writeLastPage(storage, "user-1:note-b", 1);
  clearLastPage(storage, "user-1:note-a");
  expect(readLastPage(storage, "user-1:note-a")).toBeNull();
  expect(readLastPage(storage, "user-1:note-b")).toBe(1);
});
