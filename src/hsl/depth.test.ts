import { describe, expect, it } from "vite-plus/test";
import { START_FACE, turn } from "./cube";
import {
  depthGradient,
  depthLabel,
  depthMax,
  faceAnnouncement,
  formatDepth,
  gridLabel,
  markerTop,
  stepDepth,
  swapHint,
  turnLabel,
} from "./depth";

describe("depthMax", () => {
  it("is 100 for S and L and 359.9 for hue", () => {
    expect(depthMax("s")).toBe(100);
    expect(depthMax("l")).toBe(100);
    expect(depthMax("h")).toBe(359.9);
  });
});

describe("formatDepth", () => {
  it.each([
    ["l", 56, "56%"],
    ["s", 64.5, "64.5%"],
    ["h", 210, "210°"],
    ["h", 0, "0°"],
    ["l", 56.300000000000004, "56.3%"],
    // rounds as the stored color does (roundChannel), so the label never disagrees with it
    ["s", 2.55, "2.6%"],
  ] as const)("%s %s → %s", (variable, value, text) => {
    expect(formatDepth(variable, value)).toBe(text);
  });
});

describe("depthLabel", () => {
  it.each([
    ["l", 56.3, "Lightness 56.3%"],
    ["s", 64, "Saturation 64%"],
    ["h", 210, "Hue 210°"],
  ] as const)("%s %s → %s", (variable, value, text) => {
    expect(depthLabel(variable, value)).toBe(text);
  });
});

describe("gridLabel", () => {
  it("names x by y at the depth", () => {
    expect(gridLabel({ depth: "l", x: "h", y: "s" }, { h: 210, s: 64, l: 56 })).toBe(
      "Hue by Saturation at Lightness 56%",
    );
    expect(gridLabel({ depth: "h", x: "s", y: "l" }, { h: 210.3, s: 64, l: 56 })).toBe(
      "Saturation by Lightness at Hue 210.3°",
    );
  });
});

describe("turnLabel", () => {
  it("names the direction and the variable the turn puts on the slider", () => {
    const face = { depth: "l", x: "h", y: "s" } as const;
    expect(turnLabel(face, "left")).toBe("Turn left: put Hue on the slider");
    expect(turnLabel(face, "right")).toBe("Turn right: put Hue on the slider");
    expect(turnLabel(face, "up")).toBe("Turn up: put Saturation on the slider");
    expect(turnLabel(face, "down")).toBe("Turn down: put Saturation on the slider");
  });
});

describe("swapHint", () => {
  it("names what each swipe swaps with the slider", () => {
    expect(swapHint(START_FACE)).toBe("↔ H⇄L · ↕ S⇄L");
    expect(swapHint(turn(START_FACE, "horizontal"))).toBe("↔ L⇄H · ↕ S⇄H");
  });
});

describe("faceAnnouncement", () => {
  it("names the slider and the grid axes", () => {
    expect(faceAnnouncement(START_FACE)).toBe("Slider: Lightness. Grid: Hue by Saturation.");
    expect(faceAnnouncement(turn(START_FACE, "horizontal"))).toBe(
      "Slider: Hue. Grid: Lightness by Saturation.",
    );
  });
});

describe("depthGradient", () => {
  it("runs the stops top to bottom as hsl() colors", () => {
    expect(
      depthGradient([
        { h: 210, s: 64, l: 100 },
        { h: 210, s: 64, l: 0 },
      ]),
    ).toBe("linear-gradient(to bottom, hsl(210 64% 100%), hsl(210 64% 0%))");
  });
});

describe("markerTop", () => {
  it.each([
    ["l", 100, "0%"],
    ["l", 0, "100%"],
    ["l", 25, "75%"],
    ["h", 359.9, "0%"],
    ["h", 0, "100%"],
    ["l", 56, "44%"],
    ["h", 180, "49.99%"],
    ["l", 120, "0%"],
  ] as const)("%s %s → %s", (variable, value, top) => {
    expect(markerTop(variable, value)).toBe(top);
  });
});

describe("stepDepth", () => {
  it.each([
    // arrows snap to the next whole number in their direction
    [56.3, "ArrowUp", false, 57],
    [56.3, "ArrowRight", false, 57],
    [56.3, "ArrowDown", false, 56],
    [56.3, "ArrowLeft", false, 56],
    [56, "ArrowUp", false, 57],
    [56, "ArrowDown", false, 55],
    // Shift + arrow and Page Up/Down snap to the next multiple of 10
    [56.3, "ArrowUp", true, 60],
    [56.3, "ArrowDown", true, 50],
    [60, "ArrowUp", true, 70],
    [60, "ArrowDown", true, 50],
    [56.3, "PageUp", false, 60],
    [56.3, "PageDown", false, 50],
    [56.3, "PageUp", true, 60],
    // float noise in a stored tenth doesn't skip or repeat a step
    [0.30000000000000004, "ArrowUp", false, 1],
    [56.99999999999999, "ArrowUp", false, 58],
  ] as const)("%s %s (shift %s) → %s", (value, key, shift, next) => {
    expect(stepDepth(value, key, shift, 100)).toBe(next);
  });

  it("clamps at 0 and at the max, without wrapping hue", () => {
    expect(stepDepth(0.4, "ArrowDown", false, 100)).toBe(0);
    expect(stepDepth(0, "PageDown", false, 100)).toBe(0);
    expect(stepDepth(99.5, "ArrowUp", false, 100)).toBe(100);
    expect(stepDepth(100, "PageUp", false, 100)).toBe(100);
    expect(stepDepth(359.5, "ArrowUp", false, 359.9)).toBe(359.9);
    expect(stepDepth(359.9, "ArrowUp", false, 359.9)).toBe(359.9);
    expect(stepDepth(355, "ArrowUp", true, 359.9)).toBe(359.9);
    expect(stepDepth(0, "ArrowDown", false, 359.9)).toBe(0);
  });

  it("leaves other keys alone", () => {
    expect(stepDepth(56, "Home", false, 100)).toBeNull();
    expect(stepDepth(56, "End", false, 100)).toBeNull();
    expect(stepDepth(56, "Tab", true, 100)).toBeNull();
  });
});
