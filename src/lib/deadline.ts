/**
 * Calendar-day deadline math for plans.
 *
 * Plan end dates are stored as plain dates (YYYY-MM-DD). Parsing them with
 * `new Date(value)` treats them as UTC midnight, which displays as the
 * previous day west of UTC; these helpers parse and compare in local
 * calendar days instead.
 */

export type DeadlineState =
  | { kind: "overdue"; days: number }
  | { kind: "today" }
  | { kind: "soon"; days: number }
  | { kind: "later"; days: number };

/** Parse a YYYY-MM-DD (or ISO datetime) value as a local calendar date. */
export function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match) {
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isFinite(date.getTime()) ? date : null;
  }
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export function deadlineState(
  endDate: string | null | undefined,
  now = new Date(),
  soonWithinDays = 7,
): DeadlineState | null {
  if (!endDate) return null;
  const end = parseLocalDate(endDate);
  if (!end) return null;
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(end) - startOf(now)) / 86_400_000);
  if (days < 0) return { kind: "overdue", days: -days };
  if (days === 0) return { kind: "today" };
  if (days <= soonWithinDays) return { kind: "soon", days };
  return { kind: "later", days };
}

export function deadlineLabel(state: DeadlineState): string {
  switch (state.kind) {
    case "overdue":
      return state.days === 1 ? "متأخرة يوم" : `متأخرة ${state.days} يوم`;
    case "today":
      return "تنتهي اليوم";
    case "soon":
      return state.days === 1 ? "باقي يوم" : `باقي ${state.days} يوم`;
    case "later":
      return `باقي ${state.days} يوم`;
  }
}

/** Remaining budget for a purchase list; negative means over budget. */
export function budgetRemaining(budget: number, spent: number): number {
  return Math.round(((budget || 0) - (spent || 0)) * 100) / 100;
}
