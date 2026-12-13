// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RailwayJourney } from "./railway-journey";

vi.mock("next/dynamic", () => ({
  default: () => () => <div data-testid="dither" />,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("deferred railway", () => {
  it("renders content immediately, then starts decoration only after intersection and idle", () => {
    let intersection: IntersectionObserverCallback | undefined;
    let idle: IdleRequestCallback | undefined;
    const disconnect = vi.fn();
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback) { intersection = callback; }
      observe() {}
      disconnect = disconnect;
    });
    vi.stubGlobal("requestIdleCallback", vi.fn((callback: IdleRequestCallback) => { idle = callback; return 7; }));
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: true, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    }));

    const { container, unmount } = render(<RailwayJourney><h2 data-station="one">Station</h2></RailwayJourney>);
    expect(screen.getByText("Station")).toBeVisible();
    expect(screen.queryByTestId("dither")).not.toBeInTheDocument();
    act(() => intersection?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(idle).toBeUndefined();
    act(() => intersection?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(disconnect).toHaveBeenCalled();
    expect(screen.queryByTestId("dither")).not.toBeInTheDocument();
    act(() => idle?.({ didTimeout: false, timeRemaining: () => 10 }));
    expect(screen.getByTestId("dither")).toBeInTheDocument();
    expect(container.querySelector(".railway-layer svg")).toBeInTheDocument();
    expect(container.querySelector("#train-locomotive")).not.toBeInTheDocument();
    unmount();
    expect(window.cancelIdleCallback).toHaveBeenCalledWith(7);
  });
});
