// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GridScan } from "@/components/motion/grid-scan";

describe("GridScan", () => {
  it("renders a decorative, aria-hidden WebGL canvas inside its container", () => {
    const { container } = render(<GridScan linesColor="#4d4757" scanColor="#10b981" />);
    const root = container.querySelector(".grid-scan");
    const canvas = container.querySelector("canvas");

    expect(root).toBeInTheDocument();
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveClass("grid-scan-canvas");
  });

  it("does not render a camera element unless webcam tracking is enabled", () => {
    const { container } = render(<GridScan />);
    expect(container.querySelector("video")).toBeNull();
  });

  it("reports a startup failure so callers can render a fallback", () => {
    // jsdom has no WebGL2 context, which is the same path a real browser without
    // WebGL2 takes: GridScan must signal it rather than leave a blank canvas.
    const onFail = vi.fn();
    render(<GridScan onFail={onFail} />);
    expect(onFail).toHaveBeenCalled();
  });

  it("passes extra props and custom class names through to the container", () => {
    const { container } = render(<GridScan className="hero-bg" data-testid="scan" />);
    const root = container.querySelector(".grid-scan");

    expect(root).toHaveClass("grid-scan", "hero-bg");
    expect(root).toHaveAttribute("data-testid", "scan");
  });
});
