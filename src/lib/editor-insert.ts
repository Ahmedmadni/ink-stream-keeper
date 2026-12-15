/**
 * Guards for content inserted into the note editor.
 *
 * Inline images are stored as base64 inside the note HTML, so an unbounded
 * photo would bloat autosave drafts (localStorage) and the synced note body.
 * Links typed by hand must never carry script-bearing schemes into a note
 * that is later rendered as HTML.
 */

export const MAX_INLINE_IMAGE_BYTES = 4 * 1024 * 1024;

const INLINE_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
]);

export type InlineImageCheck = { ok: true } | { ok: false; message: string };

export function checkInlineImage(file: { type: string; size: number }): InlineImageCheck {
  if (!INLINE_IMAGE_TYPES.has(file.type)) {
    return {
      ok: false,
      message: "نوع الصورة غير مدعوم داخل المذكرة. استخدم PNG أو JPG أو GIF أو WebP، أو أرفق الملف كمرفق مستقل.",
    };
  }
  if (file.size <= 0) {
    return { ok: false, message: "ملف الصورة فارغ، فلم يتم إدراجه." };
  }
  if (file.size > MAX_INLINE_IMAGE_BYTES) {
    return {
      ok: false,
      message: `حجم الصورة أكبر من ${MAX_INLINE_IMAGE_BYTES / (1024 * 1024)} ميجابايت. صغّرها أولًا أو أرفقها كمرفق مستقل حتى لا يتعطل الحفظ التلقائي.`,
    };
  }
  return { ok: true };
}

const SAFE_LINK_SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"]);

/** True only for an already-complete href with a safe scheme. */
export function isSafeLinkHref(href: string): boolean {
  try {
    return SAFE_LINK_SCHEMES.has(new URL(href.trim()).protocol);
  } catch {
    return false;
  }
}

/**
 * Normalize a hand-typed link: bare domains gain https://, safe schemes pass
 * through, and script-bearing or malformed values return null.
 */
export function normalizeLinkUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value || /[\s<>"']/.test(value)) return null;

  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value);
  if (scheme) {
    const protocol = `${scheme[1].toLowerCase()}:`;
    if (!SAFE_LINK_SCHEMES.has(protocol)) return null;
    if (protocol === "mailto:" || protocol === "tel:") {
      return value.length > protocol.length ? value : null;
    }
    try {
      const url = new URL(value);
      return url.hostname ? url.href : null;
    } catch {
      return null;
    }
  }

  // Bare domain or domain/path typed without a scheme.
  try {
    const url = new URL(`https://${value}`);
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
    return url.href;
  } catch {
    return null;
  }
}
