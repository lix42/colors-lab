/** Gamma-encoded sRGB, channels in [0, 1]. */
export type Rgb = { r: number; g: number; b: number };

/** `"#478FD7"` (either case) → channels in [0, 1]. Six-digit form only. */
export const hexToRgb = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  return { r: ((n >> 16) & 0xff) / 255, g: ((n >> 8) & 0xff) / 255, b: (n & 0xff) / 255 };
};

/** `"#478FD7"`, uppercase; each channel rounded to the nearest 8-bit step. */
export const rgbToHex = ({ r, g, b }: Rgb): string => {
  const byte = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${byte(r)}${byte(g)}${byte(b)}`.toUpperCase();
};

/** `amount` (0–1) of `b` mixed into `a`, per channel in gamma-encoded sRGB, like `color-mix(in srgb, …)`. */
export const mixRgb = (a: Rgb, b: Rgb, amount: number): Rgb => ({
  r: a.r + (b.r - a.r) * amount,
  g: a.g + (b.g - a.g) * amount,
  b: a.b + (b.b - a.b) * amount,
});

const linearize = (x: number): number => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);

/** WCAG relative luminance in [0, 1]. */
export const rgbLuminance = ({ r, g, b }: Rgb): number =>
  0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);

/** CIE L* in [0, 100] from a relative luminance (D65 white). */
export const cieLightness = (y: number): number =>
  y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (y * 24389) / 27;

/** WCAG contrast ratio of two relative luminances, in [1, 21]; order doesn't matter. */
export const contrastRatio = (a: number, b: number): number =>
  (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
