export type NoteText = { title: string; content: string };
export type NoteVersion = NoteText & { updated_at: string };
export type StoredNoteDraft = { draft: NoteText; base: NoteVersion };
export interface NoteDraftStore {
  read(): StoredNoteDraft | null;
  write(value: StoredNoteDraft): void;
  clearSaved(value: NoteText): void;
  discard(): void;
}
export type SaveState = "clean" | "dirty" | "saving" | "saved" | "error" | "conflict";
export type NoteSaveSnapshot = {
  draft: NoteText;
  state: SaveState;
  localError: boolean;
  online: boolean;
  recovered: boolean;
  recoveryReadError: boolean;
  canRetryRecovery: boolean;
  remote: NoteVersion | null;
};
export class NoteConflict extends Error {
  constructor(public remote: NoteVersion | null) {
    super("Note changed on the server");
  }
}
export const sameText = (a: NoteText, b: NoteText) =>
  a.title === b.title && a.content === b.content;

/** Serializes writes, never replacing newer input with an older acknowledgement. */
export class NoteAutosave {
  private base: NoteVersion;
  private snapshot: NoteSaveSnapshot;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private deferredRemote: NoteVersion | null = null;
  private active = false;
  constructor(
    initial: NoteVersion,
    private store: NoteDraftStore,
    private save: (draft: NoteText, expected: NoteVersion) => Promise<NoteVersion>,
    private delay = 700,
  ) {
    this.base = { ...initial };
    let local: StoredNoteDraft | null = null;
    let localError = false;
    try {
      local = store.read();
    } catch {
      localError = true;
    }
    const recovered = !!local && !sameText(local.draft, initial);
    const conflict = recovered && !sameText(local!.base, initial);
    if (conflict) this.base = { ...local!.base };
    this.snapshot = {
      draft: recovered ? { ...local!.draft } : { title: initial.title, content: initial.content },
      state: conflict ? "conflict" : recovered ? "dirty" : "clean",
      localError: false,
      online: true,
      recoveryReadError: localError,
      canRetryRecovery: localError,
      recovered,
      remote: conflict ? initial : null,
    };
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.snapshot;
  private update(patch: Partial<NoteSaveSnapshot>) {
    const keys = Object.keys(patch) as (keyof NoteSaveSnapshot)[];
    if (keys.every(key => Object.is(this.snapshot[key], patch[key]))) return;
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }
  start() {
    this.active = true;
    if (this.snapshot.state === "dirty") {
      this.persist();
      this.schedule();
    }
    if (this.snapshot.state === "clean" && !this.snapshot.recoveryReadError) this.clearSaved(this.base);
  }
  /** Only recover over an untouched editor. A failed initial read must stay
   * visible even if later writes succeed; never replace new user input. */
  retryRecovery() {
    if (!this.active || !this.snapshot.canRetryRecovery || this.running ||
        this.snapshot.state !== "clean" || !sameText(this.snapshot.draft,this.base)) return;
    let local: StoredNoteDraft | null;
    try { local=this.store.read(); } catch { return; }
    if (!local || sameText(local.draft,this.base)) {
      this.update({recoveryReadError:false,canRetryRecovery:false});
      this.clearSaved(this.base);
      return;
    }
    const remote=this.base;
    const conflict=!sameText(local.base,remote);
    if(conflict)this.base={...local.base};
    this.update({draft:{...local.draft},state:conflict?"conflict":"dirty",recovered:true,
      recoveryReadError:false,canRetryRecovery:false,remote:conflict?remote:null,localError:false});
    // Already durable: no redundant rewrite before the initial remote attempt.
    if(!conflict)this.schedule();
  }
  stop() {
    this.active = false;
    this.deferredRemote = null;
    clearTimeout(this.timer);
  }
  discardLocal() {
    this.store.discard();
  }
  private writeDraft(draft: NoteText): boolean {
    try {
      this.store.write({ draft, base: this.base });
      return false;
    } catch {
      return true;
    }
  }
  private persist() {
    this.update({ localError: this.writeDraft(this.snapshot.draft) });
  }
  private clearSaved(value: NoteText) {
    try {
      this.store.clearSaved(value);
      this.update({ localError: false });
    } catch {
      this.update({ localError: true });
    }
  }
  private schedule() {
    clearTimeout(this.timer);
    if (this.active && this.snapshot.online && this.snapshot.state !== "conflict")
      this.timer = setTimeout(() => {
        void this.flush();
      }, this.delay);
  }
  edit(patch: Partial<NoteText>) {
    if (!this.active) return;
    const draft = { ...this.snapshot.draft, ...patch };
    if (sameText(draft, this.snapshot.draft)) {
      // Duplicate editor emissions must not postpone an already scheduled save.
      // Preserve explicit retry opportunities after local or remote failures.
      if (this.snapshot.localError && !["clean", "saved"].includes(this.snapshot.state)) this.persist();
      if (this.snapshot.state === "error") this.schedule();
      return;
    }
    // Persist synchronously before publishing the edit and its local-save result.
    // Subscribers must never see the new draft with the previous persistence status.
    const localError = this.writeDraft(draft);
    this.update({ draft, localError, canRetryRecovery:false, state: this.snapshot.state === "conflict" ? "conflict" : "dirty" });
    this.schedule();
  }
  /** Browser connectivity is a hint, not proof that the server is reachable.
   * Never cancel an in-flight CAS write whose response may still arrive. */
  setOnline = (online:boolean): Promise<void> => {
    if(!online)clearTimeout(this.timer);
    this.update({online});
    return this.checkpoint();
  };
  /** Lifecycle checkpoint: local recovery remains synchronous, while the
   * existing serialized CAS pipeline makes a best-effort remote attempt.
   * Clean/unread drafts and unresolved conflicts must not trigger cleanup. */
  checkpoint = (): Promise<void> => {
    if (!this.active || ["clean", "saved"].includes(this.snapshot.state)) return Promise.resolve();
    if (this.snapshot.localError) this.persist();
    if (this.snapshot.state === "conflict") return Promise.resolve();
    return this.flush();
  };
  flush = (): Promise<void> => {
    clearTimeout(this.timer);
    if (this.running) return this.running;
    if (!this.active || !this.snapshot.online || this.snapshot.state === "conflict" ||
        (this.snapshot.state==="clean"&&this.snapshot.recoveryReadError)) return Promise.resolve();
    this.running = this.drain().finally(() => {
      this.running = null;
      const deferred=this.deferredRemote;
      this.deferredRemote=null;
      if(this.active&&deferred)this.receiveRemote(deferred);
    });
    return this.running;
  };
  private async drain() {
    while (this.active && this.snapshot.online && this.snapshot.state !== "conflict") {
      if (sameText(this.snapshot.draft, this.base)) {
        this.clearSaved(this.base);
        this.update({ state: "saved", recovered: false });
        return;
      }
      const candidate = { ...this.snapshot.draft };
      const expected = { ...this.base };
      this.update({ state: "saving" });
      try {
        const saved = await this.save(candidate, expected);
        this.base = saved;
        // A detached editor must not modify a newly reopened editor's draft.
        if (!this.active) return;
        if (sameText(this.snapshot.draft, saved)) {
          this.clearSaved(candidate);
          this.update({ state: "saved", recovered: false });
          return;
        }
        this.persist(); // Rebase the newer pending draft on this acknowledgement.
        if(!this.snapshot.online)this.update({state:"dirty"});
      } catch (error) {
        if (!this.active) return;
        if (error instanceof NoteConflict) this.update({ state: "conflict", remote: error.remote });
        else this.update({ state: "error" });
        return;
      }
    }
  }
  receiveRemote(remote: NoteVersion) {
    const time=Date.parse(remote.updated_at);
    const baseline=Date.parse(this.base.updated_at);
    if(!Number.isFinite(time)||!Number.isFinite(baseline)||time<baseline||
       remote.updated_at===this.base.updated_at)return;
    if(this.running){
      const previous=this.deferredRemote;
      if(!previous||time>Date.parse(previous.updated_at)||
        (time===Date.parse(previous.updated_at)&&remote.updated_at!==previous.updated_at))
        this.deferredRemote={...remote};
      return;
    }
    if (this.snapshot.state === "conflict") {
      const previous=this.snapshot.remote;
      if(previous&&(time<Date.parse(previous.updated_at)||remote.updated_at===previous.updated_at))return;
      this.update({ remote });
      return;
    }
    if (sameText(this.snapshot.draft, this.base) || sameText(this.snapshot.draft, remote)) {
      this.base = remote;
      this.update({
        draft: { title: remote.title, content: remote.content },
        state: "clean",
        recovered: false,
      });
      if(!this.snapshot.recoveryReadError)this.clearSaved(remote);
    } else if (sameText(remote, this.base)) {
      this.base = remote;
      this.persist();
    } else {
      this.update({ state: "conflict", remote });
      clearTimeout(this.timer);
    }
  }
  keepDraft() {
    if (!this.snapshot.remote) return;
    this.base = this.snapshot.remote;
    this.update({ state: "dirty", remote: null });
    this.persist();
    void this.flush();
  }
  useRemote() {
    if (!this.snapshot.remote) return;
    this.base = this.snapshot.remote;
    this.update({
      draft: { title: this.base.title, content: this.base.content },
      state: "clean",
      remote: null,
      recovered: false,
    });
    try {
      this.store.discard();
      this.update({ localError: false });
    } catch {
      this.update({ localError: true });
    }
  }
}
