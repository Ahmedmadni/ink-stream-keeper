# Quick favorite pens

Three local, account-scoped favorite slots are available directly in the compact drawing toolbar. The component reads preferences when mounted and after cross-tab storage events, and rereads validated storage before applying a slot; empty or corrupt slots fail safely. The existing favorites manager remains the only editor. Both entry points share the same pen application handler and only affect new strokes. Browser regression verifies switching saved presets, empty-slot disabling, and unchanged saved ink. No schema migration or hardware acceptance claim.
