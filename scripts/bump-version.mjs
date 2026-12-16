#!/usr/bin/env node
/**
 * Bump the MemoFlow release version everywhere it is hardcoded.
 *
 * Usage:
 *   node scripts/bump-version.mjs 1.2.12          # set version, versionCode +1
 *   node scripts/bump-version.mjs 1.2.12 --check  # report only, write nothing
 *
 * The version lives in app-info, Electron package/preload, Android
 * versionName and the verify workflow artifact names. Editing them by hand
 * risks a release whose packages disagree; tests/native-window-state.test.ts
 * guards consistency, this script makes the bump atomic.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const VERSION_FILES = [
  "src/lib/app-info.ts",
  "electron/package.json",
  "electron/preload.cjs",
  "android/app/build.gradle",
  ".github/workflows/verify.yml",
  "tests/android-release.test.ts",
  "tests/desktop-smoke.cjs",
  "docs/WEB_RELEASE.txt",
];

export function isValidVersion(value) {
  return /^\d+\.\d+\.\d+$/.test(value);
}

/** Replace every occurrence of the old version; bump Android versionCode. */
export function bumpVersionText(text, from, to) {
  let next = text.split(from).join(to);
  next = next.replace(/versionCode (\d+)/, (_, code) => `versionCode ${Number(code) + 1}`);
  return next;
}

export function currentVersion(read = (file) => readFileSync(join(root, file), "utf8")) {
  const match = /APP_VERSION = "(\d+\.\d+\.\d+)"/.exec(read("src/lib/app-info.ts"));
  if (!match) throw new Error("APP_VERSION not found in src/lib/app-info.ts");
  return match[1];
}

function main() {
  const [target, flag] = process.argv.slice(2);
  if (!target || !isValidVersion(target)) {
    console.error("Usage: node scripts/bump-version.mjs <x.y.z> [--check]");
    process.exit(1);
  }
  const from = currentVersion();
  if (from === target) {
    console.error(`Version is already ${target}; nothing to do.`);
    process.exit(1);
  }
  // Two phases: verify every file first so a mismatch writes nothing.
  const planned = VERSION_FILES.map((file) => {
    const path = join(root, file);
    const before = readFileSync(path, "utf8");
    const after = bumpVersionText(before, from, target);
    if (before === after) {
      console.error(`${file}: version ${from} not found — aborting, no files written.`);
      process.exit(1);
    }
    return { file, path, after };
  });
  for (const { file, path, after } of planned) {
    if (flag !== "--check") writeFileSync(path, after);
    console.log(`${flag === "--check" ? "would update" : "updated"} ${file}`);
  }
  console.log(`MemoFlow ${from} -> ${target} (Android versionCode +1)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
