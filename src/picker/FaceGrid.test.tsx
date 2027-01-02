import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createMemo, createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { toCss } from "../color/hsl";
import { gridLabel } from "../hsl/depth";
import { GRID_COLUMNS, GRID_ROWS, patchBackground, patchColor, patchIndex } from "../hsl/face";
import {
  initialPickerState,
  layoutOf,
  type PickerAction,
  pickerReducer,
  type PickerState,
} from "../hsl/state";
import { EDGE_RELAY_DELAY, FaceGrid, GRID_KEYS } from "./FaceGrid";

// Auto-cleanup only hooks in when Vitest globals are enabled, which they aren't here.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Wired to the real reducer, as HslPicker wires it: dispatch returns the state it left.
const renderGrid = (initial: PickerState = initialPickerState()) => {
  const [state, setState] = createSignal(initial);
  const dispatch = vi.fn((action: PickerAction) => {
    const next = pickerReducer(state(), action);
    setState(next);
    return next;
  });
  const layout = () => layoutOf(state());
  const result = render(() => {
    const memo = createMemo(layout);
    return (
      <FaceGrid
        params={memo().params}
        mark={memo().mark}
        label={gridLabel(state().face, state().selection)}
        dispatch={dispatch}
      />
    );
  });
  const patches = () => screen.getAllByRole("radio");
  const patchAt = (col: number, row: number) => patches()[patchIndex({ col, row })];
  const actions = () => dispatch.mock.calls.map(([action]) => action);
  const checked = () => patches().filter((p) => p.getAttribute("aria-checked") === "true");
  return { state, setState, dispatch, actions, layout, patches, patchAt, checked, ...result };
};

describe("FaceGrid", () => {
  it("is one labelled radiogroup with the keys as its description", () => {
    renderGrid();
    const group = screen.getByRole("radiogroup", { name: "Hue by Saturation at Lightness 56%" });
    expect(group).toHaveAccessibleDescription(GRID_KEYS);
    expect(screen.getAllByRole("radio")).toHaveLength(GRID_COLUMNS * GRID_ROWS);
  });

  it("checks exactly the marked patch, the only Tab stop and the only hsl() label", () => {
    const { layout, patches, patchAt, checked } = renderGrid();
    const { params, mark } = layout();
    expect(checked()).toEqual([patchAt(mark.col, mark.row)]);
    expect(patches().filter((p) => p.tabIndex === 0)).toEqual(checked());
    expect(checked()[0]).toHaveAccessibleName(toCss(patchColor(params, mark.col, mark.row)));
    expect(patches().filter((p) => p.getAttribute("aria-label")!.startsWith("hsl("))).toEqual(
      checked(),
    );
    expect(patchAt(0, 0)).toHaveAccessibleName("Column 1, row 1");
    expect(patchAt(4, 6)).toHaveAccessibleName("Column 5, row 7");
    expect(patchAt(GRID_COLUMNS - 1, GRID_ROWS - 1)).toHaveAccessibleName("Column 9, row 9");
  });

  it("paints patches from the container's variables, never from a color", () => {
    const { patchAt } = renderGrid();
    const group = screen.getByRole("radiogroup");
    expect(group.style.getPropertyValue("--h-base")).not.toBe("");
    expect(patchAt(2, 3).style.background).toBe(patchBackground(2, 3));
  });

  it("picks the clicked patch's patchColor", () => {
    const { layout, patchAt, actions } = renderGrid();
    const { params } = layout();
    fireEvent.click(patchAt(3, 1));
    expect(actions()).toEqual([{ type: "pick", color: patchColor(params, 3, 1) }]);
    expect(patchAt(3, 1)).toHaveAttribute("aria-checked", "true");
  });

  it("moves the check and focus with the arrow keys, up toward the top row", () => {
    const { layout, patchAt, actions } = renderGrid();
    const { col, row } = layout().mark;
    patchAt(col, row).focus();

    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(patchAt(col + 1, row)).toHaveAttribute("aria-checked", "true");
    expect(document.activeElement).toBe(patchAt(col + 1, row));

    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(patchAt(col + 1, row - 1));
    expect(actions()).toEqual([
      { type: "move", dx: 1, dy: 0 },
      { type: "move", dx: 0, dy: 1 },
    ]);
  });

  it("turns with Shift + Arrow and keeps focus on the new marked patch", () => {
    // S and L 50 lie mid-range at 1×, so the selection is the middle patch on both faces
    const { layout, patchAt, checked, actions } = renderGrid(
      initialPickerState({ h: 210, s: 50, l: 50 }),
    );
    const { col, row } = layout().mark;
    patchAt(col, row).focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" }); // mark off center
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight", shiftKey: true });

    expect(actions().at(-1)).toEqual({ type: "turn", direction: "right" });
    // the turn re-centers the window on the selection, so the mark moved back to the middle
    expect(checked()).toEqual([patchAt(col, row)]);
    expect(document.activeElement).toBe(patchAt(col, row));
  });

  it("zooms with + and -, keeping one checked patch with focus, and claims the keys", () => {
    const { patchAt, layout, actions, checked } = renderGrid();
    const { col, row } = layout().mark;
    patchAt(col, row).focus();
    expect(fireEvent.keyDown(document.activeElement!, { key: "+" })).toBe(false); // prevented
    expect(checked()).toHaveLength(1);
    expect(document.activeElement).toBe(checked()[0]);
    expect(fireEvent.keyDown(document.activeElement!, { key: "-" })).toBe(false);
    expect(fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" })).toBe(false);
    expect(checked()).toHaveLength(1);
    expect(document.activeElement).toBe(checked()[0]);
    expect(actions()).toEqual([
      { type: "zoom", delta: 1 },
      { type: "zoom", delta: -1 },
      { type: "move", dx: -1, dy: 0 },
    ]);
  });

  it("leaves other keys alone", () => {
    const { patchAt, dispatch } = renderGrid();
    const event = fireEvent.keyDown(patchAt(0, 0), { key: "a" });
    expect(event).toBe(true); // not prevented
    // page zoom stays the browser's
    expect(fireEvent.keyDown(patchAt(0, 0), { key: "=", metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(patchAt(0, 0), { key: "-", ctrlKey: true })).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("doesn't move focus into the grid when the mark moves from outside it", () => {
    const { setState, state, layout, patchAt } = renderGrid();
    const { col, row } = layout().mark;
    setState(pickerReducer(state(), { type: "move", dx: 1, dy: 0 }));
    expect(patchAt(col + 1, row)).toHaveAttribute("aria-checked", "true");
    expect(document.activeElement).toBe(document.body);
  });

  describe("the edge rule after a pick", () => {
    // Saturation on x: S 46 at 1× lays 0, 11.5, … 92 (the window shows 0, so it anchors there), so
    // 92 is an edge patch less than a step, but at least half a nominal step, from 100 (spec §3.4).
    const sOnX = (): PickerState =>
      initialPickerState({ h: 210, s: 46, l: 56 }, { depth: "h", x: "s", y: "l" });
    const EDGE = GRID_COLUMNS - 1;

    it("dispatches reachEnd with the state the pick left after the double-click interval", () => {
      vi.useFakeTimers();
      const { patchAt, layout, actions, dispatch } = renderGrid(sOnX());
      const { row } = layout().mark;
      fireEvent.click(patchAt(EDGE, row));
      const after = dispatch.mock.results[0].value;

      vi.advanceTimersByTime(EDGE_RELAY_DELAY - 1);
      expect(actions()).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(actions()[1]).toEqual({ type: "reachEnd", after });
      // re-laid on 100: the selection slid one column toward the middle
      expect(patchAt(EDGE - 1, row)).toHaveAttribute("aria-checked", "true");
      expect(patchAt(EDGE, row)).toHaveAccessibleName(`Column ${EDGE + 1}, row ${row + 1}`);

      // 100 is a patch now, so an edge pick there has nothing to re-lay: no timer.
      fireEvent.click(patchAt(EDGE, row));
      vi.advanceTimersByTime(EDGE_RELAY_DELAY);
      expect(actions().map((a) => a.type)).toEqual(["pick", "reachEnd", "pick"]);
    });

    it("is cancelled by a later pick and unmounting", () => {
      vi.useFakeTimers();
      const { patchAt, layout, actions, unmount } = renderGrid(sOnX());
      const { row } = layout().mark;

      fireEvent.click(patchAt(EDGE, row));
      fireEvent.click(patchAt(2, row)); // not an edge patch: no timer of its own
      vi.advanceTimersByTime(EDGE_RELAY_DELAY);
      expect(actions().map((a) => a.type)).toEqual(["pick", "pick"]);

      fireEvent.click(patchAt(EDGE, row));
      unmount();
      vi.advanceTimersByTime(EDGE_RELAY_DELAY);
      expect(actions().map((a) => a.type)).toEqual(["pick", "pick", "pick"]);
    });

    it("gives way to a double-click, which zooms: in, or out with Alt", () => {
      vi.useFakeTimers();
      const { patchAt, layout, actions } = renderGrid(sOnX());
      const { row } = layout().mark;
      const edge = patchAt(EDGE, row);
      fireEvent.click(edge);
      vi.advanceTimersByTime(450); // slow, but within the usual system interval
      fireEvent.dblClick(edge);
      vi.advanceTimersByTime(EDGE_RELAY_DELAY);
      expect(actions().slice(1)).toEqual([{ type: "zoom", delta: 1 }]);
      fireEvent.dblClick(edge, { altKey: true });
      expect(actions().slice(2)).toEqual([{ type: "zoom", delta: -1 }]);
    });
  });

  describe("DOM writes", () => {
    const observe = (root: Element) => {
      const records: MutationRecord[] = [];
      const observer = new MutationObserver((r) => records.push(...r));
      observer.observe(root, { attributes: true, subtree: true, childList: true });
      return () => {
        records.push(...observer.takeRecords());
        observer.disconnect();
        return records;
      };
    };

    it("a depth change touches only the marked patch's label among the patches", () => {
      const { patchAt, layout, state, setState, patches } = renderGrid();
      const { col, row } = layout().mark;
      const stop = observe(screen.getByRole("radiogroup"));
      setState(pickerReducer(state(), { type: "setDepth", value: 40 }));
      const onPatches = stop().filter((r) => patches().includes(r.target as HTMLElement));

      expect(onPatches.map((r) => [r.target, r.attributeName])).toEqual([
        [patchAt(col, row), "aria-label"],
      ]);
      expect(patchAt(col, row)).toHaveAccessibleName(toCss(state().selection));
    });

    it("a mark move touches only the patches it leaves and enters", () => {
      const { patchAt, layout, patches } = renderGrid();
      const { col, row } = layout().mark;
      const stop = observe(screen.getByRole("radiogroup"));
      fireEvent.click(patchAt(0, 0));
      const touched = new Set(
        stop()
          .filter((r) => patches().includes(r.target as HTMLElement))
          .map((r) => r.target),
      );
      expect(touched).toEqual(new Set([patchAt(col, row), patchAt(0, 0)]));
    });
  });
});
