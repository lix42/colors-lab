import { type Component, createMemo, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { css, cx } from "../../styled-system/css";
import type { Hsl } from "../color/hsl";
import type { ZoomLevel } from "../hsl/axis";
import { type Face, START_FACE } from "../hsl/cube";
import { gridLabel, turnLabel } from "../hsl/depth";
import {
  type FaceParams,
  faceLayout,
  PEEK_TURN,
  type PeekSide,
  patchColor,
  peekCellPositions,
  peekStrips,
} from "../hsl/face";
import { initialPickerState, type PickerAction, pickerReducer } from "../hsl/state";
import type { Scheme } from "../hsl/theme";
import { expectPainted } from "./expectPainted";
import { FaceGrid } from "./FaceGrid";
import { PeekStrip } from "./PeekStrip";
import { ground } from "./surface";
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

// Wired to the real reducer, as HslPicker will wire it.
const Picker: Component<Args> = (props) => {
  const [state, setState] = createSignal(initialPickerState(props.initial, props.face, props.zoom));
  const dispatch = (action: PickerAction) => {
    const next = pickerReducer(state(), action);
    setState(next);
    return next;
  };
  const layout = createMemo(() =>
    faceLayout(state().face, state().lattice, state().center, state().selection),
  );
  const strips = createMemo(() => peekStrips(state().face, state().selection, state().zoom));
  const label = createMemo(() => gridLabel(state().face, state().selection));

  const strip = (side: PeekSide) => (
    // The params ride along so a play function can check what CSS painted against them.
    <div class={AREA[side]} data-side={side} data-params={JSON.stringify(strips()[side])}>
      <PeekStrip
        side={side}
        params={strips()[side]}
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

/** Compare every strip cell's painted color with patchColor at its position. */
const checkStrips = async (canvasElement: HTMLElement) => {
  const areas = [...canvasElement.querySelectorAll<HTMLElement>("[data-side]")];
  await expect(areas).toHaveLength(4);
  for (const area of areas) {
    const params = JSON.parse(area.dataset.params!) as FaceParams;
    const positions = peekCellPositions(area.dataset.side as PeekSide);
    const cells = within(area).getByRole("button").children;
    await expect(cells).toHaveLength(positions.length);
    for (const [i, { col, row }] of positions.entries())
      await expectPainted(cells[i], patchColor(params, col, row));
  }
};

const meta = {
  title: "Picker/PeekStrip",
  component: Picker,
  args: { face: START_FACE, initial: { h: 210, s: 64, l: 56 }, zoom: 0, scheme: "light" },
  play: ({ canvasElement }) => checkStrips(canvasElement),
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The four strips around the grid; click one to turn, or zoom to see them follow. */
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
