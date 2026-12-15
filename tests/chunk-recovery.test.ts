import { describe, expect, test } from "bun:test";
import {
  CHUNK_RELOAD_COOLDOWN_MS,
  CHUNK_RELOAD_KEY,
  isChunkLoadError,
  recoverFromChunkError,
  shouldReloadForChunkError,
} from "../src/lib/chunk-recovery";

const chunkError = new Error(
  "Failed to fetch dynamically imported module: https://example.test/assets/notes-abc.js",
);

describe("stale chunk recovery", () => {
  test("recognizes bundler chunk failures across browsers", () => {
    expect(isChunkLoadError(chunkError)).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Loading chunk 42 failed"))).toBe(true);
    expect(isChunkLoadError(new Error("Unable to preload CSS for /assets/x.css"))).toBe(true);
    expect(isChunkLoadError(new Error("Network request failed"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });

  test("reloads once, then respects the cooldown", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    let reloads = 0;
    const reload = () => reloads++;
    const now = 1_000_000;

    expect(recoverFromChunkError(chunkError, { storage, reload, now })).toBe(true);
    expect(reloads).toBe(1);
    expect(store.get(CHUNK_RELOAD_KEY)).toBe(String(now));

    // Same failure right after the reload: do not loop.
    expect(recoverFromChunkError(chunkError, { storage, reload, now: now + 1000 })).toBe(false);
    expect(reloads).toBe(1);

    // A later deploy may reload again after the cooldown.
    expect(
      recoverFromChunkError(chunkError, {
        storage,
        reload,
        now: now + CHUNK_RELOAD_COOLDOWN_MS,
      }),
    ).toBe(true);
    expect(reloads).toBe(2);
  });

  test("never reloads for ordinary errors", () => {
    expect(shouldReloadForChunkError(new Error("boom"), null, Date.now())).toBe(false);
    let reloads = 0;
    expect(
      recoverFromChunkError(new Error("boom"), {
        storage: null,
        reload: () => reloads++,
      }),
    ).toBe(false);
    expect(reloads).toBe(0);
  });
});
