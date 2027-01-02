import {
  batch,
  type Component,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  on,
  onCleanup,
  Show,
} from "solid-js";
import { css, cx, sva } from "../../styled-system/css";
import { contrastInk, type Hsl, roundHsl, sameHsl, toCss } from "../color/hsl";
import { faceAnnouncement } from "../hsl/depth";
import { faceColors, sameParams } from "../hsl/face";
import {
  DEFAULT_COLOR,
  initialPickerState,
  layoutOf,
  type PickerAction,
  pickerReducer,
  type PickerState,
  syncLattice,
} from "../hsl/state";
import { NO_TINT, screenScheme, tintedSurface } from "../hsl/theme";
import { PickerFace } from "./PickerFace";
import {
  draggable,
  focusRing,
  ground,
  inkOnColor,
  outlineButton,
  PICKER_MAX_WIDTH,
} from "./surface";
import { createTransitions, type PartName } from "./transition";
import { useGestures } from "./useGestures";

export type HslPickerProps = {
  /** Controlled: the selection; update it from `onChange`. Fixed at mount: set it from the start. */
  value?: Hsl;
  /** Uncontrolled: the starting selection, `DEFAULT_COLOR` unless given; ignored when `value` is set. */
  initialColor?: Hsl;
  /** Every selection change, in both modes; rounded, h in [0, 360). */
  onChange?: (color: Hsl) => void;
  /** The confirm button; rounded, h in [0, 360). */
  onConfirm: (color: Hsl) => void;
  /** The close button. */
  onCancel: () => void;
};

// The selection when neither `value` nor `initialColor` is given.
export { DEFAULT_COLOR };

const noop = () => {};

/** The header title, which is also the picker's accessible name. */
export const PICKER_TITLE = "HSL color";

const picker = sva({
  slots: ["root", "header", "title", "close", "confirm"],
  base: {
    root: {
      display: "grid",
      gap: "3",
      p: "3",
      // A phone's width (spec §11); the face card fills it and sizes the patches from it.
      w: "full",
      maxW: PICKER_MAX_WIDTH,
      fontFamily: "body",
      // A turning cube is wider than the picker: without this it would paint, and scroll, the page.
      overflow: "clip",
    },
    header: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "4" },
    title: { fontSize: "md", fontWeight: "600" },
    close: {
      w: "8",
      p: "0",
      display: "grid",
      placeItems: "center",
      fontSize: "lg",
      lineHeight: "1",
    },
    // Filled with the selection (spec §7): the color comes in as --selection-color on the root.
    confirm: {
      h: "12",
      px: "4",
      borderWidth: "0",
      rounded: "lg",
      bgColor: "var(--selection-color)",
      fontFamily: "mono",
      fontSize: "md",
      fontWeight: "500",
      cursor: "pointer",
    },
  },
});

const hidden = css({ srOnly: true });
// The face, and during a turn the target face over it.
const faces = css({
  position: "relative",
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  "& > *": { gridArea: "1 / 1" },
});

/**
 * The picker (spec §4.1). It owns the state; `view()` is that state with the displayed selection,
 * the parent's `value` in controlled mode, laid onto the lattice by `syncLattice`, so the selection
 * is always a patch. Everything shown derives from `view()`, and every action runs on it, through
 * the transition controller (spec §6.1): a turn, zoom or panel change shows a preview of its target
 * and reaches the state when it commits.
 *
 * A labelled section, not a dialog: modal behavior (trapping focus, Escape, focus back to the
 * opener) belongs to the host that opens it.
 */
export const HslPicker: Component<HslPickerProps> = (props) => {
  const classes = picker();
  const titleId = createUniqueId();
  const [state, setState] = createSignal(initialPickerState(props.value ?? props.initialColor));

  // Controlled mode ignores the stored selection: a pick shows once the parent passes it back.
  const selection = createMemo(
    () => (props.value !== undefined ? roundHsl(props.value) : state().selection),
    undefined,
    { equals: sameHsl },
  );
  const selectionCss = createMemo(() => toCss(selection()));
  const view = createMemo(() => syncLattice({ ...state(), selection: selection() }));

  // One batch, so a controlled parent's new value lands in the same update as the state.
  const apply = (action: PickerAction): PickerState =>
    batch(() => {
      const before = view();
      const next = pickerReducer(before, action);
      // A no-op returns the state it was given; storing it would only rebuild the face.
      if (next !== before) setState(next);
      if (!sameHsl(next.selection, before.selection)) props.onChange?.(next.selection);
      return next;
    });

  const parts: Partial<Record<PartName, HTMLElement>> = {};
  const partRef = (name: PartName, el: HTMLElement) => {
    parts[name] = el;
    // A preview is dropped with its transition, not kept until the next one.
    onCleanup(() => {
      if (parts[name] === el) delete parts[name];
    });
  };
  const part = (name: PartName) => parts[name];
  const transitions = createTransitions({ view, apply, part });
  const { dispatch } = transitions;
  const gestures = useGestures(transitions, part);

  const layout = createMemo(() => layoutOf(view()));

  /** The state the running transition would commit to; a pick made meanwhile shows in it. */
  const target = createMemo(() => {
    const running = transitions.active();
    if (running?.type !== "swap" || running.limited) return undefined;
    return { type: running.action.type, state: pickerReducer(view(), running.action) };
  });
  const facePreview = () => (target()?.type === "turn" ? target()!.state : undefined);
  const gridPreview = createMemo(() => {
    const running = transitions.active();
    if (running?.type === "relay") return running.old;
    return target()?.type === "zoom" ? layoutOf(target()!.state) : undefined;
  });

  // The scheme follows the grid's colors (spec §7), with the previous scheme as the hysteresis
  // band's tie-break. The scheme string is its own memo, so data-scheme and the cross-fade are
  // touched only when it flips, not on every pick that moves the tint.
  // A pick on the lattice leaves the patches' colors as they were, so the scheme waits for a
  // change to the face's numbers.
  const params = createMemo(() => layout().params, undefined, { equals: sameParams });
  const screen = createMemo<ReturnType<typeof screenScheme>>(
    (previous) => screenScheme(faceColors(params()), previous.scheme),
    { scheme: "light", tint: NO_TINT },
  );
  const scheme = createMemo(() => screen().scheme);
  const tinted = createMemo(() => tintedSurface(scheme(), screen().tint));

  // Announced after a turn, never on open (spec §8).
  const [announcement, setAnnouncement] = createSignal("");
  createEffect(on(() => faceAnnouncement(view().face), setAnnouncement, { defer: true }));

  return (
    <section
      aria-labelledby={titleId}
      data-scheme={scheme()}
      class={cx(ground, classes.root)}
      style={{
        "--ground": tinted().ground,
        "--surface": tinted().surface,
        "--selection-color": selectionCss(),
      }}
    >
      <header class={classes.header}>
        <h2 id={titleId} class={classes.title}>
          {PICKER_TITLE}
        </h2>
        <button
          type="button"
          aria-label="Close"
          class={cx(outlineButton, classes.close, focusRing)}
          onClick={() => props.onCancel()}
        >
          <span aria-hidden="true">×</span>
        </button>
      </header>
      {/* A gesture that starts during a turn lands here, not on a face (see `GestureRefs`). */}
      <div ref={gestures.stage} class={cx(faces, facePreview() && draggable)}>
        <div ref={(el) => partRef("face", el)}>
          <PickerFace
            state={view()}
            layout={layout()}
            dispatch={dispatch}
            onTurn={(direction) => dispatch({ type: "turn", direction })}
            onZoom={(delta) => dispatch({ type: "zoom", delta })}
            onToggle={(open) => dispatch({ type: "setExpanded", open })}
            gridPreview={gridPreview()}
            dropping={target()?.type === "setExpanded"}
            partRef={partRef}
            gestures={gestures}
          />
        </div>
        <Show when={facePreview()}>
          {(state) => {
            const previewLayout = createMemo(() => layoutOf(state()));
            return (
              <div ref={(el) => partRef("facePreview", el)} inert aria-hidden="true">
                <PickerFace
                  state={state()}
                  layout={previewLayout()}
                  dispatch={dispatch}
                  onTurn={noop}
                  onZoom={noop}
                  onToggle={noop}
                />
              </div>
            );
          }}
        </Show>
      </div>
      <button
        type="button"
        // Contains the visible text, so speech input can say what it sees (WCAG 2.5.3).
        aria-label={`Confirm ${selectionCss()}`}
        class={cx(classes.confirm, inkOnColor[contrastInk(selection())], focusRing)}
        onClick={() => props.onConfirm(selection())}
      >
        {selectionCss()}
      </button>
      <p role="status" class={hidden}>
        {announcement()}
      </p>
    </section>
  );
};
