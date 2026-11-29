# Phase 19 — local PDF and audio preview

Allows signature-checked audio and PDF files only after authenticated package recovery. PDF.js is bundled locally; it renders one bounded canvas page at a time, with no annotation layer, XFA, scripting UI, external document URL or iframe. Limits pages and raster dimensions; password-protected or unsupported PDFs fail gracefully. Audio plays through a local Blob URL without autoplay, remote playback or export; it pauses and revokes on unmount. No HTML or SVG preview. PDF.js runtime dependency and lockfile updated; worker included in offline asset pattern. Two policy regression tests.

Browser/device rendering and worker packaging are not yet confirmed until CI and physical tests. Browser control restrictions are not DRM; memory erasure and prevention of screenshots/recording cannot be guaranteed. No automatic export or source deletion.
