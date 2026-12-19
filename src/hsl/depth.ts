import { type Hsl, roundChannel, toCss } from "../color/hsl";
import { axisOf, type Face, turn, type TurnDirection, VARIABLES, type Variable } from "./cube";

/** The depth range's top: 100 for S and L, 359.9 for hue, so every stored hue is reachable. */
export const depthMax = (variable: Variable): number =>
  VARIABLES[variable].wraps ? 359.9 : VARIABLES[variable].max;

/** A depth value as the ceiling, panel label and slider's `aria-valuetext` show it: "56%", "210°". */
export const formatDepth = (variable: Variable, value: number): string =>
  `${roundChannel(variable, value)}${VARIABLES[variable].unit}`;

/** The depth name and value, as the ceiling's and the panel's labels start: "Lightness 56%". */
export const depthLabel = (variable: Variable, value: number): string =>
  `${VARIABLES[variable].name} ${formatDepth(variable, value)}`;

/** The patch grid's label: its axes and the depth, "Hue by Saturation at Lightness 56%". */
export const gridLabel = (face: Face, selection: Hsl): string =>
  `${VARIABLES[face.x].name} by ${VARIABLES[face.y].name} at ${depthLabel(face.depth, selection[face.depth])}`;

/**
 * A peek strip's label: the turn it makes and the variable that turn puts on the slider, "Turn
 * right: put Hue on the slider". Naming the direction keeps the two strips of a pair apart.
 */
export const turnLabel = (face: Face, direction: TurnDirection): string =>
  `Turn ${direction}: put ${VARIABLES[turn(face, axisOf(direction)).depth].name} on the slider`;

const letter = (variable: Variable): string => variable.toUpperCase();

/**
 * The swap hint under the grid: what each swipe direction puts on the slider, "↔ H⇄L · ↕ S⇄L".
 * A horizontal turn swaps depth with x, a vertical one depth with y.
 */
export const swapHint = (face: Face): string =>
  `↔ ${letter(face.x)}⇄${letter(face.depth)} · ↕ ${letter(face.y)}⇄${letter(face.depth)}`;

/** What the live region says after a turn: "Slider: Hue. Grid: Lightness by Saturation." */
export const faceAnnouncement = (face: Face): string =>
  `Slider: ${VARIABLES[face.depth].name}. Grid: ${VARIABLES[face.x].name} by ${VARIABLES[face.y].name}.`;

/** The ceiling and slider-track gradient from `ceilingStops` (max first, so max is at the top). */
export const depthGradient = (stops: Hsl[]): string =>
  `linear-gradient(to bottom, ${stops.map(toCss).join(", ")})`;

/** The marker's offset from the top of the depth gradient, as a CSS percentage. */
export const markerTop = (variable: Variable, value: number): string => {
  const max = depthMax(variable);
  // rounded to 0.01%, well under a pixel, so the custom property stays readable
  const top = Math.round(((max - value) / max) * 10000) / 100;
  return `${Math.min(100, Math.max(0, top))}%`;
};

const STEP_KEYS: Record<string, { sign: 1 | -1; page: boolean }> = {
  ArrowUp: { sign: 1, page: false },
  ArrowRight: { sign: 1, page: false },
  ArrowDown: { sign: -1, page: false },
  ArrowLeft: { sign: -1, page: false },
  PageUp: { sign: 1, page: true },
  PageDown: { sign: -1, page: true },
};

/**
 * The depth slider's key steps (spec §4.3): arrows go to the next whole number in their
 * direction, Shift + arrow and Page Up/Down to the next multiple of 10, clamped to 0…max (no
 * hue wrap). Returns null for keys it doesn't handle, so Home and End keep their native behavior.
 */
export const stepDepth = (
  value: number,
  key: string,
  shift: boolean,
  max: number,
): number | null => {
  const step = STEP_KEYS[key];
  if (!step) return null;
  // in tenths, the stored precision, so 56.3 is exactly 563 and float noise can't skip a step
  const size = step.page || shift ? 100 : 10;
  const tenths = Math.round(value * 10);
  const next =
    step.sign > 0 ? (Math.floor(tenths / size) + 1) * size : (Math.ceil(tenths / size) - 1) * size;
  return Math.min(Math.round(max * 10), Math.max(0, next)) / 10;
};
