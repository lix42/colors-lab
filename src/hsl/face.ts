import { type Hsl, roundHsl } from "../color/hsl";
import type { Face, TurnDirection, Variable } from "./cube";
import { depthMax } from "./depth";
import {
  type AxisLattice,
  type AxisWindow,
  axisWindow,
  layLattice,
  laidWindow,
  type ZoomLevel,
} from "./axis";

export const GRID_COLUMNS = 5;
export const GRID_ROWS = 7;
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

/**
 * Where each cell of a strip sits in its `FaceParams` (spec §3.5): a side strip has one cell per
 * grid row, indexed in the row slot; an edge strip one per column, in the column slot.
 */
export const peekCellPositions = (side: PeekSide): SelectionMark[] =>
  side === "left" || side === "right"
    ? Array.from({ length: GRID_ROWS }, (_, row) => ({ col: 0, row }))
    : Array.from({ length: GRID_COLUMNS }, (_, col) => ({ col, row: 0 }));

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
): { params: FaceParams; mark: SelectionMark } => {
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
 * The edge of the face each turn would show. A turn lays the lattice from the selection and
 * re-centers on it, so every window here is that one, never the stored lattice or `center`; the
 * strips then match the face that appears. Left/right cells are indexed by row, top/bottom cells
 * by column.
 */
export const peekStrips = (
  face: Face,
  selection: Hsl,
  zoom: ZoomLevel,
): Record<PeekSide, FaceParams> => {
  const windowOf = (variable: Variable, n: number) =>
    laidWindow(variable, n, zoom, selection[variable]);

  const depthOnX = windowOf(face.depth, GRID_COLUMNS);
  const y = alongRows(windowOf(face.y, GRID_ROWS));
  const sideStrip = (depth: number) =>
    onFace(face, { depth: constant(depth), x: constant(selection[face.x]), y });

  const depthOnY = windowOf(face.depth, GRID_ROWS);
  const x = alongColumns(windowOf(face.x, GRID_COLUMNS));
  const edgeStrip = (depth: number) =>
    onFace(face, { depth: constant(depth), x, y: constant(selection[face.y]) });

  return {
    left: sideStrip(depthOnX.first),
    right: sideStrip(depthOnX.first + (GRID_COLUMNS - 1) * depthOnX.step),
    top: edgeStrip(depthOnY.first + (GRID_ROWS - 1) * depthOnY.step),
    bottom: edgeStrip(depthOnY.first),
  };
};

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
