"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { HeroGridIsland } from "@/components/motion/hero-grid-island";

// GridScan is WebGL-only, so it is loaded on the client and never server-rendered.
const GridScan = dynamic(
  () => import("@/components/motion/grid-scan").then((mod) => mod.GridScan),
  { ssr: false },
);

// WebGL runs a full-screen shader every frame. On narrow screens (phones) that is
// too heavy for many devices and for the mobile performance budget, so they get
// the lightweight 2D hero grid instead.
const WIDE_SCREEN_QUERY = "(min-width: 768px)";

// Shader compilation and the first draw are main-thread work. Mounting the canvas
// on the first idle slot keeps that work off the hydration and LCP critical path.
const IDLE_TIMEOUT_MS = 800;

type IdleWindow = Window & {
  requestIdleCallback?: (
    callback: (deadline: { didTimeout: boolean; timeRemaining: () => number }) => void,
    options?: { timeout: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
};

// Decorative hero background (React Bits GridScan, JavaScript + CSS variant).
// Pointer listeners are on the window, so the wrapper ignores pointer events and
// never blocks links or buttons placed above it.
export function GridScanIsland() {
  const [wideScreen, setWideScreen] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  // Set when the WebGL renderer cannot start (no WebGL2, a shader that fails to
  // link, or an incomplete framebuffer) so the 2D grid keeps the hero alive.
  const [webglFailed, setWebglFailed] = useState(false);
  const handleFail = useCallback(() => setWebglFailed(true), []);

  useEffect(() => {
    const query = window.matchMedia(WIDE_SCREEN_QUERY);
    const update = () => setWideScreen(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const idle = window as IdleWindow;
    if (typeof idle.requestIdleCallback === "function") {
      const handle = idle.requestIdleCallback(() => setReady(true), {
        timeout: IDLE_TIMEOUT_MS,
      });
      return () => idle.cancelIdleCallback?.(handle);
    }
    const handle = window.setTimeout(() => setReady(true), 0);
    return () => window.clearTimeout(handle);
  }, []);

  if (wideScreen === null) return null;
  if (!wideScreen || webglFailed) return <HeroGridIsland />;
  if (!ready) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <GridScan
        cells={8}
        clickEffect="ping"
        depth={3}
        linesColor="#4d4757"
        onFail={handleFail}
        scanColor="#10b981"
        scanDelay={1.6}
        scanDuration={2.4}
      />
    </div>
  );
}
