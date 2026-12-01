# Remote reconciliation

While a save is running, retain the most recent observed server revision instead of dropping it. After the serialized pipeline settles, reconcile it against the acknowledged base. Older versions are ignored; divergent unsaved input remains local and requires conflict resolution. Stop clears queued server data. Clean remote refreshes do not clear unread local recovery records. Four deterministic regressions. Server CAS unchanged; this is not a full offline-first database or automatic merge. CI pending.
