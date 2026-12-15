import type { INK_ON_COLOR } from "../color/hsl";
import { css } from "../../styled-system/css";

// Scheme changes cross-fade the background and text colors, instantly under reduced motion (spec §7).
const crossFade = {
  transitionProperty: "background-color, color",
  transitionDuration: "300ms",
  transitionTimingFunction: "ease-out",
  _motionReduce: { transitionDuration: "0s" },
} as const;

/**
 * The picker's page background: the tinted `--ground` from `tintedSurface`, or the scheme's
 * untinted ground when it isn't set. Put it on the element with `data-scheme`, or inside it.
 */
export const ground = css(crossFade, {
  bgColor: "var(--ground, token(colors.picker.ground))",
  color: "picker.ink",
});

/**
 * The face card and panel: the tinted `--surface` (untinted fallback) with the patch-pitch dot
 * texture (spec §7). Set `--texture-origin` (a `background-position`) to the top-left corner of a
 * patch-sized tile whose center lies in a gap between patches.
 */
export const surface = css(crossFade, {
  bgColor: "var(--surface, token(colors.picker.surface))",
  color: "picker.ink",
  backgroundImage:
    "radial-gradient(circle, color-mix(in srgb, token(colors.picker.ink) 7%, transparent) 0.75px, transparent 1px)",
  // one patch plus one gap, so each tile's center dot sits in a gap
  backgroundSize:
    "calc(token(sizes.patch) + token(spacing.patchGap)) calc(token(sizes.patch) + token(spacing.patchGap))",
  backgroundPosition: "var(--texture-origin, 0 0)",
  _moreContrast: { backgroundImage: "none" },
});

/** Text on a patch, swatch or confirm button, keyed by `contrastInk`'s answer for its color. */
export const inkOnColor: Record<keyof typeof INK_ON_COLOR, string> = {
  dark: css({ color: "picker.inkOnColor.dark" }),
  light: css({ color: "picker.inkOnColor.light" }),
};

/** The picker's keyboard focus ring, for its buttons. */
export const focusRing = css({
  _focusVisible: { outline: "2px solid", outlineColor: "picker.ink", outlineOffset: "2px" },
});
