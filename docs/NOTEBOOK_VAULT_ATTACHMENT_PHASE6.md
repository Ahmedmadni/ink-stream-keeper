# Vault attachment phase 6 — journal discovery and browser restart verification

Adds account-scoped discovery using an IndexedDB primary-key range; only transfer IDs are returned, never decrypted titles, source revisions or blobs. Rechecks active session after listing. Records remain staging candidates, not committed transfers. Adds a Playwright test to the existing browser suite using a temporary Chromium disk profile, real IndexedDB, a test-only bundle and an isolated HTTP origin. It closes/reopens the browser and tests exact encrypted bytes, duplicate protection, account isolation, lock and upload retry.

The test does not establish real hosted Storage availability, quota/eviction recovery, authoritative source inventory, or backup coverage. No UI is enabled and no source is archived or deleted.
