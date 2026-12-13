import { chroma, type Hsl, hslToRgb, normalizeHue, relativeLuminance } from "../color/hsl";
import { cieLightness, hexToRgb, mixRgb, rgbToHex } from "../color/rgb";

/** The picker's UI scheme, chosen against the colors on screen (spec §7). */
export type Scheme = "light" | "dark";

type SchemeColors = Record<"ground" | "surface" | "ink" | "muted" | "line", string>;

/**
 * The scheme colors of spec §7, the single source for the `picker.*` scheme tokens in
 * `panda.config.ts`. Ground and surface are the untinted bases `tintedSurface` mixes from.
 */
export const SCHEME_COLORS = {
  light: {
    ground: "#E7E7E4",
    surface: "#F5F5F3",
    ink: "#1A1A19",
    muted: "#595955",
    line: "#D6D6D2",
  },
  dark: {
    ground: "#1C1C1B",
    surface: "#262624",
    ink: "#F2F2EF",
    muted: "#A8A8A2",
    line: "#3A3A37",
  },
} as const satisfies Record<Scheme, SchemeColors>;

/** Mean CIE L* above this turns the scheme dark, below `LIGHT_BELOW` light; between keeps it. */
const DARK_ABOVE = 55;
const LIGHT_BELOW = 45;
/** The most tint mixed into ground and surface, as a fraction. */
export const MAX_TINT = 0.08;
/** Below this resultant length the on-screen hues have no clear mean, so there is no tint. */
const MIN_RESULTANT = 0.1;

/** A hue mixed into ground and surface; `amount` in [0, MAX_TINT], 0 for none. */
export type Tint = { hue: number; amount: number };
export const NO_TINT: Tint = { hue: 0, amount: 0 };

type ScreenScheme = { scheme: Scheme; tint: Tint };

const RAD = Math.PI / 180;

/**
 * Chroma-weighted circular hue mean; amount `MAX_TINT · |Σ cᵢ·uᵢ| / n`, the mean chroma scaled by
 * the resultant length (spec §7; chroma rather than saturation is a Deviation).
 */
const screenTint = (colors: readonly Hsl[]): Tint => {
  let x = 0;
  let y = 0;
  let total = 0;
  for (const c of colors) {
    const w = chroma(c);
    x += w * Math.cos(c.h * RAD);
    y += w * Math.sin(c.h * RAD);
    total += w;
  }
  const length = Math.hypot(x, y);
  if (total === 0 || length / total < MIN_RESULTANT) return NO_TINT;
  return { hue: normalizeHue(Math.atan2(y, x) / RAD), amount: (MAX_TINT * length) / colors.length };
};

/**
 * The scheme for the colors on screen (the grid's, from `faceColors`): dark when their mean CIE
 * L* is above `DARK_ABOVE`, light below `LIGHT_BELOW`, otherwise `previous`; plus the tint.
 */
export const screenScheme = (colors: readonly Hsl[], previous: Scheme): ScreenScheme => {
  if (colors.length === 0) return { scheme: previous, tint: NO_TINT };
  const meanL =
    colors.reduce((sum, c) => sum + cieLightness(relativeLuminance(c)), 0) / colors.length;
  const scheme = meanL > DARK_ABOVE ? "dark" : meanL < LIGHT_BELOW ? "light" : previous;
  return { scheme, tint: screenTint(colors) };
};

/**
 * The scheme's ground and surface with the tint mixed in, in sRGB toward the tint hue at full
 * saturation and 50% lightness, as hex for `--ground` and `--surface`. Ink, muted and line are not
 * tinted, so text contrast depends only on these two.
 */
export const tintedSurface = (scheme: Scheme, tint: Tint): { ground: string; surface: string } => {
  const toward = hslToRgb({ h: tint.hue, s: 100, l: 50 });
  const mix = (hex: string) => rgbToHex(mixRgb(hexToRgb(hex), toward, tint.amount));
  return { ground: mix(SCHEME_COLORS[scheme].ground), surface: mix(SCHEME_COLORS[scheme].surface) };
};
