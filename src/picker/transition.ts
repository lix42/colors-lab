import { type Accessor, batch, createSignal, onCleanup } from "solid-js";
import { sameHsl } from "../color/hsl";
import { GRID_COLUMNS, GRID_ROWS, type GridLayout, type SelectionMark } from "../hsl/face";
import {
  BASE_DURATION,
  clamp01,
  dropFrame,
  type ElementFrame,
  fadeFrame,
  type Outcome,
  PLAY_EASING,
  playDuration,
  progressStops,
  relayFrame,
  rubberBand,
  settle,
  settleTiming,
  type Size,
  type SwapMarks,
  type Timing,
  turnFrame,
  zoomFrame,
} from "../hsl/motion";
import {
  layoutOf,
  type PickerAction,
  pickerReducer,
  type PickerState,
  sameLattices,
} from "../hsl/state";

// The transition controller (spec §6.1): one transition at a time, triggered or tracked. It decides
// when the state changes and moves the elements; HslPicker renders the previews it asks for.

/** The elements a transition moves. A preview exists only while its transition runs. */
export type PartName =
  | "face"
  | "facePreview"
  | "grid"
  | "gridPreview"
  | "ceiling"
  | "panel"
  | "panelGradient"
  | "panelContent";
/** How a component hands over the element of a part it renders. */
export type PartRef = (name: PartName, el: HTMLElement) => void;

/** The actions whose state waits for the transition to commit. */
export type SwapAction = Extract<PickerAction, { type: "turn" | "zoom" | "setExpanded" }>;

export type Transition =
  /** `limited`: a zoom with no further level, which has no target and always cancels. */
  | { type: "swap"; action: SwapAction; limited: boolean }
  /** The edge rule's slide. Its state is already applied; `old` is the grid that slides out. */
  | { type: "relay"; old: GridLayout; marks: SwapMarks };

type Frames = (progress: number) => Partial<Record<PartName, ElementFrame>>;

type Run = {
  transition: Transition;
  frames: Frames;
  parts: [PartName, HTMLElement][];
  progress: number;
  /** Null while a finger tracks it; otherwise where it is playing to. */
  outcome: Outcome | null;
  reduced: boolean;
  playing: Animation[];
  /** The pending animation frame that will write a tracked progress. */
  write: number | undefined;
};

export type TransitionHost = {
  /** The state as displayed. */
  view: Accessor<PickerState>;
  /** Runs an action on `view()` and stores the result, which it returns. */
  apply: (action: PickerAction) => PickerState;
  /** A part's element; called once the transition's previews have rendered. */
  part: (name: PartName) => HTMLElement | undefined;
};

export type Transitions = {
  /** The running transition, for rendering its previews. */
  active: Accessor<Transition | null>;
  /** Runs any action, animated if it is a transition; returns the state it left. */
  dispatch: (action: PickerAction) => PickerState;
  /**
   * Starts a tracked transition at progress 0. Then `progress`, and one of `end` and `cancel`: but
   * only if it returns true. It refuses while another gesture tracks one, which those would drive,
   * and when the panel is already as asked, or on its way there.
   */
  begin: (action: SwapAction) => boolean;
  progress: (progress: number) => void;
  /**
   * The finger lifted: commits or cancels. `velocity` is px/ms toward the target and `extent` the
   * px that make up progress 1; a pinch passes neither, and settles by its progress alone.
   */
  end: (velocity?: number, extent?: number) => void;
  /** The gesture was taken away: plays back to the current state. */
  cancel: () => void;
};

const prefersReducedMotion = (): boolean =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

const canAnimate = (): boolean => typeof Element.prototype.animate === "function";

const supportsLinear = (): boolean =>
  typeof CSS !== "undefined" && CSS.supports("transition-timing-function", "linear(0, 1)");

/** An element's layout size, which its transforms don't change. */
export const sizeOf = (el: HTMLElement): Size => ({
  width: el.offsetWidth,
  height: el.offsetHeight,
});

const inGrid = ({ col, row }: SelectionMark): boolean =>
  col >= 0 && col < GRID_COLUMNS && row >= 0 && row < GRID_ROWS;

/** The slide between the grids of `before` and `after`, which `action` re-laid. */
const relayOf = (
  before: PickerState,
  after: PickerState,
  action: Extract<PickerAction, { type: "move" | "reachEnd" }>,
): Transition => {
  const { params, mark } = layoutOf(before);
  // Where the new selection sits on the old grid: possibly one patch past its edge.
  const moved =
    action.type === "move" ? { col: mark.col + action.dx, row: mark.row - action.dy } : mark;
  return {
    type: "relay",
    old: { params, mark: inGrid(moved) ? moved : mark },
    marks: { current: moved, target: layoutOf(after).mark },
  };
};

const swapFrames = (
  { action, limited }: Extract<Transition, { type: "swap" }>,
  state: PickerState,
  part: (name: PartName) => HTMLElement,
  reduced: boolean,
): Frames => {
  switch (action.type) {
    case "turn": {
      if (reduced) return (p) => ({ facePreview: fadeFrame(p) });
      const size = sizeOf(part("face"));
      return (p) => {
        const { current, target } = turnFrame(action.direction, size, p);
        return { face: current, facePreview: target };
      };
    }
    case "zoom": {
      const current = layoutOf(state).mark;
      if (limited) {
        const marks = { current, target: current };
        return (p) =>
          reduced ? {} : { grid: { ...zoomFrame(action.delta, marks, p).current, opacity: 1 } };
      }
      if (reduced) return (p) => ({ gridPreview: fadeFrame(p) });
      const marks = { current, target: layoutOf(pickerReducer(state, action)).mark };
      return (p) => {
        const frame = zoomFrame(action.delta, marks, p);
        return { grid: frame.current, gridPreview: frame.target };
      };
    }
    case "setExpanded": {
      const open = (p: number) => (action.open ? p : 1 - p);
      if (reduced) return (p) => ({ panel: fadeFrame(open(p)) });
      const size = { ceiling: sizeOf(part("ceiling")), panel: sizeOf(part("panel")) };
      return (p) => {
        const { panel, gradient, content } = dropFrame(size, open(p));
        // The panel starts as the ceiling, so the real one hides.
        return { ceiling: { opacity: 0 }, panel, panelGradient: gradient, panelContent: content };
      };
    }
  }
};

const relayFrames =
  (marks: SwapMarks): Frames =>
  (p) => {
    const { current, target } = relayFrame(marks, p);
    return { grid: target, gridPreview: current };
  };

const baseDuration = (transition: Transition): number => {
  if (transition.type === "relay") return BASE_DURATION.relay;
  const { type } = transition.action;
  return BASE_DURATION[type === "setExpanded" ? "drop" : type];
};

/** Creates the controller, owned by the calling component. */
export const createTransitions = (host: TransitionHost): Transitions => {
  const [active, setActive] = createSignal<Transition | null>(null);
  let run: Run | undefined;
  /** An edge re-lay that came due while a finger tracked a transition. */
  let overdue: Extract<PickerAction, { type: "reachEnd" }> | undefined;

  const part = (name: PartName): HTMLElement => {
    const el = host.part(name);
    if (!el) throw new Error(`No element for the transition part "${name}"`);
    return el;
  };

  /** The state once the running transition ends; `view()` when none runs. */
  const landing = (): PickerState => {
    const view = host.view();
    return run?.outcome === "commit" && run.transition.type === "swap"
      ? pickerReducer(view, run.transition.action)
      : view;
  };

  const write = ({ frames, parts }: Run, progress: number) => {
    const frame = frames(progress);
    for (const [name, el] of parts) Object.assign(el.style, frame[name]);
  };

  /** Stops what moves the elements, leaving the styles last written. */
  const halt = (stopped: Run) => {
    if (stopped.write !== undefined) cancelAnimationFrame(stopped.write);
    for (const animation of stopped.playing) {
      animation.onfinish = null;
      animation.cancel();
    }
  };

  /** Ends the running transition at once, applying its outcome. */
  const finish = () => {
    if (!run) return;
    const { transition, outcome, frames, parts } = run;
    halt(run);
    run = undefined;
    // One update, so the state arrives as its preview leaves.
    batch(() => {
      if (outcome === "commit" && transition.type === "swap") host.apply(transition.action);
      setActive(null);
    });
    const frame = frames(0);
    for (const [name, el] of parts) {
      for (const key of Object.keys(frame[name] ?? {}) as (keyof ElementFrame)[]) {
        el.style[key] = "";
      }
    }
  };
  onCleanup(() => run && halt(run));

  /** Ends a transition that played out, then runs the re-lay that came due under a finger. */
  const complete = () => {
    finish();
    const due = overdue;
    overdue = undefined;
    // The reducer drops it if the grid has changed since.
    if (due) step(due);
  };

  /** Renders the transition's previews and puts it at progress 0, tracked. */
  const start = (transition: Transition): Run => {
    const reduced = prefersReducedMotion();
    setActive(transition);
    const frames =
      transition.type === "relay"
        ? relayFrames(transition.marks)
        : swapFrames(transition, host.view(), part, reduced);
    const names = Object.keys(frames(0)) as PartName[];
    run = {
      transition,
      frames,
      parts: names.map((name) => [name, part(name)]),
      progress: 0,
      outcome: null,
      reduced,
      playing: [],
      write: undefined,
    };
    write(run, 0);
    return run;
  };

  const play = (played: Run, outcome: Outcome, timing: Timing) => {
    const to = outcome === "commit" ? 1 : 0;
    played.outcome = outcome;
    halt(played);
    if (played.reduced || !canAnimate() || played.progress === to) {
      complete();
      return;
    }
    const stops = progressStops(played.progress, to).map(({ progress, offset }) => ({
      frame: played.frames(progress),
      offset,
    }));
    // The end pose lies underneath, for the moment between the animation's end and `finish`.
    write(played, to);
    played.playing = played.parts.map(([name, el]) =>
      el.animate(
        stops.map(({ frame, offset }) => ({ ...frame[name], offset })),
        timing,
      ),
    );
    // They share one timing, so any one's end is everyone's.
    played.playing[0].onfinish = complete;
  };

  const playThrough = (transition: Transition) =>
    play(start(transition), "commit", {
      duration: playDuration(baseDuration(transition), 0, 1),
      easing: PLAY_EASING,
    });

  /** `velocity` is in progress per ms. */
  const settleTo = (settling: Run, outcome: Outcome, velocity = 0) => {
    const { duration, easing } = settleTiming(
      baseDuration(settling.transition),
      settling.progress,
      outcome === "commit" ? 1 : 0,
      velocity,
    );
    play(settling, outcome, { duration, easing: supportsLinear() ? easing : PLAY_EASING });
  };

  const isLimited = ({ transition }: Run) => transition.type === "swap" && transition.limited;

  const instant = () => prefersReducedMotion() || !canAnimate();
  /** The running transition, if a finger tracks it. */
  const tracked = (): Run | undefined => (run?.outcome === null ? run : undefined);

  const swap = (action: SwapAction) => {
    // A no-op (a zoom at its limit, a second Escape) neither starts nor interrupts anything.
    const from = landing();
    if (tracked() || pickerReducer(from, action) === from) return;
    finish();
    if (instant()) host.apply(action);
    else playThrough({ type: "swap", action, limited: false });
  };

  /** A move or an edge re-lay, which is a transition only when it lays the grid anew. */
  const step = (action: Extract<PickerAction, { type: "move" | "reachEnd" }>): PickerState => {
    const view = host.view();
    const plain = sameLattices(view.lattice, pickerReducer(view, action).lattice);
    if (plain) return host.apply(action);
    // A re-lay of a grid that is on its way out does nothing, so it doesn't cut that short.
    const from = landing();
    if (pickerReducer(from, action) === from) return host.view();
    if (tracked()) {
      // Its timer fires once, so it waits for the finger; an arrow key is just ignored.
      if (action.type === "reachEnd") overdue = action;
      return host.view();
    }
    finish();
    const before = host.view();
    const next = host.apply(action);
    const after = host.view();
    // A controlled parent may not have taken the move: then there is nothing to slide to.
    const slides =
      !sameLattices(before.lattice, after.lattice) && sameHsl(after.selection, next.selection);
    if (slides && !instant()) {
      playThrough(relayOf(before, after, action));
    }
    return next;
  };

  return {
    active,
    dispatch: (action) => {
      switch (action.type) {
        case "turn":
        case "zoom":
        case "setExpanded":
          swap(action);
          return host.view();
        case "move":
        case "reachEnd":
          return step(action);
        default:
          return host.apply(action);
      }
    },
    begin: (action) => {
      if (tracked()) return false;
      const from = landing();
      const limited = pickerReducer(from, action) === from;
      // Only a zoom has a limit to show; a panel already on its way there has nowhere to go.
      if (limited && action.type !== "zoom") return false;
      finish();
      start({ type: "swap", action, limited });
      return true;
    },
    progress: (progress) => {
      const current = tracked();
      if (!current) return;
      current.progress = isLimited(current) ? rubberBand(progress) : clamp01(progress);
      current.write ??= requestAnimationFrame(() => {
        current.write = undefined;
        write(current, current.progress);
      });
    },
    end: (velocity = 0, extent = 1) => {
      const current = tracked();
      if (!current) return;
      if (isLimited(current)) settleTo(current, "cancel");
      else settleTo(current, settle(current.progress, velocity), velocity / extent);
    },
    cancel: () => {
      const current = tracked();
      if (current) settleTo(current, "cancel");
    },
  };
};
