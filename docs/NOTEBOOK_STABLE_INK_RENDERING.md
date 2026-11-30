# Stable ink rendering

Memoizes the saved-ink layer at the immutable stroke/selection/erase inputs, moves filtering inside the memoized component, isolates stabilization of the live mark, and memoizes page miniatures. Empty selections skip full-page bounds/split scans. No capture or notebook schema changes, no rasterization, no different compositing algorithm. Three rendering regressions cover equivalent output, erase and opacity, and live/final geometry. Exact device frame-time improvement is not claimed; CI and tablet benchmarks remain pending.
