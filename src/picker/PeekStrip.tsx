import { type Component, For } from "solid-js";
import { cx, sva } from "../../styled-system/css";
import type { TurnDirection } from "../hsl/cube";
import {
  type FaceParams,
  faceVars,
  PEEK_TURN,
  type PeekSide,
  patchBackground,
  peekCellPositions,
} from "../hsl/face";
import { focusRing } from "./surface";

export type PeekStripProps = {
  side: PeekSide;
  /** The strip's `FaceParams`, from `peekStrips`. */
  params: FaceParams;
  /** The turn it makes, from `turnLabel`. */
  label: string;
  onTurn: (direction: TurnDirection) => void;
};

// The hit area grows 10 px away from the grid and along the strip, never over the grid's patches:
// every side extends but the one facing the grid.
const HIT = "-10px";

const strip = sva({
  slots: ["root", "cell"],
  base: {
    root: {
      position: "relative",
      display: "flex",
      // the grid's gap, so each cell lines up with its row or column
      gap: "patchGap",
      p: "0",
      bgColor: "transparent",
      borderWidth: "0",
      cursor: "pointer",
      _after: { content: '""', position: "absolute", inset: HIT },
    },
    // a patch long; the cross axis stretches to the strip's thickness
    cell: { flex: "none", flexBasis: "patch", rounded: "xs" },
  },
  variants: {
    side: {
      left: { root: { flexDirection: "column", w: "3.5", _after: { right: "0" } } },
      right: { root: { flexDirection: "column", w: "3.5", _after: { left: "0" } } },
      top: { root: { h: "3.5", _after: { bottom: "0" } } },
      bottom: { root: { h: "3.5", _after: { top: "0" } } },
    },
  },
});

/**
 * A peek strip (spec §4.5): a button previewing the face a turn toward its side brings in. CSS paints
 * its cells from the nine `faceVars` on the button, as the grid's patches; each cell's formula is
 * written once.
 */
export const PeekStrip: Component<PeekStripProps> = (props) => {
  // A strip never changes side, so its classes and cell formulas are fixed at creation.
  const classes = strip({ side: props.side });
  const cells = peekCellPositions(props.side).map(({ col, row }) => patchBackground(col, row));
  return (
    <button
      type="button"
      aria-label={props.label}
      class={cx(classes.root, focusRing)}
      style={faceVars(props.params)}
      onClick={() => props.onTurn(PEEK_TURN[props.side])}
    >
      <For each={cells}>{(background) => <span class={classes.cell} style={{ background }} />}</For>
    </button>
  );
};
