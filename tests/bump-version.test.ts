import { describe, expect, test } from "bun:test";
// @ts-expect-error plain .mjs script without type declarations
import { bumpVersionText, currentVersion, isValidVersion, VERSION_FILES } from "../scripts/bump-version.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("release version bump", () => {
  test("validates semver-ish versions", () => {
    expect(isValidVersion("1.2.12")).toBe(true);
    expect(isValidVersion("1.2")).toBe(false);
    expect(isValidVersion("v1.2.3")).toBe(false);
    expect(isValidVersion("1.2.3-beta")).toBe(false);
  });

  test("replaces all occurrences and increments versionCode once", () => {
    const gradle = 'versionCode 17\nversionName "1.2.11"';
    expect(bumpVersionText(gradle, "1.2.11", "1.2.12")).toBe(
      'versionCode 18\nversionName "1.2.12"',
    );
    const workflow = "MemoFlow-Web-1.2.11.zip MemoFlow-Windows-1.2.11.zip";
    expect(bumpVersionText(workflow, "1.2.11", "2.0.0")).toBe(
      "MemoFlow-Web-2.0.0.zip MemoFlow-Windows-2.0.0.zip",
    );
  });

  test("every version file currently carries the app version", () => {
    const version = currentVersion();
    for (const file of VERSION_FILES) {
      const text = readFileSync(join(import.meta.dir, "..", file), "utf8");
      expect(text).toContain(version);
    }
  });
});
