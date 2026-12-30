import { type Hsl, roundHsl } from "../color/hsl";
import type { Face, TurnDirection, Variable } from "./cube";
import { depthMax } from "./depth";
import { type AxisLattice, type AxisWindow, axisWindow, layLattice, type ZoomLevel } from "./axis";

export const GRID_COLUMNS = 9;
export const GRID_ROWS = 9;
/** Each grid axis's patch count. */
export const GRID_SIZE = { x: GRID_COLUMNS, y: GRID_ROWS } as const;

/** value = base + col · perCol + row · perRow */
export type Affine = { base: number; perCol: number; perRow: number };
export type FaceParams = Record<Variable, Affine>;
/** The patch the selection is on. */
export type SelectionMark = { col: number; row: number };
/** The lattice of each grid axis; stored per axis because its patch count is the axis's. */
export type FaceLattice = { x: AxisLattice; y: AxisLattice };
export type PeekSide = "left" | "right" | "top" | "bottom";

/** The turn a peek strip makes: toward its own side, as Shift plus that arrow key does (spec §5.5). */
export const PEEK_TURN = {
  left: "left",
  right: "right",
  top: "up",
  bottom: "down",
} as const satisfies Record<PeekSide, TurnDirection>;

/** Whether two faces paint the same colors: all nine numbers equal. */
export const sameParams = (a: FaceParams, b: FaceParams): boolean =>
  (["h", "s", "l"] as const).every(
    (v) => a[v].base === b[v].base && a[v].perCol === b[v].perCol && a[v].perRow === b[v].perRow,
  );

const constant = (base: number): Affine => ({ base, perCol: 0, perRow: 0 });

// x grows with the column from the window's first value.
const alongColumns = (w: AxisWindow): Affine => ({ base: w.first, perCol: w.step, perRow: 0 });

// y shrinks with the row: row 0 is the window's maximum.
const alongRows = (w: AxisWindow): Affine => ({
  base: w.first + (GRID_ROWS - 1) * w.step,
  perCol: 0,
  perRow: -w.step,
});

// Built key by key rather than by assigning through face[role], so a Face with a repeated
// variable (which the type allows) can only duplicate an Affine, never leave one undefined.
const onFace = (face: Face, parts: Record<keyof Face, Affine>): FaceParams => {
  const forVariable = (v: Variable): Affine =>
    v === face.depth ? parts.depth : v === face.x ? parts.x : parts.y;
  return { h: forVariable("h"), s: forVariable("s"), l: forVariable("l") };
};

/** Both grid axes' lattices laid from the selection, as on open, turn and zoom. */
export const layFaceLattice = (face: Face, selection: Hsl, zoom: ZoomLevel): FaceLattice => ({
  x: layLattice(face.x, GRID_SIZE.x, zoom, selection[face.x]),
  y: layLattice(face.y, GRID_SIZE.y, zoom, selection[face.y]),
});

export type GridLayout = { params: FaceParams; mark: SelectionMark };

/**
 * The face as nine numbers (bases never normalized: a hue base can be negative or 360 or more)
 * plus where the selection mark sits. Both windows are centered on `center`, so a pick never moves
 * the grid.
 */
export const faceLayout = (
  face: Face,
  lattice: FaceLattice,
  center: Hsl,
  selection: Hsl,
): GridLayout => {
  const wx = axisWindow(face.x, GRID_COLUMNS, lattice.x, center[face.x], selection[face.x]);
  const wy = axisWindow(face.y, GRID_ROWS, lattice.y, center[face.y], selection[face.y]);
  return {
    params: onFace(face, {
      depth: constant(selection[face.depth]),
      x: alongColumns(wx),
      y: alongRows(wy),
    }),
    mark: { col: wx.selectedIndex, row: GRID_ROWS - 1 - wy.selectedIndex },
  };
};

const at = (a: Affine, col: number, row: number): number =>
  a.base + col * a.perCol + row * a.perRow;

/** One patch's color: the lattice value a pick there stores. */
export const patchColor = (params: FaceParams, col: number, row: number): Hsl =>
  roundHsl({ h: at(params.h, col, row), s: at(params.s, col, row), l: at(params.l, col, row) });

/** A patch's index in reading order: the top row first, left to right. */
export const patchIndex = ({ col, row }: SelectionMark): number => row * GRID_COLUMNS + col;

/** The patch at reading-order index `i`; the inverse of `patchIndex`. */
export const patchPosition = (i: number): SelectionMark => ({
  col: i % GRID_COLUMNS,
  row: Math.floor(i / GRID_COLUMNS),
});

/** All GRID_ROWS × GRID_COLUMNS patch colors, top row first; `screenScheme`'s input, not for rendering. */
export const faceColors = (params: FaceParams): Hsl[] =>
  Array.from({ length: GRID_ROWS * GRID_COLUMNS }, (_, i) => {
    const { col, row } = patchPosition(i);
    return patchColor(params, col, row);
  });

/**
 * The values at the grid's four edges, as the axis labels show them: x at the left and right
 * columns, y at the bottom and top rows. Not min and max: a hue window can wrap (350° … 30°).
 */
export const axisEnds = (
  face: Face,
  params: FaceParams,
): { left: number; right: number; bottom: number; top: number } => ({
  left: patchColor(params, 0, 0)[face.x],
  right: patchColor(params, GRID_COLUMNS - 1, 0)[face.x],
  bottom: patchColor(params, 0, GRID_ROWS - 1)[face.y],
  top: patchColor(params, 0, 0)[face.y],
});

/** `count` evenly spaced depth values over the full range, max first (hue: 359.9 to 0). */
export const ceilingStops = (face: Face, selection: Hsl, count = 13): Hsl[] => {
  const max = depthMax(face.depth);
  return Array.from({ length: count }, (_, i) =>
    roundHsl({
      ...selection,
      [face.depth]: count === 1 ? max : (max * (count - 1 - i)) / (count - 1),
    }),
  );
};

type FaceVar = `--${Variable}-${"base" | "col" | "row"}`;

/** All nine custom properties CSS computes the patch colors from; missing one blanks every patch. */
export const faceVars = (params: FaceParams): Record<FaceVar, number> => ({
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

const term = (v: Variable, col: number, row: number) =>
  `var(--${v}-base) + ${col} * var(--${v}-col) + ${row} * var(--${v}-row)`;

/**
 * The patch's `background`, with its column and row as literals; reads the `faceVars` properties
 * from an ancestor. CSS wraps the hue, so unnormalized bases paint correctly.
 */
export const patchBackground = (col: number, row: number): string =>
  `hsl(calc(${term("h", col, row)}) calc((${term("s", col, row)}) * 1%) calc((${term("l", col, row)}) * 1%))`;
