import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Hsl } from "../color/hsl";
import { type Face, START_FACE } from "../hsl/cube";
import { depthGradient } from "../hsl/depth";
import { ceilingStops } from "../hsl/face";
import { Ceiling } from "./Ceiling";

// Auto-cleanup only hooks in when Vitest globals are enabled, which they aren't here.
afterEach(cleanup);

const SELECTION: Hsl = { h: 210, s: 64, l: 56 };

const renderCeiling = (face: Face = START_FACE, onOpen = () => {}) =>
  render(() => (
    <Ceiling
      face={face}
      selection={SELECTION}
      gradient={depthGradient(ceilingStops(face, SELECTION))}
      onOpen={onOpen}
    />
  ));

describe("Ceiling", () => {
  it("is a button named by the depth variable and value", () => {
    renderCeiling();
    const button = screen.getByRole("button", { name: "Lightness 56%. Open slider" });
    // the panel covers the ceiling, so there is no expanded state to report
    expect(button).not.toHaveAttribute("aria-expanded");
  });

  it("names hue depth in degrees", () => {
    renderCeiling({ depth: "h", x: "s", y: "l" });
    expect(screen.getByRole("button", { name: "Hue 210°. Open slider" })).toBeInTheDocument();
  });

  it("calls onOpen on click", () => {
    const onOpen = vi.fn();
    renderCeiling(START_FACE, onOpen);
    fireEvent.click(screen.getByRole("button"));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("passes the gradient and marker position to CSS", () => {
    renderCeiling();
    const button = screen.getByRole("button");
    expect(button.style.getPropertyValue("--ceiling-gradient")).toMatch(
      /^linear-gradient\(to bottom, hsl\(210 64% 100%\), .*hsl\(210 64% 0%\)\)$/,
    );
    expect(button.style.getPropertyValue("--marker-top")).toBe("44%");
  });
});
