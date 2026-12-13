---
title: Ceiling, DepthPanel and DepthSlider
status: done
deps: [cube/model, cube/reducer, picker/theme]
summary: collapsed ceiling button, expanded panel with vertical depth slider, focus handling
done: "2026-12-13 #19"
---

# Ceiling, DepthPanel and DepthSlider

## Goal

The third variable's control: a tilted gradient "ceiling" that opens a panel with a
swatch and a vertical slider for exact depth values.

## Design

Spec [§4.3](../../hsl-picker/design-spec.md#43-ceiling-and-expanded-slider-panel). Files `src/hsl/depth.ts`,
`src/picker/Ceiling.tsx`, `DepthPanel.tsx`, `DepthControl.tsx`.

- `src/hsl/depth.ts` (pure): `depthMax` (100, hue 359.9; `ceilingStops` uses it
  too), `formatDepth` ("56%", "210°", rounded by `roundChannel`), `depthLabel`
  ("Lightness 56%"), `depthGradient(stops)` (shared by the ceiling and the
  slider track), `markerTop`, and `stepDepth` for the key steps.
- `DepthControl`: the ceiling, the grid region (its children) and the panel
  over both. Props `{ face, selection, expanded, onToggle, onDepth }`, so
  PickerFace wires `toggleExpanded` and `setDepth`. The panel covers the
  ceiling while open (never both on screen): the ceiling stays mounted with
  `visibility: hidden`, keeping its row and leaving the tab order and the
  accessibility tree; the grid region is `inert`. It memoizes the depth
  gradient once for both. The swing-down animation is `picker/transitions`'
  panel drop.
- `Ceiling`: a `<button>` ("Lightness 56%. Open slider") with no
  `aria-expanded`; a span tilted with CSS 3D; gradient and marker via
  `--ceiling-gradient` / `--marker-top`. Props
  `{ face, selection, gradient, onOpen, ref }`.
- `DepthPanel`: label, Done, swatch (`toCss`, `toHex`,
  `inkOnColor[contrastInk]`), `DepthSlider`; `sva` slot recipe on `surface`.
  Props `{ face, selection, gradient, onDepth, onDone }`. Escape anywhere in
  the panel calls `onDone`.
- `DepthSlider`: native vertical range input, `step=0.1`, max 100 (hue 359.9),
  `aria-valuetext`, `onInput` → `onDepth(Number(e.currentTarget.value))`;
  arrow keys snap to the next whole number in their direction, Shift + arrow and
  Page Up/Down to the next multiple of 10, clamped to 0…max (no hue wrap); Home
  and End stay native. The track is the depth gradient via `--track-gradient`;
  thumb and ceiling marker are dark with a white halo.
- Focus moves to the slider when the panel opens. `DepthControl` knows why it
  closed: after Done or Escape it focuses the ceiling; a close from elsewhere
  (a turn) leaves focus alone.
- `focusRing` in `src/picker/surface.ts` is the shared keyboard focus style for
  the picker's buttons.
- `src/Slider.tsx` stays for `App.tsx`'s demo until the palette task replaces
  `App` (spec §2, Existing code); its `Number(...)` regression test is carried
  over to `DepthPanel.test.tsx`.

## How to Verify

`vp test`: ceiling and panel never on screen together; focus moves into the
panel and back on Done and Escape, and isn't stolen by a close from elsewhere;
the slider reports numbers, and the custom key steps work. Stories: ceiling on
lightness and hue depth; DepthControl closed and open (panel over the hidden
ceiling), hue depth, dark scheme; a11y addon clean.
