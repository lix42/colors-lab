import { type Component, For } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { css, cx } from "../../styled-system/css";
import { contrastInk, type Hsl, toCss } from "../color/hsl";
import { MAX_TINT, type Scheme, tintedSurface } from "../hsl/theme";
import { ground, inkOnColor, surface, texture } from "./surface";

// The picker's theme before any component uses it: both schemes, text on the surface, ink on
// colors, and the tint across hues (spec §7).

const SCHEMES: Scheme[] = ["light", "dark"];
const SAMPLE_COLORS: Hsl[] = [
  { h: 210, s: 64, l: 56 },
  { h: 50, s: 90, l: 70 },
  { h: 340, s: 70, l: 30 },
];

const SchemePanel: Component<{ scheme: Scheme }> = (props) => (
  <div data-scheme={props.scheme} class={cx(ground, css({ p: "6", fontFamily: "body" }))}>
    <div
      class={cx(
        surface,
        texture,
        css({
          display: "grid",
          gap: "3",
          p: "6",
          w: "80",
          rounded: "xl",
          borderWidth: "1px",
          borderColor: "picker.line",
        }),
      )}
    >
      <strong class={css({ fontWeight: "600" })}>{props.scheme} scheme</strong>
      <span>Ink: IBM Plex Sans on the surface</span>
      <span class={css({ color: "picker.muted" })}>Muted: secondary text</span>
      <code class={css({ fontFamily: "mono" })}>{toCss(SAMPLE_COLORS[0])}</code>
      <div class={css({ display: "flex", gap: "2" })}>
        <For each={SAMPLE_COLORS}>
          {(c) => (
            <span
              style={{ "--sample": toCss(c) }}
              class={cx(
                css({
                  flex: "1",
                  py: "2",
                  textAlign: "center",
                  rounded: "md",
                  bg: "var(--sample)",
                }),
                inkOnColor[contrastInk(c)],
              )}
            >
              Aa
            </span>
          )}
        </For>
      </div>
    </div>
  </div>
);

const TintRow: Component<{ scheme: Scheme }> = (props) => (
  <div data-scheme={props.scheme} class={css({ display: "flex", flexWrap: "wrap", gap: "2" })}>
    <For each={Array.from({ length: 24 }, (_, i) => i * 15)}>
      {(hue) => {
        const tinted = tintedSurface(props.scheme, { hue, amount: MAX_TINT });
        return (
          <div
            style={{ "--ground": tinted.ground, "--surface": tinted.surface }}
            class={cx(ground, css({ p: "2", rounded: "md", fontFamily: "body" }))}
          >
            <div class={cx(surface, texture, css({ p: "3", w: "24", h: "20", rounded: "sm" }))}>
              <div>{hue}°</div>
              <div class={css({ color: "picker.muted", fontSize: "sm" })}>muted</div>
            </div>
          </div>
        );
      }}
    </For>
  </div>
);

const meta = {
  title: "Picker/Theme",
  parameters: { layout: "padded" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Schemes: Story = {
  render: () => (
    <div class={css({ display: "flex", flexWrap: "wrap", gap: "4" })}>
      <For each={SCHEMES}>{(scheme) => <SchemePanel scheme={scheme} />}</For>
    </div>
  ),
};

/** Ground (outer) and surface (inner) at full tint, every 15° of hue. */
export const TintAcrossHues: Story = {
  render: () => (
    <div class={css({ display: "grid", gap: "6" })}>
      <For each={SCHEMES}>{(scheme) => <TintRow scheme={scheme} />}</For>
    </div>
  ),
};
