import { type Component, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { css } from "../../styled-system/css";
import { type Hsl, toCss } from "../color/hsl";
import { START_FACE } from "../hsl/cube";
import { turnLabel } from "../hsl/depth";
import { expectPainted } from "./expectPainted";
import { HslPicker, type HslPickerProps } from "./HslPicker";

/** The selection the confirm button shows, parsed back from its label. */
const shownSelection = (canvas: ReturnType<typeof within>): Hsl => {
  const label = canvas.getByRole("button", { name: /^Confirm / }).getAttribute("aria-label")!;
  const [h, s, l] = label.match(/[\d.]+/g)!.map(Number);
  return { h, s, l };
};

/** The marked patch and the confirm button are both painted with the selection. */
const checkSelectionPaint = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const canvas = within(canvasElement);
  const selection = shownSelection(canvas);
  await expectPainted(canvas.getByRole("radio", { checked: true }), selection);
  await expectPainted(canvas.getByRole("button", { name: /^Confirm / }), selection);
};

const meta = {
  title: "Picker/HslPicker",
  component: HslPicker,
  args: { onChange: fn(), onConfirm: fn(), onCancel: fn() },
  play: checkSelectionPaint,
} satisfies Meta<HslPickerProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Uncontrolled, on the default color; confirm and close show up in the Actions panel. */
export const Uncontrolled: Story = {};

/** A light color: the grid is bright, so the picker turns dark around it. */
export const DarkStart: Story = { args: { initialColor: { h: 48, s: 90, l: 85 } } };

// A parent holding the selection: it passes `value` and takes onChange's color back.
const ControlledHost: Component<HslPickerProps> = (props) => {
  const [value, setValue] = createSignal<Hsl>({ h: 160, s: 55, l: 40 });
  return (
    <div class={css({ display: "grid", gap: "3", fontFamily: "body" })}>
      <HslPicker
        value={value()}
        onChange={(color) => {
          setValue(color);
          props.onChange?.(color);
        }}
        onConfirm={props.onConfirm}
        onCancel={props.onCancel}
      />
      <output class={css({ fontFamily: "mono", fontSize: "sm" })}>
        Parent's value: {toCss(value())}
      </output>
    </div>
  );
};

/** Controlled: every pick goes through the parent, whose value is printed below. */
export const Controlled: Story = { render: (args) => <ControlledHost {...args} /> };

/** Tab from the close button visits the controls in the order of spec §8. */
export const TabOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = [
      canvas.getByRole("button", { name: "Close" }),
      canvas.getByRole("button", { name: /Open slider$/ }),
      canvas.getByRole("button", { name: turnLabel(START_FACE, "up") }),
      canvas.getByRole("button", { name: turnLabel(START_FACE, "left") }),
      canvas.getByRole("radio", { checked: true }),
      canvas.getByRole("button", { name: turnLabel(START_FACE, "right") }),
      canvas.getByRole("button", { name: turnLabel(START_FACE, "down") }),
      canvas.getByRole("button", { name: "Zoom out" }),
      canvas.getByRole("button", { name: "Zoom in" }),
      canvas.getByRole("button", { name: /^Confirm / }),
    ];
    order[0].focus();
    for (const next of order.slice(1)) {
      await userEvent.tab();
      await expect(next).toHaveFocus();
    }
  },
};
