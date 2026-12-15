/**
 * Number entry for Arabic-first forms.
 *
 * Phone keyboards and pasted text routinely produce Arabic-Indic digits
 * (٠١٢٣), Eastern Arabic digits (۰۱۲۳), the Arabic decimal separator (٫),
 * thousands separators (٬ or ,) and currency words. `Number()` turns all of
 * those into NaN, which previously saved budgets/prices as 0 silently.
 */

const DIGIT_MAP: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

/**
 * Parse a user-typed amount. Returns null for empty/invalid input instead of
 * NaN so callers can distinguish "not entered" from a real zero.
 *
 * Accepted: 12, 12.5, 12,5, ١٢٫٥, 1,250.75, ١٬٢٥٠, "500 ر.س", "-3".
 * A single comma followed by 1-2 digits is a decimal comma; commas in
 * thousands positions (groups of three) are separators.
 */
export function parseLocalizedNumber(raw: string): number | null {
  if (typeof raw !== "string") return null;
  let text = raw.trim();
  if (!text) return null;

  text = text
    .replace(/[٠-٩۰-۹]/g, (ch) => DIGIT_MAP[ch] ?? ch)
    .replace(/٫/g, ".")
    .replace(/٬/g, ",")
    .replace(/[\s  ]/g, "")
    .replace(/(ر\.س|ريال|ج\.م|جنيه|د\.إ|درهم|SAR|EGP|AED|USD|\$)$/i, "");

  if (!/^-?\d[\d.,]*$/.test(text)) return null;

  const negative = text.startsWith("-");
  const body = negative ? text.slice(1) : text;

  let normalized: string;
  if (body.includes(".")) {
    // Dots are decimal points; commas can only be thousands separators.
    const parts = body.split(".");
    if (parts.length !== 2) return null;
    normalized = `${parts[0].replace(/,/g, "")}.${parts[1].replace(/,/g, "")}`;
  } else if (body.includes(",")) {
    const parts = body.split(",");
    const isThousands =
      parts.length > 1 &&
      parts.slice(1).every((part) => part.length === 3) &&
      parts[0].length >= 1;
    normalized = isThousands ? parts.join("") : parts.join(".");
    if (!isThousands && parts.length !== 2) return null;
  } else {
    normalized = body;
  }

  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

/** Parse and clamp to a non-negative amount; invalid input yields null. */
export function parseNonNegativeAmount(raw: string): number | null {
  const value = parseLocalizedNumber(raw);
  if (value === null || value < 0) return null;
  return value;
}
