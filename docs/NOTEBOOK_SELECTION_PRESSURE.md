# Selected ink pressure response

Adds post-capture response adjustment in the existing ink style dialog, using the existing pressure curve and persisted field (0.5–1.5). Neutral edits preserve legacy strokes, widening is checked against page bounds, mixed/unpressured selections fail safely, and raw capture/time/cuts remain unchanged. Three regression tests. No simulated hardware pressure or claimed calligraphy accuracy; physical tablet verification remains necessary.
