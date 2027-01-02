import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Hsl } from "../color/hsl";
import { patchColor } from "../hsl/face";
import {
  BASE_DURATION,
  dropFrame,
  MIN_DURATION,
  PLAY_EASING,
  RUBBER_BAND_MAX,
  type Size,
  turnFrame,
} from "../hsl/motion";
import {
  initialPickerState,
  layoutOf,
  type PickerAction,
  pickerReducer,
  type PickerState,
  syncLattice,
} from "../hsl/state";
import { fakeAnimate, stubReducedMotion } from "./fakeAnimate";
import { createTransitions, type PartName } from "./transition";

const TURN = { type: "turn", direction: "right" } as const;
const ZOOM_IN = { type: "zoom", delta: 1 } as const;
const ZOOM_OUT = { type: "zoom", delta: -1 } as const;
const OPEN = { type: "setExpanded", open: true } as const;
const CLOSE = { type: "setExpanded", open: false } as const;
const PICK: PickerAction = { type: "pick", color: { h: 210, s: 32, l: 56 } };

let fake: ReturnType<typeof fakeAnimate>;
let dispose: (() => void) | undefined;
/** Tracked frames are written once per animation frame; this is that frame. */
const frame = () => vi.advanceTimersToNextFrame();

beforeEach(() => {
  vi.useFakeTimers();
  fake = fakeAnimate();
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
  fake.restore();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// jsdom has no layout, so the measured parts are given a size.
const SIZES: Partial<Record<PartName, Size>> = {
  face: { width: 400, height: 520 },
  ceiling: { width: 300, height: 48 },
  panel: { width: 376, height: 420 },
};
const sized = ({ width, height }: Size = { width: 0, height: 0 }) => {
  const el = document.createElement("div");
  Object.defineProperties(el, { offsetWidth: { value: width }, offsetHeight: { value: height } });
  return el;
};

/** The controller on the real reducer, with a plain element for every part. */
const setup = (initial: PickerState = initialPickerState()) =>
  createRoot((d) => {
    dispose = d;
    const [view, setView] = createSignal(initial);
    const apply = vi.fn((action: PickerAction) => setView((s) => pickerReducer(s, action)));
    const els: Partial<Record<PartName, HTMLElement>> = {};
    const part = (name: PartName) => (els[name] ??= sized(SIZES[name]));
    return { view, apply, part, ...createTransitions({ view, apply, part }) };
  });

const styled = (el: HTMLElement) => el.getAttribute("style") || null;

describe("a triggered transition", () => {
  it.each([
    ["turn", TURN, BASE_DURATION.turn, 2],
    ["zoom", ZOOM_IN, BASE_DURATION.zoom, 2],
    ["panel drop", OPEN, BASE_DURATION.drop, 4],
  ] as const)("%s: changes the state when it ends, not before", (_, action, duration, count) => {
    const t = setup();
    const before = t.view();
    t.dispatch(action);
    expect(t.view()).toBe(before);
    expect(t.active()).toEqual({ type: "swap", action, limited: false });
    expect(fake.running).toHaveLength(count);
    for (const { timing } of fake.running)
      expect(timing).toEqual({ duration, easing: PLAY_EASING });

    fake.end();
    expect(t.view()).toEqual(pickerReducer(before, action));
    expect(t.active()).toBeNull();
  });

  it("keeps a pick made while it plays", () => {
    const t = setup();
    t.dispatch(TURN);
    t.dispatch(PICK);
    expect(t.view().selection.s).toBe(32);
    expect(fake.running).toHaveLength(2); // not interrupted
    fake.end();
    expect(t.view().selection.s).toBe(32);
    expect(t.view().face.depth).toBe("h");
  });

  it("clears every style it wrote when it ends", () => {
    const t = setup();
    t.dispatch(TURN);
    expect(styled(t.part("face"))).not.toBeNull();
    fake.end();
    expect(styled(t.part("face"))).toBeNull();
    expect(styled(t.part("facePreview"))).toBeNull();
  });

  it("commits at once when another one starts, which then plays", () => {
    const t = setup();
    t.dispatch(ZOOM_IN);
    t.dispatch(ZOOM_IN);
    expect(t.view().zoom).toBe(1);
    expect(fake.running).toHaveLength(2); // only the second's
    fake.end();
    expect(t.view().zoom).toBe(2);
  });

  it("isn't cut short by a zoom past the level it is heading for", () => {
    const t = setup(initialPickerState(undefined, undefined, 3));
    t.dispatch(ZOOM_IN); // to 4, the last level
    const playing = [...fake.running];
    t.dispatch(ZOOM_IN);
    expect(fake.running).toEqual(playing);
    expect(t.view().zoom).toBe(3);
  });

  it.each([
    ["open", OPEN, false],
    ["close", CLOSE, true],
  ] as const)("isn't cut short by asking to %s again", (_, action, expanded) => {
    const t = setup({ ...initialPickerState(), expanded });
    t.dispatch(action);
    const playing = [...fake.running];
    t.dispatch(action);
    t.begin(action);
    expect(fake.running).toEqual(playing);
    expect(t.view().expanded).toBe(expanded);
  });

  it("plays frames made from the measured sizes", () => {
    const t = setup();
    t.dispatch(TURN);
    expect(fake.running[0].keyframes[0].transform).toBe(
      turnFrame("right", SIZES.face!, 0).current.transform,
    );
    t.dispatch(OPEN);
    const size = { ceiling: SIZES.ceiling!, panel: SIZES.panel! };
    const panel = fake.running.find(({ el }) => el === t.part("panel"))!;
    expect(panel.keyframes[0].transform).toBe(dropFrame(size, 0).panel.transform);
  });

  it("does nothing at the zoom limit", () => {
    const t = setup();
    t.dispatch(ZOOM_OUT);
    expect(t.active()).toBeNull();
    expect(fake.animate).not.toHaveBeenCalled();
  });

  it("closes the panel by playing the drop backward", () => {
    const t = setup({ ...initialPickerState(), expanded: true });
    t.dispatch(CLOSE);
    const content = fake.running.find(({ el }) => el === t.part("panelContent"))!;
    expect(content.keyframes.map((k) => [k.offset, k.opacity])).toEqual([
      [0, 1],
      [0.5, 0],
      [1, 0],
    ]);
    fake.end();
    expect(t.view().expanded).toBe(false);
  });

  it("is instant under reduced motion", () => {
    stubReducedMotion();
    const t = setup();
    t.dispatch(TURN);
    expect(t.view().face.depth).toBe("h");
    expect(t.active()).toBeNull();
    expect(fake.animate).not.toHaveBeenCalled();
  });

  it("is instant without element.animate", () => {
    fake.restore();
    const t = setup();
    t.dispatch(TURN);
    expect(t.view().face.depth).toBe("h");
  });

  it("stops with its component, changing nothing", () => {
    const t = setup();
    t.dispatch(TURN);
    dispose?.();
    expect(fake.running).toHaveLength(0);
    expect(t.apply).not.toHaveBeenCalled();
  });
});

describe("a tracked transition", () => {
  it("writes the newest progress once per animation frame", () => {
    const t = setup();
    t.begin(TURN);
    t.progress(0.2);
    t.progress(0.5);
    expect(vi.getTimerCount()).toBe(1);
    expect(t.part("facePreview").style.opacity).toBe("0.2"); // progress 0, turned away
    frame();
    expect(t.part("facePreview").style.opacity).toBe("0.6");
    expect(fake.animate).not.toHaveBeenCalled();
  });

  it("commits past half way, over the distance left", () => {
    const t = setup();
    t.begin(TURN);
    t.progress(0.6);
    t.end();
    expect(t.view().face.depth).toBe("l");
    expect(fake.running[0].timing.duration).toBeCloseTo(0.4 * BASE_DURATION.turn);
    fake.end();
    expect(t.view().face.depth).toBe("h");
  });

  it("cancels short of half way, leaving the state alone", () => {
    const t = setup();
    const before = t.view();
    t.begin(TURN);
    t.progress(0.4);
    t.end();
    fake.end();
    expect(t.view()).toBe(before);
    expect(t.active()).toBeNull();
    expect(styled(t.part("face"))).toBeNull();
  });

  it("follows a fling, whichever side of half way it is on", () => {
    const t = setup();
    t.begin(TURN);
    t.progress(0.1);
    t.end(0.8, 400);
    fake.end();
    expect(t.view().face.depth).toBe("h");

    t.begin(ZOOM_IN);
    t.progress(0.9);
    t.end(-0.8, 400);
    fake.end();
    expect(t.view().zoom).toBe(0);
  });

  it("settles with a spring that carries the finger's speed over the face's size", () => {
    vi.stubGlobal("CSS", { supports: () => true });
    const easing = (velocity: number, extent: number) => {
      const t = setup();
      t.begin(TURN);
      t.progress(0.6);
      t.end(velocity, extent);
      const [{ timing }] = fake.running;
      dispose?.();
      return timing.easing!;
    };
    const rest = easing(0, 400);
    expect(rest).toMatch(/^linear\(0, /);
    expect(easing(1, 400)).not.toBe(rest);
    expect(easing(1, 400)).toBe(easing(2, 800));
  });

  it("settles with the triggered curve where linear() isn't supported", () => {
    vi.stubGlobal("CSS", { supports: () => false });
    const t = setup();
    t.begin(TURN);
    t.progress(0.6);
    t.end();
    expect(fake.running[0].timing.easing).toBe(PLAY_EASING);
  });

  it("commits at once when released at the end", () => {
    const t = setup();
    t.begin(ZOOM_IN);
    t.progress(1.2);
    t.end();
    expect(t.view().zoom).toBe(1);
    expect(fake.animate).not.toHaveBeenCalled();
  });

  it("plays back when the gesture is taken away, however far it got", () => {
    const t = setup();
    t.begin(TURN);
    t.progress(0.9);
    t.cancel();
    fake.end();
    expect(t.view().face.depth).toBe("l");
  });

  it("ignores triggered input, but not a pick", () => {
    const t = setup();
    t.begin(TURN);
    t.dispatch(ZOOM_IN);
    t.dispatch(OPEN);
    t.dispatch(PICK);
    expect(t.active()).toEqual({ type: "swap", action: TURN, limited: false });
    expect(t.view()).toMatchObject({ zoom: 0, expanded: false, selection: { s: 32 } });
  });

  it("ignores a second gesture", () => {
    const t = setup();
    expect(t.begin(TURN)).toBe(true);
    expect(t.begin(ZOOM_IN)).toBe(false);
    expect(t.active()).toEqual({ type: "swap", action: TURN, limited: false });
  });

  it("finishes one that is settling, by its own outcome", () => {
    const t = setup();
    t.begin(TURN);
    t.progress(0.3);
    t.end(); // cancels
    t.begin(ZOOM_IN);
    expect(t.view().face.depth).toBe("l");
    expect(fake.running).toHaveLength(0);
    expect(t.active()).toEqual({ type: "swap", action: ZOOM_IN, limited: false });
  });

  it("starts back from a limit while the zoom away from it plays", () => {
    const t = setup();
    t.dispatch(ZOOM_IN);
    t.begin(ZOOM_OUT);
    expect(t.view().zoom).toBe(1);
    expect(t.active()).toEqual({ type: "swap", action: ZOOM_OUT, limited: false });
  });

  it("gives a little at the zoom limit and always goes back", () => {
    const t = setup();
    const before = t.view();
    t.begin(ZOOM_OUT);
    expect(t.active()).toEqual({ type: "swap", action: ZOOM_OUT, limited: true });
    t.progress(1);
    frame();
    const scale = Number(/scale\((.+)\)/.exec(t.part("grid").style.transform)?.[1]);
    expect(scale).toBeLessThan(1);
    expect(scale).toBeGreaterThanOrEqual(1 - RUBBER_BAND_MAX);
    expect(t.part("grid").style.opacity).toBe("1");
    t.end(5, 100);
    expect(fake.running[0].timing.duration).toBe(MIN_DURATION);
    fake.end();
    expect(t.view()).toBe(before);
  });

  it("only fades under reduced motion, and settles at once", () => {
    stubReducedMotion();
    const t = setup();
    t.begin(TURN);
    t.progress(0.6);
    frame();
    expect(t.part("facePreview").style.opacity).toBe("0.6");
    expect(t.part("facePreview").style.transform).toBe("");
    expect(styled(t.part("face"))).toBeNull();
    t.end();
    expect(t.view().face.depth).toBe("h");
    expect(fake.animate).not.toHaveBeenCalled();
  });

  it("fades in the target grid of a zoom under reduced motion", () => {
    stubReducedMotion();
    const t = setup();
    t.begin(ZOOM_IN);
    t.progress(0.3);
    frame();
    expect(t.part("gridPreview").getAttribute("style")).toBe("opacity: 0.3;");
    expect(styled(t.part("grid"))).toBeNull();
  });

  it("fades the panel out when closing under reduced motion", () => {
    stubReducedMotion();
    const t = setup({ ...initialPickerState(), expanded: true });
    t.begin(CLOSE);
    t.progress(0.25);
    frame();
    expect(t.part("panel").getAttribute("style")).toBe("opacity: 0.75;");
  });

  it("doesn't start toward where the panel already is", () => {
    const t = setup();
    expect(t.begin(CLOSE)).toBe(false);
    expect(t.active()).toBeNull();
  });

  it("ignores progress and release when none runs", () => {
    const t = setup();
    t.progress(0.5);
    t.end();
    t.cancel();
    expect(vi.getTimerCount()).toBe(0);
    expect(t.apply).not.toHaveBeenCalled();
  });
});

describe("the edge rule's re-lay", () => {
  // S 46 lays 0 … 92 up the rows: the end 100 is just past the top row (spec §3.4).
  const START: Hsl = { h: 210, s: 46, l: 56 };
  const edgePick = (t: ReturnType<typeof setup>) => {
    const { params, mark } = layoutOf(t.view());
    return t.dispatch({ type: "pick", color: patchColor(params, mark.col, 0) });
  };

  it("applies its state at once and slides the old grid out", () => {
    const t = setup(initialPickerState(START));
    const after = edgePick(t);
    const old = layoutOf(t.view());
    t.dispatch({ type: "reachEnd", after });
    expect(t.view()).toEqual(pickerReducer(after, { type: "reachEnd", after }));
    expect(t.active()).toEqual({
      type: "relay",
      old,
      marks: { current: old.mark, target: layoutOf(t.view()).mark },
    });
    expect(fake.running.map(({ el }) => el)).toEqual([t.part("grid"), t.part("gridPreview")]);
    const relaid = t.view();
    fake.end();
    expect(t.view()).toBe(relaid);
    expect(t.active()).toBeNull();
  });

  it("slides from the patch an arrow key moved to", () => {
    const t = setup(initialPickerState(START));
    const { params, mark } = layoutOf(t.view());
    t.dispatch({ type: "pick", color: patchColor(params, mark.col, 1) });
    t.dispatch({ type: "move", dx: 0, dy: 1 });
    expect(t.view().selection.s).toBe(92);
    expect(t.active()).toMatchObject({
      type: "relay",
      marks: { current: { col: mark.col, row: 0 }, target: { col: mark.col, row: 1 } },
    });
  });

  it("waits for a tracked transition to settle back", () => {
    const t = setup(initialPickerState(START));
    const after = edgePick(t);
    t.begin(TURN);
    t.dispatch({ type: "reachEnd", after });
    expect(t.view()).toBe(after);
    expect(t.active()).toEqual({ type: "swap", action: TURN, limited: false });
    t.progress(0.3);
    t.cancel();
    fake.end();
    expect(t.view()).toEqual(pickerReducer(after, { type: "reachEnd", after }));
    expect(t.active()).toMatchObject({ type: "relay" });
    fake.end();
    expect(t.active()).toBeNull();
  });

  it("runs at once when the tracked transition it waited for ends where it is", () => {
    const t = setup(initialPickerState(START));
    const after = edgePick(t);
    t.begin(TURN);
    t.dispatch({ type: "reachEnd", after });
    t.cancel();
    expect(t.view()).toEqual(pickerReducer(after, { type: "reachEnd", after }));
  });

  it("is dropped when the tracked transition it waited for replaces the grid", () => {
    const t = setup(initialPickerState(START));
    const after = edgePick(t);
    t.begin(TURN);
    t.dispatch({ type: "reachEnd", after });
    t.progress(0.8);
    t.end();
    fake.end();
    expect(t.view()).toEqual(pickerReducer(after, TURN));
    expect(t.active()).toBeNull();
  });

  it("keeps the old grid's mark when the move lands past its edge", () => {
    // At S 92 without the re-lay: the next arrow re-lays on 100 and moves there in one step.
    const t = setup(initialPickerState(START));
    const after = edgePick(t);
    const { mark } = layoutOf(after);
    t.dispatch({ type: "move", dx: 0, dy: 1 });
    expect(t.view().selection.s).toBe(100);
    expect(t.active()).toMatchObject({
      type: "relay",
      old: { mark },
      marks: { current: { col: mark.col, row: -1 } },
    });
  });

  it("doesn't slide when a controlled parent refuses the move", () => {
    createRoot((d) => {
      dispose = d;
      const start = initialPickerState(START);
      const { params, mark } = layoutOf(start);
      const [state, setState] = createSignal(
        pickerReducer(start, { type: "pick", color: patchColor(params, mark.col, 0) }),
      );
      const { selection } = state();
      // As HslPicker shows it: the parent's selection, on a lattice that holds it.
      const view = () => syncLattice({ ...state(), selection });
      const t = createTransitions({
        view,
        apply: (action) => setState(pickerReducer(view(), action)),
        part: () => document.createElement("div"),
      });
      t.dispatch({ type: "move", dx: 0, dy: 1 });
      expect(t.active()).toBeNull();
      expect(fake.animate).not.toHaveBeenCalled();
    });
  });

  it("doesn't play for a move that lays nothing anew", () => {
    const t = setup(initialPickerState(START));
    t.dispatch({ type: "move", dx: 1, dy: 0 });
    expect(t.apply).toHaveBeenCalledOnce();
    expect(t.active()).toBeNull();
  });

  it("leaves a zoom that will replace the grid to play on", () => {
    const t = setup(initialPickerState(START));
    const after = edgePick(t);
    t.dispatch(ZOOM_IN);
    const playing = [...fake.running];
    t.dispatch({ type: "reachEnd", after });
    expect(fake.running).toEqual(playing);
    expect(t.view()).toBe(after);
  });

  it("is instant under reduced motion", () => {
    stubReducedMotion();
    const t = setup(initialPickerState(START));
    const after = edgePick(t);
    t.dispatch({ type: "reachEnd", after });
    expect(t.view()).not.toBe(after);
    expect(t.active()).toBeNull();
  });
});
