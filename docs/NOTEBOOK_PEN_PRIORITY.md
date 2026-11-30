# Pen-priority palm rejection

Tracks active pen contacts, refreshes quiet period on pen movement/release, and blocks touch for 800ms after last pen activity. Pen contact cancels pending uncommitted touch ink and touch navigation; committed strokes are untouched. Blur and visibility transitions reset contact tracking. Existing pen-only mode remains available. No unsupported palm-size guesses. Two deterministic unit tests. Software fallback cannot guarantee hardware palm rejection; real simultaneous pen/touch testing remains necessary. CI pending.
