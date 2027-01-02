# HSL Cube Picker — Design Spec

This document describes _how_ the picker is built in this repo (Solid, Panda CSS, Vite+, Vitest, Storybook). _What_ it does and _why_ live in [`requirements.md`](requirements.md); where the two disagree, this spec wins. Problems found in the requirements are called out here, not edited back into them.

Items marked **Proposed** settle something the requirements left open. They are this spec's recommendation, open to change in review.

## 1. Scope and non-goals

In scope:

- The `HslPicker` component: faces, turning, ceiling and depth slider, zoom, peek strips, confirm/cancel.
- The palette demo page that hosts it, replacing the current `src/App.tsx` demo.
- Unit tests for the pure core, component tests, and Storybook stories.

Non-goals (for this iteration):

- Other color spaces (OKLCH, LAB) or alpha. Output is HSL plus a hex string for display.
- Physical-cube rotation (24 orientations, flipped axes). The requirements fix the six-face model.
- Publishing the picker as a package, SSR, or routing.

## 2. Architecture overview

Three layers, each depending only on the layers before it:

1. **Pure core** (`src/color/` and `src/hsl/`): plain TypeScript, no Solid or DOM imports. Color math (`src/color/`, shared by future color spaces), the cube model, the zoom lattice, the picker state reducer, and gesture classification. Everything here is a pure function with unit tests, in line with the repo's preference for pure functions over classes.
2. **Components** (`src/picker/`): Solid components that render the state and translate DOM events into reducer actions. They hold no logic beyond wiring.
3. **Demo host** (`src/palette/`): the palette page that opens the picker and stores the results.

### Module layout

```
src/
  color/
    hsl.ts           Hsl type, normalize/round, sameHsl, toCss, toHex, hslToRgb, chroma, relativeLuminance, INK_ON_COLOR, contrastInk
    rgb.ts           Rgb type, hexToRgb, rgbToHex, mixRgb, rgbLuminance, cieLightness, contrastRatio (sRGB helpers)
    hsl.test.ts
    rgb.test.ts
  hsl/
    cube.ts          Variable, Face, START_FACE, turn(), variable metadata
    axis.ts          MIN_ZOOM/MAX_ZOOM, zoomBy(), zoomLabel(), layLattice(), onLattice(), axisWindow(), edgeRelay(), axisStep(): patch values for one axis
    face.ts          faceLayout(), patchColor(), patchIndex()/patchPosition(), faceColors(), axisEnds(), sameParams(), PEEK_TURN, ceilingStops(), CSS formula strings
    state.ts         PickerState, PickerAction, pickerReducer(), layoutOf(), sameLattices(), reachesEnd(), gridKeyAction(), DEFAULT_COLOR
    gestures.ts      pointerGesture(), pinchProgress(), velocity(), wheel gesture reducer
    motion.ts        turnFrame(), zoomFrame(), dropFrame(), relayFrame(), rubberBand(), settle(), settleTiming() and the playback durations
    theme.ts         SCHEME_COLORS, screenScheme(), tintedSurface()
    depth.ts         depthMax(), formatDepth(), depthLabel(), gridLabel(), turnLabel(), faceAnnouncement(), depthGradient(), markerTop(), stepDepth(): the picker's labels and announcement, the depth control's pure helpers
    *.test.ts        one test file per module
  picker/
    HslPicker.tsx    public component: owns state, scheme, header, confirm, live region and the transition controller, whose previews it renders
    transition.ts    transition controller: tracked progress, triggered playback, settling
    surface.ts       shared ground, surface, texture, inkOnColor, focusRing, outlineButton and draggable classes (tinted background, dot texture, scheme cross-fade), and layout constants (GRID_WIDTH/GRID_HEIGHT, STRIP_THICKNESS, PICKER_MAX_WIDTH)
    Theme.stories.tsx  both schemes and the tint across hues
    expectPainted.ts   story helper: a cell's painted color against patchColor, within one 8-bit step
    Motion.stories.tsx scrubs and plays motion.ts's frames on the real components
    fakeAnimate.ts     test helper: an element.animate for jsdom, and reduced motion
    storyState.ts      story helper: createPickerStory, picker state wired to the real reducer
    PickerFace.tsx   one face: depth label, DepthControl, grid region (axis labels, strips, grid, texture layer), zoom control, Done
    DepthControl.tsx ceiling + grid region + the panel over them; the open/close swap and its focus
    Ceiling.tsx      collapsed perspective gradient (a button)
    DepthPanel.tsx   expanded panel: swatch + vertical DepthSlider
    FaceGrid.tsx     patch radiogroup (9 × 9) with keyboard handling
    PeekStrip.tsx    one edge strip (a button)
    ZoomControl.tsx  − / level / + buttons
    useGestures.ts   pointer and wheel wiring: the grid, the ceiling, the open panel
    *.stories.tsx, *.test.tsx
  palette/
    PalettePage.tsx  landing page, + button, picker host
    storage.ts       palette persistence (pure parse/serialize + thin I/O)
  fonts.ts           IBM Plex imports, shared by the app entry and Storybook
  App.tsx            renders PalettePage
```

### Existing code

- **`src/App.tsx`** is reduced to rendering `PalettePage`. The three-slider demo is removed.
- **`src/Slider.tsx`**, its story and its tests are **removed** in the final task (**Proposed**). Its layout (label left, number right, horizontal) does not fit the depth slider, which is vertical and styled as a gradient track. `DepthSlider` (inside `DepthPanel.tsx`) is a new component. The `Number(e.currentTarget.value)` regression test carries over to `DepthSlider`'s tests.

## 3. Domain model (pure functions)

### 3.1 Color types and conversions

```ts
type Hsl = { h: number; s: number; l: number }; // h in [0, 360), s and l in [0, 100]

normalizeHue(h: number): number;        // into [0, 360); exact for in-range hues
roundHsl(c: Hsl): Hsl;                  // clamp s, l to [0, 100]; each to 0.1, half up in decimal (2.55 → 2.6); hue normalized before and after (359.96 → 0)
toCss(c: Hsl): string;                  // "hsl(210 64% 56%)"
toHex(c: Hsl): string;                  // "#478FD7", uppercase
hslToRgb(c: Hsl): Rgb;                  // gamma-encoded sRGB, channels in [0, 1]
chroma(c: Hsl): number;                 // HSL chroma s·(1 − |2l − 1|) in [0, 1]; weights the tint (§7)
relativeLuminance(c: Hsl): number;      // WCAG, sRGB linearized; also used by theme.ts for CIE L*
const INK_ON_COLOR = { dark: "#1A1A19", light: "#FFFFFF" } as const;
contrastInk(c: Hsl): "dark" | "light";  // WCAG relative luminance; higher contrast ratio wins
```

- The sRGB helpers (`hexToRgb`, `rgbToHex`, `mixRgb`, `rgbLuminance`, `cieLightness`, `contrastRatio`) live in `src/color/rgb.ts`, shared by `hsl.ts` and `theme.ts`.
- `roundHsl` is the single place values are rounded. The reducer stores only rounded colors, so stored, displayed and returned values always agree (requirements: _Callback value_).
- `contrastInk` returns a token name, not a hex color. Components map it to the scheme-independent `picker.inkOnColor.dark` and `picker.inkOnColor.light` tokens ([§7](#7-styling)), never to the scheme's `picker.ink`, and `contrastInk` compares against those exact colors. `INK_ON_COLOR` is the single source for them: `panda.config.ts` builds the two tokens from it rather than repeating the hex values.

### 3.2 Cube state

```ts
type Variable = "h" | "s" | "l";
type Face = { depth: Variable; x: Variable; y: Variable }; // all three distinct
const START_FACE: Face = { depth: "l", x: "h", y: "s" };

const VARIABLES: Record<Variable, { name: string; unit: "°" | "%"; max: number; wraps: boolean }>;
// h: Hue, °, 360, wraps · s: Saturation, %, 100 · l: Lightness, %, 100
```

`Face` is a plain object with six valid values; tests enumerate them.

### 3.3 Turning

```ts
type TurnAxis = "horizontal" | "vertical";
type TurnDirection = "left" | "right" | "up" | "down"; // animation only

turn(face: Face, axis: TurnAxis): Face;
// horizontal: { depth: face.x, x: face.depth, y: face.y }
// vertical:   { depth: face.y, x: face.x,     y: face.depth }

axisOf(direction: TurnDirection): TurnAxis;
```

The direction never affects the resulting face (requirements: opposite swipes do the same swap); it is kept only so the animation knows which way to rotate. Tests assert that alternating `horizontal` and `vertical` six times visits all six faces and returns to `START_FACE`, and that `turn(turn(f, a), a)` equals `f`.

### 3.4 Grid lattice, window and zoom

```ts
type ZoomLevel = 0 | 1 | 2 | 3 | 4; // shown as 2^z: 1×, 2×, 4×, 8×, 16×

/** One grid axis's possible patch values: origin + k · step for integer k (S/L: only those in 0–100). */
type AxisLattice = { origin: number; step: number };

type AxisWindow = {
  values: number[]; // n patch values, ascending (hue: ascending modulo 360)
  selectedIndex: number; // index of the patch the selection is on
  step: number;     // the lattice's step
  first: number;    // values[0] before normalizeHue (hue: may be negative or 360 or more)
};

layLattice(variable: Variable, n: number, zoom: ZoomLevel, selected: number, end?: 0 | 100): AxisLattice;
onLattice(variable: Variable, lattice: AxisLattice, value: number): boolean;
axisWindow(variable: Variable, n: number, lattice: AxisLattice, center: number, selected: number): AxisWindow;
windowCenter(variable: Variable, n: number, lattice: AxisLattice, center: number, selected: number): number; // the center axisWindow actually uses
edgeRelay(variable: Variable, n: number, zoom: ZoomLevel, lattice: AxisLattice, center: number, selected: number): { lattice: AxisLattice; center: number } | null; // the edge rule
axisStep(variable: Variable, n: number, zoom: ZoomLevel, lattice: AxisLattice, center: number, selected: number, d: -1 | 1): { value: number; center: number; lattice: AxisLattice } | null; // one arrow-key step, scroll and edge rule included; past the last S/L value, the edge rule steps onto the end
```

The patch values are laid out around the selection, so the selection is always a patch and neighbouring patches are always one even step apart (requirements: _The selection is always a patch_). The **nominal step** at zoom `z` is `d₀ = 100 / ((n − 1) · 2^z)` for S and L and `d₀ = 360 / (n · 2^z)` for hue. `layLattice` lays the lattice:

- **H.** `{ origin: selected, step: d₀ }`. Hue has no ends, so the lattice simply runs through the selection.
- **S and L.** The lattice runs through the selection and one range end `E` (0 or 100), with `origin = E`. Its step is the largest that fits a whole number of times between them without exceeding `d₀`: `step = |selected − E| / ⌈|selected − E| / d₀⌉`, or `d₀` when `selected = E`. Because `step ≤ d₀`, at least `n` lattice values lie inside 0–100, so the window always fits. Example, with 9 columns at 1× (`d₀` = 12.5): S 46 gives `E = 0` and step 46/4, so the patches are 0, 11.5, 23, … 92. A selection on the nominal grid (S 75) gives the nominal grid back: 0, 12.5, 25, … 100.
- **Which end.** Each end's lattice is laid out, and its window placed around the selection as a turn would place it. An end that its window shows wins over one that doesn't, so a zoomed-in selection near 100 anchors on 100 and 100 is a patch. (A test on distance alone, `|selected − E| ≤ (n − 1) · d₀`, is not enough: the window is centered on the selection, so an end within that span can still be off screen.) **An end closer than half a nominal step** to the selection is never the anchor, and the edge rule ignores it. Any lattice through both has a step no bigger than their distance, so S 99.9 would get a step of 0.1; the other end anchors instead. That end can't be picked from the grid at this zoom: half a nominal step is 6.25% at 1× with 9 patches and about 0.4% at 16×, so zooming in reaches it. When both ends show (usually at 1×) or neither does, the larger step wins, so the patches cover more of the range; a tie goes to 0. `end` forces the end, for the edge rule below.
- **When it is laid.** The lattice is state (`PickerState.lattice`, §3.6). It is laid from the selection on open, `turn` and `zoom`, by the edge rule, and whenever the displayed selection isn't on it (a parent's new `value` in controlled mode, §4.1). A `pick` or `move` lands on a lattice value, so it keeps the lattice, and no patch changes value.
- **On the lattice.** A picked lattice value is stored rounded to 0.1 (21.33 becomes 21.3), so `onLattice` rounds the lattice value nearest `value` the way `roundHsl` rounds the channel and compares it with `value` for equality. A raw `|value − lattice value| ≤ 0.05` tolerance is not used: it misfires on lattice values ending in 5 in the hundredths, since 18.75 is stored as 18.8, which is `0.05000000000000071` away in floating point.
- **The window.** `n` consecutive lattice values, centered on the lattice value nearest `center`. S and L clamp the window to the lattice values inside 0–100; hue wraps.
- **Edge rule (S and L).** When the selection lands on an edge patch of the window and the range end beyond that edge is not a lattice value and is less than one step away, the lattice is laid again with `end` set to that end, and `center` moves to that end so the window clamps against it. Picking 92 above (8 from 100: less than a step, and at least half a nominal step) gives a step of 8: 36, 44, … 92, 100: the selected color moves one column toward the middle. `move` applies the rule at once (§3.6). After a pick it waits for the double-click interval ([§5.3](#53-double-click)) and plays as a slide ([§6.5](#65-re-lay)). If the end is closer than half a nominal step, nothing is laid again either (see _Which end_). If the end is a whole step or more away, nothing is laid again: a pick leaves the window as it is, and `move` scrolls it one step.
- **Window center** (**Decided** in `cube/model`; **Deviation**: the requirements settle grid anchoring as a window centered on the value nearest the selection. See [§11](#11-open-questions-carried-from-requirements).). The window is centered on `state.center` (§3.6), not on the selection, so picking a patch never moves the grid under the pointer. The center resets to the selection on turn and zoom, together with the lattice. `axisWindow` itself owns the other case: when the selection's lattice value isn't in the window computed from `center` (for example a parent's new `value` in controlled mode), it centers on the selection instead, so `selectedIndex` always describes a patch inside the window. `windowCenter` returns the center it used, and `syncLattice` (§3.6) stores it, so the next pick on that shown window doesn't move it.
- Values are computed per index as `origin + k · step`, never by accumulating `step`, so there is no drift: `values[i]` is `origin + (k₀ + i) · step`, normalized for hue. The anchoring end is the origin itself, so it is exact. `step` and `first` are returned so `faceLayout` (§3.5) builds on the same lattice instead of re-deriving it (`first + i · step` matches `values[i]` to within float noise, not bit for bit); a step taken from `values[1] − values[0]` would be wrong across the hue wrap.

Grid dimensions are constants, `GRID_COLUMNS = 9` (x) and `GRID_ROWS = 9` (y): a square face whose patches share the picker's width (§4.4). (**Deviation**: the spec had 5 × 7 fixed 48 px patches, which left a phone's width unused and showed few colors per face.) The lattice doesn't depend on them: `axisWindow` works for any `n ≥ 3` (`n = 1` would divide by zero for S and L, and 3 gives every patch a neighbour on each side). Odd counts keep the selection centered; with an even `n` the window starts `⌊n/2⌋` before the center, which puts it one patch past the middle. The nominal steps depend on `n`, so the same selection lays out differently on different grid sizes. If the size ever changes while the picker is open, the lattice is laid again and `center` resets to the selection, as on a turn or zoom.

### 3.5 Face layout and depth gradient

On a face, each of H, S and L is a linear function of a patch's column and row: the x variable grows with the column, the y variable shrinks with the row (the top row is the maximum), and the depth variable is constant. The face is therefore described by nine numbers, three per variable, rather than by `GRID_COLUMNS × GRID_ROWS` colors (81). The components hand those nine numbers to CSS, which computes every patch's color ([§7.1](#71-patch-colors-in-css)); JS computes a single patch's color only when it needs one.

```ts
type Affine = { base: number; perCol: number; perRow: number }; // value = base + col · perCol + row · perRow
type FaceParams = Record<Variable, Affine>;
type SelectionMark = { col: number; row: number }; // the patch the selection is on

type FaceLattice = { x: AxisLattice; y: AxisLattice }; // per axis: a lattice depends on the axis's patch count

layFaceLattice(face: Face, selection: Hsl, zoom: ZoomLevel): FaceLattice; // both axes laid from the selection
faceLayout(face: Face, lattice: FaceLattice, center: Hsl, selection: Hsl): { params: FaceParams; mark: SelectionMark };
patchColor(params: FaceParams, col: number, row: number): Hsl; // roundHsl of the three affine values
faceColors(params: FaceParams): Hsl[]; // patchColor at all GRID_ROWS × GRID_COLUMNS positions, top row first
ceilingStops(face: Face, selection: Hsl, count?: number): Hsl[]; // full depth range, max first
```

- **Face layout**: x from `wx = axisWindow(face.x, GRID_COLUMNS, …)`, y from `wy = axisWindow(face.y, GRID_ROWS, …)`. Then `params[face.x] = { base: wx.first, perCol: wx.step, perRow: 0 }`, `params[face.y] = { base: wy.first + (GRID_ROWS − 1) · wy.step, perCol: 0, perRow: −wy.step }` (row 0 is the window's maximum) and `params[face.depth] = { base: selection[face.depth], perCol: 0, perRow: 0 }`. Bases are never normalized: a hue base on x can be negative, and one on y can be 360 or more. CSS and `roundHsl` both wrap them. The **selection mark** is on the patch the selection is: column `wx.selectedIndex`, row `GRID_ROWS − 1 − wy.selectedIndex`. The selection is always a patch, so the mark has no approximate state.
- **`patchColor`** is how components get a patch's color: on pick, for the marked patch's label, and for `faceColors`. The reducer doesn't use it: `move` works on `PickerState` through `axisStep`, the lattice itself, including the window scroll at an edge (§3.6). `base + col · perCol + row · perRow` is a multiply-add, not the lattice's `k · step`, so it can differ from it in the last bits; `roundHsl`'s 12-digit rounding absorbs that, and a test pins it ([§10](#10-testing-strategy)).
- **`faceColors`** lists every patch's color as `screenScheme`'s input ([§7](#7-styling)). It is not used for rendering. Production has one window-to-color mapping, `faceLayout` + `patchColor`; the independent reference, every color built from `axisWindow` directly, lives in `face.test.ts`.
- **Peek strips** carry no face data: they are plain turn buttons ([§4.5](#45-peekstrip)). (**Deviation**: the spec had each strip preview the face a turn shows, as that face's outermost row or column; one step from the selection and the slider variable's full range were tried after it. A turn pivots on the selection, so the face it brings in crosses the current one along the selected column or row, not at the edge where the strip sits: the previews showed colors unrelated to the patches beside them, such as a light-blue strip next to a red column, and the ramp repeated the ceiling on all four edges.)
- **Ceiling stops**: `count` (default 13) evenly spaced depth values from max to 0 (hue: 359.9 to 0), with the other two variables at the selection. The ceiling is never zoomed. It is one gradient string, so it stays a JS-built CSS variable.

### 3.6 Picker state

All picker behavior is one reducer, so every interaction is testable without the DOM.

```ts
type PickerState = {
  face: Face;
  selection: Hsl;   // always rounded
  lattice: FaceLattice; // patch lattice per grid axis (§3.4, §3.5)
  center: Hsl;      // grid window center (§3.4)
  zoom: ZoomLevel;
  expanded: boolean; // ceiling panel open
};

type PickerAction =
  | { type: "pick"; color: Hsl }                      // patch click / keyboard
  | { type: "reachEnd"; after: PickerState }         // edge rule after a pick (§3.4); after = the state the pick left
  | { type: "setDepth"; value: number }               // depth slider
  | { type: "turn"; direction: TurnDirection }        // drag, wheel, peek strip, keyboard
  | { type: "zoom"; delta: 1 | -1 }                   // buttons, dblclick, pinch, Shift/Ctrl+wheel, keyboard
  | { type: "setExpanded"; open: boolean }            // ceiling click or drag, Done, Escape
  | { type: "move"; dx: -1 | 0 | 1; dy: -1 | 0 | 1 }; // arrow keys in the grid

initialPickerState(initial?: Hsl, face?: Face, zoom?: ZoomLevel): PickerState; // START_FACE and zoom 0 unless given, collapsed, lattice laid from the selection
reachesEnd(state: PickerState): boolean; // a reachEnd on this state would re-lay the grid
layoutOf(state: PickerState): GridLayout; // faceLayout of the state: its params and mark
sameLattices(a: FaceLattice, b: FaceLattice): boolean; // by value; false means the grid was re-laid
gridKeyAction(press: GridKeyPress): PickerAction | null; // the grid keys of §5.5; null with Ctrl, Meta or Alt held
syncLattice(state: PickerState): PickerState; // re-lays an axis whose lattice doesn't hold the selection; stores the window's actual center
pickerReducer(state: PickerState, action: PickerAction): PickerState;
```

Rules the reducer enforces:

- `turn` collapses the panel (`expanded: false`). `turn` and `zoom` lay the lattice from the selection and reset `center` to it.
- `zoom` clamps to 0…4; a no-op zoom returns the same state object, so no transition starts.
- `move` steps to the neighbouring patch. At the grid edge it scrolls the window one lattice step along that axis; S and L stop at 0 and 100. (**Deviation**: the requirements say `move` stops at the grid edges. With a window that no longer follows the selection, scrolling is the only way to reach values outside it from the keyboard.) When a move lands on an edge patch with less than one step left before the S/L end beyond it, the edge rule (§3.4) lays the lattice on that end at once. A move past the last lattice value, when that edge patch was laid out by open, turn or zoom, applies the edge rule first and lands on the end.
- `pick` never changes `center` or the lattice for a patch; it ends with `syncLattice`, so an off-lattice color is re-laid instead of left between patches. `move` is `axisStep` on each axis, so the reducer holds no lattice index math. `reachEnd` applies the edge rule (§3.4) to the current selection and returns the same state object when it doesn't apply, or when the grid isn't the one `after` (the state the pick left) shows: a timer that outlives a turn, zoom, move or other pick that changed the grid does nothing. The check compares face, zoom, and each grid axis's lattice, center and value, since `view()` rebuilds the state on every read; a depth change doesn't cancel it.
- `pick`, `move` and `setDepth` store `roundHsl` of the new color.

## 4. Components

### 4.1 `HslPicker` (public API, confirm callback)

```ts
type HslPickerProps = {
  value?: Hsl; // controlled: the selection; update it from onChange
  initialColor?: Hsl; // uncontrolled: starting selection, default hsl(210 64% 56%); ignored when value is set
  onChange?: (color: Hsl) => void; // every selection change, both modes; rounded, h in [0, 360)
  onConfirm: (color: Hsl) => void; // rounded, h in [0, 360)
  onCancel: () => void;
};
```

- Owns `const [state, setState] = createSignal(initialPickerState(props.value ?? props.initialColor))`. The displayed selection is `selection = () => (props.value !== undefined ? roundHsl(props.value) : state().selection)`.
- `view = () => syncLattice({ ...state(), selection: selection() })` is the state as displayed. `syncLattice` (§3.6) re-lays any grid axis whose stored lattice doesn't hold the displayed selection and centers it there; on the other axes it stores the window's actual center. So a parent's `value` is always a patch, and the next pick or arrow doesn't move the grid. `view()` is a new object on every read, so `reachEnd`'s `after` is compared by value, not identity. `apply(a)` runs `pickerReducer(view(), a)`, stores the result, calls `onChange` when the selection changed, and returns the result. The components get the transition controller's `dispatch` instead, which calls `apply` at once for picks, depth steps, moves and edge re-lays, and on commit for a turn, zoom or panel change ([§6.1](#61-transition-controller)). It returns the state the action left, which for those three is still the one before the commit, unless the change is instant: `FaceGrid` keeps the state a pick left as `reachEnd`'s `after`. In controlled mode the stored selection is ignored, so a pick shows only once the parent passes it back as `value`, and the parent can reject or adjust it.
- Only the selection is controllable. The face, zoom and panel stay internal in both modes. The mode is fixed at mount by whether `value` is defined, as in React; switching later isn't supported.
- Derived data (`faceLayout`, and `ceilingStops` inside `DepthControl`) are `createMemo`s over `view()`, so in controlled mode they follow the parent's `value`. The grid gets `FaceParams`, not a list of colors: the per-patch colors are computed by CSS ([§7.1](#71-patch-colors-in-css)).
- Renders a `<section>` labelled by its header title, "_HSL color_" (`PICKER_TITLE`), not a `role="dialog"`: modal behavior (trapping focus, Escape, returning focus to the opener) belongs to the host that opens it ([§4.7](#47-palette-demo-page)), and Escape stays with the depth panel. With neither `value` nor `initialColor` the selection starts at `DEFAULT_COLOR`, `hsl(210 64% 56%)`.
- Renders the header (close button calling `onCancel`, title), the current `PickerFace` (plus the target's during a turn, [§6.1](#61-transition-controller)), and the confirm button. The confirm button's background is the selection ([§7](#7-styling)) and its label is `toCss(selection)`; its accessible name, "_Confirm hsl(210 64% 56%)_", contains that visible text. The live region of [§8](#8-accessibility) is a visually hidden `role="status"` paragraph, set when the face changes, so nothing is announced on open.
- `apply` stores the result only when the reducer returns a new state (a no-op returns the one it was given), and calls `onChange` only when the selection changed (`sameHsl`).
- **Scheme**: `screenScheme(faceColors(layout.params), previous)` is a memo seeded with the light scheme, which passes its previous scheme back in for the hysteresis band. The scheme string is a memo of its own, so `data-scheme` and the cross-fade only change when it flips; `--ground` and `--surface` come from `tintedSurface(scheme, tint)`, and `--selection-color` from the selection, all on the root.
- Owns the transition controller ([§6.1](#61-transition-controller)): every action goes through it; `turn`, `zoom` and `setExpanded` reach the state when their transition commits.

### 4.2 `PickerFace`

Presentational. Props: `state` (the displayed state), the memoized `layout`, `dispatch` (picks, moves, edge re-lays, depth steps), and the callbacks `onTurn`, `onZoom` and `onToggle`. (**Deviation**: the spec had `dispatch` alone. As callbacks, turn, zoom and the panel can be left unwired, as in the target face's preview.) During a transition ([§6.1](#61-transition-controller)) it also takes `gridPreview`, a second grid over its own, and `dropping`, while the panel drops; `partRef` hands over the elements the controller moves, and `gestures` (the live face only) those that take gestures ([§5](#5-interaction-and-input-handling)). Top to bottom it lays out: the depth label row (`aria-hidden`, since the ceiling's label says the same), `Ceiling`, the grid region (the y-axis label, then the plane: top strip, left strip, `FaceGrid`, right strip, bottom strip; then the x-axis label), and a footer row with `ZoomControl` and, at the right while `expanded`, the panel's Done button, as tall as the zoom buttons so the card keeps its height (it calls `onToggle(false)`, also on Escape, which the panel doesn't hear from there). Each axis label shows the variable's name between the values at the grid's two edges (`axisEnds`, formatted like the depth: "_16° Hue 304°_"); for hue these are the window's ends as shown, not sorted, since the window can wrap. The y-axis label runs vertically, read bottom to top, in a 16 px column, so the side columns take little of the width. The ceiling, the grid region and the panel are laid out by `DepthControl` ([§4.3](#43-ceiling-and-expanded-slider-panel)), with the grid region as its children. When `expanded`, `DepthPanel` covers `Ceiling`: the ceiling stays mounted but hidden (`visibility: hidden` at rest, so it leaves the tab order and the accessibility tree yet keeps its row, and the panel drop can start from it), and the panel is absolutely positioned over the ceiling's row and the grid region as their sibling, not inside the grid region, so pointer and wheel input on the slider is never taken for a turn or a pinch. Nothing below moves. The grid region is `inert` while expanded, so its hidden patches and strips leave the tab order, and already while the panel drops: until the drop commits the panel is a preview, and input on it would reach the patches behind it.

Styles come from one `sva` slot recipe colocated in the file (slots: `root`, `depthLabel`, `gridRegion`, `plane`, `textureLayer`, `axisLabel`, `axisName`, `footer`, `done`). The root is the face card: `surface`, its own stacking context (`isolation: isolate`) and `overflow: hidden`, so the texture layer ([§7](#7-styling)) paints above the card's background, below everything on it, and no further than the card.

### 4.3 `Ceiling` and expanded slider panel

- **`Ceiling`** is a `<button>` labelled "_Lightness 56%. Open slider_". The panel replaces it while open (the requirements' hatch), so it has no expanded state and no `aria-expanded`, which would always read false. Inside, a span is tilted with CSS 3D: the wrapper sets `perspective: 300px; perspective-origin: 50% 100%`; the span sets `transform-origin: 50% 100%; transform: rotateX(-58deg)` and is as wide as the grid (`GRID_COLUMNS` patches and the gaps between them), so its hinge is the grid's top edge. `PickerFace` keeps the grid at the card's center for it: the grid region's columns are `1fr auto 1fr`, the y-axis label in the first and the second empty. The gradient and the marker position are CSS variables ([§7](#7-styling)).
- **`DepthPanel`** contains the depth name and value (as the slider's `<label>`), the swatch (color, `toCss`, `toHex`, ink from `contrastInk`), and `DepthSlider`. Its Done button is in the face's footer ([§4.2](#42-pickerface)).
- **`DepthSlider`** is a native `<input type="range">` with `writing-mode: vertical-lr; direction: rtl` (maximum at the top), `step=0.1` to match the stored precision, `max` 100 (hue: 359.9, so every valid hue is representable), `aria-valuetext` set to the formatted value, and `onInput` dispatching `setDepth` with `Number(e.currentTarget.value)`. A native input gives screen-reader behavior for free. Because 0.1 steps are too fine for the keyboard, a `keydown` handler makes the arrow keys step by 1 (10 with Shift) and Page Up/Down by 10. A step snaps to the next whole number (or multiple of 10) in its direction, so 56.3 goes to 57, 60 or 50, and clamps at 0 and the max without wrapping hue; Home and End stay native. The rule is `stepDepth` in `src/hsl/depth.ts`.
- **Wiring**: `DepthControl` takes `{ face, selection, expanded, dropping, onToggle, onDepth, partRef, gestures }` and the grid region as children; `onToggle(open)` says whether to open or close, which `HslPicker` dispatches as `setExpanded`, and `PickerFace` connects `onDepth` to `setDepth`. It memoizes `depthGradient(ceilingStops(face, selection))` once and passes it to `Ceiling` (`{ face, selection, gradient, onOpen, ref, planeRef }`) and `DepthPanel` (`{ face, selection, gradient, onDepth, onClose, sliderRef, handleRef, partRef }`), which take callbacks, not `dispatch`. Escape anywhere in the panel calls `onClose`. When `expanded` changes, `DepthControl` focuses the slider or the ceiling, if focus is inside the control or was lost to the body, as when the closed panel held it; focus anywhere else stays. The ceiling marker and the slider thumb are drawn in `picker.inkOnColor.dark` with a `picker.inkOnColor.light` halo, which reads on any part of the gradient in either scheme.

### 4.4 `FaceGrid` and patches

Props: `params: FaceParams`, `mark: SelectionMark`, the group's `label` (`gridLabel(face, selection)` in `depth.ts`) and `dispatch: (action) => PickerState`, which returns the state the action left. The grid never receives a list of colors. The group's description, the keys of [§5.5](#55-keyboard), is the same everywhere, so it is a constant inside `FaceGrid` (`GRID_KEYS`), linked by `aria-describedby`.

- One container with `role="radiogroup"` and an `aria-label` such as "_Hue by Saturation at Lightness 56%_". Each patch is a `<button role="radio" aria-checked>`. (**Proposed**: radiogroup over the ARIA grid pattern. It conveys single selection directly; the 2D arrow keys are documented in the group's description.)
- **No per-patch updates.** The `GRID_COLUMNS × GRID_ROWS` buttons are created once and their color is never written again. The container carries the nine `FaceParams` as custom properties; each patch's `background` is a CSS formula with its own column and row written in as literals ([§7.1](#71-patch-colors-in-css)). A depth drag, zoom, turn or window scroll changes the container's properties and, at most, the marked patch's label. Whether a patch is marked is one `createSelector` over the marked index, which drives `aria-checked` (and through it the mark), `tabIndex` and which label a patch shows, so a mark move re-runs only the two patches it leaves and enters. The marked patch's label also reads `params`, so it follows a depth step; no other patch reads anything reactive.
- **Patch labels** (**Deviation**: the requirements label every patch with its `hsl()` value): the marked patch is labelled `toCss(patchColor(params, col, row))`, the lattice value a pick there returns; every other patch keeps a fixed positional label, counted from 1 like the radiogroup's position (`Column ${col + 1}, row ${row + 1}`, so the top-left patch is "_Column 1, row 1_"). With the roving tabindex, keyboard focus only ever lands on the marked patch, so a user moving through the grid always hears a real value; reading other patches in a screen reader's browse mode gives their position, and the radiogroup adds "_3 of 81_" itself. A label for every patch would have to change on every depth step, which is exactly the per-patch update this design avoids; this way one label changes. A label that CSS computes (a hidden element with generated content, referenced by `aria-labelledby`) does not work: Chromium leaves `counter()` values out of the accessible name.
- **Roving tabindex**: only the marked patch has `tabIndex=0`; the rest have `-1`. Tab enters and leaves the grid in one stop. Arrow keys move DOM focus to the newly marked patch (`.focus()` after the `move`), so screen readers announce the new selection.
- **Always one checked**: the selection is always a patch, so exactly one radio is `aria-checked`: the marked patch, which also holds `tabIndex=0`.
- **Picking**: a patch's click handler dispatches `pick` with `patchColor(props.params, col, row)`, read at click time, computing only its own color, and only when clicked. When the edge rule applies to the state the pick left (`reachesEnd`), the pick also starts the edge-rule timer: after the double-click interval ([§5.3](#53-double-click)) the grid dispatches `reachEnd` with the state the pick left (`dispatch`'s return value) as `after`. A `dblclick` on the grid, a later pick and unmounting clear it; the grid dispatches the double-click's zoom itself ([§5.3](#53-double-click)).
- Rendered with `<Index>` over the `GRID_COLUMNS × GRID_ROWS` positions. The count is fixed while the picker is open, so `Index` creates each button once and keeps it, with its focus, for the life of the grid. Each button's `col` and `row` are fixed by its index.
- **Focus follows the mark**: one effect on the marked index focuses the new marked patch whenever focus was in the grid, so arrows, turns, zooms and re-lays all keep focus on the selection; a mark moved from outside the grid doesn't pull focus in.
- Patches fill the width (**Deviation**: the spec had a fixed 48 px). The `sizes.patch` token is 48 px, which a standalone `FaceGrid` uses; `PickerFace` makes its card a size container (`container-type: inline-size`) and overrides `--sizes-patch` with `clamp(16px, (100cqi − the two y-axis columns − the strips and their gaps − 8 patch gaps) / 9, 48px)`, so the grid, the strips' lengths, the ceiling's width and the texture's pitch all follow the card's width (about 21 px on a 390 px phone, 29 px at the picker's 430 px maximum). `cqi` resolves where the token is used, so the override stays a single declaration. The gap stays the 4 px `spacing.patchGap`. Patches this small are below the touch-target minimum: `picker/press-drag-select` adds press-drag-release selection. The selection mark is styled on `aria-checked` (Panda's `_checked`), so it can't disagree with the checked radio: a 2 px `picker.ink` outline offset 2 px. The marked patch is the only one that takes keyboard focus, so `:focus-visible` thickens the same outline to 3 px rather than adding a second ring.

### 4.5 `PeekStrip`

A `<button>`. Props: `side`, `label` and `onTurn(direction)`. It shows no colors: a `picker.line` strip, 14 px thick and as long as the grid side it sits on (`GRID_ROWS` or `GRID_COLUMNS` patches and the gaps between them), with a chevron (`aria-hidden`) pointing toward its side in `picker.muted`, `picker.ink` on hover and keyboard focus. Clicking it calls `onTurn` with `PEEK_TURN[side]` (`face.ts`): toward its own side, as Shift plus that arrow key does ([§5.5](#55-keyboard)).

- **Callbacks, not `dispatch`** (**Deviation**): turn and zoom are the actions `picker/transitions` routes through its controller ([§6.1](#61-transition-controller)), so `PickerFace` decides where `onTurn` and `onZoom` go, as with `DepthControl`'s `onToggle` / `onDepth`.
- **Label** (**Deviation**: the requirements' example is "_Turn sideways: put Hue on the slider_"): `turnLabel(face, direction)` names the direction, "_Turn right: put Hue on the slider_". Both strips on an axis lead to the same face, so a label without the direction would give two buttons the same name.
- **Hit area** (**Deviation**: 10 px on every side): the strip is 14 px thick, and a `::after` extends the hit area 10 px away from the grid and along the strip, never toward the grid, so it never covers the outer patches whatever the gap.

### 4.6 Zoom control

Two `<button>`s ("Zoom out", "Zoom in") around the level text (`1×` … `16×`, `aria-live="polite"`), in a group labelled "Zoom". Props: `zoom` and `onZoom(delta)`. At a limit, where `zoomBy` (`axis.ts`, also the reducer's clamp) would not move, a button is `aria-disabled` rather than `disabled` (**Deviation**): it stays focusable, is announced as unavailable and is drawn dimmed through Panda's `_disabled`, which matches `aria-disabled="true"`. A native `disabled` button would drop keyboard focus to the page the moment a press reached the limit. The button reports every press and the reducer ignores one past the limit: while a zoom plays, `zoom` is still the level it is leaving, so at 1× a − pressed right after + is the way back, not a press past the limit.

### 4.7 Palette demo page

`PalettePage` holds `palette: Hsl[]` and `pickerOpen: boolean` signals. It renders the card grid (swatch, `toCss`, `toHex`) and the floating + button. While the picker is open it renders `HslPicker` full screen with `initialColor` set to the last palette entry; `onConfirm` appends and closes, and `onCancel` closes. Persistence: [§9](#9-state-and-persistence).

## 5. Interaction and input handling

Pointer and wheel handlers live in `useGestures.ts` (a function that takes the transition controller and returns a ref for each element that takes gestures; a ref registers the listeners and removes them on cleanup) and call the pure helpers in `src/hsl/gestures.ts`. Double-click and the keys are `FaceGrid`'s own. Drags and pinches start tracked transitions; everything else starts triggered ones ([§6](#6-animation)).

### 5.1 Pointer swipe

- Turns and pinches start on the grid only (patches and peek strips), never on the ceiling, panel, zoom control or confirm button. The panel drag has its own listeners on the ceiling and the open panel's label and swatch ([§6.4](#64-panel-drop)). Both have `touch-action: none` so the browser doesn't pan or scroll, and `user-select: none`.
- The grid's listeners are registered on the still container of both faces (the "stage"), which filters by where the input starts. During a turn the outgoing face has rotated away and the incoming one is `inert`, so input would miss the grid: a second quick swipe would pan the page. While a turn runs, the filter is the grid's resting box; otherwise it is the element under the pointer. The filter is for the finger that starts a gesture: a second one joins from anywhere on the stage, so a wide pinch may end off the grid, and the element it lands on, such as the ceiling, doesn't get it.
- Moves and releases are listened for on the document, since a mouse can leave the grid before the slop, when nothing is captured yet. A move with no button held means the release got lost, and counts as a cancel: otherwise hovering would turn the cube, or a transition would stay tracked and block all triggered input.
- A pure reducer, `pointerGesture(state, event)`, tracks the active pointers through `pointerdown`, `pointermove`, `pointerup` and `pointercancel`. It returns `{ state, events }`, since one input can mean two things (a turn cancelled and a pinch begun). It emits `turnStart` once a one-pointer drag passes a 10 px slop and locks its dominant axis into a `TurnDirection` (drag left → `"right"`, so the face from the right comes in; drag up → `"down"`; a diagonal tie is horizontal), then `turnProgress` on each move, and `turnEnd` with the release velocity (`velocity` of the last 100 ms, px/ms toward the target). Distances are px along the locked direction from where the pointer went down; the wiring divides them by the face size. A lift before the slop emits nothing, so it stays a click.
- **Drag vs. click**: once a drag passes the slop, the listening element calls `setPointerCapture`, so `pointermove` and `pointerup` keep arriving after the pointer leaves the grid and the drag always settles. A one-shot capture-phase listener on the same element swallows the `click` that follows, so the patch under the finger isn't picked; it ignores clicks with `detail === 0` (keyboard-generated), and is disarmed on the next `pointerdown` or 300 ms after `pointerup`, whichever comes first, in case the browser sent no click. Capture starts only after the slop, so taps keep their normal click target.
- `pointercancel` settles the tracked transition as a cancel.

### 5.2 Wheel and Shift + wheel

- One `wheel` listener for the grid (on the stage, [§5.1](#51-pointer-swipe)), added with `addEventListener(…, { passive: false })` and removed on cleanup, so it can `preventDefault()` page scrolling.
- A pure reducer, `wheelGesture(state, { dx, dy, shift, time }) → { state, action | null }`, groups events into **gestures**. A gesture ends after 150 ms with no wheel events. Within one gesture, deltas accumulate until one axis passes 30 px, which emits exactly one action; the rest of the gesture is ignored. That covers trackpad inertia (requirements: _at most once_). A gesture keeps the mode (turn or zoom) of its first event. Deltas are px: the wiring converts line-mode deltas (`deltaMode` 1, Firefox's mouse wheel) before calling it.
- With `shift`, the action is `zoom`, using `dy || dx` because macOS turns Shift + wheel into horizontal deltas; scrolling up or left zooms in. Without `shift`, the action is `turn`, with the same direction mapping as swipes. Ctrl counts as Shift (`shift` is `shiftKey || ctrlKey`): browsers report a trackpad pinch as wheel events with `ctrlKey` set, which would otherwise zoom the page.
- A scroll that starts off the grid stays the page's until it pauses for 150 ms, even when it brings the grid under the pointer: a passive `wheel` listener on the document, and the stage's own, note when events land elsewhere.

### 5.3 Double-click

`dblclick` on a patch starts a `zoom` with `delta: e.altKey ? -1 : 1`. The two `click`s before it have already picked the patch, and a pick never moves the window ([§3.4](#34-grid-lattice-window-and-zoom)), so both clicks land on the same color. The edge rule's re-lay after a pick waits for the double-click interval (500 ms, the usual system default, which a page can't read) for the same reason, and is dropped when a double-click arrives: the zoom lays the lattice anyway, and a zoomed-in selection near an end anchors on it.

### 5.4 Pinch-to-zoom

A swipe is a one-pointer gesture, so pointer events from a pinch are never classified as one.

- When a second pointer goes down, `pointerGesture` turns the gesture into a pinch for the rest of its life. No swipe is classified, even after one finger lifts, and the click after it is swallowed as in [§5.1](#51-pointer-swipe). If a one-finger turn is already tracking, it cancels and settles back, and the pinch starts from there. A third pointer is ignored.
- `pinchProgress(anchor, distance)` turns the pinch into tracked zoom progress, one level per doubling of the distance between the two pointers ([§6.3](#63-zoom)).
- Zoom stays centered on the selection (requirements: _Zoom centers on the selected color_); the pinch midpoint is ignored.
- Events: `pinchStart { delta }` when the direction locks, `pinchProgress { progress }` (toward the locked direction, 0 to 1), `pinchLevel { delta }` when a level commits, and `pinchEnd { progress, cancelled }`.
- The tracked zoom settles, by progress, when either of the two pointers lifts or is cancelled: with one pointer left there is no distance to track. The gesture itself ends when the last pointer lifts or is cancelled; until then it stays spent, classifying nothing.

### 5.5 Keyboard

In the grid (**Proposed**, resolving the requirements' _Keyboard turning_ question):

| Key           | Action                                                         |
| ------------- | -------------------------------------------------------------- |
| Arrow keys    | `move` to the neighbouring patch (scrolls at edges)            |
| Shift + Arrow | `turn` in that direction                                       |
| `+` / `-`     | `zoom` in / out (`=` and `_` too, so Shift doesn't matter)     |
| Enter / Space | `pick` (the focused patch is already selected; kept for habit) |

Shift + Arrow only applies while focus is in the grid, so it cannot clash with the depth slider's own arrow keys. Its direction names the side the new face comes from, as tapping that side's peek strip does: Shift + Right turns `"right"`. Up is toward the top row, the y maximum, so a plain Arrow Up is `move` with `dy: 1`. After a turn, focus stays on the grid's marked patch. With Ctrl, Meta or Alt held the grid takes no key, so page zoom (Ctrl/Cmd + `=`/`-`) and history shortcuts (Alt + Arrow) stay the browser's.

## 6. Animation

Turn, zoom, the panel drop and the edge rule's re-lay are **transitions**: each moves the picker from its current state to a target state. Every transition plays in one of two modes (**Proposed** terms):

- **Triggered**: a click, key, wheel gesture or double-click starts it, and it plays to the end on its own.
- **Tracked**: a drag or pinch drives its progress directly, from 0 (the current state) to 1 (the target). When the finger lifts, the transition **settles**: it either **commits** (plays on to 1) or **cancels** (plays back to 0).

| Transition | Triggered by                                                          | Tracked by                                                              | Tracked progress                                                                   | Base duration |
| ---------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------- |
| Turn       | Peek strip, Shift + Arrow, wheel                                      | One-finger drag on the grid                                             | Drag distance along the locked axis ÷ face width (horizontal) or height (vertical) | 500 ms        |
| Zoom       | Zoom buttons, double-click, `+` / `-`, Shift or Ctrl + wheel          | Pinch on the grid                                                       | `log2(pointer distance ÷ anchor distance)`, one level per doubling                 | 320 ms        |
| Panel drop | Ceiling click, Done button, Escape                                    | Drag down from the ceiling; drag up on the open panel's label or swatch | Drag distance ÷ panel height                                                       | 420 ms        |
| Re-lay     | Edge pick (after the double-click interval), arrow onto an edge patch | —                                                                       | —                                                                                  | 200 ms        |

### 6.1 Transition controller

- `src/picker/transition.ts` (`createTransitions`) holds one transition at a time: its action, its progress, and whether a finger tracks it or where it is playing to. The target is `pickerReducer(view(), action)`: because the reducer is pure, it is known before anything moves, and a pick made meanwhile shows in it. `HslPicker` sends every action through the controller's `dispatch`, renders the previews its `active()` asks for, and hands it the elements to move by part name (`partRef`).
- A gesture drives it with `begin(action)`, `progress(p)`, and `end(velocity, extent)` or `cancel()`. `begin` returns whether it accepted: it refuses while another gesture tracks a transition, and the refused gesture must not call the rest. `extent` is the px that make up progress 1, the face or panel size, and a pinch passes neither.
- The state changes on commit, not at the start. While a transition runs, `HslPicker` renders both states: the target face beside the current one for a turn, the target grid over the current one for a zoom, and the panel for a drop. `target` is a preview for rendering only: its elements are `inert` and `aria-hidden`, so they never take focus, clicks or screen-reader attention. On commit the controller applies `pickerReducer(currentState, action)` to the state at that moment, so picks, moves and depth changes made during the transition survive; on cancel it drops the preview. A re-lay is the exception ([§6.5](#65-re-lay)). Both read `view()` (§4.1), so controlled mode previews the parent's value.
- Frames are pure functions of progress in `src/hsl/motion.ts`: `turnFrame(direction, face, p)`, `zoomFrame(delta, marks, p)`, `dropFrame(size, p)` and `relayFrame(marks, p)` return the whole pose of each animated element at progress `p`: its transform and opacity, and the transform origin or hidden backface it needs. `face` and `size` are layout sizes in px, and `marks` is where each grid has the selection. Frames are linear in `p` on each side of 0.5, and `progressStops` puts a keyframe there, so playback passes through the frames a finger would. The `Picker/Motion` stories scrub them.
- **Tracked**: each `pointermove` sets the progress, and the next animation frame writes `frame(p)` to the elements' styles. Progress maps linearly to the finger, with no easing.
- **Triggered and settling**: one `element.animate(frames, { duration, easing })` per element, with a keyframe at each of `progressStops(from, to)`, from the current progress to 0 or 1. The duration is the base duration × the distance left, at least 120 ms, so a nearly finished drag settles quickly. A triggered transition eases with `cubic-bezier(.2, .7, .2, 1)`.
- **Spring settle**: a settle eases with a critically damped spring that starts at the finger's velocity, so a flick carries into the motion. `settleTiming` samples it into a CSS `linear(…)` easing; a browser without `linear()` (before Chrome 113, Firefox 112, Safari 17.2) gets the triggered curve. The spring never passes its end, so a hard flick can't turn a face past flat, and a release that was moving away starts from rest. It takes the velocity as progress per ms, so ending a tracked transition needs the face or panel size as well as the px/ms that `settle` reads.
- **Settle rule**: a pure `settle(progress, velocity)` returns `"commit"` or `"cancel"`. A fling decides by its direction: at least 0.5 px/ms toward the target commits, even from a small progress, and the same speed back cancels. Otherwise it commits when progress ≥ 0.5. `velocity(samples)` in `gestures.ts` reads the pointer samples of the last 100 ms. A pinch settles by progress alone.
- **Interruption**: another transition that arrives while one plays or settles finishes it at once, applying its commit or cancel, and then starts. Picks, plain moves and depth changes don't interrupt, and neither does input that would change nothing where the running transition is heading: a triggered zoom past the last level, or the re-lay of a grid that is being replaced. The panel's action is `setExpanded`, not a toggle, so a second Escape doesn't reopen a closing panel. Triggered input (keys, wheel, buttons) during a tracked drag is ignored, a re-laying arrow key included; picks and plain moves still apply. An edge pick's re-lay that comes due then waits until the transition ends, and is dropped if that replaced the grid.
- **Reduced motion** (**Deviation**: the requirements disable these animations outright): triggered transitions and settles apply instantly, with no `animate()`. A tracked transition shows no rotation, scaling or drop: the target cross-fades in as the finger moves, so the gesture still works and commits the same way, without 3D motion. Any CSS transitions use Panda's `_motionReduce` condition.
- The ceiling's static tilt is plain CSS.

### 6.2 Turn

- Past a 10 px slop, a one-finger drag locks its dominant axis and direction ([§5.1](#51-pointer-swipe)). Dragging back past the start holds progress at 0; it never switches to the opposite turn mid-drag.
- `turnFrame`: both faces rotate about the cube's center, half a face width (left and right turns) or height (up and down) behind them, so the two share an edge, under `perspective(1200px)`. The pivot is a pair of `translateZ` around the rotation, not a z in `transform-origin`, which would move the perspective too and enlarge a face at rest. The current face goes from flat to `rotateY(∓90deg)` (`rotateX` for up and down) and fades 1 → 0.2; the target face goes from `rotateY(±90deg)` to flat and fades 0.2 → 1. Both have `backface-visibility: hidden`: near either end the turned-away face is seen from inside the cube.
- A committed turn collapses the panel, per the reducer rule.
- Mid-turn the cube is wider than the picker, so the picker's root clips it (`overflow: clip`); otherwise it would paint over, and scroll, the page.

### 6.3 Zoom

- `pinchProgress(anchor, distance)` returns `log2(distance / anchor)`: positive zooms in, negative zooms out. The anchor starts as the distance when the second pointer goes down. The direction locks once the progress passes ±0.1; after that, pinching back past the anchor holds at 0, as a drag does, so the target never flips. When progress reaches ±1, that level commits, the anchor resets to the current distance and the direction unlocks, so one pinch can travel several levels and turn back (in two levels, then out one); each level is a tracked transition of its own.
- At a zoom limit, progress is damped to at most 0.15 and always cancels: a rubber band that shows there is no further level. `pinchProgress` doesn't know the zoom level; the damping belongs to the wiring and the transition controller.
- `zoomFrame`, with each grid's origin at its own marked patch's center: zooming in, the current grid scales 1 → 2 and fades out while the target grid scales 0.5 → 1 and fades in. Zooming out mirrors it (1 → 0.5, and 2 → 1). A zoom re-centers the grid, so the mark usually changes patch; both grids slide by that shift, as in a re-lay, to keep the two marks together.
- The grids zoom and slide inside the grid's own window: its cell in the plane clips them 6 px out, enough for the mark's focused outline and short of the strips.

### 6.4 Panel drop

- Dragging down from the ceiling opens the panel; dragging up on the open panel's label or its swatch closes it. The label alone would not do: it sits so near the top of a phone's screen that a slow drag can't reach half the panel's height. The slider never starts a drag, so it keeps its own pointer handling. A drag in any other direction does nothing, but is still no click.
- The ceiling swings down into the panel like a hatch; the two are never at rest on screen together. `dropFrame` starts from the ceiling's pose: at progress 0 the panel layer has the ceiling's tilt (`rotateX(-58deg)` in the ceiling's perspective, hinged at its edge) and the ceiling's size in its row, and at progress 1 it is flat, with no transform, over the ceiling's row and the grid region. During the transition only that layer shows: the ceiling is hidden as it starts, and the layer carries the ceiling's gradient, which cross-fades into the panel's contents over the second half. Closing plays the same frames backward and ends with the ceiling back.
- A drag past the slop captures the pointer and swallows the click, as in [§5.1](#51-pointer-swipe), so the ceiling's click doesn't open the panel after a cancelled drag.

### 6.5 Re-lay

- Triggered only, by the edge rule ([§3.4](#34-grid-lattice-window-and-zoom)). Its state applies at the start, and the old grid is the preview that animates out: an arrow key that re-lays also changes the selection, so waiting for the end would let Confirm return the old color. `relayFrame(marks, p)`: the current grid slides as many patches as the selection's column or row moves, toward the middle, and fades out while the re-laid grid slides in from the opposite offset and fades in, so the selected color appears to travel to its new patch. Focus follows the marked patch, as after a turn or zoom ([§4.4](#44-facegrid-and-patches)).
- Under reduced motion it applies instantly, like the other triggered transitions.

## 7. Styling

- **Tokens** (`panda.config.ts`, `theme.extend`): semantic color tokens for the picker's UI in two **schemes**, light and dark, switched by a `data-scheme` attribute on the picker root through a custom Panda condition, `_schemeDark` (`[data-scheme=dark] &`). Light is the base value, so the dark values are declared on the `[data-scheme=dark]` element and inherited inside it. The scheme colors come from `SCHEME_COLORS` in `src/hsl/theme.ts`, which `tintedSurface` and the contrast tests also read, so the hex values below are written once. Font tokens `body` and `mono`.

| Token                     | Light scheme | Dark scheme | Use                                                                                           |
| ------------------------- | ------------ | ----------- | --------------------------------------------------------------------------------------------- |
| `picker.ground`           | #E7E7E4      | #1C1C1B     | Page background, before tinting                                                               |
| `picker.surface`          | #F5F5F3      | #262624     | Face card and panel, before tinting                                                           |
| `picker.ink`              | #1A1A19      | #F2F2EF     | Text, selection-mark outlines, pattern                                                        |
| `picker.muted`            | #595955      | #A8A8A2     | Secondary text, at least 4.5:1 on the tinted surface                                          |
| `picker.line`             | #D6D6D2      | #3A3A37     | Borders                                                                                       |
| `picker.inkOnColor.dark`  | #1A1A19      | #1A1A19     | Text on patches, swatch and confirm button when `contrastInk` says dark; same in both schemes |
| `picker.inkOnColor.light` | #FFFFFF      | #FFFFFF     | The same when `contrastInk` says light                                                        |

- **Adaptive scheme** (**Proposed**): the face's colors range from near-white to near-black, so no single surface works. A pure `screenScheme(colors, previous)` in `src/hsl/theme.ts` takes the colors on screen (the grid's, from `faceColors`) and returns the scheme: **dark** when their mean lightness (CIE L\*) is above 55, **light** when below 45, otherwise the previous scheme. The 10-point band stops it flickering as the user moves through mid tones. It is a memo over the displayed state, so it follows every pick, move and depth step, and each committed turn or zoom; it never reads a transition's preview, so it doesn't change mid-transition.
- **Tint**: `screenScheme` also returns a tint `{ hue, amount }`, the circular mean of the on-screen hues weighted by HSL chroma, `s · (1 − |2l − 1|)`. Its amount, up to 8%, is the mean chroma scaled by the mean's resultant length (`8% · |Σ cᵢ·uᵢ| / n`), so evenly spread hues (as on the starting 1× Hue axis) give no tint; below a resultant of 0.1 the tint is none. Weighting by chroma rather than saturation is a **Deviation** (raised in `picker/theme`): near black and white a color can have S = 100 and still look gray, and saturation weighting would tint the surface toward a hue nobody sees. `tintedSurface(scheme, tint)` returns `{ ground, surface }`: the scheme's ground and surface mixed in sRGB (like `color-mix(in srgb, …)`) toward `hsl(tint 100% 50%)` by the tint's amount, as hex. They are passed as `--ground` and `--surface` (see Runtime colors). Computing them in JS means the contrast tests check exactly the colors painted. Ink, muted and line come from the scheme tokens alone, so text contrast doesn't depend on the tint; at full tint the worst case is 4.85:1 (light, muted on ground, blue) and 5.08:1 (dark, muted on surface, yellow).
- **Scheme changes** cross-fade `background-color` and `color` over 300 ms, instantly under reduced motion. `src/picker/surface.ts` exports the `ground` and `surface` classes that carry this, the tinted backgrounds (falling back to the untinted tokens when `--ground` / `--surface` aren't set) and the texture; components compose them with `cx`.
- **Texture** (**Proposed**): a dot pattern on the surface (face card and panel, not the ground), pitched at the patch spacing (`patch` + `patchGap`: 52 px at the token's 48 px, narrower on the face card, whose patches follow its width) so the dots sit in the gaps between patches, like graph paper. Each dot is 1.5 px in the scheme's ink at 7% opacity, so it follows the scheme. It is one static `radial-gradient` background with `background-size` of one patch plus one gap, a dot at the center of each tile, offset by `--texture-origin` (a `background-position`). It is dropped under `prefers-contrast: more`. `surface.ts` keeps it apart from the surface color, as the `texture` class. On the face card it is drawn by a layer inside the plane (strips and grid) that reaches `100vmax` past it on every side, behind the card's content and clipped by the card ([§4.2](#42-pickerface)); its `--texture-origin` is that reach plus the strip's thickness, the strip-to-grid gap and half a patch, so a tile's center lands in the first gap between patches. Anchoring the layer to the plane keeps the dots aligned wherever the labels and the ceiling put the grid, with no measuring. The depth panel carries the texture on itself, unaligned.
- **Ink on colors**: text on a patch, swatch or confirm button picks `picker.inkOnColor.dark` or `.light` with `contrastInk`, through the `inkOnColor[contrastInk(c)]` class map in `src/picker/surface.ts`; text on the surface uses the scheme's ink. The two `picker.inkOnColor` tokens are built from `INK_ON_COLOR` ([§3.1](#31-color-types-and-conversions)).
- **Fonts** (**Proposed**): IBM Plex Sans (400, 500, 600) and IBM Plex Mono (400, 500) via the `@fontsource/ibm-plex-sans` and `@fontsource/ibm-plex-mono` dependencies, imported in `src/fonts.ts`, which both `src/index.tsx` and `.storybook/preview.ts` import. They are self-hosted, versioned and work offline, unlike a Google Fonts link.
- **Runtime colors**: Panda extracts styles at build time, so per-selection values are passed as CSS custom properties on the element's `style` and consumed by static styles: `style={{ "--selection-color": toCss(c) }}` with `css({ bg: "var(--selection-color)" })`. The same applies to `--ceiling-gradient`, `--marker-top`, `--track-gradient`, `--ground` and `--surface`. No runtime value is ever interpolated into `css()`. Patch colors are the exception: CSS computes them ([§7.1](#71-patch-colors-in-css)).
- **Recipes**: colocated `sva` (PickerFace, DepthPanel, and PeekStrip with a `side` variant), not config recipes. They are single-use and read best next to their components.

### 7.1 Patch colors in CSS

The requirements make this project a playground for front-end techniques; this is one of them. Instead of JS writing every patch's color on every change, the grid container holds the face's nine numbers and CSS math functions turn them into each patch's color. A depth drag, the picker's most frequent update, writes one custom property (the depth variable's base) on the grid container, and the only patch it touches is the marked one, whose label follows the value.

- **Container**: `faceVars(params)` (in `face.ts`) returns the nine custom properties, `--h-base`, `--h-col`, `--h-row`, and the same for `s` and `l`, as plain numbers. The grid container sets them on its `style`. Solid diffs `style` objects per key, so only values that changed are written: one on a depth step, four on a zoom, at most four on a window scroll, and up to all nine on a turn.
- **Patch**: `patchBackground(col, row)` (in `face.ts`) returns the patch's formula with its column and row written in as literals, never as custom properties:

  ```css
  hsl(calc(var(--h-base) + 2 * var(--h-col) + 3 * var(--h-row))
      calc((var(--s-base) + 2 * var(--s-col) + 3 * var(--s-row)) * 1%)
      calc((var(--l-base) + 2 * var(--l-col) + 3 * var(--l-row)) * 1%))
  ```

  The patch sets it as `style={{ background: patchBackground(col, row) }}`. The string reads no signal, so Solid writes it once, when the button is created, and never again. It goes in `style`, not `css()`: Panda extracts only literal styles at build time, and 81 strings built in a loop aren't.

- **Why it works**:
  - Hue needs no `mod`: CSS normalizes any hue angle, so a negative `--h-base` or a sum past 360 paints the wrapped hue.
  - S and L are multiplied by `1%` for the `hsl()` percentage arguments.
  - The variables are inherited, unregistered custom properties, so no `@property` is needed. The formula sits on the patch and only its inputs on the container. That split matters: a custom property's `var()` references are resolved on the element that declares it, so a `--h: calc(…)` declared on the container would be computed there and inherited as a finished number.
  - During a turn or zoom, the preview face is its own grid with its own nine properties, so both faces render at once with no extra work.
- **Precision**: CSS paints the unrounded value, which differs from the rounded `patchColor` by less than 0.05 in any channel, far below a visible difference.
- **Failure mode**: if any of the nine properties is missing, the whole `background` is invalid and the patch turns transparent. `faceVars` always returns all nine, and its test checks that.
- **Cost**: when a container property changes, the browser still restyles and repaints every patch; that was true before too. What goes away is the per-patch reactive work: no per-patch color strings or color writes, and no effect on any patch but the marked one's label. `screenScheme` still evaluates every patch's color in JS through `faceColors`, as plain math with no DOM; its mean CIE L\* is non-linear in the channels, so it can't be read off the nine numbers.

## 8. Accessibility

- Every control is a native `<button>` or `<input>`. Icon-only buttons (close, zoom, +) have `aria-label`s. Zoom buttons at a limit are `aria-disabled`, not `disabled`, so focus stays on them ([§4.6](#46-zoom-control)).
- Patch grid: radiogroup with roving tabindex and `aria-checked` ([§4.4](#44-facegrid-and-patches)). The group's accessible description lists the keys from [§5.5](#55-keyboard). Only the marked patch is labelled with its `hsl()` value; the others have positional labels (**Deviation**, [§4.4](#44-facegrid-and-patches)).
- Ceiling: a plain button; the panel replaces it while open. Once the panel has opened, focus moves to `DepthSlider`; once it has closed, to the ceiling. Neither takes focus from a control outside the depth control, and until the drop commits an opening panel is inert, so focus stays on the ceiling.
- After a turn, a visually hidden `role="status"` region (polite) announces the new face ("_Slider: Hue. Grid: Lightness by Saturation._", `faceAnnouncement`). It starts empty, so nothing is announced on open.
- Focus order: close → ceiling → top strip → left strip → grid → right strip → bottom strip → zoom out → zoom in → confirm. While the panel is open: close → slider → zoom out → zoom in → Done → confirm.
- Text on colored surfaces uses `contrastInk`. Neutral text tokens meet 4.5:1 on their grounds.
- Storybook's a11y addon (already installed) runs on every picker story.

## 9. State and persistence

- Picker state is local to `HslPicker` and starts fresh each time it opens.
- **Palette persistence** (**Proposed**, resolving the requirements' _Persistence_ question): `localStorage` under the key `colors-lab:palette:v1`. `storage.ts` separates pure `parsePalette(json: string | null): Hsl[]` (validates each entry, applies `roundHsl`, drops invalid ones, returns `[]` on bad input) and `serializePalette(p: Hsl[]): string` from thin `loadPalette()` / `savePalette()` wrappers. The wrappers catch storage errors (private mode, quota) and fall back to an in-memory palette.
- With an empty or unreadable store, the page starts with no colors and the picker opens with the default initial color.

## 10. Testing strategy

**Unit tests (Vitest)** for every `src/color/` and `src/hsl/` module and `palette/storage.ts`. Key cases:

- `color`: rounding at 0.05 boundaries; `359.96 → 0`; hex for known colors; `relativeLuminance` of black, white and mid gray; `contrastInk` against known WCAG pairs; `chroma` across lightness; `mixRgb` endpoints and midpoint; `cieLightness` at 0, 1, L* 50 and below its linear threshold; `contrastRatio` of black on white.
- `cube`: the six-face loop; `turn` twice returns the original; every direction maps to the right axis.
- `axis`: `layLattice` runs hue through the selection at the nominal step; S/L run through the selection and one end with `step ≤ d₀` (S 64 at 1×: 0, 21.3, 42.7, 64, 85.3), and a selection on the nominal grid gives the nominal grid back (`[0, 25, 50, 75, 100]` and the 7-value equivalent); the end choice (an end closer than `d₀/2` never anchors, then an end the laid window shows, then the larger step, ties to 0) and a forced `end`; `onLattice` rejects an S/L end that isn't a lattice value; `edgeRelay` doesn't fire when the end is a lattice value one step past the edge (stored 8.3 on a step of 8.33) or closer than `d₀/2` to the selection; windows at the S/L ends stay inside 0–100; hue wraps (selection 350° at 1×); `onLattice` after rounding, including a value ending in 5 in the hundredths (S 18.75 stored as 18.8); no drift at zoom 4; a `selected` outside the window from `center` re-centers on it; `normalizeHue(first + i · step)` matches `values[i]` after rounding the way `roundHsl` rounds the channel (not with exact equality: the sums differ in the last bits), including across the hue wrap; other patch counts (n = 3, 4 and 9), where an even n puts the center one patch past the middle.
- `face`: selection mark placement, top row is the y maximum, `PEEK_TURN`, ceiling stops max-first. `patchColor(faceLayout(…).params, col, row)` equals the test file's reference grid (built from `axisWindow` directly) at every cell, for all six faces, every zoom level, selections at S/L 0 and 100 and hue windows across 0/360. `faceVars` returns all nine properties; `patchBackground(2, 3)` matches a snapshot.
- `state`: every action; turn collapses the panel; zoom clamps; `move` scrolls the window at its edges and stops at S/L 0 and 100; a patch `pick` never moves the window, and an off-lattice one is re-laid; a host value on the lattice but off the window keeps the window it shows; `turn` and `zoom` re-center it; stored values are always rounded; `pick` and `move` keep the lattice except through the edge rule, `turn` and `zoom` lay it from the selection; the edge rule: a `move` onto an edge patch less than a step from an S/L end lays the lattice on that end, a `move` past the last lattice value lands on an end that isn't a patch, `reachEnd` does the same after a pick, returns the same object when the end is a whole step or more away, and does nothing once a turn, zoom, move or other pick changed the grid.
- `gestures`: slop and axis lock; dragging back holds at 0; a second pointer turns a gesture into a pinch for good, and `pointercancel` ends it; `pinchProgress` is log2, re-anchors at each level and locks its direction past ±0.1; `velocity` over the 100 ms window; wheel gestures (one action per burst, the 150 ms reset, Shift with `dx` only, Ctrl + wheel zooms).
- `motion`: frames at progress 0 and 1 match the resting states; `settle` at 0.5 and for flings both ways.
- `transition` (`src/picker/`, with a fake `element.animate`): the state changes when a transition ends; a pick during one survives; interruption, and what doesn't interrupt; tracked progress once per animation frame; commit, cancel and flings; the zoom rubber band never commits; the re-lay's state applies at once; reduced motion and no `element.animate` are instant.
- `theme`: scheme thresholds and the hysteresis band; circular hue mean across 0/360; chroma weighting, so near-black and near-white colors barely tint; grays and evenly spread hues give no tint; ink and muted keep 4.5:1 on the tinted surface for every hue in 15° steps, in both schemes, at full tint.

**Component tests** (`@solidjs/testing-library`, jsdom), driven by user-level events:

- `FaceGrid`: one Tab stop; arrows move `aria-checked` and `document.activeElement`; exactly one radio is always checked; an edge pick dispatches `reachEnd` after the double-click interval, and a double-click cancels it; Shift + Arrow dispatches a turn; clicking a patch picks `patchColor` of its position; only the marked patch has an `hsl()` label. A `MutationObserver` on the patches sees only the marked patch's `aria-label` change on a depth change, and changes on only the old and new marked patch on a mark move. jsdom doesn't evaluate `var()` or `calc()`, so painted colors are checked in Storybook (below).
- `DepthControl` / `Ceiling` / `DepthPanel`: one or the other on screen (the hidden ceiling out of the accessibility tree, the covered grid region inert), focus moving into the panel and back (Escape) but not stolen by a close from elsewhere, one gradient for the ceiling and the slider track, `DepthSlider` reporting numbers and its key steps.
- `PeekStrip` / `ZoomControl`: each strip is labelled with its turn, calls `onTurn` with its direction and shows no colors, only an `aria-hidden` chevron. Zoom buttons call `onZoom(±1)`; at a limit a button is `aria-disabled`, a press changes nothing and it keeps focus.
- `HslPicker`: Done shown only while the panel is open, closing it by click or Escape with focus back on the ceiling; a region named by its title; `DEFAULT_COLOR` with no initial color; confirm calls `onConfirm` with the rounded selection (359.96 → 0); cancel calls `onCancel`; `onChange` fires on a pick but not when the selection stays. Controlled: a pick calls `onChange` but the selection mark moves only when `value` changes, a new `value` from the parent moves it, and an off-lattice `value` is laid onto the grid as a patch. The tabbable controls, all `tabindex` 0, are in the §8 order; the status region is empty on open and names the new face after a strip turn; the scheme follows the grid (dark at L 90, light at L 20) and flips on a depth step across the band. Double-click zoom is wired, and tested, in `picker/gesture-wiring`.
- `useGestures`, through `HslPicker` with synthetic events and mocked sizes: drags, pinches and panel drags commit or cancel, the click after a drag is swallowed once, lost releases, a refused second gesture, and the wheel. jsdom has no layout, capture or hit testing, so recognition and the settle rule are covered by the pure `pointerGesture`, `pinchProgress` and `settle` tests, and the feel by hand on real devices.

**Storybook** stories (with the a11y addon): `FaceGrid` on all six faces, at each zoom level and in the dark scheme, with a play function that compares a few patches' computed `background-color` (a real browser evaluates the CSS formula) against `toHex(patchColor(…))`, within one 8-bit step per channel; a selection at S = 0 and at S = 100; an S/L grid re-laid on 100 after an edge pick; `Ceiling` on lightness and hue depth, in both schemes; `DepthControl` closed and open; the four `PeekStrip`s around a `FaceGrid`, wired to the reducer, with a play function checking each strip's label and one turning from a strip; `ZoomControl` at 1×, 4× and 16×, and keeping focus at the limit; `PickerFace` composed (also zoomed, with hue on the slider and in the dark scheme), with a play function comparing every patch's painted color with `patchColor`; `HslPicker` uncontrolled, controlled (a parent echoing `onChange`), starting dark, and pressing Tab through the §8 order, with play functions checking that the marked patch and the confirm button are painted with the selection; `PalettePage` empty and populated.

## 11. Open questions carried from requirements

| Question                  | Status in this spec                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pinch-to-zoom             | In scope ([§5.4](#54-pinch-to-zoom)). A swipe is one pointer and a pinch two, so they don't conflict.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Opposite swipe directions | Settled by the requirements: same swap; direction only affects the animation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Coarse hue at 1×          | Kept as specified: 40° steps on the 9 × 9 grid. Revisit after hands-on testing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Keyboard turning          | **Proposed**: Shift + Arrow within the grid ([§5.5](#55-keyboard)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Persistence               | **Proposed**: `localStorage` with a versioned key ([§9](#9-state-and-persistence)).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Desktop layout            | **Open**: the picker is at most 430 px wide (patches about 29 px). Whether it grows on desktop, with larger patches or more of them, is to be decided.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Tint weight               | **Deviation**: the tint is weighted by HSL chroma, not saturation, so near-black and near-white colors (S = 100 but gray to the eye) barely tint the surface ([§7](#7-styling)). Raised in `picker/theme`.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Fonts                     | **Proposed**: `@fontsource` packages ([§7](#7-styling)). Raised by this spec.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Surface texture           | **Proposed**: a dot grid at the patch spacing ([§7](#7-styling)). Alternatives are film grain (an SVG noise filter) or fine ruled lines. Raised in review.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Patch labels              | **Deviation**: only the marked patch is labelled with its `hsl()` value; the others have positional labels, so no label changes per patch ([§4.4](#44-facegrid-and-patches)). Raised in review.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Window anchoring          | **Decided** in `cube/model`, and a **Deviation**: the requirements settle this as a window centered on the value nearest the selection, and this spec overrides them with a stored window center, so a pick never moves the grid ([§3.4](#34-grid-lattice-window-and-zoom)). Keeping the window still is what makes double-click, the selection mark's travel and the keyboard edges work. Centering on the selection was built and reversed: it pins the selection mark to the middle of the grid and slides the colors underneath, because a hue window re-centers at every zoom level and an S/L one whenever it is not clamped at 0 or 100. |
| Grid values               | **Decided** in design review: the lattice runs through the selection, and for S and L through one range end, with even steps ([§3.4](#34-grid-lattice-window-and-zoom)). The selection is always a patch, which removes the approximate mark and its accessibility rules. Replaces fixed patch values per zoom level. The far S/L end is reached by the edge rule.                                                                                                                                                                                                                                                                              |

## 12. Task breakdown notes

Candidate tasks for `/tasks:tasks-setup`, in dependency order. Each is shippable on its own, with tests and, for components, a story.

1. **Color core**: `src/color/hsl.ts` and tests.
2. **Cube, lattice and face data**: `cube.ts`, `lattice.ts` (now `axis.ts`), `face.ts` (including `faceLayout`, `patchColor`, `faceVars`, `patchBackground`) and tests. Depends on 1.
3. **Picker reducer**: `state.ts` and tests. Depends on 2.
4. **Gesture classifiers**: `gestures.ts` and tests: `pointerGesture`, `pinchProgress`, `velocity()` and the wheel reducer. Depends on 3.
5. **Theme, schemes and fonts**: `panda.config.ts` (two schemes, the scheme condition), surface pattern, font packages, `theme.ts` and tests. Depends on 1.
6. **FaceGrid**: radiogroup, roving tabindex, keyboard, selection mark on `aria-checked`, patch colors in CSS ([§7.1](#71-patch-colors-in-css)), labels only on the marked patch, stories. Depends on 2, 3, 5.
7. **Ceiling, DepthPanel and DepthSlider**: stories, focus handling. Depends on 2, 3, 5.
8. **PeekStrip and ZoomControl**. Depends on 2, 3, 5.
9. **PickerFace and HslPicker composition**: confirm/cancel, live region. Depends on 6, 7, 8.
10. **Transitions and animations**: `motion.ts`, `transition.ts`; triggered and tracked modes, settling, turn, zoom, panel and re-lay frames, reduced motion. Depends on 9.
11. **Gesture wiring**: `useGestures.ts` (tracked drag and pinch, panel drag, wheel, dblclick). Depends on 4, 9, 10.
12. **Palette page and persistence**: `PalettePage.tsx`, `storage.ts`, replace `App.tsx`, remove `Slider.tsx` with its story and tests. Depends on 9.

Task 1 comes first; 2 and 5 can then run in parallel, and once 3 and 5 land, tasks 4, 6, 7 and 8 can run in parallel too.
