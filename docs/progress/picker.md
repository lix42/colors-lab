# HSL Cube Picker — picker Progress Log

Execution log for the `picker` epic: what was done and how, key decisions, what
works, what doesn't. Task status lives in each task file's frontmatter; this file is
the narrative beside it. Append entries (`tasks log <id> "…"`); don't rewrite earlier ones.

## Epic summary

- **theme:** IBM Plex Sans/Mono load app-wide from `src/fonts.ts` (imported by
  `src/index.tsx` and `.storybook/preview.ts`); use the `body`/`mono` font
  tokens. Picker colors are `picker.*` semantic tokens, switched by
  `data-scheme="dark"` on an ancestor. Text on an arbitrary color uses
  `inkOnColor[contrastInk(c)]` from `src/picker/surface.ts`. sRGB helpers
  (`hexToRgb`, `mixRgb`, `contrastRatio`, `cieLightness`…) live in
  `src/color/rgb.ts`.
- **depth-panel:** `src/picker/surface.ts` also exports `focusRing`, the
  shared keyboard focus style for picker buttons. `DepthControl` (ceiling +
  panel + the grid region as children) is the unit PickerFace uses; mount it
  rather than `Ceiling` / `DepthPanel` directly.
- **face-grid:** `FaceGrid`'s `dispatch` must return the state the action left
  (the edge rule's `reachEnd` needs it). New pure helpers other components can
  use: `initialPickerState(initial, face, zoom)`, `reachesEnd`,
  `gridKeyAction(event)` (null with Ctrl/Meta/Alt) in `state.ts`;
  `patchIndex` / `patchPosition` in `face.ts`; `gridLabel` in `depth.ts`.
- **peek-zoom:** patch size and gap are Panda tokens `sizes.patch` (48px) and
  `spacing.patchGap` (4px); the grid, the strips and the surface texture all use
  them, so change them there. `PeekStrip` and `ZoomControl` take callbacks
  (`onTurn`, `onZoom`), not `dispatch`. Pure helpers: `PEEK_TURN` and
  `peekCellPositions` in `face.ts`; `turnLabel` in `depth.ts`; `MIN_ZOOM`,
  `MAX_ZOOM`, `zoomBy` (the reducer's clamp) and `zoomLabel` in `axis.ts`.
  Stories check painted colors with `expectPainted` (`src/picker/expectPainted.ts`).

## theme

**Status:** done
**Updated:** 2026-12-12

- 2026-10-19: filed. Goal: Panda light/dark schemes, surface texture, fonts, theme.ts (screenScheme, tintedSurface)
- 2026-10-20: plan revised: screenScheme's colors come from faceCells, since patches are painted by CSS (spec §7.1).
- 2026-10-20: plan revised after review: screenScheme is fed by faceColors(params) (patchColor at all 35 positions), not faceCells, which no longer exists (spec §3.5).
- 2026-12-12: Started. Agreed plan: sRGB helpers move to src/color/rgb.ts; SCHEME_COLORS in theme.ts is the single source for the scheme tokens; tint weighted by HSL chroma (Deviation from spec's saturation); tintedSurface = sRGB mix toward hsl(tint 100% 50%), computed in JS as hex; shared ground/surface classes in src/picker/surface.ts; fonts also imported in .storybook/preview.ts; Theme story.
- 2026-12-12: Implemented. src/color/rgb.ts holds the sRGB helpers (hsl.ts imports them; hslToRgb now exported). src/hsl/theme.ts: SCHEME_COLORS (single source for the scheme tokens; panda.config.ts imports it and INK_ON_COLOR from src/ — Panda's config loader bundles them fine), screenScheme (chroma-weighted tint, Deviation recorded in spec §7/§11), tintedSurface(scheme, tint) → { ground, surface } hex. Worst full-tint contrast: light 4.85:1 (muted on ground, hue 240), dark 5.08:1 (muted on surface, hue 60).
- 2026-12-12: Panda: condition _schemeDark = '[data-scheme=dark] &' emits the dark token values on [data-scheme=dark] itself, so the root and its subtree both get them. Gotcha: bg maps to the background shorthand — use bgColor when a texture (background-image/size/position) shares the element. token() inside string values resolves to var(--colors-…). Preset-panda has fonts.sans/serif/mono; we add body and override mono.
- 2026-12-12: src/picker/surface.ts exports ground/surface classes for later components (cx them in); --texture-origin positions the 52px tile whose center dot sits in a patch gap. Fonts in src/fonts.ts, imported by index.tsx and .storybook/preview.ts. Theme.stories.tsx (Schemes, TintAcrossHues) checked in a browser: Plex loads, computed colors match tokens in both schemes, tint reads well.
- 2026-12-12: Cleanup pass (/simplify): chroma moved to src/color/hsl.ts and cieLightness to src/color/rgb.ts (color math belongs in src/color), with direct tests (new rgb.test.ts); thresholds and ScreenScheme no longer exported; surface.ts gains inkOnColor[contrastInk(c)] so patches, swatch and confirm button share one mapping; trimmed doc comments that restated constants. For compose: memo the scheme string separately from the tint (screenScheme returns a fresh object each call), so data-scheme and the cross-fade aren't touched on every pick.
- 2026-12-12: Done. Landed: SCHEME_COLORS + screenScheme/tintedSurface in src/hsl/theme.ts (chroma-weighted tint, sRGB mix — both recorded in spec §7/§11), sRGB helpers exported from src/color/rgb.ts, picker.* semantic tokens with the _schemeDark condition, IBM Plex via src/fonts.ts, shared ground/surface/inkOnColor classes in src/picker/surface.ts, Theme story. Verified: vp check, vp test (2366), vp build, build-storybook; Storybook checked in a browser; worst full-tint contrast 4.85 (light) / 5.08 (dark). Review: 6 reviewers, only two minor docs findings, fixed. For dependents: compose sets data-scheme on the picker root and --ground/--surface from tintedSurface, and should memo the scheme string apart from the tint; NO_TINT is a shared object — don't mutate returned tints; schemes don't nest (only dark has its own selector).

## face-grid

**Status:** done
**Updated:** 2026-12-14

- 2026-10-19: filed. Goal: 5 x 7 patch radiogroup: roving focus, keyboard, ring variants, stories
- 2026-10-20: plan revised: the grid gets FaceParams, not colors; the container carries faceVars, each patch's patchBackground is written once (spec §7.1). Only the ringed patch has an hsl() label, others are positional (Deviation, spec §4.4); one createSelector drives ring, aria-checked, tabIndex and label.
- 2026-10-20: plan revised after review: the ringed patch's label follows depth steps (a MutationObserver sees only that aria-label on a depth change); positional labels count from 1; the click reads props.params.
- 2026-12-13: Started. Agreed plan: gridLabel(face, selection) in src/hsl/depth.ts; FaceGrid props { params, mark, label, dispatch } with dispatch typed (action) => PickerState (the state the action left), so an edge pick keeps it as reachEnd's after; the 300 ms edge timer is cleared by a new pick, dblclick or unmount (dblclick zoom stays in gesture-wiring); key description is a constant inside FaceGrid (aria-describedby); mark = 2px picker.ink outline offset 2px, focus-visible thickens it to 3px; focus follows the marked index when focus was in the grid; stories wired to the reducer with play functions comparing computed background-color to toHex(patchColor).
- 2026-12-13: Implemented. src/hsl/depth.ts gains gridLabel. FaceGrid.tsx: radiogroup with faceVars on the container and patchBackground written once per patch (Index over 35 positions); one createSelector over the marked index drives aria-checked, tabIndex, the cva marked variant (2px picker.ink outline offset 2px, focus-visible 3px) and the label (marked: toCss(patchColor), others 'Column c, row r'); GRID_KEYS description via aria-describedby; keys: arrows move (Up = dy 1), Shift+Arrow turn toward the side the new face comes from, +/= and -/_ zoom; an edge pick keeps dispatch's returned state and dispatches reachEnd after EDGE_RELAY_DELAY (300 ms), cleared by dblclick, a later pick or unmount; focus follows the marked index when focus was in the grid. Panda resolved the template-literal gridTemplateColumns (repeat(GRID_COLUMNS, token(sizes.12))) with the imported constant — checked in the built CSS. Tests (13): labels, one Tab stop, paint via variables, pick, arrows/turn/zoom with focus, edge timer and its cancels (fake timers), MutationObserver on depth change and mark move. Stories (Default, SixFaces, ZoomLevels, SaturationEnds, EdgeRelay, DarkScheme) wired to the reducer; play functions compare computed background-color to patchColor within one 8-bit step. Browser: all 6 stories render, axe clean, edge re-lay moves the check from column 5 to 4, painted colors match (#478FD7 at the mark), arrows/Shift+Arrow/+ keep focus on the mark. Docs: spec §4.1 (dispatch returns the state), §4.4, §5.5, §10 and module layout; compose.md.
- 2026-12-14: Simplify pass: key mapping moved to a pure gridKeyAction and the edge check to reachesEnd (state.ts, unit-tested; replaces the component's looser outer-ring isEdge, so no timer is armed where the rule can't apply); patchIndex/patchPosition in face.ts (used by faceColors, FaceGrid, stories, tests); initialPickerState takes an optional face and zoom (removes three hand-built laid-out states, incl. DepthControl.stories); the mark is styled with Panda _checked on aria-checked instead of a cva variant; backgrounds computed once per patch; story params via data-params and faceColors. Skipped: deriving the texture's 52 px pitch from the patch tokens (theme-level, outside this diff: peek-zoom/compose should keep patch 48 px + gap 4 px or move surface.ts to shared constants); composing focusRing (the outline is the mark, not just focus). Gates: vp check, vp test 2454, vp build, build-storybook; browser: mark 2px, focus-visible 3px, EdgeRelay story re-lays.
- 2026-12-14: Done. Ship review (bugs opus, tests, conventions, types, docs; one re-review round): fixed — gridKeyAction ignores Ctrl/Meta/Alt so page zoom and history shortcuts stay the browser's (now takes the KeyboardEvent as GridKeyPress); a reachesEnd hue-wrap test that couldn't fail; key tests now assert preventDefault and focus following; stale 'selection-mark variants' wording. For compose: dispatch must return the state the action left; FaceGrid's label comes from gridLabel; GRID_KEYS is the grid's description. For peek-zoom/compose: the surface texture's 52 px pitch assumes 48 px patches + 4 px gap.

## depth-panel

**Status:** done
**Updated:** 2026-12-13

- 2026-10-19: filed. Goal: collapsed ceiling button, expanded panel with vertical depth slider, focus handling
- 2026-12-12: Started. Agreed plan: pure helpers in src/hsl/depth.ts (formatDepth, depthGradient, markerTop, stepDepth); Ceiling.tsx and DepthPanel.tsx (DepthPanel + DepthSlider) take callbacks, not dispatch; arrow keys snap to the next whole number (Shift / Page Up/Down: next multiple of 10) and clamp at 0 and max (hue 359.9, no wrap); focus to the slider on mount, back to the ceiling on unmount; Slider.tsx and App.tsx stay until the palette task replaces App; Number() regression test carried over.
- 2026-12-12: Implemented. src/hsl/depth.ts: depthMax (ceilingStops now uses it), formatDepth, depthGradient (ceiling + track share it), markerTop (rounded to 0.01%; (max − value)/max avoids 43.999…%), stepDepth (works in integer tenths so float noise can't skip a step). Ceiling.tsx and DepthPanel.tsx (DepthPanel + DepthSlider) take callbacks; focus goes to the slider on mount and back to returnFocus on unmount only if focus is still in the panel (or on body). Gotchas: oxlint's no-unassigned-vars doesn't see Solid's ref={variable}, so use callback refs (ref={(el) => (x = el)}); Panda takes '&::-webkit-slider-runnable-track' / '&::-moz-range-track' / thumb selectors inside sva slots fine. Thumb and marker are inkOnColor.dark with an inkOnColor.light halo: a scheme-ink border vanished on the pale end in the dark scheme. Verified in a browser (built Storybook): vertical-lr/rtl slider max at top, gradient tracks for L and hue, keys snap (56→57→60, PageDown→50), native Home/End still dispatch via onInput, Done returns focus to the ceiling, Enter on the ceiling reopens with the slider focused; axe clean on all 7 stories. vp check, vp test (2421), vp build, build-storybook green.
- 2026-12-12: Plan revised with the user: the ceiling and the panel never show together. Opening swings the ceiling down into the panel (requirements' hatch), which takes the ceiling's row plus the grid region; the animation is picker/transitions' panel drop, retuned to start from the ceiling's tilt. Consequences: no 'tap the ceiling again' to close (Done, turn, header drag, plus new Escape); Ceiling loses expanded/aria-expanded (it would always read false); focus returns by the re-mounted Ceiling focusing itself (restoreFocus prop, only when focus fell to body), since the old ceiling element is gone.
- 2026-12-12: Reworked for the swap: Ceiling has onOpen + restoreFocus (focuses itself on mount only when focus is on body, so a close from a turn doesn't steal it), no expanded/aria-expanded; DepthPanel drops returnFocus and closes on Escape (root keydown; the slider's stepDepth ignores Escape so it bubbles). Stories: Ceiling (Lightness, HueDepth, DarkScheme); DepthPanel (Closed, Open, HueDepth, DarkScheme) swapping in place over a stand-in grid box, the panel absolute over the ceiling row + grid. Browser: swap, focus in, Escape → ceiling focused; axe clean on all 7. Docs: requirements (closing: Done/Escape/turn; a11y line without aria-expanded), spec §3.6 comment, §4.2, §4.3, §6 table, §6.4 dropFrame from the ceiling's pose, §8, §10; transitions task notes dropFrame.
- 2026-12-13: /simplify pass (4 reviewers). Applied: new DepthControl component owns the ceiling/panel swap, the overlay, inert on the grid region and the focus return. The ceiling stays mounted with visibility:hidden while open (keeps its row, leaves tab order and a11y tree; transitions' drop can animate from the real element). Focus returns to the ceiling only after Done/Escape (DepthControl knows why it closed), replacing Ceiling's restoreFocus/activeElement heuristic. One memoized gradient prop (depthGradient(ceilingStops)) for Ceiling and DepthPanel instead of stops; formatDepth rounds via roundChannel; new depthLabel; shared focusRing in surface.ts; slider track/thumb styles written once and spread into both engines' pseudo-elements (Panda emits all rules — checked in the built CSS); tests trimmed (key table in depth.test.ts, onDone via renderPanel). Stories renamed Picker/DepthControl. Gotchas: jsdom doesn't implement inert (Solid sets it as a property; test reads el.inert), and Panda resolves local const objects spread into sva slots. Skipped: moving ceilingStops into depth.ts (it's part of the cube/model face API in spec §3), shared story frame/HUE_FACE fixture, a cleanup setupFile (predates this task). Browser: open/Escape/focus/inert/no layout shift verified; axe clean on all 7 stories.
- 2026-12-13: Done. Landed: src/hsl/depth.ts (depthMax, formatDepth via roundChannel, depthLabel, depthGradient, markerTop, stepDepth); Ceiling (plain button, no aria-expanded, gradient prop); DepthPanel + DepthSlider (native vertical range, step 0.1, snapping key steps, Escape/Done → onDone, focuses slider on mount); DepthControl owns the swap (ceiling mounted but visibility:hidden while open, panel absolute over ceiling row + grid region, grid region inert, one memoized gradient, focus back to the ceiling only after Done/Escape). Verified: vp check, vp test (2423), vp build, build-storybook; browser open/Escape/focus/inert/no layout shift; axe clean on 7 stories; ship review (bugs, tests, conventions, types, docs) clean. For dependents: compose drops DepthControl into PickerFace with the grid region as children and wires onToggle→toggleExpanded, onDepth→setDepth; transitions animates dropFrame from the hidden ceiling element and must clear DepthControl's refocus flag if a close is cancelled (see transitions.md).

## peek-zoom

**Status:** done
**Updated:** 2026-12-14

- 2026-10-19: filed. Goal: edge peek-strip buttons and the zoom -/level/+ control
- 2026-10-20: plan revised: strips get FaceParams from peekStrips and color their cells with faceVars + patchBackground, like the grid (spec §7.1).
- 2026-12-14: Started. Agreed plan: PEEK_TURN (face.ts) and stripLabel (depth.ts) pure and tested; PeekStrip {side, params, label, onTurn} and ZoomControl {zoom, onZoom} take callbacks, not dispatch, so transitions can route turn/zoom (Deviation); strip labels name the direction ('Turn right: put Hue on the slider') so paired strips differ (Deviation); the ::after hit area extends outward and along the length only, never over the grid (Deviation); zoom limits use aria-disabled, not disabled, so focus isn't dropped (Deviation); cells 48 px + 4 px gap to line up with the grid; AroundGrid story with the real FaceGrid + reducer, ZoomControl stories.
- 2026-12-14: Implemented. Pure: PEEK_TURN (face.ts), turnLabel (depth.ts; takes the direction so depth.ts needn't import face.ts, which imports it), MAX_ZOOM (axis.ts; the reducer's clamp uses it). PeekStrip.tsx: sva with a side variant (root + cell slots); faceVars on the button; cells' patchBackground strings built once per side at module load; ::after hit area -10px outward and along, 0 toward the grid (Panda resolved the local HIT const — checked in the built CSS). ZoomControl.tsx: group 'Zoom', aria-disabled at the limits (Panda _disabled matches aria-disabled=true), level aria-live polite. Tests (10): labels and turn per side, cells and variables, zoom ±1, limits ignore presses and keep focus. Stories: Picker/PeekStrip (AroundGrid, Zoomed, DarkScheme, TurnFromStrip) with the real FaceGrid + reducer and a play function comparing every strip cell with patchColor; Picker/ZoomControl (Shallowest, Middle, Deepest, DarkScheme, KeepsFocusAtTheLimit). Browser (built Storybook): axe clean on all 9 stories; strip cells line up with grid rows and columns exactly; hit area reaches 10 px outward but a click 2 px inside an outer patch still hits the patch; painted strip colors within 0.5 of the formula; the turn story lands on 'Lightness by Saturation at Hue 210°'; Zoom in at 16× keeps focus (aria-disabled, dimmed). Gates: vp check, vp test 2467, vp build, build-storybook. Docs: spec §4.5/§4.6 (Deviations: callbacks, direction labels, outward hit area, aria-disabled), §8, §10, module layout; task file; compose.md.
- 2026-12-14: Simplify pass (reuse, simplification, efficiency, altitude): patch size and gap are Panda tokens sizes.patch (48px) and spacing.patchGap (4px), used by FaceGrid, PeekStrip and the surface texture (background-size calc of both; still 52px in the browser), closing the 48+4=52 note from face-grid; peekCellPositions(side) in face.ts is the one rule for which slot a strip cell indexes, used by PeekStrip, its tests and the story, and pinned by face.test's axisWindow reference test; MIN_ZOOM, zoomBy (the reducer's clamp and ZoomControl's limits) and zoomLabel in axis.ts, tested; PeekStrip's sva shrank to one base _after inset with each side zeroing only its grid-facing edge, cells flex-basis patch; expectPainted(el, hsl) shared by the FaceGrid and PeekStrip play functions; the strip story reads params from data-params like FaceGrid's, not back from CSS variables; component tests check labels via turnLabel and all four sides' cells; jsdom's keep-focus test dropped (couldn't fail there; the KeepsFocusAtTheLimit story covers it). Skipped: exporting axis.ts clamp for depth.ts (outside this diff); memoizing face for the story's strip labels (story only, four strings). Gates: vp check, vp test 2471, vp build, build-storybook; browser: axe clean on 9 stories, strip cells aligned, texture 52px, focus kept at 16×.
- 2026-12-14: Done. Ship review (bugs opus, tests, conventions, types, docs; one re-review round of bugs/tests/docs on the fixes, clean): fixed — ZoomControl's limit test now asserts onZoom is never called (its clamping handler hid a missing guard; mutation-checked); task How to Verify and spec §7 recipes line brought up to date; expectPainted.ts in the module layout; story setter uses zoomBy; PeekStrip resets with bgColor/borderWidth like its neighbours. For compose: wire PeekStrip as peekStrips(face, selection, zoom)[side] with label turnLabel(face, PEEK_TURN[side]) and onTurn → turn; ZoomControl onZoom → zoom (transitions will reroute both); the grid region is a 3×3 grid-template-areas with the strips on the edges in tab order top, left, grid, right, bottom (as in PeekStrip.stories). Patch size and gap are Panda tokens sizes.patch / spacing.patchGap.

## compose

**Status:** not started
**Updated:** 2026-10-20

- 2026-10-19: filed. Goal: public HslPicker: controlled/uncontrolled, confirm/cancel, live region
- 2026-10-20: plan revised: memos are faceLayout / peekStrips / ceilingStops; screenScheme is fed by faceCells on commit (spec §7.1).
- 2026-10-20: plan revised after review: screenScheme is a memo over the displayed state fed by faceColors(params), not faceCells on commit; it follows picks, moves, depth steps and committed turns/zooms, never a transition's preview (spec §7).

## transitions

**Status:** not started
**Updated:** 2026-10-19

- 2026-10-19: filed. Goal: motion.ts + transition.ts: triggered/tracked turn, zoom, panel drop; settling; reduced motion

## gesture-wiring

**Status:** not started
**Updated:** 2026-10-19

- 2026-10-19: filed. Goal: useGestures.ts: tracked drag and pinch, panel drag, wheel, dblclick
