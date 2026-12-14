import { type Component, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { css, cx } from "../../styled-system/css";
import type { Hsl } from "../color/hsl";
import { type Face, START_FACE } from "../hsl/cube";
import { layFaceLattice } from "../hsl/face";
import { initialPickerState, type PickerAction, pickerReducer } from "../hsl/state";
import type { Scheme } from "../hsl/theme";
import { DepthControl } from "./DepthControl";
import { ground } from "./surface";

const HUE_FACE: Face = { depth: "h", x: "s", y: "l" };

type Args = { face: Face; initial: Hsl; scheme: Scheme; open: boolean };

// Wired to the real reducer, as PickerFace will wire it. The dashed box stands in for the grid
// region; the swing-down animation comes with picker/transitions.
const Frame: Component<Args> = (props) => {
  const start = initialPickerState(props.initial);
  const [state, setState] = createSignal({
    ...start,
    face: props.face,
    lattice: layFaceLattice(props.face, start.selection, start.zoom),
    expanded: props.open,
  });
  const dispatch = (action: PickerAction) => setState((s) => pickerReducer(s, action));

  return (
    <div
      data-scheme={props.scheme}
      class={cx(ground, css({ p: "6", w: "96", fontFamily: "body" }))}
    >
      <DepthControl
        face={state().face}
        selection={state().selection}
        expanded={state().expanded}
        onToggle={() => dispatch({ type: "toggleExpanded" })}
        onDepth={(value) => dispatch({ type: "setDepth", value })}
      >
        <div
          class={css({
            h: "96",
            rounded: "lg",
            borderWidth: "1px",
            borderStyle: "dashed",
            borderColor: "picker.line",
          })}
        />
      </DepthControl>
    </div>
  );
};

const meta = {
  title: "Picker/DepthControl",
  component: Frame,
  args: { face: START_FACE, initial: { h: 210, s: 64, l: 56 }, scheme: "light", open: false },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Open: Story = { args: { open: true } };

export const HueDepth: Story = {
  args: { face: HUE_FACE, initial: { h: 280, s: 70, l: 50 }, open: true },
};

export const DarkScheme: Story = {
  args: { scheme: "dark", initial: { h: 50, s: 90, l: 80 }, open: true },
};
