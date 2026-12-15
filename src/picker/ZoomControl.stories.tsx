import { type Component, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { css, cx } from "../../styled-system/css";
import { type ZoomLevel, zoomBy } from "../hsl/axis";
import type { Scheme } from "../hsl/theme";
import { ground } from "./surface";
import { ZoomControl } from "./ZoomControl";

type Args = { zoom: ZoomLevel; scheme: Scheme };

// Holds the level as PickerFace will, so the buttons work in the story.
const Frame: Component<Args> = (props) => {
  const [zoom, setZoom] = createSignal(props.zoom);
  return (
    <div data-scheme={props.scheme} class={cx(ground, css({ p: "6", fontFamily: "body" }))}>
      <ZoomControl zoom={zoom()} onZoom={(delta) => setZoom((z) => zoomBy(z, delta))} />
    </div>
  );
};

const meta = {
  title: "Picker/ZoomControl",
  component: Frame,
  args: { zoom: 0, scheme: "light" },
} satisfies Meta<typeof Frame>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 1×: Zoom out is unavailable. */
export const Shallowest: Story = {};

export const Middle: Story = { args: { zoom: 2 } };

/** 16×: Zoom in is unavailable. */
export const Deepest: Story = { args: { zoom: 4 } };

export const DarkScheme: Story = { args: { zoom: 2, scheme: "dark" } };

/** Pressing Zoom in up to 16× keeps focus on it, though it becomes unavailable there. */
export const KeepsFocusAtTheLimit: Story = {
  args: { zoom: 3 },
  play: async ({ canvasElement }) => {
    const zoomIn = within(canvasElement).getByRole("button", { name: "Zoom in" });
    zoomIn.focus();
    await userEvent.keyboard("{Enter}");
    await expect(zoomIn).toHaveAttribute("aria-disabled", "true");
    await expect(zoomIn).toHaveFocus();
    await expect(canvasElement).toHaveTextContent("16×");
  },
};
