import { describe, expect, it } from "vite-plus/test";
import { type Hsl, roundHsl } from "../color/hsl";
import { layLattice, onLattice, windowCenter, type ZoomLevel } from "./axis";
import { type Face, START_FACE } from "./cube";
import { faceLayout, GRID_COLUMNS, GRID_ROWS, GRID_SIZE, layFaceLattice, patchColor } from "./face";
import {
  gridKeyAction,
  type GridKeyPress,
  initialPickerState,
  type PickerAction,
  pickerReducer,
  type PickerState,
  reachesEnd,
  syncLattice,
} from "./state";

const ZOOMS: ZoomLevel[] = [0, 1, 2, 3, 4];

/** The state a turn or zoom leaves behind: `face` at `zoom`, laid from and centered on `selection`. */
const laidOut = (selection: Hsl, face?: Face, zoom?: ZoomLevel): PickerState =>
  initialPickerState(selection, face, zoom);

/** S on x and L on y, so the S edge rule plays out on the 9 columns. */
const S_ON_X: Face = { depth: "h", x: "s", y: "l" };

/** START_FACE turned vertical: depth s, x h, y l — puts l on a grid axis. */
const L_ON_Y: Face = { depth: "s", x: "h", y: "l" };

/** The x values the grid shows, left to right. */
const columns = (state: PickerState): number[] => {
  const { params } = faceLayout(state.face, state.lattice, state.center, state.selection);
  return Array.from({ length: GRID_COLUMNS }, (_, col) => patchColor(params, col, 0)[state.face.x]);
};

const markOf = (state: PickerState) =>
  faceLayout(state.face, state.lattice, state.center, state.selection).mark;

/** The y values the grid shows, top to bottom. */
const rows = (state: PickerState): number[] => {
  const { params } = faceLayout(state.face, state.lattice, state.center, state.selection);
  return Array.from({ length: GRID_ROWS }, (_, row) => patchColor(params, 0, row)[state.face.y]);
};

/** Zoom 1, hue through 210 at 20° (window 130 … 290), then a host value of 350: on the lattice, off the window. */
const offWindow = (): PickerState => ({
  ...laidOut({ h: 210, s: 64, l: 56 }, START_FACE, 1),
  selection: { h: 350, s: 64, l: 56 },
});

describe("initialPickerState", () => {
  it("starts on START_FACE, zoom 0, collapsed, hsl(210 64% 56%), with the lattice laid", () => {
    // x: hue through 210 at 360 / 9 = 40°. y: S 64, nominal step 100 / 8 = 12.5; from 0 the step
    // is 64 / ⌈5.12⌉ = 10.67 and the window (10.7 … 96) misses 0; from 100 it is 36 / ⌈2.88⌉ = 12
    // and the window (4, 16, … 100) shows 100, so 100 wins
    expect(initialPickerState()).toEqual({
      face: START_FACE,
      selection: { h: 210, s: 64, l: 56 },
      lattice: { x: { origin: 210, step: 40 }, y: { origin: 100, step: 12 } },
      center: { h: 210, s: 64, l: 56 },
      zoom: 0,
      expanded: false,
    });
  });

  it("rounds the initial color and lays and centers the window on it", () => {
    const state = initialPickerState({ h: 359.96, s: 64.04, l: -3 });
    expect(state.selection).toEqual({ h: 0, s: 64, l: 0 });
    expect(state.center).toEqual(state.selection);
    expect(state.lattice).toEqual(layFaceLattice(START_FACE, state.selection, 0));
  });

  it("starts on another face and zoom when given, laid and centered the same way", () => {
    const state = initialPickerState({ h: 210, s: 64, l: 56 }, S_ON_X, 2);
    expect(state.face).toBe(S_ON_X);
    expect(state.zoom).toBe(2);
    expect(state.center).toEqual(state.selection);
    expect(state.lattice).toEqual(layFaceLattice(S_ON_X, state.selection, 2));
  });
});

describe("pick", () => {
  it("on a patch keeps the lattice and center, so the grid doesn't move", () => {
    const state = { ...initialPickerState(), zoom: 2 as ZoomLevel, expanded: true };
    const laid = { ...state, lattice: layFaceLattice(START_FACE, state.selection, 2) };
    // zoom 2: hue through 210 at 10° (170 … 250). S 64, nominal 3.125: from 0 64 / 21 = 3.048, from
    // 100 36 / 12 = 3; neither window shows its end, so the larger step, from 0 (51.8 … 76.2).
    // Two patches right and up: 230, and S index 23, 23 · 64 / 21 = 70.1
    const next = pickerReducer(laid, { type: "pick", color: { h: 230, s: 70.1, l: 56 } });
    expect(next.selection).toEqual({ h: 230, s: 70.1, l: 56 });
    expect(next.lattice).toBe(laid.lattice);
    expect(next.center).toBe(laid.center);
    expect(next.face).toBe(laid.face);
    expect(next.zoom).toBe(2);
    expect(next.expanded).toBe(true);
    expect(columns(next)).toEqual(columns(laid));
    expect(rows(next)).toEqual(rows(laid));
  });

  it("after a host value off the window, keeps the window that value shows", () => {
    const shown = syncLattice(offWindow());
    expect(columns(shown)).toEqual([270, 290, 310, 330, 350, 10, 30, 50, 70]);
    const next = pickerReducer(shown, { type: "pick", color: { h: 70, s: 64, l: 56 } });
    expect(columns(next)).toEqual([270, 290, 310, 330, 350, 10, 30, 50, 70]);
    expect(markOf(next).col).toBe(8);
  });

  it("stores roundHsl of the color, and re-lays an axis it isn't on", () => {
    // neither 5.6 nor 50 is on the default lattices (hue … 330, 10 …; S 4, 16, … 100), so both re-lay
    const next = pickerReducer(initialPickerState(), {
      type: "pick",
      color: { h: 725.55, s: 49.96, l: 33.33 },
    });
    expect(next.selection).toEqual({ h: 5.6, s: 50, l: 33.3 });
    expect(onLattice("h", next.lattice.x, 5.6)).toBe(true);
    expect(onLattice("s", next.lattice.y, 50)).toBe(true);
    expect(next.center).toEqual({ h: 5.6, s: 50, l: 56 });
  });
});

describe("syncLattice", () => {
  it("returns the same object when the selection is on both lattices", () => {
    const state = initialPickerState();
    expect(syncLattice(state)).toBe(state);
  });

  it("stores the selection as the center when it's on the lattice but off the window", () => {
    const state = offWindow();
    const next = syncLattice(state);
    expect(next.lattice).toBe(state.lattice);
    expect(next.center).toEqual({ h: 350, s: 64, l: 56 });
  });

  it("re-lays and re-centers only the axis a host value isn't on", () => {
    const state = initialPickerState();
    // 40 is on the S lattice (from 100 in steps of 12: 4, 16, … 100); 100° isn't on the hue
    // lattice through 210 at 40° (… 90, 130 …)
    const next = syncLattice({ ...state, selection: { h: 100, s: 40, l: 56 } });
    expect(next.lattice.x).toEqual(layLattice("h", GRID_COLUMNS, 0, 100));
    expect(next.lattice.y).toBe(state.lattice.y);
    expect(next.center).toEqual({ h: 100, s: 64, l: 56 });
    expect(
      patchColor(
        faceLayout(next.face, next.lattice, next.center, next.selection).params,
        markOf(next).col,
        markOf(next).row,
      ),
    ).toEqual(next.selection);
  });
});

describe("reachEnd", () => {
  it("lays the lattice on the end just past a picked edge patch", () => {
    // S 46 on x at 1× (S 64's window shows 100, and its 4 is too close to 0): from 0 the step is
    // 46 / ⌈3.68⌉ = 11.5, window 0 … 92 showing 0; from 100 it is 54 / ⌈4.32⌉ = 10.8, window
    // missing 100. 92 is the last value before 100, 8 away (over half of 12.5). Pick that top
    // patch, then the timer fires: from 100 in steps of 8 / ⌈0.64⌉ = 8, 36 … 100
    const picked = pickerReducer(laidOut({ h: 210, s: 46, l: 56 }, S_ON_X), {
      type: "pick",
      color: { h: 210, s: 92, l: 56 },
    });
    expect(columns(picked)).toEqual([0, 11.5, 23, 34.5, 46, 57.5, 69, 80.5, 92]);
    const next = pickerReducer(picked, { type: "reachEnd", after: picked });
    expect(next.lattice.x).toEqual({ origin: 100, step: 8 });
    expect(next.center.s).toBe(100);
    expect(columns(next)).toEqual([36, 44, 52, 60, 68, 76, 84, 92, 100]);
    expect(markOf(next).col).toBe(7);
  });

  it("returns the same object when the rule applies to neither axis", () => {
    const state = initialPickerState();
    expect(pickerReducer(state, { type: "reachEnd", after: state })).toBe(state);
  });

  it("does nothing once another action has changed the state", () => {
    // a turn puts L 92 on x at 1×, where the edge rule applies, but the timer belongs to the pick:
    // from 0 in steps of 92 / ⌈7.36⌉ = 11.5 (0 … 92) beats 8 from 100, both windows showing their
    // end; 92 is the right edge patch, 8 short of 100
    const picked = pickerReducer(initialPickerState(), {
      type: "pick",
      color: { h: 210, s: 64, l: 92 },
    });
    const turned = pickerReducer(picked, { type: "turn", direction: "left" });
    expect(turned.face.x).toBe("l");
    expect(pickerReducer(turned, { type: "reachEnd", after: turned })).not.toBe(turned);
    expect(pickerReducer(turned, { type: "reachEnd", after: picked })).toBe(turned);
  });

  it("fires on a copy of the picked state, as view() rebuilds it, and after a depth change", () => {
    // S 46 on x at 1× (0 … 92), the top patch picked, as above
    const picked = pickerReducer(laidOut({ h: 210, s: 46, l: 56 }, S_ON_X), {
      type: "pick",
      color: { h: 210, s: 92, l: 56 },
    });
    const view = { ...picked, selection: { ...picked.selection } };
    expect(columns(pickerReducer(view, { type: "reachEnd", after: picked }))).toEqual([
      36, 44, 52, 60, 68, 76, 84, 92, 100,
    ]);
    const deeper = pickerReducer(picked, { type: "setDepth", value: 300 });
    expect(pickerReducer(deeper, { type: "reachEnd", after: picked }).center.s).toBe(100);
  });

  it("does nothing after another pick, a move or a zoom", () => {
    // each would take the edge rule with a fresh after, so only the guard stops it
    // S 46 on x at 1× (0 … 92), the top patch picked, as above
    const start = laidOut({ h: 210, s: 46, l: 56 }, S_ON_X);
    const picked = pickerReducer(start, { type: "pick", color: { h: 210, s: 92, l: 56 } });
    const later = [
      pickerReducer(picked, { type: "pick", color: { h: 210, s: 92, l: 70 } }), // y value only
      pickerReducer(picked, { type: "move", dx: 0, dy: 1 }), // y only; x still on the edge patch
      { ...picked, zoom: 1 as ZoomLevel }, // the zoom alone (a real zoom also re-lays)
    ];
    for (const next of later) {
      expect(pickerReducer(next, { type: "reachEnd", after: next })).not.toBe(next);
      expect(pickerReducer(next, { type: "reachEnd", after: picked })).toBe(next);
    }
  });
});

describe("reachesEnd", () => {
  it("is true exactly when a reachEnd would re-lay the grid", () => {
    // S 46 on x at 1×: 0, 11.5, … 92, as above
    const start = laidOut({ h: 210, s: 46, l: 56 }, S_ON_X);
    const edge = pickerReducer(start, { type: "pick", color: { h: 210, s: 92, l: 56 } });
    const middle = pickerReducer(start, { type: "pick", color: { h: 210, s: 23, l: 56 } });
    const relaid = pickerReducer(edge, { type: "reachEnd", after: edge });
    expect(reachesEnd(edge)).toBe(true);
    expect(reachesEnd(middle)).toBe(false);
    // the end is a patch now, so its edge pick has nothing left to re-lay
    expect(
      reachesEnd(pickerReducer(relaid, { type: "pick", color: { h: 210, s: 100, l: 56 } })),
    ).toBe(false);
    // hue wraps: never on its edge patches (START_FACE's x is hue: 50, 90, … 330, 10 through 210
    // at 1×)
    const hueEdge = pickerReducer(initialPickerState(), {
      type: "pick",
      color: { h: 10, s: 64, l: 56 },
    });
    expect(markOf(hueEdge).col).toBe(GRID_COLUMNS - 1);
    expect(reachesEnd(hueEdge)).toBe(false);
  });
});

describe("gridKeyAction", () => {
  const press = (key: string, mods: Partial<GridKeyPress> = {}) =>
    gridKeyAction({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...mods });

  it.each([
    ["ArrowLeft", false, { type: "move", dx: -1, dy: 0 }],
    ["ArrowRight", false, { type: "move", dx: 1, dy: 0 }],
    ["ArrowUp", false, { type: "move", dx: 0, dy: 1 }], // up is toward the top row, the maximum
    ["ArrowDown", false, { type: "move", dx: 0, dy: -1 }],
    ["ArrowLeft", true, { type: "turn", direction: "left" }],
    ["ArrowRight", true, { type: "turn", direction: "right" }],
    ["ArrowUp", true, { type: "turn", direction: "up" }],
    ["ArrowDown", true, { type: "turn", direction: "down" }],
    ["+", false, { type: "zoom", delta: 1 }],
    ["=", false, { type: "zoom", delta: 1 }],
    ["+", true, { type: "zoom", delta: 1 }],
    ["-", false, { type: "zoom", delta: -1 }],
    ["_", true, { type: "zoom", delta: -1 }],
  ] as const)("%s (Shift %s) is %o", (key, shiftKey, action) => {
    expect(press(key, { shiftKey })).toEqual(action);
  });

  it("is null for any other key", () => {
    for (const key of ["a", "Enter", " ", "Home", "Tab", "Escape"]) {
      expect(press(key)).toBeNull();
      expect(press(key, { shiftKey: true })).toBeNull();
    }
  });

  it("is null with Ctrl, Meta or Alt held, leaving page zoom and history to the browser", () => {
    for (const mod of ["ctrlKey", "metaKey", "altKey"] as const) {
      for (const key of ["=", "-", "+", "ArrowLeft", "ArrowUp"]) {
        expect(press(key, { [mod]: true })).toBeNull();
        expect(press(key, { [mod]: true, shiftKey: true })).toBeNull();
      }
    }
  });
});

describe("setDepth", () => {
  it("changes only the depth channel, rounded", () => {
    const next = pickerReducer(initialPickerState(), { type: "setDepth", value: 56.44999 });
    expect(next.selection).toEqual({ h: 210, s: 64, l: 56.4 });
  });

  it("clamps an s/l depth and wraps a hue depth", () => {
    const onL = pickerReducer(initialPickerState(), { type: "setDepth", value: 120 });
    expect(onL.selection.l).toBe(100);
    const clamped = pickerReducer(laidOut({ h: 210, s: 64, l: 56 }, L_ON_Y), {
      type: "setDepth",
      value: -0.04,
    });
    expect(clamped.selection).toEqual({ h: 210, s: 0, l: 56 });
    const wrapped = pickerReducer(laidOut({ h: 210, s: 64, l: 56 }, S_ON_X), {
      type: "setDepth",
      value: 359.96,
    });
    expect(wrapped.selection.h).toBe(0);
  });

  it("leaves the lattice and center alone", () => {
    const state = { ...initialPickerState(), center: { h: 100, s: 50, l: 25 } };
    const next = pickerReducer(state, { type: "setDepth", value: 80 });
    expect(next.center).toBe(state.center);
    expect(next.lattice).toBe(state.lattice);
  });
});

describe("turn", () => {
  it("horizontal swaps depth with x, vertical swaps depth with y", () => {
    const start = initialPickerState();
    for (const direction of ["left", "right"] as const) {
      expect(pickerReducer(start, { type: "turn", direction }).face).toEqual({
        depth: "h",
        x: "l",
        y: "s",
      });
    }
    for (const direction of ["up", "down"] as const) {
      expect(pickerReducer(start, { type: "turn", direction }).face).toEqual(L_ON_Y);
    }
  });

  it("twice on the same axis is identity", () => {
    const start = initialPickerState();
    const once = pickerReducer(start, { type: "turn", direction: "left" });
    expect(pickerReducer(once, { type: "turn", direction: "right" }).face).toEqual(START_FACE);
  });

  it("lays the new face's lattice, resets center to the selection and collapses the panel", () => {
    const state = {
      ...laidOut({ h: 288, s: 64, l: 56 }, START_FACE, 3),
      center: { h: 10, s: 20, l: 30 },
      expanded: true,
    };
    const next = pickerReducer(state, { type: "turn", direction: "up" });
    expect(next.lattice).toEqual(layFaceLattice(L_ON_Y, state.selection, 3));
    expect(next.center).toBe(state.selection);
    expect(next.expanded).toBe(false);
    expect(next.selection).toBe(state.selection);
    expect(next.zoom).toBe(3);
  });
});

describe("zoom", () => {
  it("steps within 0…4, re-lays the lattice and resets center to the selection", () => {
    const state = {
      ...laidOut({ h: 210, s: 64, l: 56 }, START_FACE, 2),
      center: { h: 10, s: 20, l: 30 },
    };
    const in_ = pickerReducer(state, { type: "zoom", delta: 1 });
    expect(in_.zoom).toBe(3);
    expect(in_.lattice).toEqual(layFaceLattice(START_FACE, state.selection, 3));
    expect(in_.center).toBe(state.selection);
    const out = pickerReducer(in_, { type: "zoom", delta: -1 });
    expect(out.zoom).toBe(2);
    expect(out.lattice).toEqual(layFaceLattice(START_FACE, state.selection, 2));
  });

  it.each(ZOOMS)("reaches level %i from 0 by repeated zoom-in", (level) => {
    let state = initialPickerState();
    for (let i = 0; i < level; i++) state = pickerReducer(state, { type: "zoom", delta: 1 });
    expect(state.zoom).toBe(level);
  });

  it("clamped at 0 or 4 returns the identical state object", () => {
    const at0 = { ...initialPickerState(), center: { h: 10, s: 20, l: 30 } };
    expect(pickerReducer(at0, { type: "zoom", delta: -1 })).toBe(at0);
    const at4 = {
      ...laidOut({ h: 210, s: 64, l: 56 }, START_FACE, 4),
      center: { h: 10, s: 20, l: 30 },
    };
    expect(pickerReducer(at4, { type: "zoom", delta: 1 })).toBe(at4);
  });
});

describe("toggleExpanded", () => {
  it("flips the panel and leaves the rest alone", () => {
    const state = initialPickerState();
    const open = pickerReducer(state, { type: "toggleExpanded" });
    expect(open).toEqual({ ...state, expanded: true });
    expect(pickerReducer(open, { type: "toggleExpanded" })).toEqual(state);
  });
});

describe("move", () => {
  // zoom 0 from the default: x hue 50, 90, … 330, 10 (through 210 at 40°); y S 4, 16, … 100
  // (from 100 in steps of 12)
  it("steps one patch inside the window, keeping the lattice and center", () => {
    const state = initialPickerState();
    const next = pickerReducer(state, { type: "move", dx: 1, dy: 0 });
    expect(next.selection).toEqual({ h: 250, s: 64, l: 56 });
    expect(next.lattice).toBe(state.lattice);
    expect(next.center).toBe(state.center);
  });

  it("after a host value off the window, moves the mark instead of scrolling", () => {
    // the window centered on 350 at 20°: 270 … 70, the mark in the middle
    let state = syncLattice(offWindow());
    for (const [h, col] of [
      [10, 5],
      [30, 6],
      [50, 7],
      [70, 8],
    ] as const) {
      state = pickerReducer(state, { type: "move", dx: 1, dy: 0 });
      expect(state.selection.h).toBe(h);
      expect(markOf(state).col).toBe(col);
      expect(columns(state)).toEqual([270, 290, 310, 330, 350, 10, 30, 50, 70]);
    }
  });

  it("dy=+1 steps the y variable up one lattice step, and back", () => {
    const next = pickerReducer(initialPickerState(), { type: "move", dx: 0, dy: 1 });
    expect(next.selection.s).toBe(76);
    expect(pickerReducer(next, { type: "move", dx: 0, dy: -1 }).selection.s).toBe(64);
  });

  it("moves both axes on a diagonal", () => {
    const next = pickerReducer(initialPickerState(), { type: "move", dx: 1, dy: 1 });
    expect(next.selection).toEqual({ h: 250, s: 76, l: 56 });
  });

  it("scrolls the window one lattice step at the right edge, mark on the edge patch", () => {
    // zoom 1, hue through 210 at 20°: 130 … 290; four moves reach the right edge
    let state = laidOut({ h: 210, s: 64, l: 56 }, START_FACE, 1);
    for (let i = 0; i < 4; i++) state = pickerReducer(state, { type: "move", dx: 1, dy: 0 });
    expect(state.selection.h).toBe(290);
    expect(columns(state)).toEqual([130, 150, 170, 190, 210, 230, 250, 270, 290]);
    state = pickerReducer(state, { type: "move", dx: 1, dy: 0 });
    expect(state.selection.h).toBe(310);
    expect(columns(state)).toEqual([150, 170, 190, 210, 230, 250, 270, 290, 310]);
    expect(markOf(state).col).toBe(GRID_COLUMNS - 1);
  });

  it("wraps the hue across 0/360 scrolling right, and back", () => {
    // zoom 1, hue through 210 at 20°: four moves to the edge at 290, four scrolls to 370 → 10
    let state = laidOut({ h: 210, s: 64, l: 56 }, START_FACE, 1);
    for (let i = 0; i < 8; i++) state = pickerReducer(state, { type: "move", dx: 1, dy: 0 });
    expect(state.selection.h).toBe(10);
    expect(columns(state)).toEqual([210, 230, 250, 270, 290, 310, 330, 350, 10]);
    expect(markOf(state).col).toBe(GRID_COLUMNS - 1);
    expect(pickerReducer(state, { type: "move", dx: -1, dy: 0 }).selection.h).toBe(350);
  });

  it("scrolls left across hue 0", () => {
    // zoom 1, hue through 10 at 20°: 290, 310, 330, 350, 10, 30, 50, 70, 90
    let state = laidOut({ h: 10, s: 64, l: 56 }, START_FACE, 1);
    for (const expected of [350, 330, 310, 290]) {
      state = pickerReducer(state, { type: "move", dx: -1, dy: 0 });
      expect(state.selection.h).toBe(expected);
    }
    expect(markOf(state).col).toBe(0);
    state = pickerReducer(state, { type: "move", dx: -1, dy: 0 });
    expect(state.selection.h).toBe(270);
    expect(columns(state)).toEqual([270, 290, 310, 330, 350, 10, 30, 50, 70]);
    expect(markOf(state).col).toBe(0);
    expect(state.center.h).toBeGreaterThanOrEqual(0);
    expect(state.center.h).toBeLessThan(360);
  });

  it("scrolls down from a window pinned at S 100", () => {
    // zoom 1, S 100 on y: the lattice runs from 100 in steps of 100 / 16 = 6.25 (stored to 0.1,
    // half away from zero); the window is 50 … 100
    let state = laidOut({ h: 210, s: 100, l: 56 }, START_FACE, 1);
    for (const expected of [93.8, 87.5, 81.3, 75, 68.8, 62.5, 56.3, 50]) {
      state = pickerReducer(state, { type: "move", dx: 0, dy: -1 });
      expect(state.selection.s).toBe(expected);
    }
    expect(markOf(state).row).toBe(GRID_ROWS - 1);
    state = pickerReducer(state, { type: "move", dx: 0, dy: -1 });
    expect(state.selection.s).toBe(43.8);
    expect(markOf(state).row).toBe(GRID_ROWS - 1); // the window scrolled one step, not re-centered
  });

  it("scrolls up from a window pinned at S 0", () => {
    // zoom 1, S 0 on y: the lattice runs from 0 in steps of 100 / 16 = 6.25 (stored to 0.1, half
    // away from zero); the window is 0 … 50
    let state = laidOut({ h: 210, s: 0, l: 56 }, START_FACE, 1);
    for (const expected of [6.3, 12.5, 18.8, 25, 31.3, 37.5, 43.8, 50]) {
      state = pickerReducer(state, { type: "move", dx: 0, dy: 1 });
      expect(state.selection.s).toBe(expected);
    }
    expect(markOf(state).row).toBe(0);
    state = pickerReducer(state, { type: "move", dx: 0, dy: 1 });
    expect(state.selection.s).toBe(56.3);
    expect(markOf(state).row).toBe(0); // the window scrolled one step, not re-centered
  });

  it("reaches an end that isn't a patch from an edge patch the layout started on", () => {
    // S 90 on y at 1×: 0, 11.25, … 90 (90 / ⌈7.2⌉ beats 10 from 100), the selection on the top
    // patch and 100 not a patch
    const state = initialPickerState({ h: 210, s: 90, l: 56 });
    expect(rows(state)[0]).toBe(90);
    const next = pickerReducer(state, { type: "move", dx: 0, dy: 1 });
    expect(next.selection.s).toBe(100);
    expect(rows(next)[0]).toBe(100);
    expect(markOf(next).row).toBe(0);
  });

  it("reaches a 0 that isn't a patch from the bottom edge patch", () => {
    // S 10 on y at 1×: 10, 21.25, … 100 (90 / ⌈7.2⌉ from 100 beats 10 from 0), the selection on
    // the bottom patch and 0 not a patch
    const state = initialPickerState({ h: 210, s: 10, l: 56 });
    expect(rows(state)[GRID_ROWS - 1]).toBe(10);
    const next = pickerReducer(state, { type: "move", dx: 0, dy: -1 });
    expect(next.selection.s).toBe(0);
    expect(rows(next)[GRID_ROWS - 1]).toBe(0);
    expect(markOf(next).row).toBe(GRID_ROWS - 1);
  });

  it("stops s and l at 0 and 100, returning the same object when nothing can move", () => {
    const at100 = laidOut({ h: 210, s: 100, l: 56 });
    expect(pickerReducer(at100, { type: "move", dx: 0, dy: 1 })).toBe(at100);
    const at0 = laidOut({ h: 210, s: 0, l: 56 });
    expect(pickerReducer(at0, { type: "move", dx: 0, dy: -1 })).toBe(at0);
    const l100 = laidOut({ h: 210, s: 64, l: 100 }, L_ON_Y);
    expect(pickerReducer(l100, { type: "move", dx: 0, dy: 1 })).toBe(l100);
    const l0 = laidOut({ h: 210, s: 64, l: 0 }, L_ON_Y);
    expect(pickerReducer(l0, { type: "move", dx: 0, dy: -1 })).toBe(l0);
  });

  it("applies the edge rule at once when it lands on an edge patch near an end", () => {
    // S 46 on x at 1×: 0, 11.5, … 92 (as in reachEnd); three moves right are middle patches, the
    // fourth lands on 92, the last value before 100, and re-lays on 100 in steps of 8
    let next = laidOut({ h: 210, s: 46, l: 56 }, S_ON_X);
    for (const expected of [57.5, 69, 80.5]) {
      next = pickerReducer(next, { type: "move", dx: 1, dy: 0 });
      expect(next.selection.s).toBe(expected);
      expect(next.center.s).toBe(46);
    }
    next = pickerReducer(next, { type: "move", dx: 1, dy: 0 });
    expect(next.selection.s).toBe(92);
    expect(columns(next)).toEqual([36, 44, 52, 60, 68, 76, 84, 92, 100]);
    expect(pickerReducer(next, { type: "move", dx: 1, dy: 0 }).selection.s).toBe(100);
  });

  it("doesn't re-lay on an end closer than half a nominal step", () => {
    // S 84 on x at 1×: from 0 in steps of 84 / ⌈6.72⌉ = 12 (beats 8 from 100), 0, 12, … 96; 100
    // is 4 past the edge, under half of 12.5
    const next = pickerReducer(laidOut({ h: 210, s: 84, l: 56 }, S_ON_X), {
      type: "move",
      dx: 1,
      dy: 0,
    });
    expect(next.selection.s).toBe(96);
    expect(columns(next)).toEqual([0, 12, 24, 36, 48, 60, 72, 84, 96]);
    expect(pickerReducer(next, { type: "move", dx: 1, dy: 0 })).toBe(next);
  });

  it("leaves face, zoom and the panel unchanged", () => {
    const state = { ...laidOut({ h: 210, s: 64, l: 56 }, START_FACE, 1), expanded: true };
    const next = pickerReducer(state, { type: "move", dx: 1, dy: 1 });
    expect(next.face).toBe(state.face);
    expect(next.zoom).toBe(1);
    expect(next.expanded).toBe(true);
  });
});

describe("invariants", () => {
  // A small deterministic generator, so a failing sequence can be replayed.
  const random = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const actionFrom = (r: () => number, state: PickerState): PickerAction => {
    const pick = Math.floor(r() * 10);
    const d = (): -1 | 0 | 1 => ([-1, 0, 1] as const)[Math.floor(r() * 3)];
    switch (pick) {
      case 0: {
        // a patch, as FaceGrid picks it
        const { params } = faceLayout(state.face, state.lattice, state.center, state.selection);
        const col = Math.floor(r() * GRID_COLUMNS);
        const row = Math.floor(r() * GRID_ROWS);
        return { type: "pick", color: patchColor(params, col, row) };
      }
      case 1:
        // usually right after the pick, sometimes a timer that outlived other actions
        return { type: "reachEnd", after: r() < 0.8 ? state : initialPickerState() };
      case 8:
        // a color that isn't a patch
        return { type: "pick", color: { h: r() * 360, s: r() * 100, l: r() * 100 } };
      case 2:
        return { type: "setDepth", value: r() * (state.face.depth === "h" ? 360 : 100) };
      case 3:
        return {
          type: "turn",
          direction: (["left", "right", "up", "down"] as const)[Math.floor(r() * 4)],
        };
      case 4:
        return { type: "zoom", delta: r() < 0.5 ? 1 : -1 };
      default:
        return { type: "move", dx: d(), dy: d() };
    }
  };

  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    "seed %i: the selection is always a stored, marked patch",
    (seed) => {
      const r = random(seed);
      let state = initialPickerState({ h: r() * 360, s: r() * 100, l: r() * 100 });
      for (let i = 0; i < 400; i++) {
        // now and then a host value, as view() shows it
        state =
          r() < 0.05
            ? syncLattice({
                ...state,
                selection: roundHsl({ h: r() * 360, s: r() * 100, l: r() * 100 }),
              })
            : pickerReducer(state, actionFrom(r, state));
        const { face, lattice, selection } = state;
        expect(selection).toEqual(roundHsl(selection));
        expect(onLattice(face.x, lattice.x, selection[face.x])).toBe(true);
        expect(onLattice(face.y, lattice.y, selection[face.y])).toBe(true);
        const { params, mark } = faceLayout(face, lattice, state.center, selection);
        expect(patchColor(params, mark.col, mark.row)).toEqual(selection);
        // the stored center is the one the window uses, so a pick never moves the grid
        for (const axis of ["x", "y"] as const) {
          const v = face[axis];
          expect(
            windowCenter(v, GRID_SIZE[axis], lattice[axis], state.center[v], selection[v]),
          ).toBe(state.center[v]);
        }
      }
    },
  );
});
