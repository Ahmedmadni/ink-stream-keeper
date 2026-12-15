import { describe, expect, test } from "bun:test";
import { plainTextExcerpt, plainTextFromHtml } from "../src/lib/format";

describe("plain text extraction", () => {
  test("strips tags, collapses whitespace and decodes entities", () => {
    expect(plainTextFromHtml("<p>أهلا&nbsp;بالعالم</p><p>سطر &amp; آخر</p>")).toBe(
      "أهلا بالعالم سطر & آخر",
    );
    expect(plainTextFromHtml("<p>&lt;وسم&gt; &#x627;</p>")).toBe("<وسم> ا");
    expect(plainTextFromHtml("")).toBe("");
    expect(plainTextFromHtml("نص بلا وسوم")).toBe("نص بلا وسوم");
  });

  test("drops script and style bodies", () => {
    expect(
      plainTextFromHtml("<style>.x{color:red}</style><p>مرئي</p><script>alert(1)</script>"),
    ).toBe("مرئي");
  });

  test("excerpt stops at the requested length", () => {
    const html = `<p>${"كلمة ".repeat(500)}</p>`;
    const excerpt = plainTextExcerpt(html, 50);
    expect(excerpt.length).toBeLessThanOrEqual(50);
    expect(excerpt.startsWith("كلمة")).toBe(true);
  });

  test("excerpt skips multi-megabyte base64 image attributes", () => {
    const huge = "A".repeat(4 * 1024 * 1024);
    const html = `<p>قبل الصورة</p><img src="data:image/png;base64,${huge}" alt="x"><p>بعد الصورة</p>`;
    expect(plainTextExcerpt(html, 180)).toBe("قبل الصورة بعد الصورة");
    expect(plainTextFromHtml(html)).toBe("قبل الصورة بعد الصورة");
  });

  test("malformed markup does not throw or leak tag text", () => {
    expect(plainTextFromHtml("<p>نص <غير مغلق")).toBe("نص");
    expect(plainTextExcerpt("<p>نص</p>", 0)).toBe("");
  });
});
