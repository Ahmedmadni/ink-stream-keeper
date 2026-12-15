import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const { sanitizeWindowState, resolveWindowOptions, captureWindowState, DEFAULT_BOUNDS } =
  createRequire(import.meta.url)("../electron/window-state.cjs");

const primary = { x: 0, y: 0, width: 1920, height: 1040 };
const secondary = { x: 1920, y: 0, width: 1280, height: 1024 };

describe("desktop window state", () => {
  test("restores valid bounds on a connected display", () => {
    const saved = { x: 100, y: 80, width: 1100, height: 760, maximized: false };
    expect(resolveWindowOptions(saved, [primary])).toEqual(saved);
    expect(
      resolveWindowOptions({ ...saved, x: 2100 }, [primary, secondary]).x,
    ).toBe(2100);
  });

  test("falls back to defaults when the saved display is gone", () => {
    const saved = { x: 4000, y: 200, width: 1100, height: 760, maximized: true };
    expect(resolveWindowOptions(saved, [primary])).toEqual({
      ...DEFAULT_BOUNDS,
      maximized: false,
    });
  });

  test("rejects corrupt or hostile saved state", () => {
    for (const raw of [
      null,
      undefined,
      "1280x820",
      [],
      { x: 0, y: 0, width: 100, height: 100 },
      { x: 0, y: 0, width: Number.NaN, height: 800 },
      { x: 0, y: 0, width: 999999, height: 800 },
      { x: "0", y: 0, width: 1280, height: 820 },
    ]) {
      expect(sanitizeWindowState(raw)).toBeNull();
      expect(resolveWindowOptions(raw, [primary]).width).toBe(DEFAULT_BOUNDS.width);
    }
  });

  test("capture keeps normal bounds and the maximized flag", () => {
    expect(captureWindowState({ x: 10.6, y: 20.2, width: 1000, height: 700 }, true)).toEqual({
      x: 11,
      y: 20,
      width: 1000,
      height: 700,
      maximized: true,
    });
  });

  test("main process wires persistence, crash recovery and theme background", () => {
    const main = readFileSync(new URL("../electron/main.cjs", import.meta.url), "utf8");
    expect(main).toContain("window-state.json");
    expect(main).toContain("render-process-gone");
    expect(main).toContain("shouldUseDarkColors");
    expect(main).toContain("getNormalBounds()");
  });
});

describe("native version consistency", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

  test("every native surface reports the same app version", () => {
    const appInfo = read("../src/lib/app-info.ts");
    const version = /APP_VERSION = "([^"]+)"/.exec(appInfo)?.[1];
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);

    const electronPackage = JSON.parse(read("../electron/package.json"));
    expect(electronPackage.version).toBe(version);
    expect(read("../electron/preload.cjs")).toContain(`version: "${version}"`);
    expect(read("../android/app/build.gradle")).toContain(`versionName "${version}"`);

    const verify = read("../.github/workflows/verify.yml");
    const zipVersions = [...verify.matchAll(/MemoFlow-(?:Web|Windows)-(\d+\.\d+\.\d+)\.zip/g)].map(
      (match) => match[1],
    );
    expect(zipVersions.length).toBeGreaterThan(0);
    expect(new Set(zipVersions)).toEqual(new Set([version]));
  });

  test("capacitor keeps the local bundle and the permanent app id", () => {
    const config = read("../capacitor.config.ts");
    expect(config).toContain('appId: "com.ahmedmadni.memoflow"');
    expect(config).not.toMatch(/server:\s*\{[^}]*url/);
  });
});
