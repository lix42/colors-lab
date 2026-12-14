import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { Hsl } from "../color/hsl";
import { START_FACE } from "../hsl/cube";
import { DepthControl } from "./DepthControl";

// Auto-cleanup only hooks in when Vitest globals are enabled, which they aren't here.
afterEach(cleanup);

const SELECTION: Hsl = { h: 210, s: 64, l: 56.3 };

// The parent owns `expanded`, as the reducer will; "turn" closes the panel from outside it.
const renderControl = () => {
  const [expanded, setExpanded] = createSignal(false);
  render(() => (
    <>
      <DepthControl
        face={START_FACE}
        selection={SELECTION}
        expanded={expanded()}
        onToggle={() => setExpanded((e) => !e)}
        onDepth={() => {}}
      >
        <button type="button">patch</button>
      </DepthControl>
      <button type="button" onClick={() => setExpanded(false)}>
        turn
      </button>
    </>
  ));
  const ceiling = () => screen.queryByRole("button", { name: /Open slider/ });
  return { ceiling };
};

describe("DepthControl", () => {
  it("shows the ceiling or the panel, never both", () => {
    const { ceiling } = renderControl();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();

    fireEvent.click(ceiling()!);
    expect(screen.getByRole("slider")).toBeInTheDocument();
    expect(ceiling()).toBeNull(); // hidden: still in place, out of the accessibility tree
    // the covered grid region is inert (jsdom doesn't apply inert to role queries, so check it)
    const region = () => screen.getByText("patch").parentElement!;
    expect(region().inert).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(ceiling()).toBeInTheDocument();
    expect(region().inert).toBe(false);
  });

  it("moves focus into the slider on open and back to the ceiling on Done", () => {
    const { ceiling } = renderControl();
    ceiling()!.focus();

    fireEvent.click(ceiling()!);
    expect(screen.getByRole("slider")).toHaveFocus();

    const done = screen.getByRole("button", { name: "Done" });
    done.focus();
    fireEvent.click(done);
    expect(ceiling()).toHaveFocus();
  });

  it("closes on Escape from the slider and returns focus to the ceiling", () => {
    const { ceiling } = renderControl();
    fireEvent.click(ceiling()!);

    expect(fireEvent.keyDown(screen.getByRole("slider"), { key: "Escape" })).toBe(false);
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(ceiling()).toHaveFocus();
  });

  it("leaves focus alone when the panel closes from outside it", () => {
    const { ceiling } = renderControl();
    fireEvent.click(ceiling()!);
    const turn = screen.getByRole("button", { name: "turn" });
    turn.focus();

    fireEvent.click(turn);
    expect(ceiling()).not.toHaveFocus();
    expect(turn).toHaveFocus();
  });

  it("passes the same depth gradient to the ceiling and the slider track", () => {
    const { ceiling } = renderControl();
    const gradient = ceiling()!.style.getPropertyValue("--ceiling-gradient");
    expect(gradient).toMatch(/^linear-gradient\(to bottom, hsl\(210 64% 100%\), /);

    fireEvent.click(ceiling()!);
    expect(screen.getByRole("slider").style.getPropertyValue("--track-gradient")).toBe(gradient);
  });
});
