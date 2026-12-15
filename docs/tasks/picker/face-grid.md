---
title: FaceGrid
status: done
deps: [cube/model, cube/reducer, picker/theme]
summary: "patch radiogroup (5 x 7 to start): colors computed in CSS, roving focus, keyboard, selection mark on aria-checked, labels only on the marked patch, stories"
done: "2026-12-14 #20"
---

# FaceGrid

## Goal

The 5 × 7 patch grid as an accessible radiogroup that picks colors by pointer and
keyboard.

## Design

Spec [§4.4](../../hsl-picker/design-spec.md#44-facegrid-and-patches), [§5.5](../../hsl-picker/design-spec.md#55-keyboard), [§7.1](../../hsl-picker/design-spec.md#71-patch-colors-in-css), [§8](../../hsl-picker/design-spec.md#8-accessibility).
File `src/picker/FaceGrid.tsx`.

- Props: `params: FaceParams`, `mark: SelectionMark`, `label` (from `gridLabel(face,
  selection)` in `src/hsl/depth.ts`) and `dispatch: (action) => PickerState`, which
  returns the state the action left. The grid never receives a list of colors.
- `role="radiogroup"` with an aria-label ("Hue by Saturation at Lightness 56%")
  and a description listing the keys (the constant `GRID_KEYS`, a visually hidden
  span linked by `aria-describedby`); each patch a `<button role="radio">`,
  `aria-checked` on the marked patch. The selection is always a patch, so exactly
  one radio is always checked.
- **Colors in CSS, no per-patch updates**: the container sets `faceVars(params)`
  on its `style`; each patch sets `style={{ background }}` from `patchBackground(col, row)`, computed
  once beside its position, so Solid writes it once at creation. Inline `style`, not
  `css()`: Panda can't extract strings built in a loop.
- **Labels** (Deviation, spec §4.4): the marked patch is labelled
  `toCss(patchColor(params, col, row))`; every other patch keeps a fixed
  positional label counted from 1 (`Column ${col + 1}, row ${row + 1}`).
- One `createSelector` over the marked index drives
  `aria-checked` (and through it the mark), `tabIndex` and which label a patch shows, so a mark move re-runs
  only the two patches it leaves and enters. The marked patch's label also reads
  `params`, so it follows a depth step; nothing else on a patch is reactive.
- A click dispatches `pick` with `patchColor(props.params, col, row)`, computing only
  that patch's color. When the edge rule applies to the state the pick left (`reachesEnd` in
  `state.ts`, the reducer's own test, not a second "outer ring" rule), it also starts
  the edge-rule timer: after
  the double-click interval (Proposed: 300 ms, `EDGE_RELAY_DELAY`) it dispatches
  `reachEnd` with the state the pick left (`dispatch`'s return) as `after`. A `dblclick`
  on the grid, a later pick or unmounting clears it; the double-click zoom itself is
  `picker/gesture-wiring`'s (spec §3.4, §5.3).
- Roving tabindex on the marked patch. The keys are a pure `gridKeyAction(event)` in
  `state.ts` (null with Ctrl, Meta or Alt held, so browser shortcuts still work): arrows `move` (Up is `dy: 1`); Shift + Arrow `turn` toward the side
  the new face comes from; `+`/`=` and `-`/`_` `zoom`. Enter and Space stay native
  clicks.
- Focus follows the mark: one effect on the marked index `.focus()`es the new marked
  patch if focus was in the grid, covering arrows, turns, zooms and re-lays. `<Index>`
  keeps the old button, so without this focus stays on a patch that is no longer
  selected.
- `<Index>` over the `GRID_COLUMNS × GRID_ROWS` positions so buttons are never
  recreated; each button's `col` and `row` are fixed by its index (`patchPosition`,
  with `patchIndex` its inverse, in `face.ts`). 48 px patches,
  4 px gap; the mark is styled on `aria-checked` (Panda's `_checked`): a 2 px
  `picker.ink` outline offset 2 px; `:focus-visible` thickens it to 3 px.

## How to Verify

`vp test`: one Tab stop; arrows move `aria-checked` and `document.activeElement`;
exactly one radio is always checked; an edge pick dispatches `reachEnd` after the
double-click interval, and a double-click cancels it; Shift +
Arrow dispatches a turn, and afterwards `document.activeElement` is the new marked
patch; clicking a patch picks `patchColor` of its position; only the marked patch
has an `hsl()` label. A `MutationObserver` on the patches sees only the marked
patch's `aria-label` change on a depth change, and changes on only the old and new marked patch on a mark move.
Stories: all six faces, each zoom level, S = 0 and S = 100, an S/L grid re-laid on
100 after an edge pick; a play
function compares a few patches' computed `background-color` against
`toHex(patchColor(…))`, within one 8-bit step per channel (jsdom can't evaluate
`var()`/`calc()`); a11y addon clean.
