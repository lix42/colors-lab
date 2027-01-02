import { onCleanup } from "solid-js";
import { axisOf, type TurnDirection } from "../hsl/cube";
import {
  claimed,
  type GestureEvent,
  POINTER_IDLE,
  pointerGesture,
  type PointerInput,
  WHEEL_GAP,
  WHEEL_IDLE,
  wheelGesture,
} from "../hsl/gestures";
import { type PartName, sizeOf, type SwapAction, type Transitions } from "./transition";

// Pointer and wheel input for the picker (spec §5): the classifiers in `gestures.ts` say what the
// input means, and the transition controller does it. Double-click is FaceGrid's own.

/** How long after the release a drag's click may still arrive (spec §5.1). */
export const CLICK_WINDOW = 300;
/** What a wheel delta in lines is worth in px: a mouse wheel notch is about three lines. */
export const WHEEL_LINE = 16;

/** Refs for the elements that take gestures; each listens until its component is disposed. */
export type GestureRefs = {
  /**
   * The container of both faces, which listens for the grid: it stays still during a turn, when the
   * face on its way out has turned away from the pointer and the one coming in is inert.
   */
  stage: (el: HTMLElement) => void;
  /** The patches and the peek strips: drags turn, pinches zoom, the wheel does both. */
  grid: (el: HTMLElement) => void;
  /** Dragged down, it opens the panel. */
  ceiling: (el: HTMLElement) => void;
  /** Dragged up, it closes the panel. */
  panelHandle: (el: HTMLElement) => void;
};

/** Whether a point lies on `el` as laid out in `stage`, whatever transforms are moving it. */
const overLayout = (el: HTMLElement, stage: HTMLElement, { clientX, clientY }: MouseEvent) => {
  const box = stage.getBoundingClientRect();
  let x = clientX - box.left - stage.clientLeft;
  let y = clientY - box.top - stage.clientTop;
  for (let at: Element | null = el; at instanceof HTMLElement && at !== stage;) {
    x -= at.offsetLeft;
    y -= at.offsetTop;
    at = at.offsetParent;
  }
  return x >= 0 && y >= 0 && x < el.offsetWidth && y < el.offsetHeight;
};

/** What a drag in some direction moves; `extent` is the px that make up progress 1. */
type Drag = { action: SwapAction; extent: () => number };

/**
 * Feeds the pointers that go down on `el` to `pointerGesture`. A gesture starts only where `accepts`
 * says; once one has, another finger joins it from anywhere on `el`, so a wide pinch may end off the
 * grid. Once a gesture is no click it captures the pointer, and the click that follows it is
 * swallowed (spec §5.1).
 */
const listenPointers = (
  el: HTMLElement,
  signal: AbortSignal,
  onGesture: (event: GestureEvent) => void,
  accepts: (e: PointerEvent) => boolean = () => true,
) => {
  let state = POINTER_IDLE;
  // The event time until which a click is the gesture's own.
  let swallowUntil = 0;

  const feed = (kind: PointerInput["kind"], e: PointerEvent) => {
    const before = state;
    const result = pointerGesture(before, {
      kind,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      time: e.timeStamp,
    });
    state = result.state;
    if (claimed(state) && !claimed(before)) {
      swallowUntil = Infinity;
      el.setPointerCapture(e.pointerId);
    }
    for (const event of result.events) onGesture(event);
    // The browser may send no click at all, and must not lose a later one.
    if (claimed(before) && state.phase === "idle") {
      swallowUntil = e.timeStamp + CLICK_WINDOW;
    }
  };

  el.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      // A pointer that is already down lost its release: a context menu can take it.
      feed("cancel", e);
      if (state.phase === "idle") swallowUntil = 0;
      if (state.phase !== "idle") {
        // It belongs to this gesture alone: on the ceiling it would start a panel drag too.
        e.stopPropagation();
        feed("down", e);
      } else if (accepts(e)) feed("down", e);
    },
    // Capture, so the gesture under way gets a joining finger before the element it lands on.
    { signal, capture: true },
  );

  // On the document: before the slop there is no capture, and a mouse can leave `el` by then.
  const follow = (kind: "move" | "up" | "cancel") => (e: PointerEvent) => {
    if (state.phase === "idle") return;
    // Hovering, so the release never arrived: following it would turn the cube with no button held.
    feed(kind === "move" && e.buttons === 0 ? "cancel" : kind, e);
  };
  document.addEventListener("pointermove", follow("move"), { signal });
  document.addEventListener("pointerup", follow("up"), { signal });
  document.addEventListener("pointercancel", follow("cancel"), { signal });

  el.addEventListener(
    "click",
    (e) => {
      // `detail` is 0 for a click no pointer made: a key's, or assistive technology's.
      if (e.timeStamp >= swallowUntil || e.detail === 0) return;
      swallowUntil = 0;
      e.stopPropagation();
      e.preventDefault();
    },
    { signal, capture: true },
  );
};

/** What a wheel event's deltas are worth in px (spec §5.2); a page is the height of `el`. */
const wheelScale = (e: WheelEvent, el: HTMLElement): number => {
  switch (e.deltaMode) {
    case WheelEvent.DOM_DELTA_LINE:
      return WHEEL_LINE;
    case WheelEvent.DOM_DELTA_PAGE:
      return el.clientHeight;
    default:
      return 1;
  }
};

/** Connects gestures to the transition controller. `part` finds the elements a drag is measured by. */
export const useGestures = (
  transitions: Transitions,
  part: (name: PartName) => HTMLElement | undefined,
): GestureRefs => {
  const extentOf = (name: PartName, side: "width" | "height"): number => {
    const el = part(name);
    return Math.max(1, el ? sizeOf(el)[side] : 0);
  };

  /** Runs `register` with a signal that ends its listeners when the ref's component is disposed. */
  const listening =
    (register: (el: HTMLElement, signal: AbortSignal) => void) => (el: HTMLElement) => {
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      register(el, controller.signal);
    };

  /** Follows a one-finger drag with the transition `dragOf` gives for its direction, if any. */
  const dragging = (dragOf: (direction: TurnDirection) => Drag | null) => {
    // Null unless this drag drives the transition: another gesture may have it.
    let extent: number | null = null;
    return (event: GestureEvent) => {
      if (event.type === "turnStart") {
        const drag = dragOf(event.direction);
        // Measured after `begin`, which renders an opening panel.
        extent = drag && transitions.begin(drag.action) ? drag.extent() : null;
      } else if (extent === null) {
        return;
      } else if (event.type === "turnProgress") {
        transitions.progress(event.distance / extent);
      } else if (event.type === "turnEnd") {
        if (event.cancelled) transitions.cancel();
        else {
          transitions.progress(event.distance / extent);
          transitions.end(event.velocity, extent);
        }
        extent = null;
      }
    };
  };

  /** Follows a pinch, each level a tracked zoom of its own (spec §6.3). */
  const pinching = () => {
    let driving = false;
    const release = (progress: number) => {
      transitions.progress(progress);
      transitions.end();
      driving = false;
    };
    return (event: GestureEvent) => {
      if (event.type === "pinchStart") {
        driving = transitions.begin({ type: "zoom", delta: event.delta });
      } else if (!driving) {
        return;
      } else if (event.type === "pinchProgress") {
        transitions.progress(event.progress);
      } else if (event.type === "pinchLevel") {
        release(1);
      } else if (event.type === "pinchEnd") {
        if (event.cancelled) {
          transitions.cancel();
          driving = false;
        } else release(event.progress);
      }
    };
  };

  /** A drag that opens or closes the panel, in the one direction that does. */
  const panelDrag = (direction: TurnDirection, open: boolean) =>
    listening((el, signal) =>
      listenPointers(
        el,
        signal,
        dragging((dragged) =>
          dragged === direction
            ? {
                action: { type: "setExpanded", open },
                extent: () => extentOf("panel", "height"),
              }
            : null,
        ),
      ),
    );

  let grid: HTMLElement | undefined;

  return {
    grid: (el) => (grid = el),
    stage: listening((el, signal) => {
      const turning = () => {
        const running = transitions.active();
        return running?.type === "swap" && running.action.type === "turn";
      };
      // During a turn any part of the outgoing face may pass under the pointer, or none.
      const onGrid = (e: MouseEvent): boolean =>
        grid !== undefined &&
        (turning() ? overLayout(grid, el, e) : grid.contains(e.target as Node));

      const turn = dragging((direction) => ({
        action: { type: "turn", direction },
        extent: () => extentOf("face", axisOf(direction) === "horizontal" ? "width" : "height"),
      }));
      const pinch = pinching();
      listenPointers(
        el,
        signal,
        (event) => {
          turn(event);
          pinch(event);
        },
        onGrid,
      );

      let wheel = WHEEL_IDLE;
      // When the page last scrolled from off the grid: that gesture goes on being the page's, even
      // once it brings the grid under the pointer.
      let elsewhere = Number.NEGATIVE_INFINITY;
      document.addEventListener(
        "wheel",
        (e) => {
          if (!el.contains(e.target as Node)) elsewhere = e.timeStamp;
        },
        { signal, passive: true, capture: true },
      );
      el.addEventListener(
        "wheel",
        (e) => {
          if (e.timeStamp - elsewhere <= WHEEL_GAP || !onGrid(e)) {
            elsewhere = e.timeStamp;
            return;
          }
          const scale = wheelScale(e, el);
          e.preventDefault();
          const result = wheelGesture(wheel, {
            dx: e.deltaX * scale,
            dy: e.deltaY * scale,
            // A trackpad pinch arrives as Ctrl + wheel.
            shift: e.shiftKey || e.ctrlKey,
            time: e.timeStamp,
          });
          wheel = result.state;
          if (result.action) transitions.dispatch(result.action);
        },
        // Not passive, so it can keep the page from scrolling or zooming.
        { signal, passive: false },
      );
    }),
    // Directions name the side a turn's face comes from: "up" is a finger moving down.
    ceiling: panelDrag("up", true),
    panelHandle: panelDrag("down", false),
  };
};
