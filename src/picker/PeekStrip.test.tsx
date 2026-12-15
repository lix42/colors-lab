import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { START_FACE } from "../hsl/cube";
import { turnLabel } from "../hsl/depth";
import {
  PEEK_TURN,
  type PeekSide,
  patchBackground,
  peekCellPositions,
  peekStrips,
} from "../hsl/face";
import { PeekStrip } from "./PeekStrip";

// Auto-cleanup only hooks in when Vitest globals are enabled, which they aren't here.
afterEach(cleanup);

const SELECTION = { h: 210, s: 64, l: 56 };
const STRIPS = peekStrips(START_FACE, SELECTION, 0);

const renderStrip = (side: PeekSide) => {
  const onTurn = vi.fn();
  render(() => (
    <PeekStrip
      side={side}
      params={STRIPS[side]}
      label={turnLabel(START_FACE, PEEK_TURN[side])}
      onTurn={onTurn}
    />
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

  it.each(["left", "right", "top", "bottom"] as const)(
    "the %s strip paints each cell from its own variables at its position",
    (side) => {
      const { button } = renderStrip(side);
      expect(button.style.getPropertyValue("--h-base")).toBe(String(STRIPS[side].h.base));
      const cells = [...button.children] as HTMLElement[];
      const positions = peekCellPositions(side);
      expect(cells).toHaveLength(positions.length);
      cells.forEach((cell, i) =>
        expect(cell.style.background).toBe(patchBackground(positions[i].col, positions[i].row)),
      );
    },
  );
});
