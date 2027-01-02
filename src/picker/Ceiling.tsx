import type { Component } from "solid-js";
import { css, cx } from "../../styled-system/css";
import type { Hsl } from "../color/hsl";
import type { Face } from "../hsl/cube";
import { depthLabel, markerTop } from "../hsl/depth";
import { CEILING_PERSPECTIVE, CEILING_TILT } from "../hsl/motion";
import { draggable, focusRing, GRID_WIDTH } from "./surface";

export type CeilingProps = {
  face: Face;
  selection: Hsl;
  /** `depthGradient(ceilingStops(face, selection))`: the depth range, max at the top. */
  gradient: string;
  onOpen: () => void;
  ref?: (el: HTMLButtonElement) => void;
  /** The tilted strip, which the panel drop starts from. */
  planeRef?: (el: HTMLElement) => void;
};

const buttonClass = css({
  display: "block",
  w: "full",
  h: "12",
  p: "0",
  bg: "transparent",
  border: "none",
  cursor: "pointer",
  // the 3D tilt is drawn inside a flat box, so the focus ring stays a plain rectangle
  perspective: `${CEILING_PERSPECTIVE}px`,
  perspectiveOrigin: "50% 100%",
  rounded: "md",
});

// A ceiling seen from below: the strip tilts toward the viewer around its bottom edge (spec §4.3).
const plane = css({
  position: "relative",
  display: "block",
  // As wide as the grid below it, whose top edge is its hinge.
  w: GRID_WIDTH,
  h: "full",
  mx: "auto",
  transformOrigin: "50% 100%",
  transform: `rotateX(${CEILING_TILT}deg)`,
  bgImage: "var(--ceiling-gradient)",
  borderWidth: "1px",
  borderColor: "picker.line",
});

const marker = css({
  position: "absolute",
  insetInline: "0",
  top: "var(--marker-top)",
  h: "2px",
  mt: "-1px",
  // dark with a white halo, like the slider thumb: it reads on any part of the gradient
  bgColor: "picker.inkOnColor.dark",
  boxShadow: "0 0 0 1px token(colors.picker.inkOnColor.light)",
});

/**
 * The depth variable's collapsed control: a tilted gradient button that opens the slider panel.
 * The panel covers it while open (spec §4.3), so it has no expanded state of its own.
 */
export const Ceiling: Component<CeilingProps> = (props) => {
  const value = () => props.selection[props.face.depth];

  return (
    <button
      ref={props.ref}
      type="button"
      class={cx(buttonClass, focusRing, draggable)}
      aria-label={`${depthLabel(props.face.depth, value())}. Open slider`}
      onClick={() => props.onOpen()}
      style={{
        "--ceiling-gradient": props.gradient,
        "--marker-top": markerTop(props.face.depth, value()),
      }}
    >
      <span ref={(el) => props.planeRef?.(el)} class={plane} aria-hidden="true">
        <span class={marker} />
      </span>
    </button>
  );
};
