import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { MAX_ZOOM, MIN_ZOOM, type ZoomLevel, zoomBy, zoomLabel } from "../hsl/axis";
import { ZoomControl } from "./ZoomControl";

// Auto-cleanup only hooks in when Vitest globals are enabled, which they aren't here.
afterEach(cleanup);

// The level follows the zoom the parent passes back, as PickerFace wires it.
const renderZoom = (initial: ZoomLevel) => {
  const [zoom, setZoom] = createSignal(initial);
  const onZoom = vi.fn((delta: 1 | -1) => setZoom((z) => zoomBy(z, delta)));
  render(() => <ZoomControl zoom={zoom()} onZoom={onZoom} />);
  return {
    onZoom,
    out: screen.getByRole("button", { name: "Zoom out" }),
    in: screen.getByRole("button", { name: "Zoom in" }),
    group: screen.getByRole("group", { name: "Zoom" }),
  };
};

describe("ZoomControl", () => {
  it("shows the level", () => {
    const { group } = renderZoom(3);
    expect(group).toHaveTextContent(zoomLabel(3));
  });

  it("zooms in and out by one level", () => {
    const { onZoom, out, in: zoomIn, group } = renderZoom(2);
    fireEvent.click(zoomIn);
    expect(group).toHaveTextContent("8×");
    fireEvent.click(out);
    fireEvent.click(out);
    expect(onZoom.mock.calls).toEqual([[1], [-1], [-1]]);
    expect(group).toHaveTextContent("2×");
  });

  // Keeping focus at the limit needs a real browser: the KeepsFocusAtTheLimit story checks it.
  it.each([
    ["Zoom out", MIN_ZOOM, "Zoom in"],
    ["Zoom in", MAX_ZOOM, "Zoom out"],
  ] as const)(
    "%s is unavailable at %i; a press there is reported and changes nothing",
    (name, zoom, other) => {
      const { onZoom } = renderZoom(zoom);
      const limited = screen.getByRole("button", { name });
      expect(limited).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByRole("button", { name: other })).toHaveAttribute("aria-disabled", "false");
      fireEvent.click(limited);
      expect(onZoom).toHaveBeenCalledExactlyOnceWith(name === "Zoom in" ? 1 : -1);
      expect(screen.getByRole("group")).toHaveTextContent(zoomLabel(zoom));
    },
  );
});
