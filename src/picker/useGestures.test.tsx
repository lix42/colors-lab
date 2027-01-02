import { cleanup, fireEvent, render, screen, within } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { patchIndex } from "../hsl/face";
import { WHEEL_GAP } from "../hsl/gestures";
import { fakeAnimate } from "./fakeAnimate";
import { HslPicker } from "./HslPicker";
import { CLICK_WINDOW } from "./useGestures";

// The wiring, through the whole picker. What counts as a turn or a pinch is gestures.test.ts's.

/** Every element's layout size, which jsdom doesn't have: the face's, and the panel's. */
const WIDTH = 400;
const HEIGHT = 600;

let fake: ReturnType<typeof fakeAnimate>;
const capture = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  fake = fakeAnimate();
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(WIDTH);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(HEIGHT);
  Element.prototype.setPointerCapture = capture;
});
afterEach(() => {
  cleanup();
  fake.restore();
  Reflect.deleteProperty(Element.prototype, "setPointerCapture");
  capture.mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const renderPicker = () => {
  const onChange = vi.fn();
  const result = render(() => (
    <HslPicker onChange={onChange} onConfirm={vi.fn()} onCancel={vi.fn()} />
  ));
  return { onChange, ...result };
};

const START = "Hue by Saturation at Lightness 56%";
const RIGHT = "Lightness by Saturation at Hue 210°";
const VERTICAL = "Hue by Lightness at Saturation 64%";
const grid = () => screen.getByRole("radiogroup");
const face = () => grid().getAttribute("aria-label");
const patch = (col = 0, row = 0) => within(grid()).getAllByRole("radio")[patchIndex({ col, row })];
const zoom = () => screen.getByRole("group", { name: "Zoom" }).textContent;
const ceiling = () => screen.getByRole("button", { name: /Open slider$/ });
const slider = () => screen.queryByRole("slider");
/** A click as a pointer makes it; `fireEvent` alone gives a keyboard's `detail` of 0. */
const click = (el: Element) => fireEvent.click(el, { detail: 1 });

type At = { x?: number; y?: number; id?: number };
const pointer = ({ x = 0, y = 0, id = 1 }: At) => ({ clientX: x, clientY: y, pointerId: id });
const down = (el: Element, at: At = {}) =>
  fireEvent.pointerDown(el, { ...pointer(at), buttons: 1 });
/** Moves and lifts reach the document from wherever the pointer is. */
const move = (at: At, el: Element = document.body) =>
  fireEvent.pointerMove(el, { ...pointer(at), buttons: 1 });
const up = (at: At, el: Element = document.body) => fireEvent.pointerUp(el, pointer(at));
/** Lets time pass, so that a release after it is no fling. */
const rest = () => vi.advanceTimersByTime(1000);

/** Presses `el`, drags by (x, y), rests there and lets go. */
const drag = (el: Element, to: At) => {
  down(el, { id: to.id });
  move(to);
  rest();
  up(to);
};

/** Two fingers, 100 px apart, on the grid. */
const twoFingers = () => {
  down(patch(), { id: 1 });
  down(patch(5), { id: 2, x: 100 });
};

describe("a drag on the grid", () => {
  it("turns the cube when released past half the face", () => {
    renderPicker();
    drag(patch(), { x: -0.6 * WIDTH });
    fake.end();
    expect(face()).toBe(RIGHT);
  });

  it("turns back when released short of half", () => {
    renderPicker();
    drag(patch(), { x: -0.4 * WIDTH });
    expect(fake.running).not.toHaveLength(0);
    fake.end();
    expect(face()).toBe(START);
  });

  it("measures a vertical turn by the face's height", () => {
    renderPicker();
    drag(patch(), { y: 0.45 * HEIGHT }); // past half the width
    fake.end();
    expect(face()).toBe(START);
    drag(patch(), { y: 0.55 * HEIGHT });
    fake.end();
    expect(face()).toBe(VERTICAL);
  });

  it("turns on a short flick, and turns back on a flick toward the start", () => {
    renderPicker();
    down(patch());
    vi.advanceTimersByTime(16);
    move({ x: 0.6 * WIDTH });
    rest();
    move({ x: 0.58 * WIDTH });
    vi.advanceTimersByTime(16);
    move({ x: 0.52 * WIDTH });
    up({ x: 0.52 * WIDTH });
    fake.end();
    expect(face()).toBe(START);

    down(patch());
    vi.advanceTimersByTime(16);
    move({ x: -0.25 * WIDTH });
    up({ x: -0.25 * WIDTH });
    fake.end();
    expect(face()).toBe(RIGHT);
  });

  it("turns back when the pointer is cancelled, however far it got", () => {
    renderPicker();
    down(patch());
    move({ x: -0.9 * WIDTH });
    fireEvent.pointerCancel(document.body, pointer({}));
    fake.end();
    expect(face()).toBe(START);
  });

  it("leaves a press that stays inside the slop to be a click", () => {
    const { onChange } = renderPicker();
    down(patch());
    move({ x: 5 });
    up({ x: 5 });
    expect(capture).not.toHaveBeenCalled();
    click(patch());
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("captures the pointer and swallows the one click that follows", () => {
    const { onChange } = renderPicker();
    drag(patch(), { x: -50 });
    expect(capture).toHaveBeenCalledExactlyOnceWith(1);
    fireEvent.click(patch(), { detail: 0 }); // a key's
    expect(onChange).toHaveBeenCalledTimes(1);
    click(patch(1));
    expect(onChange).toHaveBeenCalledTimes(1);
    click(patch(1));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("swallows no later click when the browser sent none for the drag", () => {
    const { onChange } = renderPicker();
    drag(patch(), { x: -50 });
    vi.advanceTimersByTime(CLICK_WINDOW);
    click(patch());
    expect(onChange).toHaveBeenCalledTimes(1);

    drag(patch(), { x: -50 });
    down(patch(1));
    up({});
    click(patch(1));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("ignores buttons other than the main one", () => {
    renderPicker();
    fireEvent.pointerDown(patch(), { ...pointer({}), button: 2, buttons: 2 });
    move({ x: -100 });
    expect(capture).not.toHaveBeenCalled();
  });

  it("doesn't turn for a mouse that only hovers after its release got lost", () => {
    renderPicker();
    down(patch());
    fireEvent.pointerMove(document.body, { ...pointer({ x: -100 }), buttons: 0 });
    move({ x: -200 });
    expect(capture).not.toHaveBeenCalled();
  });

  it("turns back, and frees the keys, when the release got lost during the turn", () => {
    renderPicker();
    down(patch());
    move({ x: -300 });
    fireEvent.pointerMove(document.body, { ...pointer({ x: -300 }), buttons: 0 });
    fake.end();
    expect(face()).toBe(START);
    fireEvent.keyDown(patch(), { key: "ArrowRight", shiftKey: true });
    fake.end();
    expect(face()).toBe(RIGHT);
  });

  it("starts afresh from a press whose earlier release got lost", () => {
    renderPicker();
    down(patch());
    down(patch(5), { x: 200 });
    move({ x: 205 });
    expect(capture).not.toHaveBeenCalled();
  });

  it("turns again when it starts where the last turn has left no live face", () => {
    renderPicker();
    drag(patch(), { x: -0.6 * WIDTH });
    const stage = grid().closest("section")!.querySelector("header")!.nextElementSibling!;
    down(stage, { x: WIDTH + 1 }); // beside the grid
    move({ x: WIDTH + 50 });
    expect(capture).toHaveBeenCalledTimes(1);
    up({});
    drag(stage, { x: 0.6 * WIDTH });
    expect(capture).toHaveBeenCalledTimes(2);
    fake.end();
    expect(face()).toBe(START);
  });

  it("starts on nothing but the grid", () => {
    renderPicker();
    drag(screen.getByRole("button", { name: "Zoom in" }), { x: -0.6 * WIDTH });
    drag(screen.getByRole("button", { name: /^Confirm/ }), { x: -0.6 * WIDTH });
    expect(capture).not.toHaveBeenCalled();
  });

  it("stops listening with the picker", () => {
    const { unmount } = renderPicker();
    down(patch());
    unmount();
    move({ x: -100 });
    expect(capture).not.toHaveBeenCalled();
  });
});

describe("a pinch on the grid", () => {
  it("zooms a level per doubling, then back out, in one pinch", () => {
    const { onChange } = renderPicker();
    twoFingers();
    move({ id: 2, x: 200 });
    expect(zoom()).toContain("2×");
    move({ id: 2, x: 400 });
    expect(zoom()).toContain("4×");
    move({ id: 2, x: 200 });
    expect(zoom()).toContain("2×");
    up({ id: 2, x: 200 });
    up({ id: 1 });
    click(patch());
    expect(onChange).not.toHaveBeenCalled();
  });

  it("settles by its progress when a finger lifts", () => {
    renderPicker();
    twoFingers();
    move({ id: 2, x: 130 });
    up({ id: 2, x: 130 });
    fake.end();
    expect(zoom()).toContain("1×");
    up({ id: 1 });

    twoFingers();
    move({ id: 2, x: 180 });
    up({ id: 2, x: 180 });
    fake.end();
    expect(zoom()).toContain("2×");
  });

  it("goes back when cancelled, however far it got, and leaves the next one free", () => {
    renderPicker();
    twoFingers();
    move({ id: 2, x: 180 });
    fireEvent.pointerCancel(document.body, pointer({ id: 2, x: 180 }));
    fake.end();
    expect(zoom()).toContain("1×");
    up({ id: 1 });

    twoFingers();
    move({ id: 2, x: 200 });
    expect(zoom()).toContain("2×");
  });

  it.each([
    ["the card, beside the grid", () => screen.getByText("Hue").parentElement!],
    ["the ceiling", ceiling],
  ])("takes a second finger that lands on %s", (_, el) => {
    renderPicker();
    down(patch(), { id: 1 });
    down(el(), { id: 2, x: 100 });
    move({ id: 2, x: 100, y: 15 }); // enough to drag the ceiling, not yet a pinch
    move({ id: 2, x: 100, y: 180 });
    expect(zoom()).toContain("2×");
    expect(slider()).toBeNull();
    up({ id: 2, x: 100, y: 180 });
    up({ id: 1 });
    fake.end();
    expect(face()).toBe(START);
    expect(slider()).toBeNull();
  });

  it("goes back at the zoom limit", () => {
    renderPicker();
    twoFingers();
    move({ id: 2, x: 40 });
    fake.end();
    expect(zoom()).toContain("1×");
  });

  it("takes over from a turn, which goes back", () => {
    renderPicker();
    down(patch(), { id: 1, x: 350 });
    move({ id: 1, x: 50 });
    down(patch(5), { id: 2, x: 150 });
    move({ id: 2, x: 250 });
    expect(face()).toBe(START);
    expect(zoom()).toContain("2×");
  });
});

describe("a drag of the panel", () => {
  it("opens it when the ceiling is pulled down", () => {
    renderPicker();
    drag(ceiling(), { y: 0.6 * HEIGHT });
    fake.end();
    expect(slider()).not.toBeNull();
  });

  it("leaves it closed when cancelled, and the ceiling's click doesn't open it", () => {
    renderPicker();
    const opener = ceiling();
    drag(opener, { y: 0.45 * HEIGHT });
    click(opener);
    fake.end();
    expect(slider()).toBeNull();
    click(opener);
    fake.end();
    expect(slider()).not.toBeNull();
  });

  it.each([{ y: -300 }, { x: 300 }])("doesn't open it toward %o", (to) => {
    renderPicker();
    drag(ceiling(), to);
    expect(fake.running).toHaveLength(0);
    expect(slider()).toBeNull();
  });

  const open = () => {
    renderPicker();
    click(ceiling());
    fake.end();
    return slider()!;
  };

  it.each([
    ["label", () => screen.getByText(/^Lightness/, { selector: "label" })],
    ["swatch", () => screen.getByText(/^#/).parentElement!],
  ])("closes it when its %s is pushed up", (_, handle) => {
    open();
    drag(handle(), { y: -0.6 * HEIGHT });
    fake.end();
    expect(slider()).toBeNull();
  });

  it("stays open when the drag starts on the slider", () => {
    drag(open(), { y: -0.6 * HEIGHT });
    expect(fake.running).toHaveLength(0);
    expect(slider()).not.toBeNull();
  });

  it("doesn't let a second finger on the grid drive it", () => {
    renderPicker();
    down(ceiling(), { id: 1 });
    move({ id: 1, y: 0.3 * HEIGHT });
    drag(patch(), { id: 2, x: -0.9 * WIDTH });
    expect(fake.running).toHaveLength(0); // still tracked by the first
    move({ id: 1, y: 0.6 * HEIGHT });
    rest();
    up({ id: 1, y: 0.6 * HEIGHT });
    fake.end();
    expect(slider()).not.toBeNull();
  });
});

describe("the wheel", () => {
  /** False when the picker kept the event from the page. */
  const wheel = (init: WheelEventInit) => fireEvent.wheel(patch(), init);

  it("turns once per gesture, and keeps the page still", () => {
    renderPicker();
    expect(wheel({ deltaX: 40 })).toBe(false);
    expect(wheel({ deltaX: 40 })).toBe(false);
    fake.end();
    expect(face()).toBe(RIGHT);
  });

  it("zooms with Shift, or with Ctrl as a trackpad pinch does", () => {
    renderPicker();
    wheel({ deltaX: -40, shiftKey: true });
    fake.end();
    expect(zoom()).toContain("2×");
    rest();
    wheel({ deltaY: 40, ctrlKey: true });
    fake.end();
    expect(zoom()).toContain("1×");
  });

  it("leaves the page to scroll outside the grid", () => {
    renderPicker();
    expect(fireEvent.wheel(ceiling(), { deltaY: 40 })).toBe(true);
    expect(fake.running).toHaveLength(0);
  });

  it.each([
    ["the page", () => document.body],
    ["elsewhere on the picker", ceiling],
  ])("leaves a scroll that started on %s to the page when the grid comes under it", (_, el) => {
    renderPicker();
    fireEvent.wheel(el(), { deltaY: 40 });
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(WHEEL_GAP - 1);
      expect(wheel({ deltaY: 40 })).toBe(true);
    }
    expect(fake.running).toHaveLength(0);
    vi.advanceTimersByTime(WHEEL_GAP + 1);
    expect(wheel({ deltaY: 40 })).toBe(false);
    expect(fake.running).not.toHaveLength(0);
  });

  it("keeps the page still while a turn moves the faces under it", () => {
    renderPicker();
    wheel({ deltaX: 40 });
    const outgoing = ceiling();
    expect(fireEvent.wheel(outgoing, { deltaX: 40, clientX: 10, clientY: 10 })).toBe(false);
    expect(fireEvent.wheel(outgoing, { deltaX: 40, clientX: WIDTH + 1 })).toBe(true);
  });

  it("takes a notch counted in lines", () => {
    renderPicker();
    wheel({ deltaX: 3, deltaMode: WheelEvent.DOM_DELTA_LINE });
    fake.end();
    expect(face()).toBe(RIGHT);
  });

  it("does nothing during a drag", () => {
    renderPicker();
    down(patch());
    move({ y: 50 });
    wheel({ deltaX: 40 });
    fireEvent.pointerCancel(document.body, pointer({}));
    fake.end();
    expect(face()).toBe(START);
  });
});

it("a double-click on a patch zooms in, and out with Alt", () => {
  renderPicker();
  fireEvent.dblClick(patch());
  fake.end();
  expect(zoom()).toContain("2×");
  fireEvent.dblClick(patch(), { altKey: true });
  fake.end();
  expect(zoom()).toContain("1×");
});
