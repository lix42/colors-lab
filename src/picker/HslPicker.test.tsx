import { cleanup, fireEvent, render, screen, within } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { type Hsl, toCss } from "../color/hsl";
import { START_FACE } from "../hsl/cube";
import { turnLabel } from "../hsl/depth";
import { patchIndex } from "../hsl/face";
import { fakeAnimate } from "./fakeAnimate";
import { DEFAULT_COLOR, HslPicker, PICKER_TITLE } from "./HslPicker";

// Auto-cleanup only hooks in when Vitest globals are enabled, which they aren't here.
afterEach(cleanup);

const renderPicker = (props: { initialColor?: Hsl } = {}) => {
  const onChange = vi.fn();
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(() => (
    <HslPicker
      initialColor={props.initialColor}
      onChange={onChange}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  ));
  return { onChange, onConfirm, onCancel };
};

// `value` is a signal the test sets, as a parent would; by default the parent ignores onChange.
const renderControlled = (initial: Hsl, echo = false) => {
  const [value, setValue] = createSignal(initial);
  const onChange = vi.fn((color: Hsl) => echo && setValue(color));
  render(() => (
    <HslPicker value={value()} onChange={onChange} onConfirm={vi.fn()} onCancel={vi.fn()} />
  ));
  return { setValue, onChange };
};

const picker = () => screen.getByRole("region", { name: PICKER_TITLE });
const grid = () => screen.getByRole("radiogroup");
const patches = () => within(grid()).getAllByRole("radio");
const patchAt = (col: number, row: number) => patches()[patchIndex({ col, row })];
const checked = () => within(grid()).getByRole("radio", { checked: true });
const confirmButton = () => screen.getByRole("button", { name: /^Confirm / });

describe("HslPicker", () => {
  it("is a region named by its title", () => {
    renderPicker();
    expect(picker()).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: PICKER_TITLE })).toBeInTheDocument();
  });

  it("opens on DEFAULT_COLOR with no initial color", () => {
    renderPicker();
    expect(checked()).toHaveAccessibleName(toCss(DEFAULT_COLOR));
    expect(confirmButton()).toHaveAccessibleName(`Confirm ${toCss(DEFAULT_COLOR)}`);
  });

  it("confirms the rounded selection, hue normalized after rounding", () => {
    const { onConfirm, onCancel } = renderPicker({ initialColor: { h: 359.96, s: 64.04, l: 56 } });
    fireEvent.click(confirmButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({ h: 0, s: 64, l: 56 });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels from the close button", () => {
    const { onConfirm, onCancel } = renderPicker();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  describe("uncontrolled", () => {
    it("moves the mark on a pick, reports it and confirms it", () => {
      const { onChange, onConfirm } = renderPicker();
      const target = patchAt(0, 0);
      fireEvent.click(target);
      const picked = onChange.mock.calls[0][0] as Hsl;
      expect(onChange).toHaveBeenCalledOnce();
      expect(checked()).toBe(target);
      expect(checked()).toHaveAccessibleName(toCss(picked));
      fireEvent.click(confirmButton());
      expect(onConfirm).toHaveBeenCalledWith(picked);
    });

    it("doesn't report a change when the selection stays", () => {
      const { onChange } = renderPicker();
      fireEvent.click(checked()); // the marked patch: same color
      fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe("controlled", () => {
    it("reports a pick but moves the mark only when value changes", () => {
      const { setValue, onChange } = renderControlled(DEFAULT_COLOR);
      const before = checked();
      const target = patchAt(0, 0);
      fireEvent.click(target);
      expect(onChange).toHaveBeenCalledOnce();
      expect(checked()).toBe(before);
      expect(confirmButton()).toHaveAccessibleName(`Confirm ${toCss(DEFAULT_COLOR)}`);

      const picked = onChange.mock.calls[0][0] as Hsl;
      setValue(picked);
      expect(checked()).toBe(target);
      expect(confirmButton()).toHaveAccessibleName(`Confirm ${toCss(picked)}`);
    });

    it("follows a parent that echoes onChange", () => {
      renderControlled(DEFAULT_COLOR, true);
      const target = patchAt(4, 6);
      fireEvent.click(target);
      expect(checked()).toBe(target);
    });

    it("shows and confirms the parent's value rounded, hue normalized after rounding", () => {
      const onConfirm = vi.fn();
      render(() => (
        <HslPicker
          value={{ h: 359.96, s: 64.04, l: 56 }}
          onConfirm={onConfirm}
          onCancel={vi.fn()}
        />
      ));
      expect(confirmButton()).toHaveAccessibleName("Confirm hsl(0 64% 56%)");
      fireEvent.click(confirmButton());
      expect(onConfirm).toHaveBeenCalledWith({ h: 0, s: 64, l: 56 });
    });

    it("keeps the depth slider on the parent's value when the parent doesn't take a drag", () => {
      const { onChange } = renderControlled(DEFAULT_COLOR);
      fireEvent.click(screen.getByRole("button", { name: /Open slider$/ }));
      const slider = screen.getByRole("slider") as HTMLInputElement;
      fireEvent.input(slider, { target: { value: "80" } });
      expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_COLOR, l: 80 });
      expect(slider.value).toBe(String(DEFAULT_COLOR.l));
    });

    it("lays an off-lattice value onto the grid as a patch", () => {
      const { setValue } = renderControlled(DEFAULT_COLOR);
      const value = { h: 203.4, s: 37.2, l: 56 };
      setValue(value);
      expect(checked()).toHaveAccessibleName(toCss(value));
      expect(within(grid()).getAllByRole("radio", { checked: true })).toHaveLength(1);
    });
  });

  it("puts the controls in the tab order of spec §8", () => {
    renderPicker();
    // No positive tabindex anywhere, so Tab follows document order through these.
    const tabbable = [
      ...picker().querySelectorAll<HTMLElement>("button, input, [tabindex]"),
    ].filter((el) => el.tabIndex >= 0);
    expect(tabbable.every((el) => el.tabIndex === 0)).toBe(true);
    expect(tabbable).toEqual([
      screen.getByRole("button", { name: "Close" }),
      screen.getByRole("button", { name: "Lightness 56%. Open slider" }),
      screen.getByRole("button", { name: turnLabel(START_FACE, "up") }),
      screen.getByRole("button", { name: turnLabel(START_FACE, "left") }),
      checked(),
      screen.getByRole("button", { name: turnLabel(START_FACE, "right") }),
      screen.getByRole("button", { name: turnLabel(START_FACE, "down") }),
      screen.getByRole("button", { name: "Zoom out" }),
      screen.getByRole("button", { name: "Zoom in" }),
      confirmButton(),
    ]);
  });

  it("announces the new face after a turn, not on open", () => {
    renderPicker();
    const live = within(picker()).getByRole("status");
    expect(live).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: turnLabel(START_FACE, "right") }));
    expect(live).toHaveTextContent("Slider: Hue. Grid: Lightness by Saturation.");
    expect(grid()).toHaveAccessibleName("Lightness by Saturation at Hue 210°");
  });

  it.each([
    ["dark", 90],
    ["light", 20],
  ])("uses the %s scheme on a grid at lightness %d", (scheme, l) => {
    renderPicker({ initialColor: { h: 210, s: 64, l } });
    expect(picker()).toHaveAttribute("data-scheme", scheme);
  });

  it("flips the scheme when the grid's colors cross the band", () => {
    renderPicker({ initialColor: { h: 210, s: 64, l: 20 } });
    fireEvent.click(screen.getByRole("button", { name: /Open slider/ }));
    fireEvent.input(screen.getByRole("slider"), { target: { value: "90" } });
    expect(picker()).toHaveAttribute("data-scheme", "dark");
  });
});

// Without element.animate (jsdom) every transition is instant, as above; here they play until `end`.
describe("HslPicker transitions", () => {
  let fake: ReturnType<typeof fakeAnimate>;
  beforeEach(() => (fake = fakeAnimate()));
  afterEach(() => fake.restore());

  const ceiling = () => screen.getByRole("button", { name: /Open slider$/ });
  const press = (key: string, shiftKey = false) => fireEvent.keyDown(checked(), { key, shiftKey });
  /** The previews: inert copies that role queries don't see. */
  const previews = () => [...picker().querySelectorAll<HTMLElement>("[inert][aria-hidden=true]")];

  /** What a grid shows: its patch colors' variables and its marked patch. */
  const shown = (el: HTMLElement) => {
    const radios = within(el).getAllByRole("radio", { hidden: true });
    return {
      colors: radios[0].parentElement!.getAttribute("style"),
      mark: radios.findIndex((radio) => radio.getAttribute("aria-checked") === "true"),
    };
  };
  const shownGrid = () => shown(grid().parentElement!);

  it("shows an inert preview of the target face until a turn commits", () => {
    renderPicker();
    press("ArrowRight", true);
    expect(grid()).toHaveAccessibleName("Hue by Saturation at Lightness 56%");
    const [preview] = previews();
    expect(previews()).toHaveLength(1);
    expect(within(preview).getByRole("radiogroup", { hidden: true })).toHaveAttribute(
      "aria-label",
      "Lightness by Saturation at Hue 210°",
    );

    fake.end();
    expect(previews()).toHaveLength(0);
    expect(grid()).toHaveAccessibleName("Lightness by Saturation at Hue 210°");
  });

  it("keeps focus in the grid across a turn and a zoom from the keyboard", () => {
    renderPicker();
    checked().focus();
    press("ArrowRight", true);
    fake.end();
    expect(checked()).toHaveFocus();
    const before = shownGrid();
    press("+");
    const [target] = previews().map(shown);
    expect(target).not.toEqual(before);
    fake.end();
    expect(previews()).toHaveLength(0);
    expect(shownGrid()).toEqual(target);
    expect(checked()).toHaveFocus();
  });

  it("takes the zoom button back from a limit while the zoom away from it plays", () => {
    renderPicker();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fake.end();
    expect(screen.getByRole("group", { name: "Zoom" })).toHaveTextContent("1×");
  });

  it("confirms a color picked during a turn, before and after it commits", () => {
    const { onChange } = renderPicker();
    press("ArrowRight", true);
    fireEvent.click(patchAt(0, 0));
    const picked = onChange.mock.calls[0][0] as Hsl;
    expect(confirmButton()).toHaveAccessibleName(`Confirm ${toCss(picked)}`);
    fake.end();
    expect(confirmButton()).toHaveAccessibleName(`Confirm ${toCss(picked)}`);
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("previews the parent's value in controlled mode", () => {
    const { setValue } = renderControlled(DEFAULT_COLOR);
    press("ArrowRight", true);
    setValue({ ...DEFAULT_COLOR, h: 90 });
    expect(within(previews()[0]).getByRole("radiogroup", { hidden: true })).toHaveAttribute(
      "aria-label",
      "Lightness by Saturation at Hue 90°",
    );
  });

  it("opens the panel inert, and moves focus to the slider once it is open", () => {
    renderPicker();
    const opener = ceiling();
    opener.focus();
    fireEvent.click(opener);
    expect(screen.queryByRole("slider")).toBeNull();
    // Behind the panel already. jsdom has `inert` only as a property.
    const behind = (el: HTMLElement | null): boolean =>
      !!el && (el.inert || behind(el.parentElement));
    expect(behind(grid())).toBe(true);
    expect(opener).toHaveFocus();
    fireEvent.click(opener); // still opening: asks for what is already happening
    fake.end();
    expect(screen.getByRole("slider")).toHaveFocus();
  });

  it("closes the panel once, however often Escape is pressed, and refocuses the ceiling", () => {
    renderPicker();
    fireEvent.click(ceiling());
    fake.end();
    const slider = screen.getByRole("slider");
    fireEvent.keyDown(slider, { key: "Escape" });
    fireEvent.keyDown(slider, { key: "Escape" });
    fake.end();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(ceiling()).toHaveFocus();
  });

  it.each([
    ["a click", (done: HTMLElement) => fireEvent.click(done)],
    ["Escape", (done: HTMLElement) => fireEvent.keyDown(done, { key: "Escape" })],
  ])("closes the panel from Done by %s, and refocuses the ceiling", (_, act) => {
    renderPicker();
    const done = () => screen.queryByRole("button", { name: "Done" });
    expect(done()).toBeNull();
    fireEvent.click(ceiling());
    fake.end();
    done()!.focus();
    act(done()!);
    fake.end();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(done()).toBeNull();
    expect(ceiling()).toHaveFocus();
  });

  it("doesn't take focus back from a control outside the panel", () => {
    renderPicker();
    fireEvent.click(ceiling());
    confirmButton().focus();
    fake.end();
    expect(confirmButton()).toHaveFocus();
  });

  it("shows the re-laid grid at once, with the old one sliding out over it", () => {
    renderPicker({ initialColor: { h: 210, s: 46, l: 56 } });
    checked().focus();
    // S 46 lays 0 … 92 up the rows; the arrow onto 92 re-lays the grid on 100.
    let old = shownGrid();
    for (let i = 0; previews().length === 0 && i < 9; i++) {
      old = shownGrid();
      press("ArrowUp");
    }
    // The old grid, with the mark already on the patch the arrow moved to.
    expect(shown(previews()[0])).toEqual({
      colors: old.colors,
      mark: patchIndex({ col: 4, row: 0 }),
    });
    expect(shownGrid().colors).not.toBe(old.colors);
    expect(confirmButton()).toHaveAccessibleName("Confirm hsl(210 92% 56%)");
    expect(checked()).toBe(patchAt(4, 1));
    expect(checked()).toHaveFocus();
    fake.end();
    expect(previews()).toHaveLength(0);
  });
});
