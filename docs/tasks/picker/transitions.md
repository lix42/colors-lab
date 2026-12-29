---
title: Transitions and animations
status: doing
deps: [picker/compose]
summary: "motion.ts + transition.ts: triggered/tracked turn, zoom, panel drop; settling; reduced motion"
---

# Transitions and animations

## Goal

Animated turn, zoom and panel drop, playable both as triggered animations and as
tracked progress that a gesture drives and then settles.

## Design

Spec [§6](../../hsl-picker/design-spec.md#6-animation).

- `src/hsl/motion.ts`: pure `turnFrame(direction, face, p)`, `zoomFrame(delta, marks, p)`,
  `dropFrame(size, p)`, `relayFrame(marks, p)` (the edge rule's re-lay slide, spec §6.5)
  (`dropFrame`: see "Ceiling ↔ panel drop" below) and
  `settle(progress, velocity)` (fling ≥ 0.5 px/ms decides by
  direction, else progress ≥ 0.5).
- `src/picker/transition.ts`: one transition at a time,
  `{ action, target, mode, progress }`; tracked progress written per animation
  frame; triggered/settling via `element.animate` with duration scaled by distance
  left (≥ 120 ms); commit re-applies the action to the current state; the preview is
  `inert` and `aria-hidden`; interruption finishes the running one first.
- `HslPicker` routes `turn`, `zoom`, `toggleExpanded` and the edge rule's re-lay
  (`reachEnd`, and a `move` that re-lays) through it and renders
  current + target during a transition.
- **Spring settle** (decided 2026-12-13, with the user): the settle after a
  drag or fling uses a spring that starts at the finger's velocity, so a fast
  flick carries into the motion. Triggered transitions (keys, wheel, buttons)
  keep the fixed `cubic-bezier(.2, .7, .2, 1)` curve. Our own implementation,
  no library: a pure, closed-form damped spring in `src/hsl/motion.ts`
  (`springCurve(velocity)`), sampled into a CSS `linear(…)` easing string and
  passed to the same `element.animate()` call, so playback stays native with no
  per-frame JavaScript loop. Check `linear()` browser support when starting.
  Motion (motion.dev) was considered and declined: no Solid package; no
  progress API for tracked drags (scrubbing means pausing and setting `.time`,
  which our pure frames already do more simply); no documented reduced-motion
  handling in its vanilla `animate()`; and 22 KB (its docs' figure for the
  hybrid `animate`) for the one feature we'd use. Update
  spec §6.1 (it currently says only the fixed curve) when this lands.
- **Ceiling ↔ panel drop**: `dropFrame(size, p)` starts from the ceiling's pose as
  built in `picker/depth-panel` (`src/picker/Ceiling.tsx`: perspective 300px,
  plane hinged at its bottom edge, `rotateX(-58deg)`, as wide as the grid in a
  12-unit row) and ends as the flat panel over the ceiling's row and the grid region.
  `src/picker/DepthControl.tsx` owns the swap: the ceiling stays mounted
  (hidden while open), so the drop can animate from the real element. Its
  focus return keys on Done/Escape setting a `refocus` flag that the next
  `expanded` change consumes: when the controller routes `toggleExpanded`, a
  cancelled close (expanded never changes) must clear that flag, or a later
  close by a turn would move focus to the ceiling.
  Opening: the ceiling hides as it starts; its gradient cross-fades into the
  panel's contents over the second half. Closing (Done, Escape, a turn, a header drag up) plays the frames
  backward and ends with the ceiling back. Ceiling and panel are never at rest
  on screen together. A Storybook story that scrubs `dropFrame` with a 0–1
  slider is a cheap way to tune the geometry before wiring the controller.
- Zoom limit rubber band (≤ 0.15, always cancels). Reduced motion: instant
  triggered/settle, cross-fade for tracked (Deviation).
- Exposes the tracked API (`begin` / `progress` / `end`) that
  `picker/gesture-wiring` drives.

## How to Verify

`vp test`: frames at 0 and 1 match resting states (`dropFrame(size, 0)` is the
ceiling's pose, `dropFrame(size, 1)` the flat panel); `settle` at 0.5 and flings
both ways; the spring curve starts at the given velocity and ends at rest at 1; rubber band never commits; a pick during a transition survives commit;
a triggered turn/zoom/drop ends in the reducer's state. Manual check in Storybook,
with and without reduced motion.
