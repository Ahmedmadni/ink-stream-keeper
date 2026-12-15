/**
 * Recovery from stale-bundle chunk failures.
 *
 * After a web deploy (or a PWA/native bundle swap), a long-lived tab can
 * request a hashed route chunk that no longer exists. Retrying the route
 * re-requests the same missing file; only a full reload picks up the new
 * bundle. Reload at most once per cooldown window so a genuinely broken
 * deploy cannot loop the tab forever.
 */

export const CHUNK_RELOAD_KEY = "memoflow.chunk-reload-at";
export const CHUNK_RELOAD_COOLDOWN_MS = 60_000;

const CHUNK_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /chunkloaderror/i,
  /loading chunk [\w-]+ failed/i,
  /unable to preload css/i,
];

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

export function shouldReloadForChunkError(
  error: unknown,
  lastReloadAt: number | null,
  now: number,
): boolean {
  if (!isChunkLoadError(error)) return false;
  if (lastReloadAt === null || !Number.isFinite(lastReloadAt)) return true;
  return now - lastReloadAt >= CHUNK_RELOAD_COOLDOWN_MS;
}

/** Returns true when a reload was triggered. Storage/clock injectable for tests. */
export function recoverFromChunkError(
  error: unknown,
  deps: {
    storage?: Pick<Storage, "getItem" | "setItem"> | null;
    reload?: () => void;
    now?: number;
  } = {},
): boolean {
  const now = deps.now ?? Date.now();
  const storage =
    deps.storage === undefined
      ? typeof sessionStorage !== "undefined"
        ? sessionStorage
        : null
      : deps.storage;
  let lastReloadAt: number | null = null;
  try {
    const raw = storage?.getItem(CHUNK_RELOAD_KEY);
    lastReloadAt = raw === null || raw === undefined ? null : Number(raw);
  } catch {
    lastReloadAt = null;
  }
  if (!shouldReloadForChunkError(error, lastReloadAt, now)) return false;
  try {
    storage?.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    // Without storage we cannot prove this is the first reload; still reload
    // once for this error rather than leaving a dead page.
  }
  (deps.reload ?? (() => window.location.reload()))();
  return true;
}
