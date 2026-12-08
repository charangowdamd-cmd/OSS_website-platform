// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// GridScan pulls in a WebGL renderer, which jsdom cannot run. The island's job is
// only to choose a renderer, so both renderers are replaced by markers here.
vi.mock("@/components/motion/grid-scan", () => ({
  GridScan: () => <div data-testid="grid-scan-webgl" />,
}));

vi.mock("@/components/motion/hero-grid-island", () => ({
  HeroGridIsland: () => <div data-testid="hero-grid-2d" />,
}));

function mockViewport(wide: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) => ({
      matches: wide && query === "(min-width: 768px)",
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  );
}

async function renderIsland() {
  const { GridScanIsland } = await import("@/components/motion/grid-scan-island");
  return render(<GridScanIsland />);
}

describe("GridScanIsland", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("uses the WebGL GridScan on wide screens", async () => {
    mockViewport(true);
    const { container } = await renderIsland();

    await waitFor(() => expect(screen.getByTestId("grid-scan-webgl")).toBeInTheDocument());
    expect(container.querySelector("[aria-hidden='true'].pointer-events-none")).not.toBeNull();
    expect(screen.queryByTestId("hero-grid-2d")).toBeNull();
  });

  it("falls back to the lightweight 2D hero grid on narrow screens", async () => {
    mockViewport(false);
    const { container } = await renderIsland();

    // Positive assertion: the 2D renderer must actually mount, otherwise a
    // `return null` regression in the narrow branch would still pass.
    await waitFor(() => expect(screen.getByTestId("hero-grid-2d")).toBeInTheDocument());
    expect(container.querySelector(".grid-scan")).toBeNull();
    expect(screen.queryByTestId("grid-scan-webgl")).toBeNull();
  });

  it("keeps the 2D grid when WebGL cannot start", async () => {
    mockViewport(true);
    // The real GridScan calls onFail when WebGL2 or its shaders cannot start.
    // This mock reports that failure the way GridScan does: from an effect.
    vi.doMock("@/components/motion/grid-scan", () => ({
      GridScan: ({ onFail }: { onFail?: () => void }) => {
        useEffect(() => onFail?.(), [onFail]);
        return <div data-testid="grid-scan-webgl" />;
      },
    }));

    await renderIsland();

    await waitFor(() => expect(screen.getByTestId("hero-grid-2d")).toBeInTheDocument());
    expect(screen.queryByTestId("grid-scan-webgl")).toBeNull();
  });
});
