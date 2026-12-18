/**
 * Region error boundaries (App.tsx: the toolbar, the viewport, the right panel, the dialogs). A
 * region that crashes shows a small paper patch, "This panel came unglued. [Try again] [View log]",
 * the error goes to the log at error level, the session is NOT marked crashed, and the rest of the
 * app keeps working. Inside the ThemeProvider, so the patch uses the kit.
 *
 * The dialog patch stands in for a dialog: it takes the focus (on Try again), and Esc closes it.
 */
import { Component, Fragment, useEffect, useId, useRef, type ErrorInfo, type ReactNode } from 'react';
import { Button, IconButton } from '../kit';
import { PrintSheet } from '../project/paper';
import { handleRegionError, noteRegionRetry } from '../../diag/fatal';
import { openLogViewer } from './DiagHost';
import { useDiagEscape } from './escape';
import { regionText, type RegionKind } from './text';
import type { SelfLoggingBoundary } from './ErrorBoundary';

interface Props {
  /** Name in the log: "The right panel came unglued: …". */
  region: string;
  kind: RegionKind;
  /** A new key resets a crashed region (the dialog region: another dialog opened). */
  resetKey?: unknown;
  /** [Close] on the dialog patch. */
  onClose?: () => void;
  children?: ReactNode;
}

interface State {
  failed: boolean;
  /** Bumped by [Try again]: the children mount afresh. */
  attempt: number;
  /** Crashes since the region last worked (or since the reset key changed). */
  failures: number;
}

export class RegionBoundary extends Component<Props, State> implements SelfLoggingBoundary {
  readonly logsItsErrors = true as const;
  state: State = { failed: false, attempt: 0, failures: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    this.setState((s) => ({ failures: s.failures + 1 }));
    handleRegionError(this.props.region, error, info.componentStack ?? null);
  }

  componentDidUpdate(prev: Props, prevState: State): void {
    // only a key that changes while the patch is ALREADY up resets it: when the new key's content
    // fails in the very render that brought the key (a dialog that fails while opening), the patch
    // must stay (resetting there would fail again at once: "came unglued again", logged twice)
    if (this.state.failed && prevState.failed && !Object.is(prev.resetKey, this.props.resetKey)) this.setState((s) => ({ failed: false, attempt: s.attempt + 1, failures: 0 }));
  }

  private retry = (): void => {
    noteRegionRetry(this.props.region);
    this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));
  };

  render(): ReactNode {
    if (this.state.failed) return <RegionPatch kind={this.props.kind} region={this.props.region} again={this.state.failures > 1} onRetry={this.retry} onClose={this.props.onClose} />;
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}

function RegionPatch(props: { kind: RegionKind; region: string; again: boolean; onRetry: () => void; onClose?: () => void }) {
  const { title, text } = regionText(props.kind, props.again);
  const uid = useId();
  const box = useRef<HTMLDivElement>(null);
  const viewLog = () => openLogViewer({});
  const isDialog = props.kind === 'dialog';
  // the dialog patch stands in for the dialog: it takes the focus, and Esc closes it (EscCloses)
  useEffect(() => {
    if (isDialog) box.current?.querySelector<HTMLElement>('.pk-btn-primary, button')?.focus({ preventScroll: true });
  }, [isDialog]);
  if (props.kind === 'toolbar') {
    // 56 px wide: a narrow strip with a short label and icon buttons (their tooltips say the rest)
    return (
      <div className="dg-region dg-region-toolbar" role="alert" aria-label={`${title} ${text}`} data-region={props.region}>
        <div className="dg-patch dg-patch-strip pp-sheeted" title={`${title} ${text}`}>
          <PrintSheet seed={`patch-${props.region}`} color="var(--ui-note)" edges={['torn', 'cut', 'torn', 'cut']} tape="top" />
          <span className="dg-patch-strip-label" aria-hidden>
            Tools came unglued
          </span>
          <IconButton icon="refresh" label={`${title} Try again`} size="sm" onClick={props.onRetry} />
          <IconButton icon="file" label="View log" size="sm" onClick={viewLog} />
        </div>
      </div>
    );
  }
  const patch = (
    <div
      ref={box}
      className={`dg-patch pp-sheeted dg-patch-${props.kind}`}
      role={isDialog ? 'alertdialog' : 'alert'}
      aria-modal={isDialog ? true : undefined}
      aria-labelledby={`${uid}-t`}
      aria-describedby={`${uid}-d`}
      data-region={props.region}
    >
      <PrintSheet seed={`patch-${props.region}`} color="var(--ui-note)" edges={['torn', 'torn', 'torn', 'torn']} tape="top" curl />
      {isDialog && props.onClose && <EscCloses onClose={props.onClose} />}
      <strong id={`${uid}-t`} className="dg-patch-title">
        {title}
      </strong>
      <p id={`${uid}-d`} className="dg-patch-text">
        {text}
      </p>
      <div className="dg-patch-actions">
        <Button variant="primary" size="sm" icon="refresh" onClick={props.onRetry}>
          Try again
        </Button>
        {isDialog && props.onClose && (
          <Button size="sm" onClick={props.onClose}>
            Close
          </Button>
        )}
        <Button size="sm" icon="file" onClick={viewLog}>
          View log
        </Button>
      </div>
    </div>
  );
  if (isDialog) return <div className="dg-region-dialog">{patch}</div>;
  return <div className={`dg-region dg-region-${props.kind}`}>{patch}</div>;
}

/** Esc runs `onClose` while mounted (the diag Esc stack: before the app's own Esc handling). */
function EscCloses(props: { onClose: () => void }): null {
  useDiagEscape(() => {
    props.onClose();
    return true;
  });
  return null;
}
