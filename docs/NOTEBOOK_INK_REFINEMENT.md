# Gentle post-capture ink refinement

Adds explicit strength control to the existing selection style preview. A bounded local interpolation reduces small jitter without resampling, changing raw samples, timing, pressure, endpoints or sharp turns. Uses existing control geometry, refuses clipped/edited strokes or highlighters, and preserves the single undo transaction. Displacement is capped at two logical page-width units; not a character recognition or calligraphy reconstruction engine. Three unit tests. Actual stylus quality and subjective visual acceptance remain pending.
