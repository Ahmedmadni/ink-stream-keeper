import { describe, expect, test } from "bun:test";
import { parseLocalizedNumber, parseNonNegativeAmount } from "../src/lib/numbers";

describe("localized number parsing", () => {
  test("parses western and Arabic digits", () => {
    expect(parseLocalizedNumber("500")).toBe(500);
    expect(parseLocalizedNumber("٥٠٠")).toBe(500);
    expect(parseLocalizedNumber("۱۲٫۵")).toBe(12.5);
    expect(parseLocalizedNumber("١٢٫٥")).toBe(12.5);
    expect(parseLocalizedNumber("2")).toBe(2);
    expect(parseLocalizedNumber("٢")).toBe(2);
  });

  test("parses decimal commas and thousands separators", () => {
    expect(parseLocalizedNumber("12,5")).toBe(12.5);
    expect(parseLocalizedNumber("1,250")).toBe(1250);
    expect(parseLocalizedNumber("1,250.75")).toBe(1250.75);
    expect(parseLocalizedNumber("١٬٢٥٠")).toBe(1250);
    expect(parseLocalizedNumber("1,250,000")).toBe(1250000);
  });

  test("strips spaces and currency suffixes", () => {
    expect(parseLocalizedNumber(" 500 ر.س ")).toBe(500);
    expect(parseLocalizedNumber("١٠٠ ريال")).toBe(100);
    expect(parseLocalizedNumber("75 SAR")).toBe(75);
  });

  test("rejects empty and invalid input instead of returning NaN", () => {
    for (const raw of ["", "   ", "abc", "١٢a", "1.2.3", "--5", "12,34,56"]) {
      expect(parseLocalizedNumber(raw)).toBeNull();
    }
  });

  test("non-negative amounts reject negatives", () => {
    expect(parseNonNegativeAmount("-5")).toBeNull();
    expect(parseNonNegativeAmount("٠")).toBe(0);
    expect(parseNonNegativeAmount("٩٩٫٩٩")).toBe(99.99);
  });
});
