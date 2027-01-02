import { type Component, createMemo, Show } from "solid-js";
import { css, cx, sva } from "../../styled-system/css";
import { type TurnDirection, type Variable, VARIABLES } from "../hsl/cube";
import { depthLabel, formatDepth, gridLabel, turnLabel } from "../hsl/depth";
import { axisEnds, GRID_COLUMNS, type GridLayout, PEEK_TURN, type PeekSide } from "../hsl/face";
import type { PickerAction, PickerState } from "../hsl/state";
import { DepthControl } from "./DepthControl";
import { onEscape } from "./DepthPanel";
import { FaceGrid } from "./FaceGrid";
import { PeekStrip } from "./PeekStrip";
import { draggable, focusRing, outlineButton, STRIP_THICKNESS, surface, texture } from "./surface";
import type { PartRef } from "./transition";
import type { GestureRefs } from "./useGestures";
import { ZoomControl } from "./ZoomControl";

export type PickerFaceProps = {
  /** The state as displayed (`view()` in HslPicker). */
  state: PickerState;
  /** `faceLayout` of `state`, memoized by the host. */
  layout: GridLayout;
  /** Picks, moves, edge re-lays and depth steps; returns the state the action left. */
  dispatch: (action: PickerAction) => PickerState;
  onTurn: (direction: TurnDirection) => void;
  onZoom: (delta: 1 | -1) => void;
  /** Asks to open or close the depth panel. */
  onToggle: (open: boolean) => void;
  /** A second grid over this one, while a zoom or a re-lay moves between the two. */
  gridPreview?: GridLayout;
  /** The panel drop is running. */
  dropping?: boolean;
  partRef?: PartRef;
  /** Absent on a preview, which takes no input. */
  gestures?: GestureRefs;
};

// The gap between the grid and each strip.
const PLANE_GAP = "token(spacing.2)";
// The gap between the plane and the axis labels.
const REGION_GAP = "token(spacing.1)";
// The strip's thickness plus the gap to the grid: where the grid starts inside the plane.
const GRID_INSET = `calc(${STRIP_THICKNESS} + ${PLANE_GAP})`;
// How far the texture layer reaches past the plane on every side; the card clips it.
const REACH = "100vmax";
// The y-axis label's width: its text runs vertically, one line of xs text.
const Y_AXIS = "token(sizes.4)";
// Patches fill the card's width (spec §4.2): what's left after the two y-axis columns (the label and
// the empty one mirroring it), the strips and their gaps, split over the columns and the gaps
// between them; between 16 and 48 px. `cqi` resolves where the token is used, against this card.
const PATCH = `clamp(token(sizes.4), calc((100cqi - 2 * (${Y_AXIS} + ${REGION_GAP}) - 2 * ${GRID_INSET} - ${GRID_COLUMNS - 1} * token(spacing.patchGap)) / ${GRID_COLUMNS}), token(sizes.12))`;

const face = sva({
  slots: [
    "root",
    "depthLabel",
    "gridRegion",
    "plane",
    "textureLayer",
    "axisLabel",
    "axisName",
    "footer",
    "done",
  ],
  base: {
    root: {
      // A stacking context of its own, so the texture layer paints above the card's background and
      // below everything on it; it also clips the layer to the card.
      isolation: "isolate",
      overflow: "hidden",
      // The patch size is measured against this card's width.
      containerType: "inline-size",
      "--sizes-patch": PATCH,
      display: "grid",
      gap: "3",
      p: "3",
      w: "full",
      rounded: "xl",
      borderWidth: "1px",
      borderColor: "picker.line",
      fontFamily: "body",
    },
    depthLabel: { fontSize: "sm", fontWeight: "500", textAlign: "center" },
    // Two equal 1fr columns around the plane, the first holding the y-axis label, so the grid sits
    // at the card's center, under the ceiling.
    gridRegion: {
      display: "grid",
      gridTemplateColumns: "1fr auto 1fr",
      gridTemplateAreas: '"y plane ." ". x ."',
      gap: REGION_GAP,
    },
    // The strips on the grid's four edges, in tab order top, left, grid, right, bottom.
    plane: {
      gridArea: "plane",
      position: "relative",
      display: "grid",
      gridTemplateAreas: '". top ." "left grid right" ". bottom ."',
      gap: PLANE_GAP,
      alignItems: "center",
      justifyItems: "center",
    },
    // Anchored to the plane, so a tile's center lands in a gap between patches wherever the grid
    // sits on the card: the grid starts GRID_INSET in, and a tile one patch plus one gap wide
    // starting half a patch past that puts its center on the first gap (spec §7).
    textureLayer: {
      position: "absolute",
      inset: `-${REACH}`,
      zIndex: "-1",
      pointerEvents: "none",
      "--texture-origin": `calc(${REACH} + ${GRID_INSET} + token(sizes.patch) / 2) calc(${REACH} + ${GRID_INSET} + token(sizes.patch) / 2)`,
    },
    axisLabel: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      gap: "2",
      fontSize: "xs",
      color: "picker.muted",
      fontVariantNumeric: "tabular-nums",
    },
    axisName: { color: "picker.ink", fontWeight: "500" },
    footer: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "4" },
    done: { px: "3", fontWeight: "500" },
  },
});

const AREA: Record<PeekSide | "grid", string> = {
  top: css({ gridArea: "top" }),
  left: css({ gridArea: "left" }),
  // Grids that zoom or slide stay in this window, which leaves room for the mark's outline
  // (5 px when focused) and ends short of the strips.
  grid: css({
    gridArea: "grid",
    display: "grid",
    clipPath: "inset(-6px)",
    "& > *": { gridArea: "1 / 1" },
  }),
  right: css({ gridArea: "right" }),
  bottom: css({ gridArea: "bottom" }),
};

// Each axis label spans the grid's own extent, so its end values sit by the outer patches.
// The y label reads bottom to top, so its first child is the bottom value.
const yAxis = css({
  gridArea: "y",
  justifySelf: "end",
  w: Y_AXIS,
  writingMode: "vertical-rl",
  transform: "rotate(180deg)",
  // Physical sides: in vertical writing, py would pad the label's left and right.
  paddingTop: GRID_INSET,
  paddingBottom: GRID_INSET,
});
const xAxis = css({ gridArea: "x", px: GRID_INSET });

// The low end, the variable's name, the high end; the y label is turned to read bottom to top.
const AxisLabel: Component<{ class: string; variable: Variable; low: number; high: number }> = (
  props,
) => {
  const classes = face();
  return (
    <div class={cx(classes.axisLabel, props.class)}>
      <span>{formatDepth(props.variable, props.low)}</span>
      <span class={classes.axisName}>{VARIABLES[props.variable].name}</span>
      <span>{formatDepth(props.variable, props.high)}</span>
    </div>
  );
};

/**
 * One face of the cube (spec §4.2): the depth label, the depth control (ceiling, and the panel that
 * covers it and the grid region while open), the grid region (axis labels and the four peek
 * strips around the grid), and a footer with the zoom control and, while the panel is open, its
 * Done button.
 */
export const PickerFace: Component<PickerFaceProps> = (props) => {
  const classes = face();
  const ends = createMemo(() => axisEnds(props.state.face, props.layout.params));

  const strip = (side: PeekSide) => (
    <div class={AREA[side]}>
      <PeekStrip
        side={side}
        label={turnLabel(props.state.face, PEEK_TURN[side])}
        onTurn={props.onTurn}
      />
    </div>
  );

  return (
    <div class={cx(surface, classes.root)}>
      {/* The ceiling's own label says this to assistive tech. */}
      <p class={classes.depthLabel} aria-hidden="true">
        {depthLabel(props.state.face.depth, props.state.selection[props.state.face.depth])}
      </p>
      <DepthControl
        face={props.state.face}
        selection={props.state.selection}
        expanded={props.state.expanded}
        dropping={props.dropping}
        partRef={props.partRef}
        gestures={props.gestures}
        onToggle={props.onToggle}
        onDepth={(value) => props.dispatch({ type: "setDepth", value })}
      >
        <div class={classes.gridRegion}>
          <AxisLabel
            class={yAxis}
            variable={props.state.face.y}
            low={ends().bottom}
            high={ends().top}
          />
          <div ref={(el) => props.gestures?.grid(el)} class={cx(classes.plane, draggable)}>
            <div class={cx(classes.textureLayer, texture)} aria-hidden="true" />
            {strip("top")}
            {strip("left")}
            <div class={AREA.grid}>
              <div ref={(el) => props.partRef?.("grid", el)}>
                <FaceGrid
                  params={props.layout.params}
                  mark={props.layout.mark}
                  label={gridLabel(props.state.face, props.state.selection)}
                  dispatch={props.dispatch}
                />
              </div>
              <Show when={props.gridPreview}>
                {(preview) => (
                  <div ref={(el) => props.partRef?.("gridPreview", el)} inert aria-hidden="true">
                    <FaceGrid
                      params={preview().params}
                      mark={preview().mark}
                      label=""
                      dispatch={props.dispatch}
                    />
                  </div>
                )}
              </Show>
            </div>
            {strip("right")}
            {strip("bottom")}
          </div>
          <AxisLabel
            class={xAxis}
            variable={props.state.face.x}
            low={ends().left}
            high={ends().right}
          />
        </div>
      </DepthControl>
      <div class={classes.footer}>
        <ZoomControl zoom={props.state.zoom} onZoom={props.onZoom} />
        <Show when={props.state.expanded}>
          <button
            type="button"
            class={cx(outlineButton, classes.done, focusRing)}
            onClick={() => props.onToggle(false)}
            // Outside the panel, whose own Escape doesn't reach here.
            onKeyDown={onEscape(() => props.onToggle(false))}
          >
            Done
          </button>
        </Show>
      </div>
    </div>
  );
};
