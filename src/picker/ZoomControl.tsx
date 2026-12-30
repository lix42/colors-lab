import type { Component } from "solid-js";
import { css, cx } from "../../styled-system/css";
import { type ZoomLevel, zoomBy, zoomLabel } from "../hsl/axis";
import { focusRing } from "./surface";

export type ZoomControlProps = {
  zoom: ZoomLevel;
  onZoom: (delta: 1 | -1) => void;
};

const root = css({ display: "inline-flex", alignItems: "center", gap: "2" });

const button = cx(
  css({
    w: "8",
    h: "8",
    p: "0",
    display: "grid",
    placeItems: "center",
    borderWidth: "1px",
    borderColor: "picker.line",
    rounded: "md",
    bgColor: "transparent",
    color: "picker.ink",
    fontSize: "lg",
    lineHeight: "1",
    cursor: "pointer",
    // Panda's _disabled matches aria-disabled="true" too
    _disabled: { opacity: 0.4, cursor: "default" },
  }),
  focusRing,
);

const level = css({
  minW: "8",
  textAlign: "center",
  fontFamily: "mono",
  fontSize: "sm",
  color: "picker.ink",
});

/**
 * Zoom out, the level (1× … 16×), zoom in (spec §4.6). At a limit a button is `aria-disabled`, not
 * `disabled`: a native disabled button would drop keyboard focus to the page the moment a press
 * reaches the limit. It stays focusable and is announced as unavailable. A press there is still
 * reported, and the reducer ignores it: while a zoom plays, `zoom` is the level it is leaving, so a
 * press that looks past the limit can be the way back.
 */
export const ZoomControl: Component<ZoomControlProps> = (props) => {
  // at a limit, a step goes nowhere
  const atMin = () => zoomBy(props.zoom, -1) === props.zoom;
  const atMax = () => zoomBy(props.zoom, 1) === props.zoom;

  return (
    <div role="group" aria-label="Zoom" class={root}>
      <button
        type="button"
        aria-label="Zoom out"
        aria-disabled={atMin()}
        class={button}
        onClick={() => props.onZoom(-1)}
      >
        −
      </button>
      <span class={level} aria-live="polite">
        {zoomLabel(props.zoom)}
      </span>
      <button
        type="button"
        aria-label="Zoom in"
        aria-disabled={atMax()}
        class={button}
        onClick={() => props.onZoom(1)}
      >
        +
      </button>
    </div>
  );
};
