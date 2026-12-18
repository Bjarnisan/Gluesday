/**
 * What the error boundaries call (crash-safe autosave brief, section E). The boundary components
 * and the CrashScreen are the UI's; the logic is here.
 *
 *   handleFatalError(error, { componentStack })   top-level boundary tripped:
 *       1. markCrashed(reason)  2. log the error + component stack
 *       3. a forced autosave, guarded (the state may be bad): gives up after 3 s
 *       resolves { autosavedAt } for "Your work was autosaved at 21:42:10."
 *   handleRegionError(region, error, componentStack)   a panel crashed: logged at error level,
 *       the session is NOT marked crashed.
 */
import { cleanText, formatTs, getLogger, stackOf } from './log';
import { markCrashed } from './session';
import { setFatalShown } from './install';
import { autosaveNow, lastAutosaveTime } from '../project/autosave';

export const FATAL_AUTOSAVE_TIMEOUT_MS = 3_000;

export interface FatalResult {
  /** Time of the last good autosave (this one, or an earlier one), null if none. */
  autosavedAt: number | null;
  /** Whether the forced autosave at the crash succeeded. */
  savedNow: boolean;
  /** Short reason ("TypeError: x is undefined"). */
  reason: string;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${cleanText(error.message, 400)}` : cleanText(error, 400);
}

function withComponentStack(error: unknown, componentStack?: string | null): string | undefined {
  const st = stackOf(error);
  const cs = componentStack?.trim();
  if (!cs) return st;
  const comp = cs
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 25)
    .join('\n');
  return `${st ?? reasonOf(error)}\nComponent stack:\n${comp}`;
}

let fatalOnce: Promise<FatalResult> | null = null;
/** The first error the top-level boundary caught (logged at once: the crash screen may fail too). */
let firstFatal: { error: unknown } | null = null;

/**
 * The top-level boundary caught `error` (called from getDerivedStateFromError, before the crash
 * screen renders): marks the session crashed and logs the error right away, so it is not lost when
 * the crash screen itself fails and componentDidCatch never runs. Runs once.
 */
export function noteFatalError(error: unknown): void {
  if (firstFatal) return;
  firstFatal = { error };
  try {
    setFatalShown(true);
    markCrashed(reasonOf(error));
    getLogger().write('error', 'render', `The app crashed: ${reasonOf(error)}`, undefined, { stack: stackOf(error) });
  } catch {
    /* never throw from here */
  }
}

/** The top-level boundary tripped. Safe to call more than once (StrictMode, re-renders): runs once. */
export function handleFatalError(error: unknown, info: { componentStack?: string | null } = {}): Promise<FatalResult> {
  if (fatalOnce) return fatalOnce;
  fatalOnce = (async () => {
    setFatalShown(true);
    const first = firstFatal ? firstFatal.error : undefined;
    const original = firstFatal ? first : error;
    const reason = reasonOf(original);
    const lg = getLogger();
    if (!firstFatal) {
      try {
        markCrashed(reason);
      } catch {
        /* ignore */
      }
      lg.write('error', 'render', `The app crashed: ${reason}`, undefined, { stack: withComponentStack(error, info.componentStack) });
    } else if (first === error) {
      // already logged (noteFatalError): add where in the app it happened
      if (info.componentStack?.trim()) lg.write('info', 'render', `Where the crash happened (${reason})`, undefined, { stack: withComponentStack(error, info.componentStack) });
    } else {
      // the crash screen itself failed: the original error is already in the log
      lg.write('error', 'render', `The crash screen could not be shown either: ${reasonOf(error)}`, undefined, { stack: withComponentStack(error, info.componentStack) });
    }
    let savedNow = false;
    try {
      savedNow = await Promise.race([autosaveNow(true).catch(() => false), new Promise<boolean>((r) => setTimeout(() => r(false), FATAL_AUTOSAVE_TIMEOUT_MS))]);
    } catch {
      savedNow = false;
    }
    const autosavedAt = lastAutosaveTime();
    lg.write(savedNow ? 'info' : 'warn', 'autosave', savedNow ? 'autosaved after the crash' : `the autosave after the crash did not finish${autosavedAt ? `; the last autosave is from ${formatTs(autosavedAt).slice(11, 19)}` : ''}`);
    lg.flushMirror();
    void lg.ship();
    return { autosavedAt, savedNow, reason };
  })();
  return fatalOnce;
}

/** A region boundary (a panel) caught an error: logged, the rest of the app keeps working. */
export function handleRegionError(region: string, error: unknown, componentStack?: string | null): void {
  const lg = getLogger();
  lg.write('error', 'render', `The ${region} came unglued: ${reasonOf(error)}`, undefined, { stack: withComponentStack(error, componentStack) });
  lg.flushMirror();
}

/** For a region's [Try again]: logged so the log shows whether it recovered. */
export function noteRegionRetry(region: string): void {
  getLogger().write('info', 'render', `The ${region}: try again`);
}
