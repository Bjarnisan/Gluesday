/**
 * The program itself: everything but the first page of a new browser. That one (main.tsx) runs it behind itself; where nothing is asked first
 * it starts by itself (run).
 */
// FIRST: session marker (crash detection) + the log, before any other app module is evaluated
import './diag/boot';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot, type RootOptions } from 'react-dom/client';
import './fonts/loadFonts';
import { App, QuickApp } from './ui/App';
import { handleFatalError } from './diag/fatal';
import { getLogger, stackOf } from './diag/log';
import { watchStart } from './diag/startMark';
import { AppErrorBoundary, isSelfLoggingBoundary } from './ui/diag/ErrorBoundary';
import { showBareCrashPage } from './ui/diag/CrashScreen';
import { keepFrameLater } from './ui/startFrame';
import { tellWhenDrawn } from './ai/drawn';
import { engine } from './engine/Engine';
import { cardSeen, onItsWay } from './project/onItsWay';
import { aheadState } from './project/openAhead';
import { useQuickEntry } from './quick/view';
import { idle, loadLater } from './util/later';

// the speed test for ray tracing is a page of its own (raytest/): no card is open beside it
const RayTest = new URLSearchParams(location.search).has('raytest') ? lazy(() => import('./raytest/RayTest')) : null;

keepFrameLater(); // for the next start
tellWhenDrawn(engine); // the helper's AI part waits for that
watchStart(engine); // this start went well: the next one need not worry
// (what the first picture did without)
const first = engine.onFrame(() => {
  const s = engine.getStatus();
  if (s.warming || s.building) return;
  first();
  void loadLater(quiet);
});
/** Not while a card is being opened, nor while the pieces of one that is asked about are made ahead. */
async function quiet(): Promise<void> {
  while (onItsWay() || engine.getStatus().building || /^(waiting|working)$/.test(aheadState.state)) await new Promise((ok) => setTimeout(ok, 50));
  await idle();
}
engine.onFrame(() => {
  if (!onItsWay()) return;
  const s = engine.getStatus();
  if (!s.warming && !s.building) cardSeen(engine.getProject()?.id);
});

export const Program = () => <AppErrorBoundary>{RayTest ? <Suspense><RayTest /></Suspense> : <App />}</AppErrorBoundary>;

export const errors: Required<Pick<RootOptions, 'onUncaughtError' | 'onCaughtError' | 'onRecoverableError'>> = {
  // Backstop for an error no error boundary caught (the crash screen itself failed): marks the
  // session crashed, logs, autosaves, and puts up a plain crash page without React.
  onUncaughtError: (error, info) => {
    void handleFatalError(error, { componentStack: info.componentStack }).finally(() => showBareCrashPage(error instanceof Error ? `${error.name}: ${error.message}` : String(error)));
    showBareCrashPage(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  },
  // Our boundaries (ui/diag) log what they catch; anything else a boundary catches is logged here
  // (instead of React's console.error, which the log would otherwise record a second time).
  onCaughtError: (error, info) => {
    if (import.meta.env.DEV) console.info('[caught by an error boundary]', error);
    if (isSelfLoggingBoundary(info.errorBoundary)) return;
    getLogger().write('error', 'render', `An error boundary caught: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`, undefined, {
      stack: [stackOf(error), info.componentStack?.trim() ? `Component stack:${info.componentStack}` : ''].filter(Boolean).join('\n') || undefined,
    });
  },
  // React's own message is generic ("There was an error while hydrating…"): the real error is its cause
  onRecoverableError: (error, info) => {
    const cause = error instanceof Error && error.cause !== undefined ? error.cause : undefined;
    const line = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    getLogger().write('warn', 'render', `React recovered from an error: ${line(error)}${cause !== undefined ? ` (caused by ${line(cause)})` : ''}`, undefined, {
      stack: [stackOf(cause ?? error), info.componentStack?.trim() ? `Component stack:${info.componentStack}` : ''].filter(Boolean).join('\n') || undefined,
    });
  },
};

/** The start where nothing is asked first: the page is put together in one go. */
export function run(): void {
  const root = createRoot(document.getElementById('root')!, errors), show = (): void => root.render(<StrictMode><Program /></StrictMode>);
  // (the quick card is the first thing on the screen then: its program first, or an empty page would be. If it does not come, the page says so.
  // The card view begins the drawing programs itself. Begun here, before React, the page of a new browser stood still behind them: NFR-199)
  if (useQuickEntry.getState().view === 'quick' && !RayTest) void QuickApp.load().then(show, show);
  else show();
}
