# Phase 17 — secure attachment reader

Reads a linked note and reference afresh, checks account, IDs, timestamps, size and ciphertext SHA-256, compares authenticated encrypted note metadata and decrypts the complete package before showing names. Plaintext stays in component memory; best-effort byte clearing on close/lock/visibility change; raster object URLs revoked when preview unmounts. Inline previews limited to PNG/JPEG signatures and bounded UTF-8 plain text. Other types (PDF, SVG, HTML etc.) are listed but not rendered or exported. Legacy copies remain readable. Linked-note delete button hidden because server prohibits it. Four unit tests.

No production deployment or physical-device tests. No promise of forensic memory erasure, screenshot prevention, or secure external viewer. No original-note transfer button yet.
