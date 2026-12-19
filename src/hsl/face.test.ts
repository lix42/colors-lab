import { describe, expect, it } from "vite-plus/test";
import { type Hsl, roundHsl } from "../color/hsl";
import { axisOf, type Face, START_FACE, type Variable } from "./cube";
import {
  axisEnds,
  ceilingStops,
  faceColors,
  faceLayout,
  faceVars,
  GRID_COLUMNS,
  layFaceLattice,
  GRID_ROWS,
  patchBackground,
  patchColor,
  patchIndex,
  patchPosition,
  sameParams,
  PEEK_TURN,
} from "./face";
import { axisWindow, layLattice, type ZoomLevel } from "./axis";

const ALL_FACES: Face[] = [
  { depth: "l", x: "h", y: "s" },
  { depth: "l", x: "s", y: "h" },
  { depth: "s", x: "h", y: "l" },
  { depth: "s", x: "l", y: "h" },
  { depth: "h", x: "s", y: "l" },
  { depth: "h", x: "l", y: "s" },
];
const ZOOMS: ZoomLevel[] = [0, 1, 2, 3, 4];
const SELECTIONS: Hsl[] = [
  { h: 210, s: 64, l: 56 },
  { h: 212.1, s: 18.8, l: 56.3 },
  { h: 0, s: 0, l: 0 },
  { h: 359.9, s: 100, l: 100 },
  { h: 350, s: 0, l: 100 },
  { h: 5, s: 100, l: 0 },
  { h: 179.9, s: 50, l: 0.1 },
];

const withVar = (base: Hsl, v: Variable, value: number): Hsl => ({ ...base, [v]: value });

// Independent of faceLayout: each patch's color straight from the two axis windows.
const referenceGrid = (face: Face, center: Hsl, sel: Hsl, zoom: ZoomLevel): Hsl[][] => {
  const lx = layLattice(face.x, GRID_COLUMNS, zoom, sel[face.x]);
  const ly = layLattice(face.y, GRID_ROWS, zoom, sel[face.y]);
  const wx = axisWindow(face.x, GRID_COLUMNS, lx, center[face.x], sel[face.x]);
  const wy = axisWindow(face.y, GRID_ROWS, ly, center[face.y], sel[face.y]);
  return Array.from({ length: GRID_ROWS }, (_, row) =>
    Array.from({ length: GRID_COLUMNS }, (_, col) =>
      roundHsl(
        withVar(withVar(sel, face.x, wx.values[col]), face.y, wy.values[GRID_ROWS - 1 - row]),
      ),
    ),
  );
};

// The face as a turn or zoom lays it: the lattice from the selection, the window around `center`.
const layout = (face: Face, center: Hsl, sel: Hsl, zoom: ZoomLevel) =>
  faceLayout(face, layFaceLattice(face, sel, zoom), center, sel);

// Every case runs with the window centered on the selection and with a center a few patches
// away, so nothing may quietly assume the two are the same.
const CENTER_OFFSETS: (Hsl | null)[] = [null, { h: 40, s: -12, l: 18 }];
const centerFor = (sel: Hsl, offset: Hsl | null): Hsl =>
  offset === null
    ? sel
    : roundHsl({ h: sel.h + offset.h, s: sel.s + offset.s, l: sel.l + offset.l });

const cases = ALL_FACES.flatMap((face) =>
  ZOOMS.flatMap((zoom) =>
    SELECTIONS.flatMap((sel) =>
      CENTER_OFFSETS.map((offset) => [face, zoom, sel, centerFor(sel, offset)] as const),
    ),
  ),
);
const name = "face %j, zoom %d, selection %j, center %j";

describe("faceLayout + patchColor", () => {
  it.each(cases)(`${name}: matches the reference grid at every cell`, (face, zoom, sel, center) => {
    const { params } = layout(face, center, sel, zoom);
    const ref = referenceGrid(face, center, sel, zoom);
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLUMNS; col++) {
        expect(patchColor(params, col, row)).toEqual(ref[row][col]);
      }
    }
  });

  it("puts the y maximum on the top row and the depth constant", () => {
    // S 50 is on the nominal 9-row grid, so the rows run from 100 down to 0
    const { params } = layout(START_FACE, { h: 210, s: 50, l: 56 }, { h: 210, s: 50, l: 56 }, 0);
    expect(patchColor(params, 0, 0).s).toBe(100);
    expect(patchColor(params, 0, GRID_ROWS - 1).s).toBe(0);
    expect(params.l).toEqual({ base: 56, perCol: 0, perRow: 0 });
  });

  it("leaves hue bases unnormalized", () => {
    // x: zoom 3, step 5 through 5, window from 5 − 4 · 5; y: hue on rows with the top row past 360
    expect(
      layout(START_FACE, { h: 5, s: 50, l: 50 }, { h: 5, s: 50, l: 50 }, 3).params.h.base,
    ).toBe(-15);
    const onY = layout(
      { depth: "l", x: "s", y: "h" },
      { h: 355, s: 50, l: 50 },
      { h: 355, s: 50, l: 50 },
      3,
    ).params.h;
    expect(onY.base).toBeGreaterThanOrEqual(360);
    expect(onY.perRow).toBeLessThan(0);
  });
});

describe("faceLayout: a center apart from the selection", () => {
  // S on x every 5 from 0, so a window of 9 spans 40; L on y as laid from 56
  const lattice = { x: { origin: 0, step: 5 }, y: layLattice("l", GRID_ROWS, 0, 56) };
  const face: Face = { depth: "h", x: "s", y: "l" };
  const at = (center: number, s: number) =>
    faceLayout(face, lattice, { h: 210, s: center, l: 56 }, { h: 210, s, l: 56 });

  it("lays the grid out around the center, with the selection mark on the selection", () => {
    const { params, mark } = at(50, 60);
    expect(params.s.base).toBe(30); // 30, 35, … 70
    expect(mark.col).toBe(6);
  });

  it("re-centers when the selection is above the window", () => {
    // center 15: the window is 0 … 40, and 60 is above it
    const { params, mark } = at(15, 60);
    expect(params.s.base).toBe(40); // centered on 60: 40 … 80
    expect(mark.col).toBe(4);
  });

  it("re-centers when the selection is below the window, keeping the mark on the grid", () => {
    // center 90: the window is 60 … 100, and 30 is below it
    const { params, mark } = at(90, 30);
    expect(params.s.base).toBe(10);
    expect(mark.col).toBe(4);
  });

  it("keeps the selection on an edge patch when the center sits above it", () => {
    const { params, mark } = at(80, 60);
    expect(params.s.base).toBe(60);
    expect(mark.col).toBe(0);
  });

  it("uses the stored lattice, not one laid from the current selection", () => {
    // laid from S 64 at 1× (4, 16, 28, … 100); then 16 is picked
    const sel = { h: 210, s: 64, l: 56 };
    const laid = {
      x: layLattice("s", GRID_COLUMNS, 0, 64),
      y: layLattice("l", GRID_ROWS, 0, 56),
    };
    const picked = { ...sel, s: 16 };
    const before = layout(face, sel, sel, 0);
    const after = faceLayout(face, laid, sel, picked);
    expect(after.params).toEqual(before.params);
    expect(after.mark.col).toBe(1);
    expect(patchColor(after.params, after.mark.col, after.mark.row)).toEqual(picked);
  });
});

describe("faceLayout: selection mark", () => {
  it("is at the selection's column and row", () => {
    // zoom 0: hue runs through 216 (column 4 of 9); saturation 50 is the middle row of 9
    const { mark } = layout(START_FACE, { h: 216, s: 50, l: 56 }, { h: 216, s: 50, l: 56 }, 0);
    expect(mark).toEqual({ col: 4, row: 4 });
  });

  it("sits on the top row for S 100 and the bottom row for S 0", () => {
    expect(
      layout(START_FACE, { h: 216, s: 100, l: 56 }, { h: 216, s: 100, l: 56 }, 0).mark.row,
    ).toBe(0);
    expect(layout(START_FACE, { h: 216, s: 0, l: 56 }, { h: 216, s: 0, l: 56 }, 0).mark.row).toBe(
      GRID_ROWS - 1,
    );
  });

  it("is still on the selection after zooming out from a fine pick", () => {
    // S on x: 56.3, picked at zoom 4, is a patch again once zoom 0 lays the lattice from it
    const face: Face = { depth: "l", x: "s", y: "h" };
    const fine = { h: 0, s: 56.3, l: 56 };
    for (const zoom of [4, 0] as const) {
      const { params, mark } = layout(face, fine, fine, zoom);
      expect(patchColor(params, mark.col, mark.row)).toEqual(fine);
    }
  });

  it.each(cases)(
    `${name}: the marked patch's color is the selection`,
    (face, zoom, sel, center) => {
      const { params, mark } = layout(face, center, sel, zoom);
      expect(patchColor(params, mark.col, mark.row)).toEqual(sel);
    },
  );
});

describe("patchIndex and patchPosition", () => {
  it("number the patches in reading order, top row first, and invert each other", () => {
    expect(patchIndex({ col: 0, row: 0 })).toBe(0);
    expect(patchIndex({ col: GRID_COLUMNS - 1, row: 0 })).toBe(GRID_COLUMNS - 1);
    expect(patchIndex({ col: 0, row: 1 })).toBe(GRID_COLUMNS);
    expect(patchPosition(GRID_COLUMNS * GRID_ROWS - 1)).toEqual({
      col: GRID_COLUMNS - 1,
      row: GRID_ROWS - 1,
    });
    for (let i = 0; i < GRID_COLUMNS * GRID_ROWS; i++) expect(patchIndex(patchPosition(i))).toBe(i);
  });
});

describe("faceColors", () => {
  it("lists every patch color, top row first", () => {
    const sel = { h: 210, s: 64, l: 56 };
    const { params } = layout(START_FACE, sel, sel, 1);
    expect(faceColors(params)).toEqual(referenceGrid(START_FACE, sel, sel, 1).flat());
  });
});

describe("axisEnds", () => {
  const ends = (face: Face, selection: Hsl) =>
    axisEnds(
      face,
      faceLayout(face, layFaceLattice(face, selection, 0), selection, selection).params,
    );

  it("reads x at the outer columns and y at the bottom and top rows", () => {
    // S at 1× runs through 64 and anchors on 100 (spec §3.4): 4 … 100. Hue spans the circle in
    // 40° steps, 210 ± 160, so the right end wraps past 360.
    expect(ends(START_FACE, { h: 210, s: 64, l: 56 })).toEqual({
      left: 50,
      right: 10,
      bottom: 4,
      top: 100,
    });
  });

  it("keeps a wrapping hue window's ends as shown, not sorted", () => {
    const face: Face = { depth: "l", x: "s", y: "h" };
    expect(ends(face, { h: 350, s: 64, l: 56 })).toEqual({
      left: 4,
      right: 100,
      bottom: 190,
      top: 150,
    });
  });
});

describe("PEEK_TURN", () => {
  it("turns toward the strip's own side: the side strips sideways, the edge strips upright", () => {
    expect(PEEK_TURN).toEqual({ left: "left", right: "right", top: "up", bottom: "down" });
    expect(axisOf(PEEK_TURN.left)).toBe("horizontal");
    expect(axisOf(PEEK_TURN.right)).toBe("horizontal");
    expect(axisOf(PEEK_TURN.top)).toBe("vertical");
    expect(axisOf(PEEK_TURN.bottom)).toBe("vertical");
  });
});

describe("ceilingStops", () => {
  it("spans the depth range max first, other variables at the selection", () => {
    const stops = ceilingStops(START_FACE, { h: 210, s: 64, l: 56 });
    expect(stops).toHaveLength(13);
    expect(stops[0]).toEqual({ h: 210, s: 64, l: 100 });
    expect(stops[12]).toEqual({ h: 210, s: 64, l: 0 });
    expect(stops[6].l).toBe(50);
  });

  it("handles a single stop", () => {
    expect(ceilingStops(START_FACE, { h: 210, s: 64, l: 56 }, 1)).toEqual([
      { h: 210, s: 64, l: 100 },
    ]);
  });

  it("runs hue from 359.9 to 0", () => {
    const stops = ceilingStops({ depth: "h", x: "s", y: "l" }, { h: 210, s: 64, l: 56 }, 5);
    expect(stops.map((c) => c.h)).toEqual([359.9, 269.9, 180, 90, 0]);
  });
});

describe("sameParams", () => {
  const params = (selection: Hsl) => {
    const lattice = layFaceLattice(START_FACE, selection, 0);
    return faceLayout(START_FACE, lattice, selection, selection).params;
  };

  it("holds for a pick on the lattice, which leaves the face as it was", () => {
    const start = { h: 210, s: 64, l: 56 };
    const lattice = layFaceLattice(START_FACE, start, 0);
    const before = faceLayout(START_FACE, lattice, start, start).params;
    // one patch right and up: h 250, s 76 on the same lattice
    const picked = { h: 250, s: 76, l: 56 };
    expect(sameParams(before, faceLayout(START_FACE, lattice, start, picked).params)).toBe(true);
  });

  it("fails when any one of the nine numbers differs", () => {
    const base = params({ h: 210, s: 64, l: 56 });
    for (const v of ["h", "s", "l"] as const) {
      for (const k of ["base", "perCol", "perRow"] as const) {
        const changed = { ...base, [v]: { ...base[v], [k]: base[v][k] + 1 } };
        expect(sameParams(base, changed), `${v}.${k}`).toBe(false);
      }
    }
  });
});

describe("faceVars", () => {
  // Across all six faces every slot is non-zero somewhere, so no two keys stay interchangeable
  it.each(ALL_FACES)("%j: maps every property to its own affine term", (face) => {
    const sel = { h: 210, s: 64, l: 56 };
    const { params } = layout(face, sel, sel, 2);
    expect(faceVars(params)).toEqual({
      "--h-base": params.h.base,
      "--h-col": params.h.perCol,
      "--h-row": params.h.perRow,
      "--s-base": params.s.base,
      "--s-col": params.s.perCol,
      "--s-row": params.s.perRow,
      "--l-base": params.l.base,
      "--l-col": params.l.perCol,
      "--l-row": params.l.perRow,
    });
  });

  it("returns all nine properties, never a subset", () => {
    const vars = faceVars(
      layout(START_FACE, { h: 5, s: 64, l: 56 }, { h: 5, s: 64, l: 56 }, 3).params,
    );
    expect(Object.keys(vars).sort()).toEqual(
      ["h", "s", "l"].flatMap((v) => [`--${v}-base`, `--${v}-col`, `--${v}-row`]).sort(),
    );
    expect(vars).toMatchObject({ "--h-base": -15, "--h-col": 5, "--h-row": 0, "--l-base": 56 });
  });
});

describe("patchBackground", () => {
  it("writes the column and row in as literals", () => {
    expect(patchBackground(2, 3)).toMatchInlineSnapshot(
      `"hsl(calc(var(--h-base) + 2 * var(--h-col) + 3 * var(--h-row)) calc((var(--s-base) + 2 * var(--s-col) + 3 * var(--s-row)) * 1%) calc((var(--l-base) + 2 * var(--l-col) + 3 * var(--l-row)) * 1%))"`,
    );
  });
});
