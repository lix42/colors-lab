---
title: Gesture wiring
status: done
deps: [cube/gestures, picker/compose, picker/transitions]
summary: "useGestures.ts: tracked drag and pinch, panel drag, wheel, dblclick"
done: "2027-01-01 #26"
---

# Gesture wiring

## Goal

Connect real pointer, wheel and double-click input to the classifiers and the
transition controller, so drags and pinches track and everything else triggers.

## Design

Spec [§5](../../hsl-picker/design-spec.md#5-interaction-and-input-handling), [§6.4](../../hsl-picker/design-spec.md#64-panel-drop). File
`src/picker/useGestures.ts`.

- Grid region: `pointerGesture` events drive tracked turns and pinches;
  `setPointerCapture` after the slop; a one-shot capture-phase click swallower
  (ignores `detail === 0`, disarmed on next `pointerdown` or 300 ms after
  `pointerup`); `touch-action: none`.
- `pointerGesture` returns `{ state, events }` (`cube/gestures`): `turnStart` /
  `turnProgress` / `turnEnd` carry px along the locked direction, divided here by
  the face width or height; `pinchStart` / `pinchProgress` / `pinchLevel` /
  `pinchEnd` drive tracked zooms, one per level (`pinchLevel` commits it). Arm the
  click swallower once `claimed(state)` is true: a two-pointer touch that never
  locks emits no event but is still no click.
- Wheel: non-passive listener added by the stage ref, removed in `onCleanup`, through
  `wheelGesture`; triggered actions. Convert line-mode deltas (`deltaMode` 1,
  Firefox's mouse wheel) to px first, or a notch never passes the 30 px threshold.
- `dblclick` on a patch: zoom, `altKey` zooms out (in `FaceGrid`, like its keys).
- Panel drag: down from the ceiling, up on the open panel's label or
  swatch; the slider never starts a drag. Past the slop it captures the pointer and arms the
  same click swallower, so the ceiling's own click doesn't open the panel after a
  cancelled drag, and a drag that leaves the button still settles.
- Triggered input during a tracked drag is ignored.

## How to Verify

`vp test`: wheel and dblclick dispatch through the controller (jsdom can
synthesize these), including the `HslPicker` test that a double-click on a
patch zooms (moved here from `picker/compose`, which has no dblclick wiring). Drag and pinch recognition is covered by `cube/gestures`; verify
on a real touch device and trackpad in Storybook: drag turns and settles, pinch
zooms across levels, a drag never picks the patch under the finger, the ceiling
drag opens and closes the panel and a cancelled one leaves it as it was.
