import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Hsl } from "../color/hsl";
import { type Face, START_FACE } from "../hsl/cube";
import { depthGradient } from "../hsl/depth";
import { ceilingStops } from "../hsl/face";
import { DepthPanel } from "./DepthPanel";

// Auto-cleanup only hooks in when Vitest globals are enabled, which they aren't here.
afterEach(cleanup);

const SELECTION: Hsl = { h: 210, s: 64, l: 56.3 };
const HUE_FACE: Face = { depth: "h", x: "s", y: "l" };

const renderPanel = (face: Face = START_FACE, selection = SELECTION) => {
  const onDepth = vi.fn();
  const onDone = vi.fn();
  render(() => (
    <DepthPanel
      face={face}
      selection={selection}
      gradient={depthGradient(ceilingStops(face, selection))}
      onDepth={onDepth}
      onDone={onDone}
    />
  ));
  return { slider: screen.getByRole("slider") as HTMLInputElement, onDepth, onDone };
};

describe("DepthPanel", () => {
  it("labels the slider with the depth name and value", () => {
    const { slider } = renderPanel();
    expect(slider).toHaveAccessibleName("Lightness 56.3%");
    expect(slider.type).toBe("range");
    expect(slider.min).toBe("0");
    expect(slider.max).toBe("100");
    expect(slider.step).toBe("0.1");
    expect(slider.value).toBe("56.3");
    expect(slider).toHaveAttribute("aria-valuetext", "56.3%");
  });

  it("tops hue out at 359.9 and reads it in degrees", () => {
    const { slider } = renderPanel(HUE_FACE);
    expect(slider.max).toBe("359.9");
    expect(slider).toHaveAccessibleName("Hue 210°");
    expect(slider).toHaveAttribute("aria-valuetext", "210°");
  });

  it("shows the selection in the swatch", () => {
    renderPanel();
    expect(screen.getByText("hsl(210 64% 56.3%)")).toBeInTheDocument();
    expect(screen.getByText(/^#[0-9A-F]{6}$/)).toBeInTheDocument();
  });

  it("reports input as a number, not the raw string", () => {
    const { slider, onDepth } = renderPanel();
    fireEvent.input(slider, { target: { value: "72.4" } });
    expect(onDepth).toHaveBeenCalledExactlyOnceWith(72.4);
  });

  // stepDepth's own table covers the rules; these check the wiring
  it.each([
    ["ArrowUp", false, 57],
    ["ArrowDown", true, 50],
    ["PageUp", false, 60],
  ] as const)("%s (shift %s) steps to %s", (key, shiftKey, next) => {
    const { slider, onDepth } = renderPanel();
    const event = fireEvent.keyDown(slider, { key, shiftKey });
    expect(event).toBe(false); // default prevented, so the native 0.1 step doesn't also apply
    expect(onDepth).toHaveBeenCalledExactlyOnceWith(next);
  });

  it("leaves Home, End and Tab to the browser", () => {
    const { slider, onDepth } = renderPanel();
    for (const key of ["Home", "End", "Tab"]) {
      expect(fireEvent.keyDown(slider, { key })).toBe(true);
    }
    expect(onDepth).not.toHaveBeenCalled();
  });

  it("doesn't report a step that the clamp swallows", () => {
    const { slider, onDepth } = renderPanel(HUE_FACE, { h: 359.9, s: 64, l: 56 });
    expect(fireEvent.keyDown(slider, { key: "ArrowUp" })).toBe(false);
    expect(onDepth).not.toHaveBeenCalled();
  });

  it("calls onDone from Escape anywhere in the panel", () => {
    const { onDone } = renderPanel();
    fireEvent.keyDown(screen.getByRole("button", { name: "Done" }), { key: "Escape" });
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("calls onDone from Done", () => {
    const { onDone } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("focuses the slider when it opens", () => {
    const { slider } = renderPanel();
    expect(slider).toHaveFocus();
  });
});
