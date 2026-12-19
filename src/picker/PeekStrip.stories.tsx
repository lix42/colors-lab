import { type Component, createMemo } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { css, cx } from "../../styled-system/css";
import type { Hsl } from "../color/hsl";
import type { ZoomLevel } from "../hsl/axis";
import { type Face, START_FACE } from "../hsl/cube";
import { gridLabel, turnLabel } from "../hsl/depth";
import { PEEK_TURN, type PeekSide } from "../hsl/face";
import type { Scheme } from "../hsl/theme";
import { FaceGrid } from "./FaceGrid";
import { PeekStrip } from "./PeekStrip";
import { ground } from "./surface";
import { createPickerStory } from "./storyState";
import { ZoomControl } from "./ZoomControl";

type Args = { face: Face; initial: Hsl; zoom: ZoomLevel; scheme: Scheme };

// The grid region as PickerFace will lay it out (spec §4.2): the strips on the grid's four edges,
// in tab order top, left, grid, right, bottom. The template keeps each strip on its own edge.
const region = css({
  display: "grid",
  gridTemplateAreas: '". top ." "left grid right" ". bottom ."',
  gap: "2",
  alignItems: "center",
  justifyItems: "center",
  w: "fit-content",
});
const AREA: Record<PeekSide, string> = {
  top: css({ gridArea: "top" }),
  left: css({ gridArea: "left" }),
  right: css({ gridArea: "right" }),
  bottom: css({ gridArea: "bottom" }),
};

// Wired to the real reducer, as HslPicker wires it.
const Picker: Component<Args> = (props) => {
  const { state, dispatch, layout } = createPickerStory(props.initial, props.face, props.zoom);
  const label = createMemo(() => gridLabel(state().face, state().selection));

  const strip = (side: PeekSide) => (
    <div class={AREA[side]} data-side={side}>
      <PeekStrip
        side={side}
        label={turnLabel(state().face, PEEK_TURN[side])}
        onTurn={(direction) => dispatch({ type: "turn", direction })}
      />
    </div>
  );

  return (
    <div
      data-scheme={props.scheme}
      class={cx(ground, css({ p: "6", display: "grid", gap: "4", fontFamily: "body" }))}
    >
      <div class={region}>
        {strip("top")}
        {strip("left")}
        <div class={css({ gridArea: "grid" })}>
          <FaceGrid
            params={layout().params}
            mark={layout().mark}
            label={label()}
            dispatch={dispatch}
          />
        </div>
        {strip("right")}
        {strip("bottom")}
      </div>
      <div class={css({ display: "flex", alignItems: "center", gap: "4" })}>
        <ZoomControl zoom={state().zoom} onZoom={(delta) => dispatch({ type: "zoom", delta })} />
        <span class={css({ fontSize: "xs", color: "picker.muted" })}>{label()}</span>
      </div>
    </div>
  );
};

/** Every strip is a turn button on its own edge. */
const checkStrips = async (canvasElement: HTMLElement) => {
  const areas = [...canvasElement.querySelectorAll<HTMLElement>("[data-side]")];
  await expect(areas).toHaveLength(4);
  for (const area of areas)
    await expect(within(area).getByRole("button")).toHaveAccessibleName(/^Turn /);
};

const meta = {
  title: "Picker/PeekStrip",
  component: Picker,
  args: { face: START_FACE, initial: { h: 210, s: 64, l: 56 }, zoom: 0, scheme: "light" },
  play: ({ canvasElement }) => checkStrips(canvasElement),
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The four strips around the grid; click one to turn. */
export const AroundGrid: Story = {};

export const Zoomed: Story = { args: { zoom: 2 } };

export const DarkScheme: Story = { args: { scheme: "dark" } };

/** Clicking the right strip turns toward it: Hue goes onto the slider. */
export const TurnFromStrip: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Turn right: put Hue on the slider" }),
    );
    await waitFor(() =>
      expect(canvas.getByRole("radiogroup")).toHaveAccessibleName(
        "Lightness by Saturation at Hue 210°",
      ),
    );
    await checkStrips(canvasElement);
  },
};
