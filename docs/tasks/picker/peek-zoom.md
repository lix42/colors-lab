---
title: PeekStrip and ZoomControl
status: done
deps: [cube/model, cube/reducer, picker/theme, cube/axis]
summary: edge peek-strip buttons (colors computed in CSS) and the zoom -/level/+ control
done: "2026-12-14 #21"
---

# PeekStrip and ZoomControl

## Goal

The two small controls around the grid: edge strips that preview and trigger a
turn, and the zoom out / level / zoom in control.

## Design

Spec [§4.5](../../hsl-picker/design-spec.md#45-peekstrip), [§4.6](../../hsl-picker/design-spec.md#46-zoom-control), [§7.1](../../hsl-picker/design-spec.md#71-patch-colors-in-css). Files
`src/picker/PeekStrip.tsx`, `ZoomControl.tsx`.

- `PeekStrip` (props `{ side, params, label, onTurn }`): a `<button>` labelled
  with `turnLabel(face, direction)` ("Turn right: put Hue on the slider"; the
  direction keeps a pair's two strips apart, a Deviation from "Turn sideways");
  sets `faceVars(params)` on itself and renders the 5 or 7 cells as flex
  children, each with `patchBackground` of its index (row slot for left/right,
  column slot for top/bottom, from `peekCellPositions(side)` in `face.ts`),
  written once; cells a `patch` long with the `patchGap` gap (Panda tokens
  shared with the grid and the texture) so they line up with the grid. Calls `onTurn(PEEK_TURN[side])` (`face.ts`). 14 px
  thick; the `::after` hit area extends 10 px away from the grid and along the
  strip, never over the patches (Deviation). An `sva` with a `side` variant
  (root and cell slots).
- `ZoomControl` (props `{ zoom, onZoom }`): "Zoom out" / "Zoom in" around the
  level text (`1×`…`16×`, `aria-live="polite"`), in a group labelled "Zoom". At 0
  and `MAX_ZOOM`, where `zoomBy` (`axis.ts`, also the reducer's clamp) wouldn't move, a
  button is `aria-disabled`, not `disabled`, so a press that reaches the limit
  keeps focus (Deviation); it ignores presses there.
- Callbacks instead of `dispatch` (Deviation): `picker/transitions` routes turn
  and zoom through its controller, so `PickerFace` decides where they go.

## How to Verify

`vp test`: a strip click calls `onTurn` with its direction; zoom buttons call
`onZoom(±1)`, and at the limits are `aria-disabled` and never call it. Stories:
the four strips around the grid with a play function comparing every strip
cell's computed `background-color` with `patchColor`, a turn from a strip, and
`ZoomControl` at 1×, 4× and 16×, keeping focus at the limit; a11y addon clean.
