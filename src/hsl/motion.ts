import type { TurnDirection } from "./cube";
import type { SelectionMark } from "./face";

// The picker's animation frames and timing (spec §6), as pure functions of progress: 0 is the
// current state at rest, 1 the target at rest. Every value in a frame is linear in progress on
// each side of `MIDPOINT`, so a browser animating between the frames at `progressStops` passes
// through the same frames a finger would.

/**
 * Everything one animated element needs, to assign to `el.style` or use as a keyframe. Solid's
 * `style` prop would ignore the camel-case names.
 */
export type ElementFrame = {
  transform?: string;
  transformOrigin?: string;
  backfaceVisibility?: "hidden";
  opacity: number;
};

/** The outgoing and the incoming element, for a transition that swaps one for the other. */
export type SwapFrame = { current: ElementFrame; target: ElementFrame };

/** An element's layout size in px. */
export type Size = { width: number; height: number };

/** Milliseconds to play each transition from end to end (spec §6). */
export const BASE_DURATION = { turn: 500, zoom: 320, drop: 420, relay: 200 } as const;

/** No playback is shorter than this (ms), however little is left. */
export const MIN_DURATION = 120;

/** The easing of a triggered transition, and of a settle where `linear()` isn't supported. */
export const PLAY_EASING = "cubic-bezier(.2, .7, .2, 1)";

/** Where a frame may change slope; `progressStops` puts a keyframe there. */
const MIDPOINT = 0.5;

const lerp = (from: number, to: number, p: number): number => from + (to - from) * p;
export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
// Four decimals: finer than a pixel or an 8-bit alpha, and never exponent notation. `+ 0` drops -0.
const round = (x: number): number => Math.round(x * 1e4) / 1e4 + 0;

// ─── Turn (spec §6.2) ────────────────────────────────────────────────────────

const FACE_PERSPECTIVE = "1200px";
/** Opacity of a face turned fully away. */
const AWAY_OPACITY = 0.2;

// Where the target face starts: "right" brings in the face on the cube's right, and so on.
const TURN: Record<TurnDirection, { rotate: "rotateX" | "rotateY"; from: 90 | -90 }> = {
  right: { rotate: "rotateY", from: 90 },
  left: { rotate: "rotateY", from: -90 },
  up: { rotate: "rotateX", from: 90 },
  down: { rotate: "rotateX", from: -90 },
};

/**
 * Both faces, of size `face`, turning about the cube's center. The pivot is a pair of
 * `translateZ`, because a z in `transform-origin` would also move the perspective and enlarge a
 * face at rest. Backfaces are hidden: near either end the turned-away face is seen from behind,
 * inside the cube, and would paint over the other.
 */
export const turnFrame = (direction: TurnDirection, face: Size, p: number): SwapFrame => {
  const { rotate, from } = TURN[direction];
  const half = round((rotate === "rotateY" ? face.width : face.height) / 2);
  const at = (angle: number, opacity: number): ElementFrame => ({
    transform: `perspective(${FACE_PERSPECTIVE}) translateZ(${-half}px) ${rotate}(${round(angle)}deg) translateZ(${half}px)`,
    backfaceVisibility: "hidden",
    opacity: round(opacity),
  });
  return {
    current: at(lerp(0, -from, p), lerp(1, AWAY_OPACITY, p)),
    target: at(lerp(from, 0, p), lerp(AWAY_OPACITY, 1, p)),
  };
};

// ─── Zoom and re-lay (spec §6.3, §6.5) ───────────────────────────────────────

/** Where the outgoing and the incoming grid have the selection. */
export type SwapMarks = { current: SelectionMark; target: SelectionMark };

const PATCH = "var(--sizes-patch)";
const GAP = "var(--spacing-patch-gap)";

/** Slides a grid by a share of the way from the current mark to the target one. */
const slide = ({ current, target }: SwapMarks, by: number): string => {
  const along = (patches: number) => `calc((${PATCH} + ${GAP}) * ${round(patches * by)})`;
  return `translate(${along(target.col - current.col)}, ${along(target.row - current.row)})`;
};

/** The marked patch's center, as a `transform-origin` of its grid. */
const markOrigin = ({ col, row }: SelectionMark): string => {
  const center = (i: number) => `calc((${PATCH} + ${GAP}) * ${i} + ${PATCH} / 2)`;
  return `${center(col)} ${center(row)}`;
};

/**
 * One zoom level. Each grid scales about its own marked patch, always at twice or half the
 * other's scale, and slides so that the two marks stay together.
 */
export const zoomFrame = (delta: 1 | -1, marks: SwapMarks, p: number): SwapFrame => {
  const factor = delta === 1 ? 2 : 0.5;
  return {
    current: {
      transform: `${slide(marks, p)} scale(${round(lerp(1, factor, p))})`,
      transformOrigin: markOrigin(marks.current),
      opacity: round(1 - p),
    },
    target: {
      transform: `${slide(marks, p - 1)} scale(${round(lerp(1 / factor, 1, p))})`,
      transformOrigin: markOrigin(marks.target),
      opacity: round(p),
    },
  };
};

/** The edge rule's slide: the selected color appears to travel to its new patch. */
export const relayFrame = (marks: SwapMarks, p: number): SwapFrame => ({
  current: { transform: slide(marks, p), opacity: round(1 - p) },
  target: { transform: slide(marks, p - 1), opacity: round(p) },
});

/** The most a zoom past the limit can show (spec §6.3). */
export const RUBBER_BAND_MAX = 0.15;

/** Progress of a zoom that has no further level: follows the finger at first, then gives less. */
export const rubberBand = (progress: number): number =>
  RUBBER_BAND_MAX * (1 - Math.exp(-Math.max(0, progress) / RUBBER_BAND_MAX));

// ─── Panel drop (spec §6.4) ──────────────────────────────────────────────────

/** The ceiling's pose, which the drop starts from. */
export const CEILING_TILT = -58;
export const CEILING_PERSPECTIVE = 300;
/** The perspective the panel flattens into: a tall panel at the ceiling's own would balloon. */
const PANEL_PERSPECTIVE = 4000;

/** Layout sizes in px: the tilted ceiling strip, and the open panel, whose top edges line up. */
export type DropSize = { ceiling: Size; panel: Size };

export type DropFrame = {
  panel: ElementFrame;
  /** The ceiling's gradient over the panel: whole until halfway, then fades into the contents. */
  gradient: ElementFrame;
  /** What the panel holds: appears over the second half. */
  content: ElementFrame;
};

/** The ceiling swinging down into the panel like a hatch; closing plays it backward. */
export const dropFrame = ({ ceiling, panel }: DropSize, p: number): DropFrame => {
  // Browsers interpolate perspective() by its reciprocal; so does this, to match playback.
  const perspective = 1 / lerp(1 / CEILING_PERSPECTIVE, 1 / PANEL_PERSPECTIVE, p);
  const shown = clamp01((p - MIDPOINT) / (1 - MIDPOINT));
  return {
    panel: {
      transform: [
        // The panel's bottom edge starts on the ceiling's hinge, its own bottom edge.
        `translateY(${round(lerp(ceiling.height - panel.height, 0, p))}px)`,
        `perspective(${round(perspective)}px)`,
        `rotateX(${round(lerp(CEILING_TILT, 0, p))}deg)`,
        `scale(${round(lerp(ceiling.width / panel.width, 1, p))}, ${round(lerp(ceiling.height / panel.height, 1, p))})`,
      ].join(" "),
      transformOrigin: "50% 100%",
      opacity: 1,
    },
    gradient: { opacity: round(1 - shown) },
    content: { opacity: round(shown) },
  };
};

// ─── Reduced motion (spec §6.1) ──────────────────────────────────────────────

/** The incoming layer of a tracked transition under reduced motion: it only fades in. */
export const fadeFrame = (p: number): ElementFrame => ({ opacity: round(p) });

// ─── Playback and settling (spec §6.1) ───────────────────────────────────────

/** The progress values to make keyframes of: both ends, and `MIDPOINT` if it lies between them. */
export const progressStops = (from: number, to: number): { progress: number; offset: number }[] => {
  const crosses = (MIDPOINT - from) * (MIDPOINT - to) < 0;
  return [
    { progress: from, offset: 0 },
    ...(crosses ? [{ progress: MIDPOINT, offset: (MIDPOINT - from) / (to - from) }] : []),
    { progress: to, offset: 1 },
  ];
};

/** Milliseconds from `from` to `to`: the base duration's share, at least `MIN_DURATION`. */
export const playDuration = (base: number, from: number, to: number): number =>
  Math.max(MIN_DURATION, base * Math.abs(to - from));

/** A release at least this fast (px/ms) is a fling, and its direction decides. */
export const FLING_VELOCITY = 0.5;

export type Outcome = "commit" | "cancel";
export type Timing = { duration: number; easing: string };

/** What a release does; `velocity` is px/ms toward the target, 0 for a pinch. */
export const settle = (progress: number, velocity: number): Outcome => {
  if (Math.abs(velocity) >= FLING_VELOCITY) return velocity > 0 ? "commit" : "cancel";
  return progress >= 0.5 ? "commit" : "cancel";
};

// The spring's stiffness over its whole duration: at 8 it has under 0.4% left to go at the end.
const SPRING_RATE = 8;
const SPRING_SAMPLES = 32;

/**
 * A critically damped spring from 0 to 1 over time 0 to 1, starting at `velocity` (whole distances
 * per whole duration). It never passes 1, however hard the flick, so a face can't turn past flat;
 * a release that was moving away starts from rest.
 */
export const springAt = (velocity: number, t: number): number => {
  if (t >= 1) return 1;
  const v = Math.max(0, velocity);
  return clamp01(1 - (1 + (SPRING_RATE - v) * t) * Math.exp(-SPRING_RATE * t));
};

/** `springAt` as a CSS `linear()` easing. */
export const springCurve = (velocity: number): string => {
  const stops = Array.from({ length: SPRING_SAMPLES + 1 }, (_, i) =>
    round(springAt(velocity, i / SPRING_SAMPLES)),
  );
  return `linear(${stops.join(", ")})`;
};

/** How a release plays out from `from` to `to`; `velocity` is progress/ms, signed like progress. */
export const settleTiming = (base: number, from: number, to: number, velocity: number): Timing => {
  const duration = playDuration(base, from, to);
  const distance = to - from;
  return {
    duration,
    easing: springCurve(distance === 0 ? 0 : (velocity * duration) / distance),
  };
};
