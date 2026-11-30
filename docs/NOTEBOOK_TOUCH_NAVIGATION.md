# Touch navigation

Optional touch navigation in drawing mode. One finger pans inside a bounded scrollable viewport; two fingers scale 25–250% around their midpoint. Pointer capture routes touch away from ink and keeps active pen gestures safe; pen/mouse can write when no tracked touches are active. Standard controls and ordinary drawing remain unchanged when disabled. Two unit tests and browser toggle regression. Physical simultaneous pen/touch, pinch behavior and coordinate accuracy still require device validation; full CI pending.
