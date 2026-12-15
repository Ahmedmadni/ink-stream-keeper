const day = 86_400_000;

export function formatTime(ts: number): string {
  const d = new Date(ts);
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, "0");
  const period = h >= 12 ? "م" : "ص";
  h = h % 12 || 12;
  return `${h}:${m} ${period}`;
}

export function formatRelative(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "الآن";
  if (diff < 3600_000) return `قبل ${Math.floor(diff / 60_000)} د`;
  if (diff < day) return `اليوم، ${formatTime(ts)}`;
  if (diff < 2 * day) return `أمس، ${formatTime(ts)}`;
  if (diff < 7 * day) return `قبل ${Math.floor(diff / day)} أيام`;
  return new Date(ts).toLocaleDateString("ar-EG", { day: "numeric", month: "short" });
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "صباح الخير";
  return "مساء الخير";
}

const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntity(entity: string): string {
  if (entity.startsWith("#x") || entity.startsWith("#X")) {
    const code = Number.parseInt(entity.slice(2), 16);
    return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
  }
  if (entity.startsWith("#")) {
    const code = Number.parseInt(entity.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : " ";
  }
  return HTML_ENTITIES[entity] ?? " ";
}

/**
 * Plain text from note HTML without materializing the whole document:
 * tags (including multi-megabyte base64 image attributes) are skipped by
 * scanning, script/style bodies are dropped, and extraction stops as soon
 * as `maxChars` of text have been collected. Note lists and previews call
 * this per card, so a large note must not cost a full regex pass per render.
 */
export function plainTextExcerpt(html: string, maxChars = Number.POSITIVE_INFINITY): string {
  if (!html || maxChars <= 0) return "";
  let out = "";
  let pendingSpace = false;
  let i = 0;
  const push = (text: string) => {
    for (const ch of text) {
      if (out.length >= maxChars) return;
      if (/\s/.test(ch)) {
        pendingSpace = out.length > 0;
      } else {
        if (pendingSpace) out += " ";
        pendingSpace = false;
        out += ch;
      }
    }
  };
  while (i < html.length && out.length < maxChars) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      push(html.slice(i));
      break;
    }
    if (lt > i) push(html.slice(i, lt));
    const gt = html.indexOf(">", lt + 1);
    if (gt === -1) break;
    const tag = /^<\/?\s*([a-z0-9]+)/i.exec(html.slice(lt, Math.min(gt + 1, lt + 32)))?.[1]?.toLowerCase();
    i = gt + 1;
    if (tag === "script" || tag === "style") {
      const close = html.toLowerCase().indexOf(`</${tag}`, i);
      if (close === -1) break;
      const closeGt = html.indexOf(">", close);
      i = closeGt === -1 ? html.length : closeGt + 1;
    }
    push(" ");
  }
  // Decode entities in the collected text only (bounded by maxChars).
  return out
    .replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_m, entity: string) => decodeEntity(entity))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

export function plainTextFromHtml(html: string): string {
  return plainTextExcerpt(html);
}