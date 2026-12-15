import { describe, expect, test } from "bun:test";
import {
  budgetRemaining,
  deadlineLabel,
  deadlineState,
  parseLocalDate,
} from "../src/lib/deadline";

const now = new Date(2026, 11, 15, 23, 30); // 15 Dec 2026 local, late evening

describe("plan deadlines", () => {
  test("plain dates parse as local calendar days, not UTC midnight", () => {
    const parsed = parseLocalDate("2026-12-15");
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(11);
    expect(parsed?.getDate()).toBe(15);
    expect(parseLocalDate("not-a-date")).toBeNull();
  });

  test("classifies overdue, today, soon and later by calendar day", () => {
    expect(deadlineState("2026-12-14", now)).toEqual({ kind: "overdue", days: 1 });
    expect(deadlineState("2026-12-01", now)).toEqual({ kind: "overdue", days: 14 });
    expect(deadlineState("2026-12-15", now)).toEqual({ kind: "today" });
    expect(deadlineState("2026-12-16", now)).toEqual({ kind: "soon", days: 1 });
    expect(deadlineState("2026-12-22", now)).toEqual({ kind: "soon", days: 7 });
    expect(deadlineState("2026-12-23", now)).toEqual({ kind: "later", days: 8 });
    expect(deadlineState(null, now)).toBeNull();
    expect(deadlineState("", now)).toBeNull();
  });

  test("labels are Arabic and day-aware", () => {
    expect(deadlineLabel({ kind: "overdue", days: 1 })).toBe("متأخرة يوم");
    expect(deadlineLabel({ kind: "overdue", days: 3 })).toContain("3");
    expect(deadlineLabel({ kind: "today" })).toBe("تنتهي اليوم");
    expect(deadlineLabel({ kind: "soon", days: 1 })).toBe("باقي يوم");
  });
});

describe("purchase budget remaining", () => {
  test("positive, zero and over-budget amounts", () => {
    expect(budgetRemaining(500, 320.5)).toBe(179.5);
    expect(budgetRemaining(500, 500)).toBe(0);
    expect(budgetRemaining(500, 620)).toBe(-120);
    expect(budgetRemaining(0, 0)).toBe(0);
  });
});
