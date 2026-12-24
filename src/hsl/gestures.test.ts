import { describe, expect, it } from "vite-plus/test";
import {
  claimed,
  type GestureEvent,
  PINCH_LOCK,
  POINTER_IDLE,
  type PointerInput,
  type PointerState,
  pinchProgress,
  pointerGesture,
  TURN_SLOP,
  VELOCITY_WINDOW,
  velocity,
  WHEEL_GAP,
  WHEEL_IDLE,
  WHEEL_THRESHOLD,
  type WheelInput,
  type WheelState,
  wheelGesture,
} from "./gestures";

type Step = Omit<PointerInput, "time"> & { time?: number };

const step =
  (kind: "down" | "move" | "up") =>
  (id: number, x: number, y: number, time?: number): Step => ({ kind, id, x, y, time });
const down = step("down");
const move = step("move");
const up = step("up");
const cancel = (id: number, time?: number): Step => ({ kind: "cancel", id, x: 0, y: 0, time });

/** Folds the steps through `pointerGesture`; steps without a time come 10 ms apart. */
const run = (steps: readonly Step[], from: PointerState = POINTER_IDLE) => {
  let state = from;
  const events: GestureEvent[] = [];
  steps.forEach((step, i) => {
    const result = pointerGesture(state, { ...step, time: step.time ?? i * 10 });
    state = result.state;
    events.push(...result.events);
  });
  return { state, events };
};

const types = (events: readonly GestureEvent[]) => events.map((e) => e.type);

describe("velocity", () => {
  it("is 0 with no samples or one", () => {
    expect(velocity([])).toBe(0);
    expect(velocity([{ time: 5, value: 40 }])).toBe(0);
  });

  it("is the change per ms across the window", () => {
    expect(
      velocity([
        { time: 0, value: 0 },
        { time: 40, value: 20 },
        { time: 80, value: 60 },
      ]),
    ).toBe(0.75);
  });

  it("reads only the samples within the window of the newest", () => {
    const samples = [
      { time: 0, value: 0 },
      { time: 200, value: 100 },
      { time: 300 - VELOCITY_WINDOW, value: 100 },
      { time: 300, value: 150 },
    ];
    expect(velocity(samples)).toBe(0.5);
  });

  it("is 0 when the finger rested for the whole window", () => {
    expect(
      velocity([
        { time: 0, value: 0 },
        { time: 50, value: 80 },
        { time: 50 + VELOCITY_WINDOW + 1, value: 80 },
      ]),
    ).toBe(0);
  });

  it("is negative for a move away from the target", () => {
    expect(
      velocity([
        { time: 0, value: 50 },
        { time: 50, value: 10 },
      ]),
    ).toBe(-0.8);
  });
});

describe("pinchProgress", () => {
  it("is one level per doubling, either way", () => {
    expect(pinchProgress(100, 100)).toBe(0);
    expect(pinchProgress(100, 200)).toBe(1);
    expect(pinchProgress(100, 400)).toBe(2);
    expect(pinchProgress(100, 50)).toBe(-1);
    expect(pinchProgress(80, 80 * Math.SQRT2)).toBeCloseTo(0.5);
  });
});

describe("pointerGesture: turn", () => {
  it("emits nothing within the slop, so a lift is a click", () => {
    const { state, events } = run([down(1, 100, 100), move(1, 107, 107), up(1, 107, 107)]);
    expect(events).toEqual([]);
    expect(state).toEqual(POINTER_IDLE);
  });

  it("locks the dominant axis once past the slop", () => {
    const { events } = run([down(1, 100, 100), move(1, 100 - TURN_SLOP - 1, 104)]);
    expect(events).toEqual([
      { type: "turnStart", direction: "right" },
      { type: "turnProgress", distance: TURN_SLOP + 1 },
    ]);
  });

  it("does not lock at exactly the slop", () => {
    expect(run([down(1, 0, 0), move(1, TURN_SLOP, 0)]).events).toEqual([]);
  });

  it("measures the slop from the down point, across small moves", () => {
    const { events } = run([down(1, 0, 0), move(1, -4, 0), move(1, -8, 0), move(1, -12, 0)]);
    expect(events).toEqual([
      { type: "turnStart", direction: "right" },
      { type: "turnProgress", distance: 12 },
    ]);
  });

  it.each([
    ["left", -20, 0, "right", 20],
    ["right", 20, 0, "left", 20],
    ["up", 0, -20, "down", 20],
    ["down", 0, 20, "up", 20],
    ["left on a diagonal tie", -15, 15, "right", 15],
  ] as const)("a drag %s turns %s", (_, dx, dy, direction, distance) => {
    const { events } = run([down(1, 100, 100), move(1, 100 + dx, 100 + dy)]);
    expect(events[0]).toEqual({ type: "turnStart", direction });
    expect(events[1]).toEqual({ type: "turnProgress", distance });
  });

  it("keeps the locked axis and measures only along it", () => {
    const { events } = run([down(1, 100, 100), move(1, 80, 100), move(1, 60, 160)]);
    expect(events.at(-1)).toEqual({ type: "turnProgress", distance: 40 });
    expect(types(events).filter((t) => t === "turnStart")).toHaveLength(1);
  });

  it("holds at 0 when dragged back past the start, and never flips", () => {
    const { events } = run([
      down(1, 100, 100),
      move(1, 80, 100),
      move(1, 130, 100),
      move(1, 90, 100),
    ]);
    expect(events).toEqual([
      { type: "turnStart", direction: "right" },
      { type: "turnProgress", distance: 20 },
      { type: "turnProgress", distance: 0 },
      { type: "turnProgress", distance: 10 },
    ]);
  });

  it("ends with the release distance and velocity", () => {
    const { state, events } = run([
      down(1, 200, 100, 0),
      move(1, 180, 100, 20),
      move(1, 140, 100, 40),
      up(1, 100, 100, 60),
    ]);
    expect(events.at(-1)).toEqual({
      type: "turnEnd",
      distance: 100,
      velocity: 100 / 60,
      cancelled: false,
    });
    expect(state).toEqual(POINTER_IDLE);
  });

  it("reports a fling back as negative velocity", () => {
    const { events } = run([down(1, 200, 100, 0), move(1, 100, 100, 200), up(1, 160, 100, 250)]);
    expect(events.at(-1)).toMatchObject({ type: "turnEnd", distance: 40, velocity: -60 / 50 });
  });

  it("has no velocity after the finger rested", () => {
    const { events } = run([
      down(1, 200, 100, 0),
      move(1, 100, 100, 50),
      up(1, 100, 100, 50 + VELOCITY_WINDOW + 50),
    ]);
    expect(events.at(-1)).toMatchObject({ type: "turnEnd", velocity: 0 });
  });

  it("settles as a cancel on pointercancel, at the last distance", () => {
    const { state, events } = run([down(1, 200, 100), move(1, 150, 100), cancel(1)]);
    expect(events.at(-1)).toMatchObject({ type: "turnEnd", distance: 50, cancelled: true });
    expect(state).toEqual(POINTER_IDLE);
  });

  it("ends a pending pointer on pointercancel with nothing to settle", () => {
    const { state, events } = run([down(1, 0, 0), cancel(1)]);
    expect(events).toEqual([]);
    expect(state).toEqual(POINTER_IDLE);
  });

  it("ignores moves and lifts of other pointers while idle or turning", () => {
    expect(run([move(2, 50, 50), up(2, 50, 50)]).events).toEqual([]);
    const { events } = run([down(1, 100, 100), move(1, 70, 100), move(9, 0, 0), up(9, 0, 0)]);
    expect(types(events)).toEqual(["turnStart", "turnProgress"]);
  });

  it("ignores a repeated pointerdown of the same pointer", () => {
    const { state } = run([down(1, 100, 100), down(1, 100, 100), move(1, 70, 100)]);
    expect(state.phase).toBe("turning");
  });
});

describe("pointerGesture: pinch", () => {
  /** Two pointers 100 px apart on a horizontal line: pointer 1 at x 150, pointer 2 at x 250. */
  const pinchFrom = (): Step[] => [down(1, 150, 100), down(2, 250, 100)];
  /** Pointer 2 moved to `d` px from pointer 1. */
  const spread = (d: number) => move(2, 150 + d, 100);

  it("starts silently with the second pointer, from a pending one", () => {
    const { state, events } = run(pinchFrom());
    expect(events).toEqual([]);
    expect(state).toMatchObject({ phase: "pinching", anchor: 100, lock: null });
  });

  it("cancels a tracked turn and anchors at the distance then", () => {
    const { state, events } = run([down(1, 200, 100), move(1, 170, 104), down(2, 270, 104)]);
    expect(types(events)).toEqual(["turnStart", "turnProgress", "turnEnd"]);
    expect(events.at(-1)).toMatchObject({ distance: 30, cancelled: true });
    expect(state).toMatchObject({ phase: "pinching", anchor: 100 });
  });

  it("anchors with the turning pointer's true position, off the locked axis too", () => {
    const { state } = run([down(1, 0, 0), move(1, -40, 30), down(2, -40, 130)]);
    expect(state).toMatchObject({ phase: "pinching", anchor: 100 });
  });

  it("anchors where a pending pointer is now, not where it went down", () => {
    const { state, events } = run([
      down(1, 100, 100),
      move(1, 107, 100),
      down(2, 200, 100),
      move(1, 107.5, 100),
    ]);
    expect(events).toEqual([]);
    expect(state).toMatchObject({ phase: "pinching", anchor: 93 });
  });

  it("tracks the first pointer too", () => {
    const { events } = run([...pinchFrom(), move(1, 90, 100), move(2, 290, 100)]);
    expect(events).toEqual([
      { type: "pinchStart", delta: 1 },
      { type: "pinchProgress", progress: Math.log2(1.6) },
      { type: "pinchLevel", delta: 1 },
    ]);
  });

  it("emits nothing until the progress passes ±0.1, then locks", () => {
    const within = 100 * 2 ** PINCH_LOCK - 0.5;
    const { events } = run([...pinchFrom(), spread(within)]);
    expect(events).toEqual([]);

    const past = run([...pinchFrom(), spread(120)]).events;
    expect(past).toEqual([
      { type: "pinchStart", delta: 1 },
      { type: "pinchProgress", progress: Math.log2(1.2) },
    ]);
  });

  it("locks zooming out on a pinch together", () => {
    const { events } = run([...pinchFrom(), spread(70)]);
    expect(events[0]).toEqual({ type: "pinchStart", delta: -1 });
    expect(events[1]).toEqual({ type: "pinchProgress", progress: -Math.log2(0.7) });
  });

  it("holds at 0 back past the anchor once locked", () => {
    const { events } = run([...pinchFrom(), spread(140), spread(60)]);
    expect(events.at(-1)).toEqual({ type: "pinchProgress", progress: 0 });
    expect(types(events).filter((t) => t === "pinchStart")).toHaveLength(1);
  });

  it("commits a level at a doubling, re-anchors and unlocks", () => {
    const { state, events } = run([...pinchFrom(), spread(150), spread(200)]);
    expect(events.slice(-1)).toEqual([{ type: "pinchLevel", delta: 1 }]);
    expect(state).toMatchObject({ phase: "pinching", anchor: 200, lock: null });
  });

  it("travels several levels in one pinch, and can come back out", () => {
    const { events } = run([
      ...pinchFrom(),
      spread(200), // ×2: level in
      spread(400), // ×2 again: level in
      spread(300), // back: a new lock, out
      spread(200), // ÷2 from 400: level out
    ]);
    expect(events.filter((e) => e.type === "pinchLevel" || e.type === "pinchStart")).toEqual([
      { type: "pinchStart", delta: 1 },
      { type: "pinchLevel", delta: 1 },
      { type: "pinchStart", delta: 1 },
      { type: "pinchLevel", delta: 1 },
      { type: "pinchStart", delta: -1 },
      { type: "pinchLevel", delta: -1 },
    ]);
  });

  it("settles by progress when either pointer lifts, then stays spent", () => {
    const { state, events } = run([...pinchFrom(), spread(160), up(1, 150, 100)]);
    expect(events.at(-1)).toEqual({
      type: "pinchEnd",
      progress: Math.log2(1.6),
      cancelled: false,
    });
    expect(state).toEqual({ phase: "spent", down: [2] });
  });

  it("settles a lift from where the pointer was released", () => {
    const { events } = run([...pinchFrom(), spread(140), up(2, 150 + 150, 100)]);
    expect(events.at(-1)).toEqual({
      type: "pinchEnd",
      progress: Math.log2(1.5),
      cancelled: false,
    });
  });

  it("caps a release past a whole level at 1", () => {
    const { events } = run([...pinchFrom(), spread(140), up(2, 150 + 250, 100)]);
    expect(events.at(-1)).toMatchObject({ type: "pinchEnd", progress: 1 });
  });

  it("settles as a cancel on pointercancel, from the last move", () => {
    const { events } = run([...pinchFrom(), spread(160), cancel(2)]);
    expect(events.at(-1)).toEqual({
      type: "pinchEnd",
      progress: Math.log2(1.6),
      cancelled: true,
    });
  });

  it("emits no end when nothing was locked", () => {
    expect(run([...pinchFrom(), move(2, 255, 100), up(2, 255, 100)]).events).toEqual([]);
  });

  it("stays a pinch for good: the remaining pointer never turns", () => {
    const { state, events } = run([
      ...pinchFrom(),
      up(2, 250, 100),
      move(1, 50, 100),
      move(1, 0, 300),
      down(3, 10, 10),
      move(3, 300, 10),
      up(1, 0, 300),
    ]);
    expect(events).toEqual([]);
    expect(state).toEqual({ phase: "spent", down: [3] });
    expect(run([up(3, 300, 10)], state).state).toEqual(POINTER_IDLE);
  });

  it("ignores a third pointer but waits for it to lift", () => {
    const { state, events } = run([
      ...pinchFrom(),
      down(3, 0, 0),
      move(3, 500, 500),
      spread(160),
      up(1, 150, 100),
      up(2, 310, 100),
    ]);
    expect(types(events)).toEqual(["pinchStart", "pinchProgress", "pinchEnd"]);
    expect(state).toEqual({ phase: "spent", down: [3] });
  });

  it("forgets a third pointer that lifts during the pinch", () => {
    const { state } = run([
      ...pinchFrom(),
      down(3, 0, 0),
      up(3, 0, 0),
      up(1, 150, 100),
      up(2, 250, 100),
    ]);
    expect(state).toEqual(POINTER_IDLE);
  });

  it("survives two pointers at the same point", () => {
    const { events } = run([down(1, 100, 100), down(2, 100, 100), move(2, 104, 100)]);
    expect(events[0]).toEqual({ type: "pinchStart", delta: 1 });
    expect(events.every((e) => !("progress" in e) || Number.isFinite(e.progress))).toBe(true);
  });
});

describe("claimed", () => {
  it("is false while a single pointer is within the slop", () => {
    expect(claimed(POINTER_IDLE)).toBe(false);
    expect(claimed(run([down(1, 0, 0), move(1, 5, 5)]).state)).toBe(false);
  });

  it("is true once a drag passes the slop", () => {
    expect(claimed(run([down(1, 0, 0), move(1, 30, 0)]).state)).toBe(true);
  });

  it("is true while pinching", () => {
    expect(claimed(run([down(1, 0, 0), down(2, 100, 0)]).state)).toBe(true);
  });

  it("is true for a two-pointer touch that never locks, until the last pointer lifts", () => {
    const touch = run([down(1, 0, 0), down(2, 100, 0), up(2, 100, 0)]);
    expect(touch.events).toEqual([]);
    expect(claimed(touch.state)).toBe(true);
    expect(claimed(run([up(1, 0, 0)], touch.state).state)).toBe(false);
  });
});

describe("pointerGesture: random sequences", () => {
  const random = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    "seed %i: events are well-formed and idle means no pointer is down",
    (seed) => {
      const r = random(seed);
      let state = POINTER_IDLE;
      const isDown = new Set<number>();
      let turn = false;
      let pinch = false;
      let time = 0;

      for (let i = 0; i < 400; i++) {
        time += Math.floor(r() * 40);
        const id = 1 + Math.floor(r() * 3);
        const roll = r();
        const kind: PointerInput["kind"] = isDown.has(id)
          ? roll < 0.7
            ? "move"
            : roll < 0.92
              ? "up"
              : "cancel"
          : roll < 0.6
            ? "down"
            : "move";
        const input = { kind, id, x: r() * 400, y: r() * 400, time };
        const result = pointerGesture(state, input);
        if (kind === "down") isDown.add(id);
        if (kind === "up" || kind === "cancel") isDown.delete(id);

        for (const e of result.events) {
          switch (e.type) {
            case "turnStart":
              expect(turn || pinch).toBe(false);
              turn = true;
              break;
            case "turnProgress":
              expect(turn).toBe(true);
              expect(e.distance).toBeGreaterThanOrEqual(0);
              break;
            case "turnEnd":
              expect(turn).toBe(true);
              expect(e.distance).toBeGreaterThanOrEqual(0);
              expect(Number.isFinite(e.velocity)).toBe(true);
              turn = false;
              break;
            case "pinchStart":
              expect(turn || pinch).toBe(false);
              pinch = true;
              break;
            case "pinchProgress":
              expect(pinch).toBe(true);
              expect(e.progress).toBeGreaterThanOrEqual(0);
              expect(e.progress).toBeLessThan(1);
              break;
            case "pinchLevel":
            case "pinchEnd":
              expect(pinch).toBe(true);
              pinch = false;
              break;
          }
        }

        if (state.phase === "spent") expect(result.events).toEqual([]);
        state = result.state;
        expect(state.phase === "idle").toBe(isDown.size === 0);
        if (state.phase !== "turning") expect(turn).toBe(false);
      }
    },
  );
});

describe("wheelGesture", () => {
  type WheelStep = Omit<WheelInput, "shift" | "time"> & { shift?: boolean; time?: number };

  /** Folds the steps; steps without a time come 16 ms apart. */
  const wheel = (steps: readonly WheelStep[], from: WheelState = WHEEL_IDLE) => {
    let state = from;
    const actions: NonNullable<ReturnType<typeof wheelGesture>["action"]>[] = [];
    for (const [i, step] of steps.entries()) {
      const result = wheelGesture(state, {
        shift: false,
        ...step,
        time: step.time ?? i * 16,
      });
      state = result.state;
      if (result.action) actions.push(result.action);
    }
    return { state, actions };
  };

  it("acts once an axis passes the threshold", () => {
    expect(wheel([{ dx: 0, dy: WHEEL_THRESHOLD }]).actions).toEqual([]);
    expect(
      wheel([
        { dx: 0, dy: 20 },
        { dx: 0, dy: 11 },
      ]).actions,
    ).toEqual([{ type: "turn", direction: "down" }]);
  });

  it.each([
    [40, 0, "right"],
    [-40, 0, "left"],
    [0, 40, "down"],
    [0, -40, "up"],
    [35, 35, "right"],
    [10, -45, "up"],
  ] as const)("dx %i, dy %i turns %s", (dx, dy, direction) => {
    expect(wheel([{ dx, dy }]).actions).toEqual([{ type: "turn", direction }]);
  });

  it("acts at most once per gesture, through trackpad inertia", () => {
    const inertia = Array.from({ length: 40 }, () => ({ dx: 0, dy: 25 }));
    expect(wheel(inertia).actions).toEqual([{ type: "turn", direction: "down" }]);
  });

  it(`starts a new gesture after ${WHEEL_GAP} ms without events`, () => {
    const steps = [
      { dx: 0, dy: 40, time: 0 },
      { dx: 0, dy: 40, time: WHEEL_GAP },
      { dx: 0, dy: 40, time: 2 * WHEEL_GAP + 1 },
    ];
    expect(wheel(steps).actions).toHaveLength(2);
  });

  it("drops a partial burst's deltas after the gap", () => {
    expect(
      wheel([
        { dx: 0, dy: 25, time: 0 },
        { dx: 0, dy: 25, time: WHEEL_GAP + 1 },
      ]).actions,
    ).toEqual([]);
  });

  it("zooms with shift: up or left zooms in, down or right out", () => {
    expect(wheel([{ dx: 0, dy: -40, shift: true }]).actions).toEqual([{ type: "zoom", delta: 1 }]);
    expect(wheel([{ dx: 0, dy: 40, shift: true }]).actions).toEqual([{ type: "zoom", delta: -1 }]);
  });

  it("zooms with shift from dx alone (macOS turns Shift + wheel horizontal)", () => {
    expect(wheel([{ dx: -40, dy: 0, shift: true }]).actions).toEqual([{ type: "zoom", delta: 1 }]);
    expect(wheel([{ dx: 40, dy: 0, shift: true }]).actions).toEqual([{ type: "zoom", delta: -1 }]);
  });

  it("zooms with shift from dy when both deltas are set", () => {
    expect(wheel([{ dx: 40, dy: -40, shift: true }]).actions).toEqual([{ type: "zoom", delta: 1 }]);
  });

  it("zooms on a trackpad pinch, reported as Ctrl + wheel in small steps", () => {
    const pinch = Array.from({ length: 12 }, () => ({ dx: 0, dy: -3, shift: true }));
    expect(wheel(pinch).actions).toEqual([{ type: "zoom", delta: 1 }]);
  });

  it("keeps the mode of the gesture's first event", () => {
    expect(
      wheel([
        { dx: 0, dy: 20 },
        { dx: 0, dy: -60, shift: true },
      ]).actions,
    ).toEqual([{ type: "turn", direction: "up" }]);
    expect(
      wheel([
        { dx: 0, dy: -20, shift: true },
        { dx: 0, dy: -20 },
      ]).actions,
    ).toEqual([{ type: "zoom", delta: 1 }]);
  });
});
