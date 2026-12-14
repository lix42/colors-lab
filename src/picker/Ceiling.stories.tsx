import type { Component } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { fn } from "storybook/test";
import { css, cx } from "../../styled-system/css";
import type { Hsl } from "../color/hsl";
import { type Face, START_FACE } from "../hsl/cube";
import { depthGradient } from "../hsl/depth";
import { ceilingStops } from "../hsl/face";
import type { Scheme } from "../hsl/theme";
import { Ceiling } from "./Ceiling";
import { ground } from "./surface";

const SELECTION: Hsl = { h: 210, s: 64, l: 56 };
const HUE_FACE: Face = { depth: "h", x: "s", y: "l" };

type Args = { face: Face; selection: Hsl; scheme: Scheme; onOpen: () => void };

const Frame: Component<Args> = (props) => (
  <div data-scheme={props.scheme} class={cx(ground, css({ p: "6", w: "96" }))}>
    <Ceiling
      face={props.face}
      selection={props.selection}
      gradient={depthGradient(ceilingStops(props.face, props.selection))}
      onOpen={props.onOpen}
    />
  </div>
);

// The ceiling alone; the DepthControl stories show the panel opening over it.
const meta = {
  title: "Picker/Ceiling",
  component: Frame,
  args: { face: START_FACE, selection: SELECTION, scheme: "light", onOpen: fn() },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Lightness: Story = {};

export const HueDepth: Story = { args: { face: HUE_FACE } };

export const DarkScheme: Story = {
  args: { scheme: "dark", selection: { h: 50, s: 90, l: 80 } },
};
