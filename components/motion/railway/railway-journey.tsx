"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";

const Background = dynamic(
  () => import("@/components/motion/dither-background").then((mod) => mod.Background),
  { ssr: false },
);
import { buildPath } from "./build-path";
import { TrainSvg } from "./train-svg";
import type { BreakpointMode, BuiltRoute } from "./types";
import type { JourneyController } from "./journey-timeline";

/**
 * Wraps the post-hero homepage sections with a scroll-driven SVG railway journey.
 *
 * Performance contract (Lighthouse budget: performance >= 0.9, LCP <= 2800ms on
 * throttled mobile): this section sits below the fold, so nothing heavy may run
 * during initial load. Children render immediately (SSR, no layout shift); the
 * WebGL dither background, route measurement, GSAP/ScrollTrigger timeline and
 * Lenis smooth scroll are all deferred until the section approaches the viewport
 * and the main thread is idle. GSAP, ScrollTrigger and Lenis are dynamically
 * imported so they stay out of the initial bundle entirely.
 */
export function RailwayJourney({ children }: { children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const highlightPathRef = useRef<SVGPathElement>(null);
  const highlightGlowRef = useRef<SVGPathElement>(null);
  const trainRef = useRef<SVGGElement>(null);
  const [route, setRoute] = useState<BuiltRoute | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [ready, setReady] = useState(false);

  // Gate heavy work behind viewport visibility and idle time while keeping
  // the content in the initial HTML.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReducedMotion(motionQuery.matches);
    updateMotion();
    motionQuery.addEventListener("change", updateMotion);

    let idleId: number | undefined;
    let timeoutId: number | undefined;
    let scheduled = false;
    const scheduleReady = () => {
      if (scheduled) return;
      scheduled = true;
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(() => setReady(true), {
          timeout: 1500,
        });
      } else {
        timeoutId = window.setTimeout(() => setReady(true), 0);
      }
    };

    if (typeof IntersectionObserver === "undefined") {
      scheduleReady();
      return () => {
        motionQuery.removeEventListener("change", updateMotion);
        if (idleId !== undefined) window.cancelIdleCallback(idleId);
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          observer.disconnect();
          scheduleReady();
        }
      },
      // Start when the section enters the viewport, not during the hero paint.
      { rootMargin: "0px" },
    );
    observer.observe(container);

    return () => {
      observer.disconnect();
      motionQuery.removeEventListener("change", updateMotion);
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let controller: JourneyController | null = null;
    let activeMode: BreakpointMode = "desktop";
    let rebuildRafId = 0;
    let lastSignature = "";
    let resizeTimer: number | undefined;
    let scheduleRafId = 0;
    let resizeObserver: ResizeObserver | null = null;
    let mm: ReturnType<typeof import("gsap").default.matchMedia> | null = null;
    let tickerCallback: ((time: number) => void) | null = null;
    let lenis: import("lenis").default | null = null;
    let createJourneyTimeline: typeof import("./journey-timeline").createJourneyTimeline | null = null;
    let gsapRef: typeof import("gsap").default | null = null;
    let ScrollTriggerRef: typeof import("gsap/ScrollTrigger").ScrollTrigger | null =
      null;

    const cleanup = () => {
      window.clearTimeout(resizeTimer);
      window.cancelAnimationFrame(scheduleRafId);
      window.cancelAnimationFrame(rebuildRafId);
      container.removeEventListener("load", onMediaLoad, true);
      window.removeEventListener("load", onLoadRefresh);
      window.removeEventListener("resize", scheduleRebuild);
      resizeObserver?.disconnect();
      controller?.cleanup();
      controller = null;
      mm?.revert();
      mm = null;
      if (tickerCallback && gsapRef) {
        gsapRef.ticker.remove(tickerCallback);
      }
      tickerCallback = null;
      lenis?.destroy();
      lenis = null;
    };

    const onMediaLoad = (event: Event) => {
      if (event.target instanceof HTMLImageElement) {
        scheduleRebuild();
      }
    };
    const onLoadRefresh = () => scheduleRebuild();

    const getMode = (): BreakpointMode =>
      window.innerWidth < 640 ? "mobile" : window.innerWidth < 1024 ? "tablet" : "desktop";

    const scheduleRebuild = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        window.cancelAnimationFrame(scheduleRafId);
        scheduleRafId = window.requestAnimationFrame(() =>
          rebuild(reducedMotion ? getMode() : activeMode),
        );
      }, 150);
    };

    const rebuild = (mode: BreakpointMode, force = false) => {
      activeMode = mode;
      const built = buildPath(container, mode);
      const signature = `${mode}:${built.width}x${built.height}:${built.stations
        .map((s) => `${s.id}:${Math.round(s.top)}:${Math.round(s.height)}`)
        .join(",")}`;
      if (!force && signature === lastSignature) {
        return;
      }
      lastSignature = signature;

      controller?.cleanup();
      controller = null;
      setRoute(built);

      if (reducedMotion || !gsapRef || !ScrollTriggerRef) {
        return;
      }

      window.cancelAnimationFrame(rebuildRafId);
      // Wait one frame for React to commit the updated SVG path `d` attribute
      rebuildRafId = window.requestAnimationFrame(() => {
        if (cancelled || !pathRef.current || !trainRef.current || !createJourneyTimeline || !ScrollTriggerRef) return;
        controller = createJourneyTimeline({
          container,
          pathEl: pathRef.current,
          highlightPathEl: highlightPathRef.current,
          highlightGlowEl: highlightGlowRef.current,
          trainRoot: trainRef.current,
          route: built,
          mode,
        });
        ScrollTriggerRef.refresh();
      });
    };

    const init = async () => {
      // Reduced motion: static route only, no GSAP/Lenis download at all.
      if (reducedMotion) {
        rebuild(getMode(), true);
        resizeObserver =
          typeof ResizeObserver !== "undefined"
            ? new ResizeObserver(scheduleRebuild)
            : null;
        resizeObserver?.observe(container);
        container
          .querySelectorAll<HTMLElement>("[data-station]")
          .forEach((el) => resizeObserver?.observe(el));
        container.addEventListener("load", onMediaLoad, true);
        window.addEventListener("load", onLoadRefresh);
        window.addEventListener("resize", scheduleRebuild);
        document.fonts?.ready
          .then(() => { if (!cancelled) scheduleRebuild(); })
          .catch(() => {});
        return;
      }

      // Heavy dependencies stay out of the initial bundle: load them only now
      // that the section is near the viewport and the main thread is idle.
      const [{ default: gsap }, { ScrollTrigger }, { default: Lenis }, timeline] =
        await Promise.all([
          import("gsap"),
          import("gsap/ScrollTrigger"),
          import("lenis"),
          import("./journey-timeline"),
        ]);
      if (cancelled) return;
      createJourneyTimeline = timeline.createJourneyTimeline;
      gsapRef = gsap;
      ScrollTriggerRef = ScrollTrigger;
      gsap.registerPlugin(ScrollTrigger);

      // Single Lenis smooth-scroll instance wired once to ScrollTrigger & gsap.ticker
      if (typeof ResizeObserver !== "undefined") {
        lenis = new Lenis({
          duration: 1.0,
          wheelMultiplier: 0.9,
          smoothWheel: true,
          allowNestedScroll: true,
        });
        lenis.on("scroll", ScrollTrigger.update);
        tickerCallback = (time: number) => {
          lenis?.raf(time * 1000);
        };
        gsap.ticker.add(tickerCallback);
        gsap.ticker.lagSmoothing(0);
      }

      mm = gsap.matchMedia();
      mm.add(
        {
          isDesktop: "(min-width: 1024px)",
          isTablet: "(min-width: 640px) and (max-width: 1023px)",
          isMobile: "(max-width: 639px)",
        },
        (context) => {
          const conds = context.conditions as {
            isDesktop?: boolean;
            isTablet?: boolean;
            isMobile?: boolean;
          };
          const mode: BreakpointMode = conds.isMobile
            ? "mobile"
            : conds.isTablet
              ? "tablet"
              : "desktop";
          rebuild(mode, true);
          return () => {
            controller?.cleanup();
            controller = null;
          };
        },
      );

      resizeObserver =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver(scheduleRebuild)
          : null;
      resizeObserver?.observe(container);
      container
        .querySelectorAll<HTMLElement>("[data-station]")
        .forEach((el) => resizeObserver?.observe(el));

      container.addEventListener("load", onMediaLoad, true);
      window.addEventListener("load", onLoadRefresh);
      window.addEventListener("resize", scheduleRebuild);
      document.fonts?.ready
        .then(() => { if (!cancelled) scheduleRebuild(); })
        .catch(() => {});
    };

    void init().catch((error: unknown) => {
      if (!cancelled) console.error("Unable to initialize railway animation", error);
    });

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [ready, reducedMotion]);

  return (
    <div className="relative overflow-x-clip" ref={containerRef}>
      {ready ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
        >
          <div className="sticky top-0 h-screen w-full overflow-hidden">
            <Background grain speed="slow" />
          </div>
        </div>
      ) : null}
      {route ? (
        <div
          aria-hidden="true"
          className="railway-layer pointer-events-none absolute inset-0 z-10"
        >
          <svg
            className="block h-full w-full"
            fill="none"
            height={route.height}
            viewBox={`0 0 ${route.width} ${route.height}`}
            width={route.width}
          >
            {/* Subtle outer rail bed */}
            <path
              d={route.d}
              stroke="var(--border)"
              strokeLinecap="round"
              strokeOpacity="0.45"
              strokeWidth="4"
            />
            {/* Dashed inner track line */}
            <path
              d={route.d}
              ref={pathRef}
              stroke="var(--muted)"
              strokeDasharray="6 6"
              strokeLinecap="round"
              strokeOpacity="0.4"
              strokeWidth="1.35"
            />
            {/* Highlighted track background glow + active rail when train moves */}
            <path
              d={route.d}
              ref={highlightGlowRef}
              stroke="var(--accent-solid)"
              strokeLinecap="round"
              strokeOpacity="0.14"
              strokeWidth="10"
              style={{ transition: "stroke-opacity 220ms ease" }}
            />
            <path
              d={route.d}
              ref={highlightPathRef}
              stroke="var(--accent-fg)"
              strokeLinecap="round"
              strokeOpacity="0.65"
              strokeWidth="2.2"
              style={{ transition: "stroke-opacity 220ms ease" }}
            />
            {/* Station stop markers */}
            {route.stationMarkers.map((marker) => (
              <g key={marker.id}>
                <circle
                  cx={marker.x}
                  cy={marker.y}
                  fill="var(--background)"
                  r="5.5"
                  stroke="var(--accent-fg)"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                />
                <circle
                  cx={marker.x}
                  cy={marker.y}
                  fill="var(--accent-fg)"
                  fillOpacity="0.75"
                  r="2"
                />
              </g>
            ))}
            {/* Train (hidden in prefers-reduced-motion) */}
            {!reducedMotion ? <TrainSvg ref={trainRef} /> : null}
          </svg>
        </div>
      ) : null}
      <div>{children}</div>
    </div>
  );
}
