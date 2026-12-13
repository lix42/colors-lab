---
title: Theme, schemes and fonts
status: done
deps: [color/hsl]
summary: Panda light/dark schemes, surface texture, fonts, theme.ts (screenScheme, tintedSurface)
done: "2026-12-12 #17"
---

# Theme, schemes and fonts

## Goal

The picker's visual foundation: light and dark schemes that adapt to the colors on
screen, a hue-tinted surface with a dot texture, ink that stays readable on any
patch, and self-hosted fonts.

## Design

Spec [§7](../../hsl-picker/design-spec.md#7-styling).

- `panda.config.ts`: `picker.*` semantic tokens for both schemes (table in §7),
  built from `SCHEME_COLORS` in `src/hsl/theme.ts`, plus scheme-independent
  `picker.inkOnColor.dark`/`.light` built from `INK_ON_COLOR` in
  `src/color/hsl.ts` (neither repeated as literals); a custom condition
  `_schemeDark` (`[data-scheme=dark] &`) on the picker root; `body`/`mono` font
  tokens. Run `vp exec panda codegen` after.
- `src/color/rgb.ts`: the sRGB helpers, exported — `hexToRgb`, `rgbLuminance`
  and `contrastRatio` moved out of `hsl.ts`, `rgbToHex` extracted from its
  `toHex`, plus new `mixRgb` and `cieLightness`; `hsl.ts` also exports
  `hslToRgb` and `chroma`.
- `src/hsl/theme.ts`: `screenScheme(colors, previous)` — the grid's colors come
  from `faceColors` (patches are painted by CSS, so there is no color list in the
  DOM); mean CIE L* (from `relativeLuminance` in `src/color/hsl.ts`) above 55 →
  dark, below 45 → light, else previous; plus a tint `{ hue, amount }` from the
  circular hue mean weighted by HSL chroma (Deviation from saturation), amount
  `8% · |Σ cᵢ·uᵢ| / n`, none below a resultant of 0.1.
  `tintedSurface(scheme, tint)` → `{ ground, surface }`: sRGB mix toward
  `hsl(tint 100% 50%)`, as hex, for `--ground`/`--surface`.
- `src/picker/surface.ts`: shared `ground` and `surface` classes — tinted
  background with an untinted fallback, 300 ms scheme cross-fade (instant under
  reduced motion), and on `surface` the dot texture: 1.5 px dots at 52 px pitch,
  ink at 7%, offset by `--texture-origin`, dropped under `prefers-contrast: more`
  (Proposed).
- Fonts: `@fontsource/ibm-plex-sans` (400/500/600) and `@fontsource/ibm-plex-mono`
  (400/500), imported in `src/fonts.ts`, which `src/index.tsx` and
  `.storybook/preview.ts` import (Proposed).
- `src/picker/Theme.stories.tsx`: both schemes and the tint across hues.

## How to Verify

`vp check`, `vp test` and `vp build` pass. `theme.test.ts` covers the thresholds
and hysteresis band, the circular mean across 0/360, chroma weighting (near-black
and near-white colors barely tint), no tint for grays and evenly spread hues, and 4.5:1 for ink and muted on the tinted surface for every hue in 15°
steps, both schemes, full tint.
