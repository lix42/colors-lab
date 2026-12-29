import {
  type Component,
  createEffect,
  createSignal,
  type JSX,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fireEvent, within } from "storybook/test";
import { css, cx } from "../../styled-system/css";
import type { Hsl } from "../color/hsl";
import type { ZoomLevel } from "../hsl/axis";
import { type Face, START_FACE, type TurnDirection } from "../hsl/cube";
import { depthGradient } from "../hsl/depth";
import { ceilingStops } from "../hsl/face";
import {
  BASE_DURATION,
  dropFrame,
  type ElementFrame,
  PLAY_EASING,
  progressStops,
  relayFrame,
  settleTiming,
  type Size,
  type SwapFrame,
  turnFrame,
  zoomFrame,
} from "../hsl/motion";
import type { PickerAction } from "../hsl/state";
import { FaceGrid } from "./FaceGrid";
import { PickerFace } from "./PickerFace";
import { createPickerStory } from "./storyState";
import { ground, PICKER_MAX_WIDTH } from "./surface";

// Scrubs the frames of src/hsl/motion.ts on the real components, before and apart from the
// controller that plays them in the picker. "Flick" settles from 0.3 at a finger's speed.

/** One animated element: where it is, and its style at each progress. */
type Part = { el: HTMLElement; frame: (p: number) => ElementFrame };

const FLICK_FROM = 0.3;
/** Progress per ms: 1.5 px/ms across a 400 px face. */
const FLICK_VELOCITY = 1.5 / 400;

const controls = css({
  display: "flex",
  alignItems: "center",
  gap: "3",
  mb: "4",
  fontSize: "sm",
  "& button": {
    px: "3",
    py: "1",
    rounded: "md",
    borderWidth: "1px",
    borderColor: "picker.line",
    cursor: "pointer",
  },
});

const Scrubber: Component<{
  base: number;
  /** The animated elements, read once they are mounted. */
  parts: () => Part[];
  children: JSX.Element;
}> = (props) => {
  const [progress, setProgress] = createSignal(0);
  let parts: Part[] = [];
  let playing: Animation[] = [];

  const stop = () => {
    for (const animation of playing) animation.cancel();
    playing = [];
  };
  onCleanup(stop);

  const play = (from: number, to: number, timing: { duration: number; easing: string }) => {
    stop();
    const stops = progressStops(from, to);
    playing = parts.map(({ el, frame }) =>
      el.animate(
        stops.map((s) => ({ ...frame(s.progress), offset: s.offset })),
        timing,
      ),
    );
    // The resting style underneath, for when the animations end.
    setProgress(to);
  };
  const triggered = () => ({ duration: props.base, easing: PLAY_EASING });

  onMount(() => {
    parts = props.parts();
    createEffect(() => {
      const p = progress();
      for (const { el, frame } of parts) Object.assign(el.style, frame(p));
    });
  });

  return (
    <div class={cx(ground, css({ p: "4", fontFamily: "body" }))}>
      <div class={controls}>
        <label>
          Progress{" "}
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={progress()}
            onInput={(e) => {
              stop();
              setProgress(Number(e.currentTarget.value));
            }}
          />
        </label>
        <button type="button" onClick={() => play(0, 1, triggered())}>
          Play
        </button>
        <button type="button" onClick={() => play(1, 0, triggered())}>
          Back
        </button>
        <button
          type="button"
          onClick={() =>
            play(FLICK_FROM, 1, settleTiming(props.base, FLICK_FROM, 1, FLICK_VELOCITY))
          }
        >
          Flick
        </button>
      </div>
      {props.children}
    </div>
  );
};

const stack = css({
  display: "grid",
  w: "fit-content",
  "& > *": { gridArea: "1 / 1" },
});
/** A face's width in the picker, or what the page leaves for it. */
const faceWidth = { width: `min(${PICKER_MAX_WIDTH}, 100vw - 4rem)` };
const noop = () => {};

/** Two layers, the target over the current, moved by one `SwapFrame` function. */
const Swap: Component<{
  base: number;
  /** `size` is a layer's; both have the same. */
  frame: (p: number, size: Size) => SwapFrame;
  current: JSX.Element;
  target: JSX.Element;
}> = (props) => {
  let current!: HTMLDivElement;
  let target!: HTMLDivElement;
  return (
    <Scrubber
      base={props.base}
      parts={() => {
        const size = { width: current.offsetWidth, height: current.offsetHeight };
        return [
          { el: current, frame: (p) => props.frame(p, size).current },
          { el: target, frame: (p) => props.frame(p, size).target },
        ];
      }}
    >
      <div class={stack}>
        <div ref={(el) => (current = el)}>{props.current}</div>
        <div ref={(el) => (target = el)} inert aria-hidden="true">
          {props.target}
        </div>
      </div>
    </Scrubber>
  );
};

type Args = {
  initial: Hsl;
  face: Face;
  zoom: ZoomLevel;
  direction: TurnDirection;
  delta: 1 | -1;
};

/** The state before `action` and the one it leads to, each laid out. */
const pair = (args: Args, action: PickerAction) => {
  const current = createPickerStory(args.initial, args.face, args.zoom);
  const target = createPickerStory(args.initial, args.face, args.zoom);
  target.dispatch(action);
  return { current, target };
};

type PickerStory = ReturnType<typeof createPickerStory>;
const marks = (current: PickerStory, target: PickerStory) => ({
  current: current.layout().mark,
  target: target.layout().mark,
});

const StoryFace: Component<{ story: PickerStory }> = (props) => (
  <div style={faceWidth}>
    <PickerFace
      state={props.story.state()}
      layout={props.story.layout()}
      dispatch={props.story.dispatch}
      onTurn={noop}
      onZoom={noop}
      onToggle={noop}
    />
  </div>
);

const StoryGrid: Component<{ story: PickerStory }> = (props) => (
  <FaceGrid
    params={props.story.layout().params}
    mark={props.story.layout().mark}
    label="Grid"
    dispatch={props.story.dispatch}
  />
);

const TurnStage: Component<Args> = (props) => {
  const { current, target } = pair(props, { type: "turn", direction: props.direction });
  return (
    <Swap
      base={BASE_DURATION.turn}
      frame={(p, size) => turnFrame(props.direction, size, p)}
      current={<StoryFace story={current} />}
      target={<StoryFace story={target} />}
    />
  );
};

const ZoomStage: Component<Args> = (props) => {
  const { current, target } = pair(props, { type: "zoom", delta: props.delta });
  return (
    <Swap
      base={BASE_DURATION.zoom}
      frame={(p) => zoomFrame(props.delta, marks(current, target), p)}
      current={<StoryGrid story={current} />}
      target={<StoryGrid story={target} />}
    />
  );
};

// S 46 lays 0 … 92; a pick of 92 leaves the end 100 just past the grid, so the edge rule re-lays.
const RELAY_FROM: Hsl = { h: 210, s: 46, l: 56 };
const RELAY_PICK: Hsl = { ...RELAY_FROM, s: 92 };

const RelayStage: Component = () => {
  const current = createPickerStory(RELAY_FROM, START_FACE, 0);
  const target = createPickerStory(RELAY_FROM, START_FACE, 0);
  current.dispatch({ type: "pick", color: RELAY_PICK });
  target.dispatch({
    type: "reachEnd",
    after: target.dispatch({ type: "pick", color: RELAY_PICK }),
  });
  return (
    <Swap
      base={BASE_DURATION.relay}
      frame={(p) => relayFrame(marks(current, target), p)}
      current={<StoryGrid story={current} />}
      target={<StoryGrid story={target} />}
    />
  );
};

const DropStage: Component<Args> = (props) => {
  const story = createPickerStory(props.initial, props.face, props.zoom);
  story.dispatch({ type: "toggleExpanded" });
  let root!: HTMLDivElement;

  // The picker's own open panel, found from its slider; the gradient layer is the story's until
  // DepthPanel has one.
  const parts = (): Part[] => {
    const panel =
      root.querySelector<HTMLElement>("input[type=range]")!.parentElement!.parentElement!;
    const plane = root.querySelector<HTMLElement>("button[aria-label$='Open slider'] > span")!;
    const content = [...panel.children] as HTMLElement[];
    const gradient = document.createElement("div");
    Object.assign(gradient.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
      borderRadius: "inherit",
      background: depthGradient(ceilingStops(props.face, props.initial)),
    });
    panel.append(gradient);
    const size = {
      ceiling: { width: plane.offsetWidth, height: plane.offsetHeight },
      panel: { width: panel.offsetWidth, height: panel.offsetHeight },
    };
    return [
      { el: panel, frame: (p) => dropFrame(size, p).panel },
      { el: gradient, frame: (p) => dropFrame(size, p).gradient },
      ...content.map((el) => ({ el, frame: (p: number) => dropFrame(size, p).content })),
    ];
  };

  return (
    <Scrubber base={BASE_DURATION.drop} parts={parts}>
      <div ref={(el) => (root = el)}>
        <StoryFace story={story} />
      </div>
    </Scrubber>
  );
};

/** Renders a stage anew for new args: it lays out its two states once. */
const staged = (Stage: Component<Args>) => (args: Args) => (
  <Show when={JSON.stringify(args)} keyed>
    <Stage {...args} />
  </Show>
);

const meta = {
  title: "Picker/Motion",
  component: TurnStage,
  args: {
    initial: { h: 210, s: 64, l: 56 },
    face: START_FACE,
    zoom: 0,
    direction: "right",
    delta: 1,
  },
  render: staged(TurnStage),
  argTypes: {
    direction: { control: "select", options: ["left", "right", "up", "down"] },
    delta: { control: "select", options: [1, -1] },
  },
  // Half way: both elements of a swap show, so the a11y and visual checks see a moving frame.
  play: async ({ canvasElement }) => {
    const slider = within(canvasElement).getByRole("slider", { name: "Progress" });
    await fireEvent.input(slider, { target: { value: "0.5" } });
    await expect(slider).toHaveValue("0.5");
  },
} satisfies Meta<typeof TurnStage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TurnRight: Story = {};

export const TurnUp: Story = { args: { direction: "up" } };

export const ZoomIn: Story = { render: staged(ZoomStage) };

export const ZoomOut: Story = {
  args: { zoom: 2, delta: -1 },
  render: staged(ZoomStage),
};

/** An edge pick just short of the end: the grid slides a row to bring the end in. */
export const Relay: Story = { render: () => <RelayStage /> };

export const PanelDrop: Story = { render: staged(DropStage) };
