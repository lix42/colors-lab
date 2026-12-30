import { vi } from "vite-plus/test";

export type FakeAnimation = {
  el: HTMLElement;
  keyframes: Keyframe[];
  timing: KeyframeAnimationOptions;
  onfinish: (() => void) | null;
  cancel: () => void;
};

/**
 * Test helper: gives jsdom, which has no Web Animations, an `element.animate` whose animations run
 * until `end()`. `running` holds the ones neither ended nor cancelled.
 */
export const fakeAnimate = () => {
  const running: FakeAnimation[] = [];
  const animate = vi.fn(function (
    this: HTMLElement,
    keyframes: Keyframe[],
    timing: KeyframeAnimationOptions,
  ) {
    const animation: FakeAnimation = {
      el: this,
      keyframes,
      timing,
      onfinish: null,
      cancel: () => {
        const i = running.indexOf(animation);
        if (i >= 0) running.splice(i, 1);
      },
    };
    running.push(animation);
    return animation;
  });
  Object.defineProperty(Element.prototype, "animate", { configurable: true, value: animate });
  return {
    running,
    animate,
    /** Every running animation reaches its end. */
    end: () => {
      for (const animation of running.splice(0)) animation.onfinish?.();
    },
    restore: () => Reflect.deleteProperty(Element.prototype, "animate"),
  };
};

/** Test helper: the user asks for reduced motion, until `vi.unstubAllGlobals()`. */
export const stubReducedMotion = () => vi.stubGlobal("matchMedia", () => ({ matches: true }));
