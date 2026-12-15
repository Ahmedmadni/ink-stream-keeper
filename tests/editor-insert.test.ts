import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  MAX_INLINE_IMAGE_BYTES,
  checkInlineImage,
  isSafeLinkHref,
  normalizeLinkUrl,
} from "../src/lib/editor-insert";

describe("inline image guard", () => {
  test("accepts common raster images within the size cap", () => {
    for (const type of ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]) {
      expect(checkInlineImage({ type, size: 1024 }).ok).toBe(true);
    }
    expect(checkInlineImage({ type: "image/png", size: MAX_INLINE_IMAGE_BYTES }).ok).toBe(true);
  });

  test("rejects script-bearing, unsupported and empty files", () => {
    expect(checkInlineImage({ type: "image/svg+xml", size: 1024 }).ok).toBe(false);
    expect(checkInlineImage({ type: "application/pdf", size: 1024 }).ok).toBe(false);
    expect(checkInlineImage({ type: "image/png", size: 0 }).ok).toBe(false);
  });

  test("rejects oversized images before they reach autosave drafts", () => {
    const check = checkInlineImage({ type: "image/jpeg", size: MAX_INLINE_IMAGE_BYTES + 1 });
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.message).toContain("مرفق");
  });
});

describe("link normalization", () => {
  test("keeps safe absolute links", () => {
    expect(normalizeLinkUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(normalizeLinkUrl("http://example.com")).toBe("http://example.com/");
    expect(normalizeLinkUrl("mailto:ahmed@example.com")).toBe("mailto:ahmed@example.com");
    expect(normalizeLinkUrl("tel:+966500000000")).toBe("tel:+966500000000");
  });

  test("adds https to bare domains", () => {
    expect(normalizeLinkUrl("example.com/notes")).toBe("https://example.com/notes");
    expect(normalizeLinkUrl("www.example.com")).toBe("https://www.example.com/");
  });

  test("rejects script-bearing and malformed links", () => {
    for (const raw of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox",
      "file:///etc/passwd",
      "https://",
      "not a url",
      "example",
      "",
      "   ",
    ]) {
      expect(normalizeLinkUrl(raw)).toBeNull();
    }
  });

  test("isSafeLinkHref only accepts complete safe hrefs", () => {
    expect(isSafeLinkHref("https://example.com")).toBe(true);
    expect(isSafeLinkHref("mailto:ahmed@example.com")).toBe(true);
    expect(isSafeLinkHref("javascript:alert(1)")).toBe(false);
    expect(isSafeLinkHref("example.com")).toBe(false);
  });
});

describe("editor wiring regressions", () => {
  const editor = readFileSync(new URL("../src/components/RichEditor.tsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");

  test("dictation is inserted as text, never parsed as HTML", () => {
    expect(editor).not.toContain("insertContent(t");
    expect(editor).not.toContain("insertContent(`${t}");
    expect(editor).toContain('type: "text"');
  });

  test("both toolbars share the guarded image and link insertion", () => {
    expect(editor.match(/insertImageFile\(editor, f/g)?.length).toBe(2);
    expect(editor.match(/promptForLink\(editor\)/g)?.length).toBe(2);
    expect(editor).toContain("validate: isSafeLinkHref");
  });

  test("table tools cover header rows and header columns", () => {
    expect(editor).toContain("toggleHeaderRow()");
    expect(editor).toContain("toggleHeaderColumn()");
    expect(editor).toContain("can().toggleHeaderColumn()");
  });

  test("wide tables scroll inside the editor instead of widening the page", () => {
    expect(styles).toContain(".prose-mf table");
    expect(styles).toMatch(/\.prose-mf table[\s\S]*?overflow-x: auto/);
  });

  test("font size and third heading level are reachable from the toolbars", () => {
    expect(editor).toContain("FontSize");
    expect(editor).toContain("setFontSize");
    expect(editor.match(/toggleHeading\(\{ level: 3 \}\)/g)?.length).toBe(2);
  });
});
