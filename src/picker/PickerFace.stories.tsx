import type { Component } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { css, cx } from "../../styled-system/css";
import type { Hsl } from "../color/hsl";
import type { ZoomLevel } from "../hsl/axis";
import { type Face, START_FACE } from "../hsl/cube";
import { faceColors } from "../hsl/face";
import type { Scheme } from "../hsl/theme";
import { expectPainted } from "./expectPainted";
import { PickerFace } from "./PickerFace";
import { ground, PICKER_MAX_WIDTH } from "./surface";
import { createPickerStory } from "./storyState";

type Args = { face: Face; initial: Hsl; zoom: ZoomLevel; scheme: Scheme };

// The face alone, wired to the real reducer as HslPicker wires it; turn, zoom and the panel go
// straight to the reducer, without HslPicker's transitions.
const Frame: Component<Args> = (props) => {
  const { state, dispatch, layout } = createPickerStory(props.initial, props.face, props.zoom);

  return (
    <div
      data-scheme={props.scheme}
      // The params ride along so a play function can check what CSS painted against them.
      data-params={JSON.stringify(layout().params)}
      // HslPicker's width, which the card fills
      class={cx(ground, css({ p: "6", maxW: PICKER_MAX_WIDTH }))}
    >
      <PickerFace
        state={state()}
        layout={layout()}
        dispatch={dispatch}
        onTurn={(direction) => dispatch({ type: "turn", direction })}
        onZoom={(delta) => dispatch({ type: "zoom", delta })}
        onToggle={(open) => dispatch({ type: "setExpanded", open })}
      />
    </div>
  );
};

const meta = {
  title: "Picker/PickerFace",
  component: Frame,
  args: { face: START_FACE, initial: { h: 210, s: 64, l: 56 }, zoom: 0, scheme: "light" },
  // Every patch's painted color against patchColor.
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector<HTMLElement>("[data-params]")!;
    const colors = faceColors(JSON.parse(root.dataset.params!));
    const patches = within(root).getAllByRole("radio");
    await expect(patches).toHaveLength(colors.length);
    for (const [i, patch] of patches.entries()) await expectPainted(patch, colors[i]);
  },
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The face composed: depth label, ceiling, axis labels, strips, grid, zoom and the swap hint. */
export const Composed: Story = {};

export const Zoomed: Story = { args: { zoom: 2 } };

export const HueOnTheSlider: Story = { args: { face: { depth: "h", x: "l", y: "s" } } };

export const DarkScheme: Story = { args: { scheme: "dark" } };
