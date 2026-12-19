---
title: Press-drag-release patch selection
status: todo
deps: [picker/compose, picker/gesture-wiring]
summary: "Touch selection on small patches: press, drag a live preview across the grid, release to pick"
---

# Press-drag-release patch selection

## Goal

On a phone, the 9 × 9 grid's patches (about 21–23 px) are below the 44 px
touch-target minimum, so tapping one exact patch is unreliable. Let a finger
press on the grid, slide to the wanted patch with a live preview of what is
under it, and release to pick it. Mouse and keyboard selection stay as they are.

## Design

Known:

- The patch under the finger is found from the pointer position and the grid's
  geometry (`--sizes-patch`, `patchGap`), not from `pointerenter` per patch:
  with pointer capture, events keep coming from the grid.
- While pressed, the patch under the finger is highlighted and previewed where
  the finger doesn't hide it (e.g. a loupe above the finger, or the confirm
  button showing the candidate color). Nothing is stored until release.
- Release on a patch dispatches `pick` (and the edge rule as a click does);
  release outside the grid, or a cancelled pointer, picks nothing.
- `aria-*` and keyboard behavior don't change: the radiogroup and its roving
  focus stay the accessible way to select.

Unknown, to settle before building:

- **Conflict with the drag that turns the cube.** `picker/gesture-wiring` makes
  a one-finger drag on the grid a tracked turn. Press-drag-select needs another
  start signal: a long press (e.g. 300 ms without moving past the slop) before
  the drag selects, or selecting only after the drag starts on a patch, with
  turns limited to swipes that start on a peek strip or move fast. Decide with
  the user.
- Whether the preview is a loupe, an enlarged copy of the patch, or only the
  confirm button's color, and how it reads in both schemes.
- Whether a press-drag that ends on the selected patch should count as a pick
  (for the edge rule) or as nothing.

## How to Verify

- `vp test`: a pure function maps a pointer position to a patch index (gaps
  and outside positions give none), for the grid at several patch sizes.
- `vp test`: release dispatches `pick` for the patch under the pointer; release
  outside the grid and `pointercancel` dispatch nothing; mouse clicks still
  pick on click.
- On a real phone in Storybook: press, slide across several patches with the
  preview following, release picks the patch under the finger; the turn drag
  still works as decided above.
