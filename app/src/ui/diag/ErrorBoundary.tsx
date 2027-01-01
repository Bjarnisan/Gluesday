/**
 * The top-level error boundary around <App/> (program.tsx). When it trips:
 *   1. noteFatalError (diag/fatal.ts), while rendering: marks the session crashed and logs the error
 *      at once (so it is not lost if the crash screen fails as well);
 *   2. handleFatalError, once committed: adds the component stack, forces an autosave (gives up
 *      after 3 s);
 *   3. renders the CrashScreen, which needs no store, theme provider or kit. The CrashScreen has a
 *      boundary of its own: if it fails, a plain version of it shows instead.
 * Region boundaries (panels) are in ./RegionBoundary.tsx.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { handleFatalError, noteFatalError, type FatalResult } from '../../diag/fatal';
import { getLogger, stackOf } from '../../diag/log';
import { CrashScreen } from './CrashScreen';

/** Our boundaries log what they catch themselves (main.tsx's onCaughtError skips them). */
export interface SelfLoggingBoundary {
  readonly logsItsErrors: true;
}

export function isSelfLoggingBoundary(b: unknown): boolean {
  return !!b && typeof b === 'object' && (b as Partial<SelfLoggingBoundary>).logsItsErrors === true;
}

function errorLine(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

interface State {
  failed: boolean;
  error: unknown;
  componentStack: string | null;
  result: FatalResult | null;
  resultPromise: Promise<FatalResult> | null;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, State> implements SelfLoggingBoundary {
  readonly logsItsErrors = true as const;
  state: State = { failed: false, error: null, componentStack: null, result: null, resultPromise: null };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    noteFatalError(error);
    return { failed: true, error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    const componentStack = info.componentStack ?? null;
    let p: Promise<FatalResult>;
    try {
      p = handleFatalError(error, { componentStack });
    } catch {
      p = Promise.resolve({ autosavedAt: null, savedNow: false, reason: String(error) });
    }
    this.setState({ componentStack, resultPromise: p });
    p.then(
      (result) => this.setState({ result }),
      () => this.setState({ result: { autosavedAt: null, savedNow: false, reason: String(error) } }),
    );
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <CrashScreenGuard reason={errorLine(this.state.error)} resultPromise={this.state.resultPromise}>
        <CrashScreen error={this.state.error} componentStack={this.state.componentStack} result={this.state.result} resultPromise={this.state.resultPromise} />
      </CrashScreenGuard>
    );
  }
}

/** If the crash screen itself fails: a plain crash page (no clip paths, no log view). */
class CrashScreenGuard extends Component<{ children: ReactNode; reason: string; resultPromise: Promise<FatalResult> | null }, { failed: boolean }> implements SelfLoggingBoundary {
  readonly logsItsErrors = true as const;
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    try {
      const cs = info.componentStack?.trim();
      getLogger().write('error', 'render', `The crash screen could not be shown: ${errorLine(error)}`, undefined, { stack: [stackOf(error), cs ? `Component stack:\n${cs}` : ''].filter(Boolean).join('\n') || undefined });
    } catch {
      /* ignore */
    }
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const reload = () => {
      const p = this.props.resultPromise;
      void Promise.race([p ?? Promise.resolve(), new Promise((r) => setTimeout(r, 3500))]).finally(() => {
        try {
          getLogger().flushMirror();
        } catch {
          /* ignore */
        }
        location.reload();
      });
    };
    return (
      <div className="dg-cs dg-cs-plain" role="alertdialog" aria-modal="true" aria-labelledby="dg-cs-plain-t" data-testid="crash-screen">
        <div className="dg-cs-lift">
          <div className="dg-cs-sheet">
            <h1 id="dg-cs-plain-t" className="dg-cs-title">
              Oops, something came unglued.
            </h1>
            <p className="dg-cs-text">Reload Gluesday to carry on: it offers your autosaved card back. The log has the details (Help → Crash log).</p>
            <div className="dg-cs-actions">
              <button type="button" className="dg-cs-btn is-primary" onClick={reload} autoFocus>
                Reload Gluesday
              </button>
            </div>
            <p className="dg-cs-error">{this.props.reason}</p>
          </div>
        </div>
      </div>
    );
  }
}
