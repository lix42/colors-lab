import { describe, expect, it } from "vite-plus/test";
import type { Hsl } from "../color/hsl";
import { contrastRatio, hexToRgb, rgbLuminance } from "../color/rgb";
import { faceColors, faceLayout } from "./face";
import { initialPickerState } from "./state";
import {
  MAX_TINT,
  NO_TINT,
  SCHEME_COLORS,
  type Scheme,
  screenScheme,
  tintedSurface,
} from "./theme";

const WHITE: Hsl = { h: 0, s: 0, l: 100 }; // CIE L* exactly 100
const BLACK: Hsl = { h: 0, s: 0, l: 0 }; // CIE L* exactly 0
const SCHEMES: Scheme[] = ["light", "dark"];

/** `white` whites and `black` blacks: the mean CIE L* is `100 · white / (white + black)`. */
const grays = (white: number, black: number): Hsl[] => [
  ...Array.from({ length: white }, () => WHITE),
  ...Array.from({ length: black }, () => BLACK),
];

const pure = (h: number): Hsl => ({ h, s: 100, l: 50 });

/** Smallest angle between two hues, in degrees. */
const hueDistance = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};

const contrast = (a: string, b: string): number =>
  contrastRatio(rgbLuminance(hexToRgb(a)), rgbLuminance(hexToRgb(b)));

describe("screenScheme: scheme", () => {
  it.each([
    [1, 0, "light", "dark"], // all white
    [0, 1, "dark", "light"], // all black
    [56, 44, "light", "dark"], // mean L* 56
    [55, 45, "light", "light"], // 55 is not above 55
    [55, 45, "dark", "dark"],
    [50, 50, "light", "light"], // inside the band
    [50, 50, "dark", "dark"],
    [45, 55, "light", "light"], // 45 is not below 45
    [45, 55, "dark", "dark"],
    [44, 56, "dark", "light"], // mean L* 44
  ] as const)("%d white, %d black, previous %s → %s", (white, black, previous, expected) => {
    expect(screenScheme(grays(white, black), previous).scheme).toBe(expected);
  });

  it("averages CIE L*, not HSL lightness", () => {
    // HSL l 50 at hue 60 (yellow) is far brighter than at hue 240 (blue).
    expect(screenScheme([pure(60)], "light").scheme).toBe("dark");
    expect(screenScheme([pure(240)], "dark").scheme).toBe("light");
  });

  it("keeps the previous scheme with no colors", () => {
    expect(screenScheme([], "dark")).toEqual({ scheme: "dark", tint: NO_TINT });
  });
});

describe("screenScheme: tint", () => {
  it("is the full amount at the hue when every color is that pure hue", () => {
    const { tint } = screenScheme([pure(200), pure(200), pure(200)], "light");
    expect(tint.hue).toBeCloseTo(200, 9);
    expect(tint.amount).toBeCloseTo(MAX_TINT, 12);
  });

  it("takes the circular mean across 0/360", () => {
    const { tint } = screenScheme([pure(350), pure(10)], "light");
    expect(hueDistance(tint.hue, 0)).toBeLessThan(1e-9); // an arithmetic mean would say 180
    expect(tint.hue).toBeGreaterThanOrEqual(0);
    expect(tint.hue).toBeLessThan(360);
  });

  it("weights hues by chroma", () => {
    const pale: Hsl = { h: 120, s: 20, l: 50 };
    const { tint } = screenScheme([pure(0), pale], "light");
    expect(hueDistance(tint.hue, 0)).toBeLessThan(hueDistance(tint.hue, 120));
    // Chroma 1 at 0° plus chroma 0.2 at 120°.
    const rad = (120 * Math.PI) / 180;
    const expected = (Math.atan2(0.2 * Math.sin(rad), 1 + 0.2 * Math.cos(rad)) * 180) / Math.PI;
    expect(tint.hue).toBeCloseTo(expected, 9);
  });

  it("scales the amount by the mean chroma", () => {
    const half: Hsl = { h: 30, s: 50, l: 50 };
    expect(screenScheme([half, half], "light").tint.amount).toBeCloseTo(MAX_TINT / 2, 12);
  });

  it("gives no tint for grays", () => {
    expect(screenScheme(grays(3, 4), "light").tint).toEqual(NO_TINT);
    expect(screenScheme([{ h: 200, s: 0, l: 40 }], "light").tint).toEqual(NO_TINT);
  });

  it.each([5, 7])("gives no tint for %d evenly spread hues", (n) => {
    const colors = Array.from({ length: n }, (_, i) => pure((360 / n) * i + 13));
    expect(screenScheme(colors, "light").tint).toEqual(NO_TINT);
  });

  it("gives no tint on the starting face, whose x axis spans every hue", () => {
    const state = initialPickerState();
    const { params } = faceLayout(state.face, state.lattice, state.center, state.selection);
    expect(screenScheme(faceColors(params), "light").tint).toEqual(NO_TINT);
  });

  it("cuts off below a resultant length of 0.1", () => {
    // Opposite hues: resultant (1 − c) / (1 + c). c = 0.8 → 0.111; c = 0.85 → 0.081.
    const at = (c: number): Hsl => ({ h: 180, s: c * 100, l: 50 });
    expect(screenScheme([pure(0), at(0.8)], "light").tint.amount).toBeCloseTo(
      (MAX_TINT * 0.2) / 2,
      12,
    );
    expect(screenScheme([pure(0), at(0.85)], "light").tint).toEqual(NO_TINT);
  });

  it("barely tints near-black and near-white colors, however saturated", () => {
    // S = 100 near the ends of L looks gray; chroma there is 0.04.
    const ends: Hsl[] = [
      { h: 0, s: 100, l: 2 },
      { h: 0, s: 100, l: 98 },
    ];
    expect(screenScheme(ends, "light").tint.amount).toBeCloseTo(MAX_TINT * 0.04, 12);
  });
});

describe("tintedSurface", () => {
  it("returns the scheme's ground and surface with no tint", () => {
    for (const scheme of SCHEMES) {
      expect(tintedSurface(scheme, NO_TINT)).toEqual({
        ground: SCHEME_COLORS[scheme].ground,
        surface: SCHEME_COLORS[scheme].surface,
      });
    }
  });

  it("leans toward the tint hue", () => {
    const { surface } = tintedSurface("light", { hue: 240, amount: MAX_TINT });
    const { r, b } = hexToRgb(surface);
    expect(b).toBeGreaterThan(r); // the untinted surface has r > b
  });

  const hues = Array.from({ length: 24 }, (_, i) => i * 15);
  describe.each(SCHEMES)("%s scheme, full tint", (scheme) => {
    it.each(hues)("keeps ink and muted at 4.5:1 on ground and surface at hue %d", (hue) => {
      const tinted = tintedSurface(scheme, { hue, amount: MAX_TINT });
      for (const text of [SCHEME_COLORS[scheme].ink, SCHEME_COLORS[scheme].muted]) {
        expect(contrast(text, tinted.ground)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(text, tinted.surface)).toBeGreaterThanOrEqual(4.5);
      }
    });
  });
});
