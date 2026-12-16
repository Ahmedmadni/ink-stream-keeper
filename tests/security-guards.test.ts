import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

/**
 * Files allowed to use dangerouslySetInnerHTML without DOMPurify because the
 * markup is app-controlled, never user content:
 * - chart.tsx builds a <style> from the app's own chart config.
 * - science-art.tsx renders audited, locally bundled SVG artwork only.
 */
const APP_CONTROLLED = ["src/components/ui/chart.tsx", "src/features/notebook/science-art.tsx"];

describe("security guards", () => {
  test("user-content HTML sinks sanitize before rendering", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(join(root, "src"))) {
      const rel = file.slice(root.length + 1);
      const text = readFileSync(file, "utf8");
      if (!text.includes("dangerouslySetInnerHTML")) continue;
      if (APP_CONTROLLED.includes(rel)) continue;
      if (!/DOMPurify\.sanitize|safePageHtml/.test(text)) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });

  test("dependabot watches dependencies and actions weekly", () => {
    const config = readFileSync(join(root, ".github/dependabot.yml"), "utf8");
    expect(config).toContain('package-ecosystem: "npm"');
    expect(config).toContain('package-ecosystem: "github-actions"');
    expect(config).toContain('interval: "weekly"');
  });

  test("signing material and env files stay out of git", () => {
    const ignore = readFileSync(join(root, ".gitignore"), "utf8");
    for (const pattern of ["*.jks", "*.keystore", "keystore.properties", ".env"])
      expect(ignore).toContain(pattern);
  });
});
