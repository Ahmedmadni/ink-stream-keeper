import { useEffect, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import type { Note } from "@/lib/data";
import { NoteAutosave } from "./autosave";
import { browserNoteDraftStore } from "./draft-store";
import { saveNoteVersion } from "./save-note";

/** Mount this hook in an editor keyed by user ID + note ID. */
export function useNoteAutosave(note: Note) {
  const qc = useQueryClient();
  const [controller] = useState(
    () =>
      new NoteAutosave(
        note,
        browserNoteDraftStore(note.user_id, note.id),
        async (draft, expected) => {
          const saved = await saveNoteVersion(note.user_id, note.id, draft, expected);
          void qc.invalidateQueries({ queryKey: ["notes"] });
          return saved;
        },
      ),
  );
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const needsProtection = () => {
    const current = controller.getSnapshot();
    return current.localError && !["clean", "saved"].includes(current.state);
  };
  useBlocker({
    shouldBlockFn: () =>
      needsProtection() &&
      !window.confirm("لم تُحفظ التغييرات على الجهاز أو الخادم. مغادرة الصفحة وفقدانها؟"),
    enableBeforeUnload: needsProtection,
  });
  useEffect(() => {
    // Read the initial connectivity hint before scheduling recovered drafts.
    void controller.setOnline(navigator.onLine !== false);
    controller.start();
    const checkpoint = () => { void controller.setOnline(navigator.onLine !== false); };
    const offline = () => { void controller.setOnline(false); };
    const online = () => { void controller.setOnline(true); };
    // Local persistence remains synchronous; suspension may interrupt a request.
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    window.addEventListener("pagehide", checkpoint);
    window.addEventListener("pageshow", checkpoint);
    document.addEventListener("visibilitychange", checkpoint);
    return () => {
      controller.stop();
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      window.removeEventListener("pagehide", checkpoint);
      window.removeEventListener("pageshow", checkpoint);
      document.removeEventListener("visibilitychange", checkpoint);
    };
  }, [controller]);
  useEffect(() => controller.receiveRemote(note), [controller, note]);
  return { controller, snapshot };
}
