import { createEffect, createMemo, on, type JSX, type ParentComponent, Show } from "solid-js";
import { css } from "../../styled-system/css";
import type { Hsl } from "../color/hsl";
import type { Face } from "../hsl/cube";
import { depthGradient } from "../hsl/depth";
import { ceilingStops } from "../hsl/face";
import { Ceiling } from "./Ceiling";
import { DepthPanel } from "./DepthPanel";
import type { PartRef } from "./transition";
import type { GestureRefs } from "./useGestures";

export type DepthControlProps = {
  face: Face;
  selection: Hsl;
  expanded: boolean;
  /** The panel drop is running, either way: `expanded` changes when it ends. */
  dropping?: boolean;
  /** The ceiling asks to open the panel, Escape in the panel to close it: `setExpanded`. */
  onToggle: (open: boolean) => void;
  onDepth: (value: number) => void;
  /** The grid region, which the open panel covers. */
  children: JSX.Element;
  partRef?: PartRef;
  gestures?: GestureRefs;
};

const root = css({ position: "relative", display: "grid", gap: "4" });
const overlay = css({ position: "absolute", inset: "0", zIndex: "1" });

/**
 * The ceiling, the grid region below it, and the depth panel that covers both while open
 * (spec §4.2, §4.3). The two never show together: the open panel covers the ceiling, which stays
 * in place but hidden (out of the tab order and the accessibility tree), so it keeps its row and
 * the panel drop can start from it. The covered grid region is `inert`, from
 * the moment the panel starts to drop: the panel isn't live yet, so input on it would reach the
 * hidden patches. While the panel drops open
 * it is only a preview: `inert` and out of the accessibility tree, until `expanded`.
 *
 * Focus moves to the slider when the panel has opened and to the ceiling when it has closed, unless
 * it is outside this control by then.
 */
export const DepthControl: ParentComponent<DepthControlProps> = (props) => {
  let control: HTMLDivElement | undefined;
  let ceiling: HTMLButtonElement | undefined;
  let slider: HTMLInputElement | undefined;
  const gradient = createMemo(() => depthGradient(ceilingStops(props.face, props.selection)));

  // The body has focus when the element that had it is gone: the closed panel's, or in Safari none,
  // since a click there doesn't focus a button.
  const holdsFocus = () => {
    const focused = document.activeElement;
    return !focused || focused === document.body || control?.contains(focused);
  };

  // A memo, so only a real change moves focus, not every pick or turn that rebuilds the state.
  const expanded = createMemo(() => props.expanded);
  // After the change renders, so whichever takes focus is visible and not inert.
  createEffect(
    on(
      expanded,
      (open) => {
        if (holdsFocus()) (open ? slider : ceiling)?.focus();
      },
      { defer: true },
    ),
  );

  return (
    <div ref={(el) => (control = el)} class={root}>
      {/* While the panel drops, the controller hides the strip itself. */}
      <div
        inert={props.expanded}
        style={{ visibility: props.expanded && !props.dropping ? "hidden" : undefined }}
      >
        <Ceiling
          ref={(el) => {
            ceiling = el;
            props.gestures?.ceiling(el);
          }}
          face={props.face}
          selection={props.selection}
          gradient={gradient()}
          onOpen={() => props.onToggle(true)}
          planeRef={(el) => props.partRef?.("ceiling", el)}
        />
      </div>
      <div inert={Boolean(props.expanded || props.dropping)}>{props.children}</div>
      <Show when={props.expanded || props.dropping}>
        <div
          class={overlay}
          inert={!props.expanded}
          aria-hidden={props.expanded ? undefined : "true"}
        >
          <DepthPanel
            face={props.face}
            selection={props.selection}
            gradient={gradient()}
            onDepth={(value) => props.onDepth(value)}
            onClose={() => props.onToggle(false)}
            sliderRef={(el) => (slider = el)}
            partRef={props.partRef}
            handleRef={(el) => props.gestures?.panelHandle(el)}
          />
        </div>
      </Show>
    </div>
  );
};
