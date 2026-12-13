import { describe, expect, it } from "vite-plus/test";
import { cieLightness, contrastRatio, hexToRgb, mixRgb, rgbLuminance, rgbToHex } from "./rgb";

describe("hexToRgb / rgbToHex", () => {
  it("round-trips a hex color, uppercase", () => {
    expect(rgbToHex(hexToRgb("#478fd7"))).toBe("#478FD7");
  });
});

describe("mixRgb", () => {
  it("is the first color at 0, the second at 1, and halfway at 0.5", () => {
    const black = hexToRgb("#000000");
    const white = hexToRgb("#FFFFFF");
    expect(mixRgb(black, white, 0)).toEqual(black);
    expect(mixRgb(black, white, 1)).toEqual(white);
    expect(rgbToHex(mixRgb(black, white, 0.5))).toBe("#808080");
  });
});

describe("cieLightness", () => {
  it.each([
    [0, 0],
    [1, 100],
    [0.18418651851244414, 50], // Y of L* 50
  ])("Y %d → L* %d", (y, expected) => {
    expect(cieLightness(y)).toBeCloseTo(expected, 9);
  });

  it("is linear below the cube-root threshold", () => {
    expect(cieLightness(0.008)).toBeCloseTo((0.008 * 24389) / 27, 12);
  });
});

describe("contrastRatio", () => {
  it("is 21 for black on white, in either order", () => {
    const black = rgbLuminance(hexToRgb("#000000"));
    const white = rgbLuminance(hexToRgb("#FFFFFF"));
    expect(contrastRatio(black, white)).toBe(21);
    expect(contrastRatio(white, black)).toBe(21);
  });
});
