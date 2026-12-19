import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { START_FACE } from "../hsl/cube";
import { turnLabel } from "../hsl/depth";
import { PEEK_TURN, type PeekSide } from "../hsl/face";
import { PeekStrip } from "./PeekStrip";

// Auto-cleanup only hooks in when Vitest globals are enabled, which they aren't here.
afterEach(cleanup);

const renderStrip = (side: PeekSide) => {
  const onTurn = vi.fn();
  render(() => (
    <PeekStrip side={side} label={turnLabel(START_FACE, PEEK_TURN[side])} onTurn={onTurn} />
  ));
  return { onTurn, button: screen.getByRole("button") };
};

describe("PeekStrip", () => {
  it.each([
    ["left", "left"],
    ["right", "right"],
    ["top", "up"],
    ["bottom", "down"],
  ] as const)("the %s strip carries its label and turns %s", (side, direction) => {
    const { onTurn, button } = renderStrip(side);
    expect(button).toHaveAccessibleName(turnLabel(START_FACE, direction));
    fireEvent.click(button);
    expect(onTurn).toHaveBeenCalledExactlyOnceWith(direction);
  });

  it("shows no colors, only a chevron hidden from assistive tech", () => {
    const { button } = renderStrip("left");
    expect(button.style.length).toBe(0);
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});
