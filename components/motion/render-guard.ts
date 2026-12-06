/**
 * Guards that keep the decorative WebGL scenes from starving the main thread
 * in constrained rendering environments. CI and Lighthouse run on software
 * rasterizers (SwiftShader) where one full-screen shader frame can block the
 * main thread for hundreds of milliseconds, so the scenes must fall back to a
 * static CSS backdrop instead of animating there at all.
 */

const SLOW_RENDERER = /swiftshader|llvmpipe|softpipe|basic render|mesa offscreen|software/i;

/**
 * True when the WebGL context is backed by a CPU rasterizer. Detection is
 * best-effort: browsers may mask the renderer string, in which case the
 * runtime gap watchdog is the fallback safety net.
 */
export function isSoftwareGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    return SLOW_RENDERER.test(renderer);
  } catch {
    return false;
  }
}

/**
 * Watches the wall-clock gap between animation frames. rAF callbacks arrive
 * ~16ms apart on a healthy device; sustained gaps over `budgetMs` mean the
 * environment cannot afford the scene, so `onFreeze` runs once after `limit`
 * consecutive slow frames.
 */
export function createGapWatchdog(onFreeze: () => void, budgetMs = 120, limit = 3) {
  let last: number | null = null;
  let slow = 0;
  return {
    tick(now: number) {
      if (last !== null) {
        slow = now - last > budgetMs ? slow + 1 : 0;
        if (slow >= limit) {
          slow = 0;
          onFreeze();
        }
      }
      last = now;
    },
  };
}
