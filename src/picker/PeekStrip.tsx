import type { Component } from "solid-js";
import { cx, sva } from "../../styled-system/css";
import type { TurnDirection } from "../hsl/cube";
import { PEEK_TURN, type PeekSide } from "../hsl/face";
import { focusRing, GRID_HEIGHT, GRID_WIDTH, STRIP_THICKNESS } from "./surface";

export type PeekStripProps = {
  side: PeekSide;
  /** The turn it makes, from `turnLabel`. */
  label: string;
  onTurn: (direction: TurnDirection) => void;
};

// The hit area grows 10 px away from the grid and along the strip, never over the grid's patches:
// every side extends but the one facing the grid.
const HIT = "-10px";

const strip = sva({
  slots: ["root", "chevron"],
  base: {
    root: {
      position: "relative",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      p: "0",
      bgColor: "picker.line",
      color: "picker.muted",
      borderWidth: "0",
      rounded: "xs",
      cursor: "pointer",
      _hover: { color: "picker.ink" },
      _focusVisible: { color: "picker.ink" },
      _after: { content: '""', position: "absolute", inset: HIT },
    },
    chevron: { w: "2.5", h: "2.5", flex: "none" },
  },
  variants: {
    side: {
      left: {
        root: { w: STRIP_THICKNESS, h: GRID_HEIGHT, _after: { right: "0" } },
        chevron: { transform: "rotate(180deg)" },
      },
      right: { root: { w: STRIP_THICKNESS, h: GRID_HEIGHT, _after: { left: "0" } } },
      top: {
        root: { h: STRIP_THICKNESS, w: GRID_WIDTH, _after: { bottom: "0" } },
        chevron: { transform: "rotate(-90deg)" },
      },
      bottom: {
        root: { h: STRIP_THICKNESS, w: GRID_WIDTH, _after: { top: "0" } },
        chevron: { transform: "rotate(90deg)" },
      },
    },
  },
});

/**
 * A peek strip (spec §4.5): a plain button on one edge of the grid that turns the cube toward its
 * side, marked with a chevron pointing that way. It shows no colors: a turn pivots on the selection,
 * so no color on the edge can both preview the next face and relate to the patches beside it.
 */
export const PeekStrip: Component<PeekStripProps> = (props) => {
  // A strip never changes side, so its classes are fixed at creation.
  const classes = strip({ side: props.side });
  return (
    <button
      type="button"
      aria-label={props.label}
      class={cx(classes.root, focusRing)}
      onClick={() => props.onTurn(PEEK_TURN[props.side])}
    >
      {/* Points right; the side variant turns it toward the strip's own side. */}
      <svg class={classes.chevron} viewBox="0 0 10 10" aria-hidden="true">
        <path
          d="M3.5 1.5 7 5 3.5 8.5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
  );
};
