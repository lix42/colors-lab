import {
  type Component,
  createEffect,
  createMemo,
  createSelector,
  createUniqueId,
  Index,
  on,
  onCleanup,
} from "solid-js";
import { css } from "../../styled-system/css";
import { toCss } from "../color/hsl";
import {
  type FaceParams,
  faceVars,
  GRID_COLUMNS,
  GRID_ROWS,
  patchBackground,
  patchColor,
  patchIndex,
  patchPosition,
  type SelectionMark,
} from "../hsl/face";
import { gridKeyAction, type PickerAction, type PickerState, reachesEnd } from "../hsl/state";

/**
 * How long an edge pick waits before the edge rule re-lays the grid: the double-click interval. Pages
 * can't read the system's; 500 ms is the usual default.
 */
export const EDGE_RELAY_DELAY = 500;

/** The grid's accessible description: its keys (spec §5.5). */
export const GRID_KEYS =
  "Arrow keys move the selection. Shift plus an arrow key turns the cube. Plus and minus zoom in and out.";

export type FaceGridProps = {
  params: FaceParams;
  mark: SelectionMark;
  /** The radiogroup's label, from `gridLabel`. */
  label: string;
  /** Runs an action and returns the state it left; an edge pick hands that to `reachEnd`. */
  dispatch: (action: PickerAction) => PickerState;
};

const PATCHES = Array.from({ length: GRID_COLUMNS * GRID_ROWS }, (_, i) => i);

const grid = css({
  display: "grid",
  gridTemplateColumns: `repeat(${GRID_COLUMNS}, token(sizes.patch))`,
  gap: "patchGap",
  w: "fit-content",
});

// The mark follows `aria-checked`, so the checked radio and the outlined patch can't disagree.
const patch = css({
  w: "patch",
  h: "patch",
  p: "0",
  borderWidth: "0",
  rounded: "sm",
  cursor: "pointer",
  outline: "none",
  _checked: {
    outlineStyle: "solid",
    outlineWidth: "2px",
    outlineColor: "picker.ink",
    outlineOffset: "2px",
    _focusVisible: { outlineWidth: "3px" },
  },
});

const hidden = css({ srOnly: true });

/**
 * The patch grid (spec §4.4): one radiogroup whose checked radio is the marked patch. CSS paints
 * every patch from the nine `faceVars` on the container, so no patch is written after it is
 * created; a mark move touches the two patches it leaves and enters, and a depth step only the
 * marked patch's label. Focus follows the mark when it was in the grid.
 */
export const FaceGrid: Component<FaceGridProps> = (props) => {
  const descriptionId = createUniqueId();
  const buttons: HTMLButtonElement[] = [];
  let root: HTMLDivElement | undefined;
  let relay: ReturnType<typeof setTimeout> | undefined;

  const markedIndex = createMemo(() => patchIndex(props.mark));
  const isMarked = createSelector(markedIndex);

  // After a move, turn, zoom or re-lay, keep focus on the selection: `Index` keeps the old button.
  createEffect(
    on(
      markedIndex,
      (i) => {
        if (root?.contains(document.activeElement)) buttons[i]?.focus();
      },
      { defer: true },
    ),
  );

  const cancelRelay = () => clearTimeout(relay);
  onCleanup(cancelRelay);

  const pick = (col: number, row: number) => {
    cancelRelay();
    const after = props.dispatch({ type: "pick", color: patchColor(props.params, col, row) });
    // The edge rule waits out the double-click interval (spec §5.3); a double-click cancels it.
    if (reachesEnd(after)) {
      relay = setTimeout(() => props.dispatch({ type: "reachEnd", after }), EDGE_RELAY_DELAY);
    }
  };

  // The clicks before it have already picked the patch, and a pick never moves the grid (spec §5.3).
  const onDblClick = (e: MouseEvent) => {
    cancelRelay();
    props.dispatch({ type: "zoom", delta: e.altKey ? -1 : 1 });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const action = gridKeyAction(e);
    if (!action) return;
    props.dispatch(action);
    e.preventDefault();
  };

  return (
    <div
      ref={(el) => (root = el)}
      role="radiogroup"
      aria-label={props.label}
      aria-describedby={descriptionId}
      class={grid}
      style={faceVars(props.params)}
      onKeyDown={onKeyDown}
    >
      <span id={descriptionId} class={hidden}>
        {GRID_KEYS}
      </span>
      <Index each={PATCHES}>
        {(index) => {
          const i = index();
          const { col, row } = patchPosition(i);
          const background = patchBackground(col, row);
          const marked = () => isMarked(i);
          return (
            <button
              ref={(el) => (buttons[i] = el)}
              type="button"
              role="radio"
              aria-checked={marked()}
              aria-label={
                marked()
                  ? toCss(patchColor(props.params, col, row))
                  : `Column ${col + 1}, row ${row + 1}`
              }
              tabIndex={marked() ? 0 : -1}
              class={patch}
              style={{ background }}
              onClick={() => pick(col, row)}
              onDblClick={onDblClick}
            />
          );
        }}
      </Index>
    </div>
  );
};
