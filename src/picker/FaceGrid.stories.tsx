import { type Component, createMemo, createSignal, For, type ParentComponent } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { css, cx } from "../../styled-system/css";
import { type Hsl, hslToRgb } from "../color/hsl";
import type { ZoomLevel } from "../hsl/axis";
import { type Face, START_FACE } from "../hsl/cube";
import { gridLabel } from "../hsl/depth";
import {
  faceColors,
  faceLayout,
  type FaceParams,
  GRID_COLUMNS,
  GRID_ROWS,
  patchIndex,
  patchPosition,
} from "../hsl/face";
import { initialPickerState, type PickerAction, pickerReducer } from "../hsl/state";
import type { Scheme } from "../hsl/theme";
import { FaceGrid } from "./FaceGrid";
import { ground } from "./surface";

const FACES: Face[] = [
  { depth: "l", x: "h", y: "s" },
  { depth: "l", x: "s", y: "h" },
  { depth: "s", x: "h", y: "l" },
  { depth: "s", x: "l", y: "h" },
  { depth: "h", x: "s", y: "l" },
  { depth: "h", x: "l", y: "s" },
];
const S_ON_X: Face = { depth: "h", x: "s", y: "l" };

type Args = { face: Face; initial: Hsl; zoom: ZoomLevel; scheme: Scheme };

// Wired to the real reducer, as HslPicker will wire it: dispatch returns the state it left.
const Grid: Component<Args> = (props) => {
  const [state, setState] = createSignal(initialPickerState(props.initial, props.face, props.zoom));
  const dispatch = (action: PickerAction) => {
    const next = pickerReducer(state(), action);
    setState(next);
    return next;
  };
  const layout = createMemo(() =>
    faceLayout(state().face, state().lattice, state().center, state().selection),
  );
  const label = createMemo(() => gridLabel(state().face, state().selection));

  return (
    // The params ride along so a play function can check what CSS painted against them.
    <figure
      data-params={JSON.stringify(layout().params)}
      class={css({ display: "grid", gap: "2", m: "0" })}
    >
      <FaceGrid params={layout().params} mark={layout().mark} label={label()} dispatch={dispatch} />
      <figcaption class={css({ fontSize: "xs", color: "picker.muted" })}>
        {label()} · {2 ** state().zoom}×
      </figcaption>
    </figure>
  );
};

const Frame: ParentComponent<{ scheme: Scheme }> = (props) => (
  <div
    data-scheme={props.scheme}
    class={cx(
      ground,
      css({ p: "6", display: "flex", flexWrap: "wrap", gap: "8", fontFamily: "body" }),
    )}
  >
    {props.children}
  </div>
);

/** A story render: one grid per override of the story's args. */
const grids = (overrides: Partial<Args>[]) => (args: Args) => (
  <Frame scheme={args.scheme}>
    <For each={overrides}>{(o) => <Grid {...args} {...o} />}</For>
  </Frame>
);

const LAST_COL = GRID_COLUMNS - 1;
const LAST_ROW = GRID_ROWS - 1;
// The four corners and the middle.
const SAMPLES = [
  { col: 0, row: 0 },
  { col: LAST_COL, row: 0 },
  { col: LAST_COL / 2, row: LAST_ROW / 2 },
  { col: 0, row: LAST_ROW },
  { col: LAST_COL, row: LAST_ROW },
].map(patchIndex);

/** A real browser evaluates the CSS formula: compare it with patchColor, within one 8-bit step. */
const checkPaint = async (canvasElement: HTMLElement) => {
  const grids = [...canvasElement.querySelectorAll("figure")];
  await expect(grids.length).toBeGreaterThan(0);
  for (const grid of grids) {
    const colors = faceColors(JSON.parse(grid.dataset.params!) as FaceParams);
    const patches = within(grid).getAllByRole("radio");
    for (const i of SAMPLES) {
      const painted = getComputedStyle(patches[i])
        .backgroundColor.match(/[\d.]+/g)!
        .map(Number);
      const rgb = hslToRgb(colors[i]);
      const expected = [rgb.r, rgb.g, rgb.b].map((c) => c * 255);
      for (const [k, c] of expected.entries()) {
        await expect(Math.abs(painted[k] - c)).toBeLessThanOrEqual(1);
      }
    }
  }
};

const meta = {
  title: "Picker/FaceGrid",
  component: Grid,
  render: grids([{}]),
  args: { face: START_FACE, initial: { h: 210, s: 64, l: 56 }, zoom: 0, scheme: "light" },
  play: ({ canvasElement }) => checkPaint(canvasElement),
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const SixFaces: Story = { render: grids(FACES.map((face) => ({ face }))) };

export const ZoomLevels: Story = {
  render: grids(([0, 1, 2, 3, 4] as ZoomLevel[]).map((zoom) => ({ zoom }))),
};

export const SaturationEnds: Story = {
  render: grids([0, 100].map((s) => ({ initial: { h: 210, s, l: 56 } }))),
};

/** S 64 lays 0 … 85.3 on x; picking 85.3 re-lays on 100 after the double-click interval. */
export const EdgeRelay: Story = {
  args: { face: S_ON_X },
  play: async ({ canvasElement }) => {
    const patches = within(canvasElement).getAllByRole("radio");
    const { row } = patchPosition(
      patches.findIndex((p) => p.getAttribute("aria-checked") === "true"),
    );
    const edge = patchIndex({ col: LAST_COL, row });
    await userEvent.click(patches[edge]);
    await waitFor(() => expect(patches[edge - 1]).toHaveAttribute("aria-checked", "true"), {
      timeout: 1000,
    });
    await expect(patches[edge]).toHaveAttribute(
      "aria-label",
      `Column ${LAST_COL + 1}, row ${row + 1}`,
    );
    await checkPaint(canvasElement);
  },
};

export const DarkScheme: Story = {
  args: { scheme: "dark", initial: { h: 50, s: 90, l: 80 } },
};
