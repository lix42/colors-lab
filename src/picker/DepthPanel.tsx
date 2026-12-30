import { type Component, createUniqueId } from "solid-js";
import { cx, sva } from "../../styled-system/css";
import { contrastInk, type Hsl, toCss, toHex } from "../color/hsl";
import type { Face, Variable } from "../hsl/cube";
import { depthLabel, depthMax, formatDepth, stepDepth } from "../hsl/depth";
import { focusRing, inkOnColor, surface, texture } from "./surface";
import type { PartRef } from "./transition";

// The range input's pseudo-elements need one rule per engine: a selector list would drop the whole
// rule in the engine that doesn't know the other's pseudo-element.
const track = {
  w: "full",
  h: "full",
  rounded: "md",
  bgImage: "var(--track-gradient)",
  borderWidth: "1px",
  borderColor: "picker.line",
} as const;

// dark with a white halo, like the ceiling marker: it reads on any part of the gradient
const thumb = {
  w: "full",
  h: "3",
  rounded: "sm",
  bgColor: "var(--selection-color)",
  border: "2px solid",
  borderColor: "picker.inkOnColor.dark",
  boxShadow: "0 0 0 1px token(colors.picker.inkOnColor.light)",
} as const;

const panel = sva({
  slots: ["root", "gradient", "content", "header", "label", "done", "body", "swatch", "slider"],
  base: {
    root: {
      position: "relative",
      h: "full",
      p: "4",
      rounded: "xl",
      borderWidth: "1px",
      borderColor: "picker.line",
      fontFamily: "body",
    },
    // The ceiling's gradient, which only the panel drop shows (spec §6.4).
    gradient: {
      position: "absolute",
      inset: "0",
      rounded: "inherit",
      bgImage: "var(--panel-gradient)",
      opacity: "0",
      pointerEvents: "none",
    },
    content: { display: "flex", flexDirection: "column", gap: "4", h: "full" },
    header: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3" },
    label: { fontWeight: "600" },
    done: {
      px: "3",
      py: "1.5",
      rounded: "md",
      borderWidth: "1px",
      borderColor: "picker.line",
      bgColor: "transparent",
      color: "picker.ink",
      fontWeight: "500",
      cursor: "pointer",
    },
    body: { display: "flex", flex: "1", gap: "4", minH: "0" },
    swatch: {
      display: "flex",
      flexDirection: "column",
      justifyContent: "flex-end",
      flex: "1",
      gap: "1",
      p: "3",
      rounded: "lg",
      bgColor: "var(--selection-color)",
      fontFamily: "mono",
      fontSize: "sm",
    },
    slider: {
      // vertical, maximum at the top (spec §4.3); the track is the depth gradient, not the default
      appearance: "none",
      writingMode: "vertical-lr",
      direction: "rtl",
      w: "10",
      h: "full",
      m: "0",
      bgColor: "transparent",
      cursor: "pointer",
      // wider than `focusRing`'s offset, to clear the thumb's halo
      _focusVisible: { outline: "2px solid", outlineColor: "picker.ink", outlineOffset: "4px" },
      "&::-webkit-slider-runnable-track": track,
      "&::-moz-range-track": track,
      "&::-webkit-slider-thumb": { ...thumb, appearance: "none" },
      "&::-moz-range-thumb": thumb,
    },
  },
});

export type DepthSliderProps = {
  id: string;
  variable: Variable;
  value: number;
  /** `depthGradient(stops)`, painted on the track. */
  gradient: string;
  onDepth: (value: number) => void;
  class?: string;
  ref?: (el: HTMLInputElement) => void;
};

/**
 * A native vertical range input for the depth value. Stored precision is 0.1, too fine for the
 * keyboard, so the arrow and Page keys go through `stepDepth` instead of the native step.
 */
export const DepthSlider: Component<DepthSliderProps> = (props) => {
  const max = () => depthMax(props.variable);

  const onKeyDown = (e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    const next = stepDepth(props.value, e.key, e.shiftKey, max());
    if (next === null) return;
    e.preventDefault();
    if (next !== props.value) props.onDepth(next);
  };

  return (
    <input
      ref={props.ref}
      id={props.id}
      class={props.class}
      type="range"
      min="0"
      max={max()}
      step="0.1"
      value={props.value}
      aria-valuetext={formatDepth(props.variable, props.value)}
      onInput={(e) => props.onDepth(Number(e.currentTarget.value))}
      onKeyDown={onKeyDown}
      style={{ "--track-gradient": props.gradient }}
    />
  );
};

export type DepthPanelProps = {
  face: Face;
  selection: Hsl;
  /** `depthGradient(ceilingStops(face, selection))`, for the slider track. */
  gradient: string;
  onDepth: (value: number) => void;
  /** Done, or Escape anywhere in the panel. */
  onDone: () => void;
  /** The slider, which the host focuses once the panel is open. */
  sliderRef?: (el: HTMLInputElement) => void;
  partRef?: PartRef;
};

/**
 * The open depth control, shown over the ceiling (spec §4.3): the depth name and value, Done, a
 * swatch of the selection, and the slider.
 */
export const DepthPanel: Component<DepthPanelProps> = (props) => {
  const classes = panel();
  const sliderId = createUniqueId();
  const variable = () => props.face.depth;
  const value = () => props.selection[variable()];

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    props.onDone();
  };

  return (
    <div
      ref={(el) => props.partRef?.("panel", el)}
      class={cx(surface, texture, classes.root)}
      style={{
        "--selection-color": toCss(props.selection),
        "--panel-gradient": props.gradient,
      }}
      onKeyDown={onKeyDown}
    >
      <div ref={(el) => props.partRef?.("panelContent", el)} class={classes.content}>
        <div class={classes.header}>
          <label for={sliderId} class={classes.label}>
            {depthLabel(variable(), value())}
          </label>
          <button type="button" class={cx(classes.done, focusRing)} onClick={() => props.onDone()}>
            Done
          </button>
        </div>
        <div class={classes.body}>
          <div class={cx(classes.swatch, inkOnColor[contrastInk(props.selection)])}>
            <span>{toCss(props.selection)}</span>
            <span>{toHex(props.selection)}</span>
          </div>
          <DepthSlider
            ref={(el) => props.sliderRef?.(el)}
            id={sliderId}
            class={classes.slider}
            variable={variable()}
            value={value()}
            gradient={props.gradient}
            onDepth={(v) => props.onDepth(v)}
          />
        </div>
      </div>
      <div
        ref={(el) => props.partRef?.("panelGradient", el)}
        class={classes.gradient}
        aria-hidden="true"
      />
    </div>
  );
};
