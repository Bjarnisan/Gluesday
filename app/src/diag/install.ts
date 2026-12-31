/**
 * installDiagnostics(): session marker + crash detection, the frontend log and its capture of
 * uncaught errors, console errors/warnings, WebGL context loss, long tasks and memory.
 * (Crash-safe autosave brief, sections A and B.)
 *
 * Runs FIRST in main.tsx, before React renders (main.tsx imports ./boot as its first import).
 * Idempotent. Does nothing without `window` (vitest, node). The render harness and the project
 * test bench never call it.
 *
 * Kept free of the store / React on purpose: it must work even when the rest of the app's modules
 * fail to load. App breadcrumbs (dialogs, status, project changes) are installed by the project
 * lifecycle (diag/breadcrumbs.ts).
 */
import { browserName, buildId, buildInfo } from './buildInfo';
import { cleanText, formatTs, getLogger, httpTransport, log, Logger, pruneMirrors, setActiveLogger, stackOf, webStorage } from './log';
import { aliveSessionIds, currentSession, currentSessionId, previousCrash, startSession, updateSession } from './session';
import { beginStartMark } from './startMark';
import { watchRounding } from './rounding';
import { watchStill } from './still';

let installed = false;

export function diagnosticsInstalled(): boolean {
  return installed;
}

// ---------------------------------------------------------------------------
// Non-fatal error notice ("Something went wrong (it's in the log)." + View log), ≤ 1 per 60 s
// ---------------------------------------------------------------------------

export const NONFATAL_TOAST_GAP_MS = 60_000;

/** A "at most once per `gapMs`" gate. Pure apart from the clock you pass in. */
export function createRateLimiter(gapMs: number): (now: number) => boolean {
  let last = -Infinity;
  return (now: number) => {
    if (now - last < gapMs) return false;
    last = now;
    return true;
  };
}

type NonFatalNotifier = (info: { message: string }) => void;
let notifier: NonFatalNotifier | null = null;
const nonFatalGate = createRateLimiter(NONFATAL_TOAST_GAP_MS);
let fatalShown = false;

/** The UI registers how a non-fatal error is shown (default: the diag toast with View log). */
export function setNonFatalNotifier(fn: NonFatalNotifier | null): void {
  notifier = fn;
}

/** The crash screen is up: no more toasts. */
export function setFatalShown(v: boolean): void {
  fatalShown = v;
}

export function isFatalShown(): boolean {
  return fatalShown;
}

function notifyNonFatal(message: string): void {
  if (fatalShown || !nonFatalGate(Date.now())) return;
  try {
    if (notifier) notifier({ message });
    else
      void import('../ui/diag')
        .then((m) => m.showErrorToast({ message }))
        .catch(() => undefined);
  } catch {
    /* never let the notice break anything */
  }
}

// ---------------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------------

/** Errors the browser reports that are harmless (no toast; logged at debug). */
export function isBenignError(msg: string): boolean {
  return /ResizeObserver loop (limit exceeded|completed with undelivered notifications)/i.test(msg);
}

function shortUrl(u: string | undefined | null): string {
  if (!u) return '';
  if (/^data:/i.test(u)) return `[data URL, ${u.length} chars]`;
  try {
    const url = new URL(u, location.href);
    return url.origin === location.origin ? `${url.pathname}${url.search}`.slice(0, 300) : url.href.slice(0, 300);
  } catch {
    return u.slice(0, 300);
  }
}

function onWindowError(e: Event): void {
  try {
    if (typeof ErrorEvent !== 'undefined' && e instanceof ErrorEvent) {
      const msg = cleanText(e.message || (e.error instanceof Error ? e.error.message : 'Unknown error'), 1000);
      if (isBenignError(msg)) {
        log.debug('app', msg);
        return;
      }
      const where = e.filename ? `${shortUrl(e.filename)}:${e.lineno}:${e.colno}` : undefined;
      // the browser's message often starts with "Uncaught" already
      getLogger().write('error', 'app', `Uncaught error: ${msg.replace(/^Uncaught\s+/, '')}`, where ? { where } : undefined, { stack: stackOf(e.error) });
      updateSession({ lastError: { msg: msg.slice(0, 300), at: Date.now() } });
      notifyNonFatal(msg);
      return;
    }
    // a resource that failed to load (img, script, link): not an exception
    const t = e.target as (Element & { src?: string; href?: string; currentSrc?: string }) | null;
    if (t && t !== (window as unknown) && typeof t.tagName === 'string') {
      log.warn('app', `Could not load a ${t.tagName.toLowerCase()}: ${shortUrl(t.currentSrc || t.src || t.href) || '(no address)'}`);
    }
  } catch {
    /* ignore */
  }
}

function onRejection(e: PromiseRejectionEvent): void {
  try {
    const r = e.reason;
    const msg = r instanceof Error ? `${r.name}: ${r.message}` : cleanText(r, 1000);
    const aborted = r instanceof DOMException && r.name === 'AbortError';
    if (aborted) {
      log.warn('app', `Unhandled promise rejection: ${msg}`);
      return;
    }
    getLogger().write('error', 'app', `Unhandled promise rejection: ${cleanText(msg, 1000)}`, undefined, { stack: stackOf(r) });
    updateSession({ lastError: { msg: msg.slice(0, 300), at: Date.now() } });
    notifyNonFatal(msg);
  } catch {
    /* ignore */
  }
}

let inConsole = false;

/** console.error / console.warn → the log (originals still print). Guarded against re-entry. */
function wrapConsole(): void {
  for (const level of ['error', 'warn'] as const) {
    const orig = console[level];
    if (typeof orig !== 'function' || (orig as { __gluesday?: boolean }).__gluesday) continue;
    const wrapped = function (this: unknown, ...args: unknown[]) {
      orig.apply(console, args);
      if (inConsole) return;
      inConsole = true;
      try {
        let stack: string | undefined;
        const parts: string[] = [];
        const extra: unknown[] = [];
        for (const a of args) {
          if (a instanceof Error) {
            stack ??= stackOf(a);
            parts.push(`${a.name}: ${a.message}`);
          } else if (typeof a === 'string' || typeof a === 'number' || typeof a === 'boolean') parts.push(String(a));
          else extra.push(a);
        }
        // printf-style placeholders are left in; the arguments follow as data
        const msg = parts.join(' ').replace(/%[sdifoOc]/g, '').trim() || '(console message)';
        getLogger().write(level, 'app', `console.${level}: ${msg}`, extra.length ? (extra.length === 1 ? extra[0] : extra) : undefined, { stack });
      } catch {
        /* ignore */
      } finally {
        inConsole = false;
      }
    };
    (wrapped as { __gluesday?: boolean }).__gluesday = true;
    console[level] = wrapped as typeof console.error;
  }
}

/** How long the card view may stay blank after a lost WebGL context before the user is told. */
export const CONTEXT_RESTORE_WAIT_MS = 5_000;
export const CONTEXT_LOST_TEXT = 'The card view stopped drawing (the graphics card was reset). Your card is autosaved: reload Gluesday to carry on.';
const lostCanvases = new Map<EventTarget, ReturnType<typeof setTimeout>>();

function onContextLost(e: Event): void {
  const t = e.target as Element | null;
  const cls = t && 'tagName' in t && t.className ? String(t.className).split(/\s+/)[0] : '';
  log.warn('gl', 'WebGL context lost', { canvas: t && 'tagName' in t ? `${t.tagName.toLowerCase()}${cls ? `.${cls}` : ''}` : undefined });
  // the card view (not a thumbnail or an export canvas): if it does not come back, the editor
  // looks frozen. Keep the work safe and say what to do.
  if (!t || !(t as Element).matches?.('canvas.viewport-canvas')) return;
  if (lostCanvases.has(t)) return;
  lostCanvases.set(
    t,
    setTimeout(() => {
      lostCanvases.delete(t);
      if (fatalShown || !(t as Element).isConnected) return;
      log.error('gl', `The card view did not come back ${CONTEXT_RESTORE_WAIT_MS / 1000} s after the graphics card was reset; told the user to reload`);
      void import('../project/autosave')
        .then((m) => m.checkpoint('the card view stopped drawing'))
        .catch(() => false)
        .finally(() => {
          void import('../ui/project/overlays')
            .then((m) => m.toast(CONTEXT_LOST_TEXT, 'error', 60_000, { label: 'Reload Gluesday', onClick: () => location.reload() }))
            .catch(() => undefined);
        });
    }, CONTEXT_RESTORE_WAIT_MS),
  );
}

function onContextRestored(e: Event): void {
  const t = e.target;
  const pending = t ? lostCanvases.get(t) : undefined;
  if (pending) {
    clearTimeout(pending);
    lostCanvases.delete(t!);
  }
  log.info('gl', 'WebGL context restored');
}

function watchLongTasks(): void {
  try {
    if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('longtask')) return;
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.duration > 1000) log.warn('perf', `The page was busy for ${(e.duration / 1000).toFixed(1)} s (a long task)`, { ms: Math.round(e.duration) });
      }
    });
    po.observe({ type: 'longtask', buffered: true });
  } catch {
    /* not supported */
  }
}

let lastHeapWarn = 0;

function sampleMemory(): void {
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  if (!m) return;
  const mb = (n: number) => Math.round(n / 1048576);
  const used = m.usedJSHeapSize / m.jsHeapSizeLimit;
  log.debug('perf', 'memory', { usedMB: mb(m.usedJSHeapSize), totalMB: mb(m.totalJSHeapSize), limitMB: mb(m.jsHeapSizeLimit) });
  if (used > 0.8 !== !!currentSession()?.lowMemory) updateSession({ lowMemory: used > 0.8 });
  if (used > 0.8 && Date.now() - lastHeapWarn > 600_000) {
    lastHeapWarn = Date.now();
    log.warn('perf', `Memory is running low: the page uses ${Math.round(used * 100)}% of what the browser allows (${mb(m.usedJSHeapSize)} of ${mb(m.jsHeapSizeLimit)} MB)`);
  }
}

function sessionHeader(id: string, persistent: boolean, locks: boolean): void {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const b = buildInfo();
  const scr = typeof screen !== 'undefined' ? `${screen.width}x${screen.height}` : '?';
  const dpr = Math.round((window.devicePixelRatio || 1) * 100) / 100;
  const browser = browserName(nav.userAgent || '');
  const text = `session ${id} started ${formatTs(Date.now()).slice(0, 19)} · build ${buildId(b)} · ${browser} · ${scr}@${dpr}`;
  getLogger().write('info', 'app', text, {
    build: b,
    mode: import.meta.env.DEV ? 'dev' : 'production',
    userAgent: nav.userAgent,
    screen: scr,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    devicePixelRatio: dpr,
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
    webgl2: typeof WebGL2RenderingContext !== 'undefined',
    language: nav.language,
    page: `${location.pathname}${location.search}`.slice(0, 200),
    crashDetection: persistent ? (locks ? 'markers + web locks' : 'markers + heartbeat') : 'off',
  }, { kind: 'header' });
}

/**
 * Installs diagnostics for this page. Idempotent; a no-op without `window` (vitest / node).
 */
export function installDiagnostics(): void {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') return;
  if (import.meta.env.MODE === 'test') return;
  installed = true;
  try {
    const b = buildInfo();
    const sess = startSession({ build: buildId(b) });
    if (sess.persistent) beginStartMark();
    let storage: ReturnType<typeof webStorage> = null;
    try {
      storage = sess.persistent ? webStorage(window.localStorage) : null;
    } catch {
      storage = null;
    }
    if (sess.persistent) watchStill(sess.id);
    const logger = new Logger(sess.id, { storage, transport: httpTransport });
    setActiveLogger(logger);
    sessionHeader(sess.id, sess.persistent, sess.locks);
    if (!sess.persistent) log.warn('app', 'localStorage is not available: crash detection and the crash-surviving log copy are off for this session');
    logger.flushMirror();
    logger.start();
    logger.shipSoon(0);

    // earlier sessions: re-ship what never reached the log file (first: it reads their mirrors),
    // then keep the last 3 mirrors, plus this one, other open windows', the crashed session's and
    // those still being re-shipped (the log viewer and the next start need them)
    void Promise.all([aliveSessionIds().catch(() => [] as string[]), previousCrash().catch(() => null)]).then(([alive, crash]) => {
      const n = logger.queueReship([sess.id, ...alive]);
      if (n) log.info('app', `Sending ${n} log line(s) of an earlier session that never reached the log file`);
      if (storage) {
        const protect = [sess.id, ...alive];
        if (crash) protect.push(crash.session.id);
        for (const s of logger.reshipSessions()) if (protect.length < 8 && !protect.includes(s)) protect.push(s);
        pruneMirrors(storage, 3, protect);
      }
    });

    window.addEventListener('error', onWindowError, true);
    window.addEventListener('unhandledrejection', onRejection);
    wrapConsole();
    document.addEventListener('webglcontextlost', onContextLost, true);
    document.addEventListener('webglcontextrestored', onContextRestored, true);
    watchLongTasks();
    watchRounding(browserName(navigator.userAgent), (line) => log.warn('app', line));
    sampleMemory();
    setInterval(sampleMemory, 60_000);
    window.addEventListener('pagehide', () => {
      log.info('app', 'page closing (pagehide)');
      getLogger().onHide();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        getLogger().flushMirror();
        void getLogger().ship();
      }
    });

    if (import.meta.env.DEV) {
      void import('./devCrash')
        .then((m) => m.installDevCrashHooks())
        .catch(() => undefined);
    }
  } catch (e) {
    // diagnostics must never stop the app from starting
    try {
      console.warn('diagnostics: install failed', e);
    } catch {
      /* ignore */
    }
  }
}

/** This session's id (null before installDiagnostics). */
export function sessionId(): string | null {
  return currentSessionId();
}
