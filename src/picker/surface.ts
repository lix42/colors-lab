import type { INK_ON_COLOR } from "../color/hsl";
import { css } from "../../styled-system/css";
import { GRID_COLUMNS, GRID_ROWS } from "../hsl/face";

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

/** The face card and panel: the tinted `--surface`, or the scheme's untinted surface. */
export const surface = css(crossFade, {
  bgColor: "var(--surface, token(colors.picker.surface))",
  color: "picker.ink",
});

// Layout shared by the grid's neighbours. A constant, not a token, where it is a formula of
// tokens; every one follows `--sizes-patch`, which PickerFace sets from the card's width.

/** The picker's width at most: a phone's (spec §11). */
export const PICKER_MAX_WIDTH = "430px";
/** The grid's width and height: its patches and the gaps between them. */
export const GRID_WIDTH = `calc(${GRID_COLUMNS} * token(sizes.patch) + ${GRID_COLUMNS - 1} * token(spacing.patchGap))`;
export const GRID_HEIGHT = `calc(${GRID_ROWS} * token(sizes.patch) + ${GRID_ROWS - 1} * token(spacing.patchGap))`;
/** A peek strip's thickness. */
export const STRIP_THICKNESS = "token(sizes.3.5)";

/**
 * The surface's dot texture (spec §7): one dot per patch-plus-gap tile, so dots sit in the gaps
 * between patches once the tile lines up with the grid. Set `--texture-origin` (a
 * `background-position`) to the top-left corner of a tile whose center lies in such a gap.
 * Dropped under `prefers-contrast: more`.
 */
export const texture = css({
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

/** The picker's small outlined buttons; each adds its own content layout and type. */
export const outlineButton = css({
  h: "8",
  borderWidth: "1px",
  borderColor: "picker.line",
  rounded: "md",
  bgColor: "transparent",
  color: "picker.ink",
  cursor: "pointer",
});

/** An element whose drags are gestures (spec §5.1): the browser neither pans, zooms nor selects text. */
export const draggable = css({ touchAction: "none", userSelect: "none" });
