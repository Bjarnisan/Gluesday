/**
 * DEV-only crash-test hooks (crash-safe autosave brief, section H). Loaded with a dynamic import
 * behind `import.meta.env.DEV` (diag/install.ts, and ui/App.tsx for the probes), so production
 * builds never contain it, nor crashProbe.ts (diag/__tests__/devOnly.test.ts guards that).
 *
 *   default export: the crash probe the app mounts ('render' and 'region'); App.tsx loads it with
 *   React.lazy, only in a DEV build.
 *
 *   window.__gluesdayDiag.crash(kind)
 *     'render'     throw inside a component on the next render (top-level boundary → crash screen)
 *     'region'     throw inside the RightPanel region (needs <CrashProbe kind="region"/> there)
 *     'error'      an uncaught error in a timeout
 *     'rejection'  an unhandled promise rejection
 *     'context'    lose the viewport's WebGL context (WEBGL_lose_context); restoreContext() after 3 s
 *                  (the browser only restores it if the renderer called preventDefault on the loss)
 *     'hang'       busy-wait 1.5 s (a long task in the log)
 *   plus log, logger(), session, formatLog, formatEntry for tests.
 */
import { formatEntry, formatLog, getLogger, log } from './log';
import * as session from './session';
import { armCrashProbe, CrashProbe, type ProbeKind } from './crashProbe';

export type CrashKind = 'render' | 'region' | 'error' | 'rejection' | 'context' | 'hang';

function loseContext(): string {
  const canvases = [...document.querySelectorAll<HTMLCanvasElement>('.viewport canvas, canvas')];
  for (const c of canvases) {
    // only canvases that already have a WebGL context: getContext with the SAME type returns it
    // (a 2D canvas returns null); the viewport canvas comes first
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
    try {
      gl = (c.getContext('webgl2') as WebGL2RenderingContext | null) ?? (c.getContext('webgl') as WebGLRenderingContext | null);
    } catch {
      gl = null;
    }
    if (!gl) continue;
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return 'no WEBGL_lose_context extension';
    ext.loseContext();
    setTimeout(() => {
      try {
        ext.restoreContext();
      } catch {
        /* ignore */
      }
    }, 3000);
    return 'context lost (restoring in 3 s)';
  }
  return 'no WebGL canvas found';
}

export function crash(kind: CrashKind): string {
  log.warn('app', `test crash requested: ${kind}`);
  switch (kind) {
    case 'render':
    case 'region': {
      const ok = armCrashProbe(kind as ProbeKind);
      return ok ? `armed: the ${kind} probe throws on its next render` : `armed, but no ${kind} probe is mounted (it throws once one renders)`;
    }
    case 'error':
      setTimeout(() => {
        throw new Error('Test crash: an uncaught error (thrown on purpose by __gluesdayDiag)');
      }, 0);
      return 'throwing in a timeout';
    case 'rejection':
      void Promise.reject(new Error('Test crash: an unhandled promise rejection (on purpose, by __gluesdayDiag)'));
      return 'rejected';
    case 'context':
      return loseContext();
    case 'hang':
      // in a task of its own (a long task the observer sees, also when called through devtools)
      setTimeout(() => {
        const t0 = performance.now();
        while (performance.now() - t0 < 1500) {
          /* busy */
        }
      }, 0);
      return 'hanging for 1.5 s';
    default:
      return `unknown kind: ${String(kind)}`;
  }
}

declare global {
  interface Window {
    __gluesdayDiag?: {
      crash: (kind: CrashKind) => string;
      log: typeof log;
      logger: typeof getLogger;
      session: typeof session;
      formatLog: typeof formatLog;
      formatEntry: typeof formatEntry;
    };
  }
}

export function installDevCrashHooks(): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return;
  window.__gluesdayDiag = { crash, log, logger: getLogger, session, formatLog, formatEntry };
}

/**
 * The crash probe App.tsx mounts in a DEV build (React.lazy needs a default export): renders
 * nothing, throws on its next render once crash('render' | 'region') arms it.
 */
export default CrashProbe;
