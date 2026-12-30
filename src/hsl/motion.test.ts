import { describe, expect, it } from "vite-plus/test";
import {
  CEILING_PERSPECTIVE,
  CEILING_TILT,
  dropFrame,
  type DropSize,
  type ElementFrame,
  fadeFrame,
  FLING_VELOCITY,
  MIN_DURATION,
  playDuration,
  progressStops,
  relayFrame,
  RUBBER_BAND_MAX,
  rubberBand,
  settle,
  settleTiming,
  springAt,
  springCurve,
  type SwapMarks,
  turnFrame,
  zoomFrame,
} from "./motion";

/** The number (or numbers) a transform function is given, e.g. `rotateY(-90deg)` → [-90]. */
const args = (frame: ElementFrame, fn: string): number[] => {
  const match = frame.transform?.match(new RegExp(`${fn}\\(([^)]*)\\)`));
  if (!match) throw new Error(`no ${fn} in ${frame.transform}`);
  return match[1].split(",").map(Number.parseFloat);
};

/** The [cols, rows] a grid is slid by, in patches. */
const slid = (frame: ElementFrame): number[] =>
  [...(frame.transform ?? "").matchAll(/\* (-?[\d.]+)\)/g)].map((m) => Number(m[1]));

const PROGRESS = [0, 0.25, 0.5, 0.75, 1];

const FACE = { width: 400, height: 600 };
const MARKS: SwapMarks = { current: { col: 1, row: 6 }, target: { col: 4, row: 4 } };

describe("turnFrame", () => {
  it.each([
    ["right", "rotateY", 90, 200],
    ["left", "rotateY", -90, 200],
    ["up", "rotateX", 90, 300],
    ["down", "rotateX", -90, 300],
  ] as const)("%s brings the target in from %s(%i)", (direction, rotate, from, half) => {
    const start = turnFrame(direction, FACE, 0);
    const end = turnFrame(direction, FACE, 1);
    expect(args(start.current, rotate)).toEqual([0]);
    expect(args(start.target, rotate)).toEqual([from]);
    expect(args(end.current, rotate)).toEqual([-from]);
    expect(args(end.target, rotate)).toEqual([0]);
    // Turns about the cube's center, half a face behind.
    expect(start.current.transform).toBe(
      `perspective(1200px) translateZ(-${half}px) ${rotate}(0deg) translateZ(${half}px)`,
    );
    expect(start.current.backfaceVisibility).toBe("hidden");
    expect(start.target.backfaceVisibility).toBe("hidden");
  });

  it("keeps the faces a quarter turn apart, so they share the cube's edge", () => {
    for (const p of PROGRESS) {
      const { current, target } = turnFrame("right", FACE, p);
      expect(args(target, "rotateY")[0] - args(current, "rotateY")[0]).toBeCloseTo(90);
    }
  });

  it("fades the face that is turned away", () => {
    expect(turnFrame("up", FACE, 0).current.opacity).toBe(1);
    expect(turnFrame("up", FACE, 0).target.opacity).toBe(0.2);
    expect(turnFrame("up", FACE, 1).current.opacity).toBe(0.2);
    expect(turnFrame("up", FACE, 1).target.opacity).toBe(1);
  });
});

describe("zoomFrame", () => {
  it.each([
    [1, 2, 0.5],
    [-1, 0.5, 2],
  ] as const)(
    "delta %i: the current grid ends at ×%f, the target starts at ×%f",
    (d, out, into) => {
      expect(args(zoomFrame(d, MARKS, 0).current, "scale")).toEqual([1]);
      expect(args(zoomFrame(d, MARKS, 0).target, "scale")).toEqual([into]);
      expect(args(zoomFrame(d, MARKS, 1).current, "scale")).toEqual([out]);
      expect(args(zoomFrame(d, MARKS, 1).target, "scale")).toEqual([1]);
    },
  );

  it("keeps the grids a whole level apart in scale", () => {
    for (const p of PROGRESS) {
      const { current, target } = zoomFrame(1, MARKS, p);
      expect(args(current, "scale")[0] / args(target, "scale")[0]).toBeCloseTo(2);
    }
  });

  it("scales each grid about its own marked patch, column first", () => {
    const { current, target } = zoomFrame(1, MARKS, 0.5);
    // Slides outside the scale: inside it, the two grids would slide by different amounts.
    expect(current.transform).toMatch(/^translate\(.*\) scale\([\d.]+\)$/);
    expect(target.transform).toMatch(/^translate\(.*\) scale\([\d.]+\)$/);
    expect(current.transformOrigin).toMatch(/\* 1 \+ .* \* 6 \+ /);
    expect(target.transformOrigin).toMatch(/\* 4 \+ .* \* 4 \+ /);
  });
});

describe.each([
  ["zoomFrame", (p: number) => zoomFrame(1, MARKS, p)],
  ["relayFrame", (p: number) => relayFrame(MARKS, p)],
] as const)("%s", (_, frame) => {
  it("cross-fades the grids", () => {
    expect(frame(0).current.opacity).toBe(1);
    expect(frame(0).target.opacity).toBe(0);
    expect(frame(1).current.opacity).toBe(0);
    expect(frame(1).target.opacity).toBe(1);
  });

  it("rests unshifted at the ends", () => {
    expect(slid(frame(0).current)).toEqual([0, 0]);
    expect(slid(frame(1).target)).toEqual([0, 0]);
  });

  it("keeps the two marks on the same spot throughout", () => {
    for (const p of PROGRESS) {
      const [currentCols, currentRows] = slid(frame(p).current);
      const [targetCols, targetRows] = slid(frame(p).target);
      expect(1 + currentCols).toBeCloseTo(4 + targetCols);
      expect(6 + currentRows).toBeCloseTo(4 + targetRows);
    }
  });
});

describe("dropFrame", () => {
  const size: DropSize = {
    ceiling: { width: 300, height: 48 },
    panel: { width: 400, height: 480 },
  };

  it("starts as the ceiling: its tilt, perspective, size and hinge", () => {
    const { panel, gradient, content } = dropFrame(size, 0);
    expect(args(panel, "rotateX")).toEqual([CEILING_TILT]);
    expect(args(panel, "perspective")).toEqual([CEILING_PERSPECTIVE]);
    expect(args(panel, "scale")).toEqual([300 / 400, 48 / 480]);
    // The panel's bottom edge, at 480, moves up to the ceiling's, at 48.
    expect(args(panel, "translateY")).toEqual([48 - 480]);
    expect(panel.transformOrigin).toBe("50% 100%");
    expect(gradient.opacity).toBe(1);
    expect(content.opacity).toBe(0);
  });

  it("ends as the flat panel", () => {
    const { panel, gradient, content } = dropFrame(size, 1);
    expect(args(panel, "rotateX")).toEqual([0]);
    expect(args(panel, "scale")).toEqual([1, 1]);
    expect(args(panel, "translateY")).toEqual([0]);
    expect(gradient.opacity).toBe(0);
    expect(content.opacity).toBe(1);
  });

  it("cross-fades the gradient into the contents over the second half only", () => {
    for (const p of [0.25, 0.5]) {
      expect(dropFrame(size, p).gradient.opacity).toBe(1);
      expect(dropFrame(size, p).content.opacity).toBe(0);
    }
    expect(dropFrame(size, 0.75).gradient.opacity).toBe(0.5);
    expect(dropFrame(size, 0.75).content.opacity).toBe(0.5);
  });

  it("interpolates the perspective by its reciprocal, as browsers do", () => {
    const d = (p: number) => args(dropFrame(size, p).panel, "perspective")[0];
    expect(1 / d(0.5)).toBeCloseTo((1 / d(0) + 1 / d(1)) / 2, 6);
  });
});

describe("rubberBand", () => {
  it("follows the finger at first and never passes the maximum", () => {
    expect(rubberBand(0)).toBe(0);
    expect(rubberBand(0.01)).toBeCloseTo(0.01, 3);
    expect(rubberBand(0.5)).toBeGreaterThan(rubberBand(0.2));
    expect(rubberBand(100)).toBeLessThanOrEqual(RUBBER_BAND_MAX);
  });

  it("never commits", () => {
    expect(settle(rubberBand(100), 0)).toBe("cancel");
  });

  it("holds at 0 for a pinch the other way", () => {
    expect(rubberBand(-1)).toBe(0);
  });
});

describe("progressStops", () => {
  it("has just the ends when the midpoint is not between them", () => {
    expect(progressStops(0.6, 1)).toEqual([
      { progress: 0.6, offset: 0 },
      { progress: 1, offset: 1 },
    ]);
    expect(progressStops(0.5, 1)).toHaveLength(2);
  });

  it("puts the midpoint at its share of the way, backward too", () => {
    expect(progressStops(0.25, 1)[1]).toEqual({ progress: 0.5, offset: 0.25 / 0.75 });
    expect(progressStops(0.75, 0)).toEqual([
      { progress: 0.75, offset: 0 },
      { progress: 0.5, offset: 0.25 / 0.75 },
      { progress: 0, offset: 1 },
    ]);
  });
});

describe("settle", () => {
  it("goes by progress for a slow release", () => {
    expect(settle(0.5, 0)).toBe("commit");
    expect(settle(0.49, 0)).toBe("cancel");
    expect(settle(0.5, -0.49)).toBe("commit");
    expect(settle(0.49, 0.49)).toBe("cancel");
  });

  it("goes by direction for a fling", () => {
    expect(settle(0.05, FLING_VELOCITY)).toBe("commit");
    expect(settle(0.95, -FLING_VELOCITY)).toBe("cancel");
  });
});

describe("the spring", () => {
  const TIMES = Array.from({ length: 101 }, (_, i) => i / 100);

  it.each([0, 1, 4, 8, 30])("at velocity %f runs from 0 to 1 without passing it", (velocity) => {
    const values = TIMES.map((t) => springAt(velocity, t));
    expect(values[0]).toBe(0);
    expect(values.at(-1)).toBe(1);
    values.slice(1).forEach((value, i) => expect(value).toBeGreaterThanOrEqual(values[i]));
    expect(Math.max(...values)).toBe(1);
  });

  it.each([0, 1, 4, 8])("starts at velocity %f", (velocity) => {
    expect(springAt(velocity, 1e-5) / 1e-5).toBeCloseTo(velocity, 2);
  });

  it("is nearly at rest by the end, so stopping there doesn't show", () => {
    expect(1 - springAt(0, 0.999)).toBeLessThan(0.004);
  });

  it("starts from rest when the release was moving away", () => {
    expect(springCurve(-3)).toBe(springCurve(0));
  });

  it("is a linear() easing through the spring at the given velocity", () => {
    const stops = springCurve(4)
      .match(/^linear\((.*)\)$/)![1]
      .split(", ")
      .map(Number);
    expect(stops).toHaveLength(33);
    stops.forEach((stop, i) => expect(stop).toBeCloseTo(springAt(4, i / 32), 4));
  });
});

describe("timing", () => {
  it("scales the duration by the distance left, down to the minimum", () => {
    expect(playDuration(500, 0, 1)).toBe(500);
    expect(playDuration(500, 0.5, 0)).toBe(250);
    expect(playDuration(500, 0.99, 1)).toBe(MIN_DURATION);
  });

  it("hands the finger's velocity to the spring, in distances per duration", () => {
    // 0.002/ms over the 250 ms left covers the 0.5 left once: velocity 1.
    expect(settleTiming(500, 0.5, 1, 0.002)).toEqual({ duration: 250, easing: springCurve(1) });
    // The same going back.
    expect(settleTiming(500, 0.5, 0, -0.002)).toEqual({ duration: 250, easing: springCurve(1) });
  });

  it("starts from rest when moving away, or already there", () => {
    expect(settleTiming(500, 0.4, 0, 0.0005).easing).toBe(springCurve(0));
    expect(settleTiming(500, 1, 1, 0.002).easing).toBe(springCurve(0));
  });
});

describe("fadeFrame", () => {
  it("moves nothing but opacity", () => {
    expect(fadeFrame(0.25)).toEqual({ opacity: 0.25 });
  });
});
