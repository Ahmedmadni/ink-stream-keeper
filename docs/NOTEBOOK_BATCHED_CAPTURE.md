# Batched ink capture

Append native coalesced drawing samples in one immutable batch per event. Validate finite page coordinates, safe timestamps and pressure before adding; preserve stationary pressure changes, monotonic timestamps, existing sample threshold and 4000-point limit. Source arrays are not mutated; invalid samples do not cause loss of a full stroke. Shape, eraser and selection handling remain unchanged. Three deterministic unit tests. No measured latency claim: device benchmark and CI pending.
