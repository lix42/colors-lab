import { createEffect, createMemo, on, type JSX, type ParentComponent, Show } from "solid-js";
import { css } from "../../styled-system/css";
import type { Hsl } from "../color/hsl";
import type { Face } from "../hsl/cube";
import { depthGradient } from "../hsl/depth";
import { ceilingStops } from "../hsl/face";
import { Ceiling } from "./Ceiling";
import { DepthPanel } from "./DepthPanel";

export type DepthControlProps = {
  face: Face;
  selection: Hsl;
  expanded: boolean;
  /** Opens or closes the panel: `toggleExpanded`. */
  onToggle: () => void;
  onDepth: (value: number) => void;
  /** The grid region, which the open panel covers. */
  children: JSX.Element;
};

const root = css({ position: "relative", display: "grid", gap: "4" });
const overlay = css({ position: "absolute", inset: "0", zIndex: "1" });

/**
 * The ceiling, the grid region below it, and the depth panel that covers both while open
 * (spec §4.2, §4.3). The two never show together: the open panel covers the ceiling, which stays
 * in place but hidden (out of the tab order and the accessibility tree), so it keeps its row and
 * the panel drop can start from it. The covered grid region is `inert`.
 *
 * Focus moves to the slider when the panel opens. When Done or Escape closes it, focus returns to
 * the ceiling; a close from elsewhere (a turn) leaves focus where it is.
 */
export const DepthControl: ParentComponent<DepthControlProps> = (props) => {
  let ceiling: HTMLButtonElement | undefined;
  let refocus = false;
  const gradient = createMemo(() => depthGradient(ceilingStops(props.face, props.selection)));

  const close = () => {
    refocus = true;
    props.onToggle();
  };

  // After the close renders, so the ceiling is visible again and can take focus.
  createEffect(
    on(
      () => props.expanded,
      (expanded) => {
        if (!expanded && refocus) ceiling?.focus();
        refocus = false;
      },
      { defer: true },
    ),
  );

  return (
    <div class={root}>
      <div style={{ visibility: props.expanded ? "hidden" : undefined }}>
        <Ceiling
          ref={(el) => (ceiling = el)}
          face={props.face}
          selection={props.selection}
          gradient={gradient()}
          onOpen={() => props.onToggle()}
        />
      </div>
      <div inert={props.expanded}>{props.children}</div>
      <Show when={props.expanded}>
        <div class={overlay}>
          <DepthPanel
            face={props.face}
            selection={props.selection}
            gradient={gradient()}
            onDepth={(value) => props.onDepth(value)}
            onDone={close}
          />
        </div>
      </Show>
    </div>
  );
};
