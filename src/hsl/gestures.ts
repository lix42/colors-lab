import type { TurnDirection } from "./cube";
import type { PickerAction } from "./state";

/** A one-pointer drag turns once it is this far (px) from where it went down (spec §5.1). */
export const TURN_SLOP = 10;
/** `velocity` reads the samples of this many ms before the newest one (spec §6.1). */
export const VELOCITY_WINDOW = 100;
/** A pinch locks its zoom direction once `|pinchProgress|` passes this (spec §6.3). */
export const PINCH_LOCK = 0.1;
/** A wheel gesture acts once one axis's accumulated delta passes this (px, spec §5.2). */
export const WHEEL_THRESHOLD = 30;
/** A wheel gesture ends after this many ms with no wheel event (spec §5.2). */
export const WHEEL_GAP = 150;

export type Sample = { time: number; value: number };

/**
 * Rate of change of `value` (per ms) over the samples within `VELOCITY_WINDOW` of the newest.
 * Samples are in time order. With one sample in the window, or none, it is 0: a finger that
 * rests before lifting is no fling.
 */
export const velocity = (samples: readonly Sample[]): number => {
  const last = samples.at(-1);
  if (!last) return 0;
  const first = samples.find((s) => last.time - s.time <= VELOCITY_WINDOW) ?? last;
  const dt = last.time - first.time;
  return dt > 0 ? (last.value - first.value) / dt : 0;
};

/** Tracked zoom progress: one level per doubling of the pointer distance (spec §6.3). */
export const pinchProgress = (anchor: number, distance: number): number =>
  Math.log2(distance / anchor);

// ─── Pointer gestures (spec §5.1, §5.4) ──────────────────────────────────────

/** A pointer event reduced to what classification needs; the wiring maps `PointerEvent`s here. */
export type PointerInput = {
  kind: "down" | "move" | "up" | "cancel";
  id: number;
  x: number;
  y: number;
  time: number;
};

/**
 * What a pointer input means. Turn distances are px along the locked direction, measured from
 * where the pointer went down; the wiring divides them by the face size. A pinch's progress is
 * `pinchProgress` toward its locked direction: in [0, 1) while it tracks, up to 1 at `pinchEnd`.
 */
export type GestureEvent =
  | { type: "turnStart"; direction: TurnDirection }
  | { type: "turnProgress"; distance: number }
  | { type: "turnEnd"; distance: number; velocity: number; cancelled: boolean }
  | { type: "pinchStart"; delta: 1 | -1 }
  | { type: "pinchProgress"; progress: number }
  /** The pinch reached a whole level: that zoom commits now, and the pinch re-anchors. */
  | { type: "pinchLevel"; delta: 1 | -1 }
  | { type: "pinchEnd"; progress: number; cancelled: boolean };

type Point = { x: number; y: number };
type Tracked = Point & { id: number };

/** Every phase but idle carries `down`, the ids of all pointers down, in the order they went down. */
type Down = { down: readonly number[] };

export type PointerState =
  | { phase: "idle" }
  /** One pointer down, not yet past the slop: a lift now is a click. */
  | ({
      phase: "pending";
      /** Where and when the pointer went down: the slop and the turn measure from here. */
      origin: Point;
      time: number;
      /** The pointer at its last position, so a pinch anchors where the finger is now. */
      pointer: Tracked;
    } & Down)
  | ({
      phase: "turning";
      origin: Point;
      direction: TurnDirection;
      /** The pointer at its last position. */
      pointer: Tracked;
      samples: readonly Sample[];
    } & Down)
  | ({
      phase: "pinching";
      /** The first two pointers; any later one is ignored, but the gesture waits for it to lift. */
      pointers: readonly [Tracked, Tracked];
      anchor: number;
      /** Zoom direction once `|pinchProgress|` passed `PINCH_LOCK`; null until then and after a level. */
      lock: 1 | -1 | null;
    } & Down)
  /** The gesture turned or pinched and is over; it waits for every pointer to lift. */
  | ({ phase: "spent" } & Down);

export const POINTER_IDLE: PointerState = { phase: "idle" };

/**
 * The gesture is no longer a click: a turn or a pinch claimed it, whether or not it emitted any
 * event (a pinch that never locks emits none). The wiring swallows the click that follows.
 */
export const claimed = (state: PointerState): boolean =>
  state.phase === "turning" || state.phase === "pinching" || state.phase === "spent";

type PointerResult = { state: PointerState; events: readonly GestureEvent[] };

const NO_EVENTS: readonly GestureEvent[] = [];
const quiet = (state: PointerState): PointerResult => ({ state, events: NO_EVENTS });

const track = ({ id, x, y }: PointerInput): Tracked => ({ id, x, y });

/** Drag left brings in the face from the right; drag up, the one from below. */
const lockDirection = (dx: number, dy: number): TurnDirection =>
  Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "right" : "left") : dy < 0 ? "down" : "up";

/** Signed distance of `p` from `origin` toward `direction`: positive pulls the target face in. */
const along = (direction: TurnDirection, origin: Point, p: Point): number => {
  switch (direction) {
    case "right":
      return origin.x - p.x;
    case "left":
      return p.x - origin.x;
    case "down":
      return origin.y - p.y;
    case "up":
      return p.y - origin.y;
  }
};

// Dragging back past the start holds a turn at 0; the samples keep the signed distance, so
// `velocity` still sees a fling back.
const turnProgress = (distance: number): GestureEvent => ({
  type: "turnProgress",
  distance: Math.max(0, distance),
});

const turnEnd = (
  cancelled: boolean,
  samples: readonly Sample[],
  distance: number,
): GestureEvent => ({
  type: "turnEnd",
  distance: Math.max(0, distance),
  velocity: velocity(samples),
  cancelled,
});

/** At least 1 px, so a pinch whose pointers touch never divides by zero. */
const span = (a: Point, b: Point): number => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));

/** Pinch progress toward the locked direction; back past the anchor holds at 0. */
const lockedProgress = (anchor: number, distance: number, lock: 1 | -1): number =>
  Math.max(0, pinchProgress(anchor, distance) * lock);

const recent = (samples: readonly Sample[], sample: Sample): Sample[] => {
  const kept = samples.filter((s) => sample.time - s.time <= VELOCITY_WINDOW);
  kept.push(sample);
  return kept;
};

const startPinch = (a: Tracked, b: Tracked, down: readonly number[]): PointerState => ({
  phase: "pinching",
  pointers: [a, b],
  anchor: span(a, b),
  lock: null,
  down,
});

const afterAll = (down: readonly number[]): PointerState =>
  down.length === 0 ? POINTER_IDLE : { phase: "spent", down };

// The phase handlers get an input for a pointer that `pointerGesture` already checked: a `down`
// is new, anything else is a pointer that is down. `down` is the list after the input.

const pending = (
  state: Extract<PointerState, { phase: "pending" }>,
  input: PointerInput,
  down: readonly number[],
): PointerResult => {
  const { origin, pointer } = state;
  if (input.kind === "down") return quiet(startPinch(pointer, track(input), down));
  if (input.kind !== "move") return quiet(POINTER_IDLE);

  const dx = input.x - origin.x;
  const dy = input.y - origin.y;
  if (Math.hypot(dx, dy) <= TURN_SLOP) return quiet({ ...state, pointer: track(input) });

  const direction = lockDirection(dx, dy);
  const distance = along(direction, origin, input);
  return {
    state: {
      phase: "turning",
      origin,
      direction,
      pointer: track(input),
      samples: [
        { time: state.time, value: 0 },
        { time: input.time, value: distance },
      ],
      down,
    },
    events: [{ type: "turnStart", direction }, turnProgress(distance)],
  };
};

const turning = (
  state: Extract<PointerState, { phase: "turning" }>,
  input: PointerInput,
  down: readonly number[],
): PointerResult => {
  const { pointer, origin, direction } = state;
  if (input.kind === "down" || input.kind === "cancel") {
    const last = turnEnd(true, state.samples, along(direction, origin, pointer));
    // A second pointer makes it a pinch for good: the turn settles back.
    const next = input.kind === "down" ? startPinch(pointer, track(input), down) : POINTER_IDLE;
    return { state: next, events: [last] };
  }

  const distance = along(direction, origin, input);
  const samples = recent(state.samples, { time: input.time, value: distance });
  if (input.kind === "up")
    return { state: POINTER_IDLE, events: [turnEnd(false, samples, distance)] };
  return {
    state: { ...state, pointer: track(input), samples },
    events: [turnProgress(distance)],
  };
};

const pinching = (
  state: Extract<PointerState, { phase: "pinching" }>,
  input: PointerInput,
  down: readonly number[],
): PointerResult => {
  const [a, b] = state.pointers;
  const which = input.id === a.id ? 0 : input.id === b.id ? 1 : -1;
  if (which === -1) return quiet(input.kind === "move" ? state : { ...state, down });

  const pointers = which === 0 ? ([track(input), b] as const) : ([a, track(input)] as const);

  if (input.kind !== "move") {
    // One of the two lifted: there is no distance left to track, so the zoom settles now. A lift
    // settles from where it was released; a cancel's position isn't trustworthy, so it keeps the
    // last move's. Progress is capped at 1, which commits.
    const { lock, anchor } = state;
    const [p, q] = input.kind === "up" ? pointers : state.pointers;
    const events: readonly GestureEvent[] =
      lock === null
        ? NO_EVENTS
        : [
            {
              type: "pinchEnd",
              progress: Math.min(1, lockedProgress(anchor, span(p, q), lock)),
              cancelled: input.kind === "cancel",
            },
          ];
    return { state: afterAll(down), events };
  }

  const distance = span(pointers[0], pointers[1]);
  const events: GestureEvent[] = [];

  let lock = state.lock;
  if (lock === null) {
    const p = pinchProgress(state.anchor, distance);
    if (Math.abs(p) <= PINCH_LOCK) return quiet({ ...state, pointers });
    lock = p > 0 ? 1 : -1;
    events.push({ type: "pinchStart", delta: lock });
  }

  const progress = lockedProgress(state.anchor, distance, lock);
  if (progress >= 1) {
    events.push({ type: "pinchLevel", delta: lock });
    return { state: { ...state, pointers, anchor: distance, lock: null }, events };
  }
  events.push({ type: "pinchProgress", progress });
  return { state: { ...state, pointers, lock }, events };
};

/**
 * Classifies pointer input on the grid region (spec §5.1, §5.4). One pointer past `TURN_SLOP`
 * locks a turn; a lift before that emits nothing, so it stays a click. A second pointer makes the
 * gesture a pinch for the rest of its life, cancelling a tracked turn; a third is ignored. The
 * pinch settles when either of its pointers lifts, and the gesture stays spent until all have.
 * Repeated downs, and moves or lifts of pointers that aren't down, are ignored.
 */
export const pointerGesture = (state: PointerState, input: PointerInput): PointerResult => {
  if (state.phase === "idle") {
    if (input.kind !== "down") return quiet(state);
    return quiet({
      phase: "pending",
      origin: { x: input.x, y: input.y },
      time: input.time,
      pointer: track(input),
      down: [input.id],
    });
  }

  const isDown = state.down.includes(input.id);
  if (isDown === (input.kind === "down")) return quiet(state);
  const down =
    input.kind === "down"
      ? [...state.down, input.id]
      : input.kind === "move"
        ? state.down
        : state.down.filter((id) => id !== input.id);

  switch (state.phase) {
    case "pending":
      return pending(state, input, down);
    case "turning":
      return turning(state, input, down);
    case "pinching":
      return pinching(state, input, down);
    case "spent":
      return quiet(input.kind === "move" ? state : afterAll(down));
  }
};

// ─── Wheel gestures (spec §5.2) ──────────────────────────────────────────────

/** `shift` is Shift or Ctrl held: browsers report a trackpad pinch as Ctrl + wheel. */
export type WheelInput = { dx: number; dy: number; shift: boolean; time: number };

export type WheelState = {
  /** Time of the last wheel event. */
  last: number;
  /** The gesture zooms (its first event had `shift`); otherwise it turns. */
  zoom: boolean;
  dx: number;
  dy: number;
  /** The gesture already acted; the rest of it, inertia included, is ignored. */
  fired: boolean;
};

export const WHEEL_IDLE: WheelState = {
  last: Number.NEGATIVE_INFINITY,
  zoom: false,
  dx: 0,
  dy: 0,
  fired: false,
};

type WheelAction = Extract<PickerAction, { type: "turn" | "zoom" }>;

/**
 * Groups wheel events into gestures that act at most once (spec §5.2). A gesture ends after
 * `WHEEL_GAP` ms without events; within one, deltas add up until an axis passes
 * `WHEEL_THRESHOLD`. A zoom gesture uses `dy || dx` (macOS turns Shift + wheel into `dx`); up or
 * left zooms in. A turn maps like a swipe: positive `dx` is `"right"`, positive `dy` `"down"`.
 */
export const wheelGesture = (
  state: WheelState,
  input: WheelInput,
): { state: WheelState; action: WheelAction | null } => {
  const base: WheelState =
    input.time - state.last > WHEEL_GAP
      ? { last: input.time, zoom: input.shift, dx: 0, dy: 0, fired: false }
      : { ...state, last: input.time };
  if (base.fired) return { state: base, action: null };

  if (base.zoom) {
    const dy = base.dy + (input.dy || input.dx);
    if (Math.abs(dy) <= WHEEL_THRESHOLD) return { state: { ...base, dy }, action: null };
    return {
      state: { ...base, dy, fired: true },
      action: { type: "zoom", delta: dy < 0 ? 1 : -1 },
    };
  }

  const dx = base.dx + input.dx;
  const dy = base.dy + input.dy;
  if (Math.max(Math.abs(dx), Math.abs(dy)) <= WHEEL_THRESHOLD) {
    return { state: { ...base, dx, dy }, action: null };
  }
  // A wheel scrolls the content, so it turns like a drag the other way.
  const direction = lockDirection(-dx, -dy);
  return { state: { ...base, dx, dy, fired: true }, action: { type: "turn", direction } };
};
