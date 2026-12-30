import { createMemo, createSignal } from "solid-js";
import type { Hsl } from "../color/hsl";
import type { ZoomLevel } from "../hsl/axis";
import type { Face } from "../hsl/cube";
import { initialPickerState, layoutOf, type PickerAction, pickerReducer } from "../hsl/state";

/**
 * Picker state for a story, wired to the real reducer as HslPicker wires it: `dispatch` returns
 * the state the action left, and `layout` is the memoized face layout.
 */
export const createPickerStory = (initial: Hsl, face: Face, zoom: ZoomLevel) => {
  const [state, setState] = createSignal(initialPickerState(initial, face, zoom));
  const dispatch = (action: PickerAction) => {
    const next = pickerReducer(state(), action);
    setState(next);
    return next;
  };
  const layout = createMemo(() => layoutOf(state()));
  return { state, dispatch, layout };
};
