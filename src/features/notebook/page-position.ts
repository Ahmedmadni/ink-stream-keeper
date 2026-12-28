import { z } from "zod";

/** The page the reader stopped on is device-local, like pen favorites: it is
 * never written into the note or synced, so opening a note on another device
 * still starts at its first page. */
const schema = z.object({ version: z.literal(1), page: z.number().int().min(0).max(999) }).strict();
type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;
const validScope = (scope: string) => scope.length > 0 && scope.length <= 200;

/** Scope is `<account uuid>:<note id>`, so a bookmark can never leak between
 * notes or accounts on the same device. */
export const pagePositionKey = (scope: string) => `memoflow.page-position.v1:${scope}`;

export function readLastPage(storage: Storage, scope: string): number | null {
  if (!validScope(scope)) throw Error("موضع الصفحة غير صالح.");
  const raw = storage.getItem(pagePositionKey(scope));
  if (raw === null) return null;
  if (raw.length > 64) throw Error("موضع الصفحة غير صالح.");
  return schema.parse(JSON.parse(raw)).page;
}

export function writeLastPage(storage: Storage, scope: string, page: number): void {
  if (!validScope(scope)) throw Error("موضع الصفحة غير صالح.");
  const next = schema.parse({ version: 1, page });
  storage.setItem(pagePositionKey(scope), JSON.stringify(next));
}

export function clearLastPage(storage: Storage, scope: string): void {
  if (!validScope(scope)) return;
  storage.removeItem(pagePositionKey(scope));
}

/** A stored page beyond the current page count (deleted pages, another
 * document) falls back to the last page instead of an empty editor. */
export function clampPage(page: number, pageCount: number): number {
  return Math.max(0, Math.min(page, Math.max(0, pageCount - 1)));
}
