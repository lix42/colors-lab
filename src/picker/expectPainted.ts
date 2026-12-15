import { expect } from "storybook/test";
import { type Hsl, hslToRgb } from "../color/hsl";

/**
 * For a story's play function: the background CSS painted on `el` is `color`, within one 8-bit step
 * per channel. Only a real browser evaluates the patch formula (spec §7.1); jsdom doesn't.
 */
export const expectPainted = async (el: Element, color: Hsl): Promise<void> => {
  const painted = getComputedStyle(el)
    .backgroundColor.match(/[\d.]+/g)!
    .map(Number);
  const { r, g, b } = hslToRgb(color);
  for (const [k, c] of [r, g, b].entries()) {
    await expect(Math.abs(painted[k] - c * 255)).toBeLessThanOrEqual(1);
  }
};
