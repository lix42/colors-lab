# HSL Cube Picker — picker Progress Log

Execution log for the `picker` epic: what was done and how, key decisions, what
works, what doesn't. Task status lives in each task file's frontmatter; this file is
the narrative beside it. Append entries (`tasks log <id> "…"`); don't rewrite earlier ones.

## Epic summary

- **theme:** IBM Plex Sans/Mono load app-wide from `src/fonts.ts` (imported by
  `src/index.tsx` and `.storybook/preview.ts`); use the `body`/`mono` font
  tokens. Picker colors are `picker.*` semantic tokens, switched by
  `data-scheme="dark"` on an ancestor. Text on an arbitrary color uses
  `inkOnColor[contrastInk(c)]` from `src/picker/surface.ts`. sRGB helpers
  (`hexToRgb`, `mixRgb`, `contrastRatio`, `cieLightness`…) live in
  `src/color/rgb.ts`.

## theme

**Status:** done
**Updated:** 2026-12-12

- 2026-10-19: filed. Goal: Panda light/dark schemes, surface texture, fonts, theme.ts (screenScheme, tintedSurface)
- 2026-10-20: plan revised: screenScheme's colors come from faceCells, since patches are painted by CSS (spec §7.1).
- 2026-10-20: plan revised after review: screenScheme is fed by faceColors(params) (patchColor at all 35 positions), not faceCells, which no longer exists (spec §3.5).
- 2026-12-12: Started. Agreed plan: sRGB helpers move to src/color/rgb.ts; SCHEME_COLORS in theme.ts is the single source for the scheme tokens; tint weighted by HSL chroma (Deviation from spec's saturation); tintedSurface = sRGB mix toward hsl(tint 100% 50%), computed in JS as hex; shared ground/surface classes in src/picker/surface.ts; fonts also imported in .storybook/preview.ts; Theme story.
- 2026-12-12: Implemented. src/color/rgb.ts holds the sRGB helpers (hsl.ts imports them; hslToRgb now exported). src/hsl/theme.ts: SCHEME_COLORS (single source for the scheme tokens; panda.config.ts imports it and INK_ON_COLOR from src/ — Panda's config loader bundles them fine), screenScheme (chroma-weighted tint, Deviation recorded in spec §7/§11), tintedSurface(scheme, tint) → { ground, surface } hex. Worst full-tint contrast: light 4.85:1 (muted on ground, hue 240), dark 5.08:1 (muted on surface, hue 60).
- 2026-12-12: Panda: condition _schemeDark = '[data-scheme=dark] &' emits the dark token values on [data-scheme=dark] itself, so the root and its subtree both get them. Gotcha: bg maps to the background shorthand — use bgColor when a texture (background-image/size/position) shares the element. token() inside string values resolves to var(--colors-…). Preset-panda has fonts.sans/serif/mono; we add body and override mono.
- 2026-12-12: src/picker/surface.ts exports ground/surface classes for later components (cx them in); --texture-origin positions the 52px tile whose center dot sits in a patch gap. Fonts in src/fonts.ts, imported by index.tsx and .storybook/preview.ts. Theme.stories.tsx (Schemes, TintAcrossHues) checked in a browser: Plex loads, computed colors match tokens in both schemes, tint reads well.
- 2026-12-12: Cleanup pass (/simplify): chroma moved to src/color/hsl.ts and cieLightness to src/color/rgb.ts (color math belongs in src/color), with direct tests (new rgb.test.ts); thresholds and ScreenScheme no longer exported; surface.ts gains inkOnColor[contrastInk(c)] so patches, swatch and confirm button share one mapping; trimmed doc comments that restated constants. For compose: memo the scheme string separately from the tint (screenScheme returns a fresh object each call), so data-scheme and the cross-fade aren't touched on every pick.
- 2026-12-12: Done. Landed: SCHEME_COLORS + screenScheme/tintedSurface in src/hsl/theme.ts (chroma-weighted tint, sRGB mix — both recorded in spec §7/§11), sRGB helpers exported from src/color/rgb.ts, picker.* semantic tokens with the _schemeDark condition, IBM Plex via src/fonts.ts, shared ground/surface/inkOnColor classes in src/picker/surface.ts, Theme story. Verified: vp check, vp test (2366), vp build, build-storybook; Storybook checked in a browser; worst full-tint contrast 4.85 (light) / 5.08 (dark). Review: 6 reviewers, only two minor docs findings, fixed. For dependents: compose sets data-scheme on the picker root and --ground/--surface from tintedSurface, and should memo the scheme string apart from the tint; NO_TINT is a shared object — don't mutate returned tints; schemes don't nest (only dark has its own selector).

## face-grid

**Status:** not started
**Updated:** 2026-10-20

- 2026-10-19: filed. Goal: 5 x 7 patch radiogroup: roving focus, keyboard, ring variants, stories
- 2026-10-20: plan revised: the grid gets FaceParams, not colors; the container carries faceVars, each patch's patchBackground is written once (spec §7.1). Only the ringed patch has an hsl() label, others are positional (Deviation, spec §4.4); one createSelector drives ring, aria-checked, tabIndex and label.
- 2026-10-20: plan revised after review: the ringed patch's label follows depth steps (a MutationObserver sees only that aria-label on a depth change); positional labels count from 1; the click reads props.params.

## depth-panel

**Status:** not started
**Updated:** 2026-10-19

- 2026-10-19: filed. Goal: collapsed ceiling button, expanded panel with vertical depth slider, focus handling

## peek-zoom

**Status:** not started
**Updated:** 2026-10-20

- 2026-10-19: filed. Goal: edge peek-strip buttons and the zoom -/level/+ control
- 2026-10-20: plan revised: strips get FaceParams from peekStrips and color their cells with faceVars + patchBackground, like the grid (spec §7.1).

## compose

**Status:** not started
**Updated:** 2026-10-20

- 2026-10-19: filed. Goal: public HslPicker: controlled/uncontrolled, confirm/cancel, live region
- 2026-10-20: plan revised: memos are faceLayout / peekStrips / ceilingStops; screenScheme is fed by faceCells on commit (spec §7.1).
- 2026-10-20: plan revised after review: screenScheme is a memo over the displayed state fed by faceColors(params), not faceCells on commit; it follows picks, moves, depth steps and committed turns/zooms, never a transition's preview (spec §7).

## transitions

**Status:** not started
**Updated:** 2026-10-19

- 2026-10-19: filed. Goal: motion.ts + transition.ts: triggered/tracked turn, zoom, panel drop; settling; reduced motion

## gesture-wiring

**Status:** not started
**Updated:** 2026-10-19

- 2026-10-19: filed. Goal: useGestures.ts: tracked drag and pinch, panel drag, wheel, dblclick
