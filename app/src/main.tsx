// FIRST: session marker (crash detection) + the log, before any other app module is evaluated
import './diag/boot';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './fonts/loadFonts';
import { App } from './ui/App';
import { installDiagnostics } from './diag/install';
import { handleFatalError } from './diag/fatal';
import { getLogger, stackOf } from './diag/log';
import { watchStart } from './diag/startMark';
import { AppErrorBoundary, isSelfLoggingBoundary } from './ui/diag/ErrorBoundary';
import { showBareCrashPage } from './ui/diag/CrashScreen';
import { keepFrameLater } from './ui/startFrame';
import { tellWhenDrawn } from './ai/drawn';
import { engine } from './engine/Engine';
import { startEarly } from './engine/early';
import { useQuickEntry } from './quick/entry';

// the speed test for ray tracing is a page of its own (raytest/): no card is open beside it
const RayTest = new URLSearchParams(location.search).has('raytest') ? lazy(() => import('./raytest/RayTest')) : null;

installDiagnostics(); // idempotent: ./diag/boot already ran it
keepFrameLater(); // for the next start
tellWhenDrawn(engine); // the helper's AI part waits for that
watchStart(engine); // this start went well: the next one need not worry

// (the drawing programs are made by other threads while React puts the page together: begun 0.15 s sooner than from the card view itself)
if (!RayTest && useQuickEntry.getState().view === 'full') startEarly();

createRoot(document.getElementById('root')!, {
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
}).render(
  <StrictMode>
    <AppErrorBoundary>
      {RayTest ? <Suspense><RayTest /></Suspense> : <App />}
    </AppErrorBoundary>
  </StrictMode>,
);
