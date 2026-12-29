import { useEffect, useMemo, useRef, useState } from "react";
import { createPageRefResolver, pageRefsInHtml } from "./page-store";
import { loadPageImage } from "./page-store-supabase";

/**
 * Resolves storage-backed page references for the editor.
 *
 * The editor's model keeps references; only what is rendered gets an object
 * URL. Every outgoing page HTML is translated back, so autosave never writes a
 * blob URL. Notes without references take the fast path and see no change.
 */
/**
 * One resolver per session: an object URL must outlive a remount, and a
 * StrictMode mount-cleanup-mount cycle must not revoke the pages it just made.
 */
let sharedResolver: ReturnType<typeof createPageRefResolver> | null = null;
function pageResolver() {
  sharedResolver ??= createPageRefResolver(loadPageImage);
  return sharedResolver;
}

export function usePageRefs(pages: { html: string }[]) {
  const resolver = useMemo(pageResolver, []);
  const [, bump] = useState(0);
  const requested = useRef(new Set<string>());

  useEffect(() => {
    const refs = [...new Set(pages.flatMap((page) => pageRefsInHtml(page.html)))].filter(
      (ref) => !requested.current.has(ref),
    );
    if (refs.length === 0) return;
    for (const ref of refs) requested.current.add(ref);
    let live = true;
    void resolver.resolveAll(refs).then((resolved) => {
      if (live && resolved > 0) bump((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [pages, resolver]);

  return resolver;
}
