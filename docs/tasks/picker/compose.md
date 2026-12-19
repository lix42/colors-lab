---
title: PickerFace and HslPicker composition
status: done
deps: [picker/face-grid, picker/depth-panel, picker/peek-zoom]
summary: "public HslPicker: controlled/uncontrolled, confirm/cancel, live region"
done: "2026-12-18 #22"
---

# PickerFace and HslPicker composition

## Goal

The public `HslPicker` component, usable without animation or gestures: state,
controlled and uncontrolled modes, confirm and cancel, and the accessible face
layout.

## Design

Spec [§4.1–4.2](../../hsl-picker/design-spec.md#41-hslpicker-public-api-confirm-callback), [§7](../../hsl-picker/design-spec.md#7-styling), [§8](../../hsl-picker/design-spec.md#8-accessibility).
Files `src/picker/HslPicker.tsx`, `PickerFace.tsx`.

- `HslPicker` props `{ value?, initialColor?, onChange?, onConfirm, onCancel }`;
  with neither color it starts at `DEFAULT_COLOR`, `hsl(210 64% 56%)`. A
  `view()` memo (state with the displayed selection, laid by `syncLattice`)
  feeds `dispatch` (stores the result only when it is a new state, calls
  `onChange` only when the selection changed by `sameHsl`, returns the state it
  left: `FaceGrid` hands a pick's to `reachEnd`) and the memoized `faceLayout`;
  the grid gets `FaceParams`, never a color list. The peek strips are plain
  turn buttons with a chevron and no colors. In
  controlled mode the stored selection is ignored, so a pick shows once the
  parent passes it back.
- A `<section>` labelled by its "HSL color" title, not a dialog (modal behavior
  is the host's). Header: title and a close button (`onCancel`). Confirm
  button: filled with `--selection-color`, visible text `toCss(selection)`,
  accessible name "Confirm hsl(…)", ink from `inkOnColor[contrastInk]`. A
  visually hidden `role="status"` paragraph gets `faceAnnouncement(face)` when
  the face changes, never on open.
- Scheme: `screenScheme(faceColors(layout.params), previous)` as a memo seeded
  light; the scheme string is its own memo (so `data-scheme` and the 300 ms
  cross-fade change only on a flip); `--ground`/`--surface` from
  `tintedSurface` on the root.
- `PickerFace` (`state`, `layout`, `dispatch`, `onTurn`, `onZoom`,
  `onToggle`): the depth label (`aria-hidden`), `DepthControl` around the grid
  region (y-axis label, the plane with the four strips around `FaceGrid`, x-axis
  label; labels from `axisEnds`), and a footer with `ZoomControl` and
  `swapHint` (`aria-hidden`). Source order gives the §8 tab order: close →
  ceiling → top strip → left strip → grid → right strip → bottom strip → zoom
  out → zoom in → confirm. Turn, zoom and the panel are callbacks so
  `picker/transitions` can route them through its controller (**Deviation**:
  the spec gave PickerFace only `dispatch`).
- Texture: `surface.ts` splits into `surface` (color) and `texture`. The face
  card is its own stacking context with `overflow: hidden`; a layer inside the
  plane reaches `100vmax` past it behind the content, with `--texture-origin`
  at that reach plus the strip, the strip-to-grid gap and half a patch, so the
  dots sit in the gaps between patches wherever the grid lands.
- Pure helpers: `axisEnds` (`face.ts`), `swapHint` and `faceAnnouncement`
  (`depth.ts`), `sameHsl` (`color/hsl.ts`).

## How to Verify

`vp test`: confirm returns the rounded selection; cancel calls `onCancel`;
`onChange` on a pick and not on a no-op; controlled mode — a pick calls
`onChange` but the selection mark moves only when `value` changes, a new `value`
moves it, an off-lattice `value` becomes a patch; the tabbable controls are in
the §8 order; the status region names the new face after a turn and is empty on
open; the scheme follows the grid and flips across the band. Stories:
`PickerFace` composed (play: every patch painted as `patchColor`), `HslPicker`
uncontrolled, controlled, dark start and a Tab-order play; a11y addon clean.
Double-click zoom is tested in `picker/gesture-wiring`.
