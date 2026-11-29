# Phase 21 — verified local journal cleanup

An explicit action removes only the local encrypted resume record after validating the committed note, reference, matching journal ciphertext digest and complete authenticated remote package. Does not depend on the original still matching the saved snapshot. Atomic IndexedDB compare-and-delete uses immutable record identity; no remote deletion or upload, no source archive, no automatic purge. Failed verification leaves local staging untouched; an interrupted local transaction can have committed, so reopen to check. Three unit tests and a browser cleanup regression.

Production deployment, remote orphan retention and cleanup policy, and physical-device verification remain open.
