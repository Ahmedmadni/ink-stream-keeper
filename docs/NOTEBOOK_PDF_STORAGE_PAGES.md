# Storage-backed PDF page images (full-book import)

Status: stage 1 in progress. Nothing here changes behaviour yet; every page still stays inline.

## Why the inline design cannot hold a book
`src/features/notebook/pdf-import.ts` rasterises each PDF page and stores it as a JPEG data URL inside the page HTML, inside `notes.content`. The binding limit is `MAX_RASTER_DATA = 2,000,000` base64 characters, which is about 5 dense pages (measured: one dense A4 page at 1180px / q0.87 is ~397 KB of base64). The note text is also copied into the local draft record, sent whole on every autosave, and capped at 12,582,912 bytes by the backup guards. A 300-page dense book would need ~119 MB inside one note.

## The page store
- Bucket: the existing private `note-attachments` bucket. Its policy requires the object name's first folder to be `auth.uid()` (`20260624131304_*.sql`).
- Object name: `<uid>/notebook-pages/<batchId>/<page>.jpg`.
- Page HTML carries `mf-page:notebook-pages/<batchId>/<page>.jpg` instead of a data URL. `pageObjectPath()` prefixes the user id, so the note text never holds it.
- Registry: one ordinary row in `public.attachments` per page (`mime_type = image/x-notebook-page`, `storage_path`, `size_bytes`). This is deliberate: backup v2 already snapshots `attachments` and downloads their bytes from that bucket, and the vault storage-usage function already counts them, so pages are covered with no schema change. Rows are filtered out of the note's attachment list by that mime marker.
- `src/features/notebook/page-store.ts` holds the pure logic (reference encoding, HTML rewrite, upload-then-register, delete cleanup, object-URL cache) and is unit-tested without a browser.

## Reader constraint found while building this
`safePageHtml()` (`src/features/notebook/rich-content.ts`) replaces any `<img>` whose src is not an inline data URL, or http/blob when `remoteImages` is set, with the placeholder "[صورة مرتبطة غير مضمنة في النسخة المشفرة]". So a raw `mf-page:` src must never reach the sanitiser. The reader resolves references to `blob:` object URLs first, rewrites the page HTML, and only then sanitises with `remoteImages = true`. An unresolved reference stays untouched and the page shows the placeholder rather than a broken image.

## Inline first, storage for the overflow
Pages stay inline while they fit the existing budget; only the pages beyond it are spilled. That keeps:
- existing notes and already-imported PDFs byte-identical;
- an older client (an installed APK, a cached web bundle) still opening the note and showing the inline part of the book, instead of a blank one;
- small imports (5 pages or fewer) with no storage writes at all.

## Staging and the migration route
1. **Stage 1 (no SQL)**: page store, reader resolution, delete cleanup, import spill behind a switch that stays off in production, tests.
2. **Stage 2**: switch on, once Ahmed publishes a build that can read the references.
3. **Stage 3 (needs SQL)**: dedicated table, quota display, or a change to the backup functions.

Nothing in this repo applies migrations. `supabase/migrations/*.sql` are applied by hand to the Supabase project (`project_id` in `supabase/config.toml`), and CI never touches the database: `docs/NOTEBOOK_VAULT_ROLLOUT.md` states plainly that CI success is not a deployment. Earlier migrations were applied this way and recorded with dates in `docs/BACKUP-V1.md` and `docs/MEMOFLOW-IMPLEMENTATION-STATUS.md`. A stage that needs SQL therefore needs Ahmed (or a Lovable prompt in his project) to run it, and must be feature-detected so that publishing it early is harmless.

## Free-quota math (Supabase Free, checked on supabase.com/pricing)
Free plan: 500 MB database, 1 GB file storage, 5 GB egress plus 5 GB cached egress, 2 active projects, free projects pause after a week of inactivity.

- One dense page: ~291 KB of object bytes (397 KB of base64).
- A 300-page dense book: ~85 MB of storage plus ~50 KB of registry rows.
- 1 GB holds ~12 such books (~3,600 dense pages); light pages are 2-3x smaller.
- 5 GB egress is ~58 first-time full reads a month; re-opens are free once the page is cached on the device.

So a real study book fits the free plan. The cost boundary is roughly 3,000+ dense pages stored at once.

## Still open
- Object lifetime: deleting a note today already leaves its attachment objects behind; the page store adds a cleanup step, and a sweep for existing orphans is separate work.
- Restore must put page bytes back into Storage, not into the note text; verify with a real round-trip.
- Offline reading of storage-backed pages needs the device cache (stage 1 keeps an in-session object-URL cache; a persistent IndexedDB cache is stage 2).
- The installed APK cannot read references until a new build ships.
