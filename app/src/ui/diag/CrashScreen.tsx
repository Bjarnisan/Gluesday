/**
 * The in-place crash screen (crash-safe autosave brief, section E): shown by the top-level error
 * boundary (./ErrorBoundary.tsx) when the app itself came unglued.
 *
 *   "Oops, something came unglued."  "Your work was autosaved at 21:42:10."
 *   [Reload Gluesday]   (the next start offers the card back: the session is marked crashed)
 *   "Do you want to view the log file? It shows what happened, so the crash can be fixed."
 *   [View log] (an inline, self-contained log view)  [Copy error details]
 *
 * Deliberately independent of the store, the ThemeProvider and the kit (any of them may be what
 * broke): plain elements, the theme's CSS variables already on <html> (with fallbacks), and a
 * torn-paper outline computed here. showBareCrashPage() is the last resort without React at all.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getLogger, stackOf } from '../../diag/log';
import { currentSessionId, listSessions } from '../../diag/session';
import { browserName, buildId, buildInfo } from '../../diag/buildInfo';
import { reportDetails, reportUrl } from '../../diag/report';
import { roundingLine } from '../../diag/rounding';
import { downloadText, entriesToRecords, recordsToText, type LogRecord } from '../../diag/logSource';
import type { FatalResult } from '../../diag/fatal';
import { ASK_LOG_QUESTION, ASK_LOG_WHY, autosaveLine, errorDetailsText } from './text';
import { levelClass, splitHead, visibleSlice } from './model';
import { chipClip, tornClipPath } from './paperClip';
import './crashScreen.css';

const INLINE_LOG_CAP = 600;

function errorText(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  try {
    return typeof error === 'string' ? error : JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function sessionRecords(): LogRecord[] {
  try {
    const lg = getLogger();
    return entriesToRecords(lg.entries(), lg.session);
  } catch {
    return [];
  }
}

/** Reloads once the forced autosave has finished (or after 3.5 s). */
async function reloadAfter(result: Promise<unknown> | null): Promise<void> {
  try {
    if (result) await Promise.race([result, new Promise((r) => setTimeout(r, 3500))]);
    getLogger().flushMirror();
  } catch {
    /* reload anyway */
  }
  location.reload();
}

function Chip(props: { seed: number; primary?: boolean; onClick: () => void; children: React.ReactNode; btnRef?: React.Ref<HTMLButtonElement>; expanded?: boolean; controls?: string }) {
  return (
    <button
      ref={props.btnRef}
      type="button"
      className={`dg-cs-btn ${props.primary ? 'is-primary' : ''}`}
      style={{ ['--cs-clip' as string]: chipClip(props.seed) } as React.CSSProperties}
      onClick={props.onClick}
      aria-expanded={props.expanded}
      aria-controls={props.controls}
    >
      {props.children}
    </button>
  );
}

export function CrashScreen(props: { error: unknown; componentStack: string | null; result: FatalResult | null; resultPromise?: Promise<FatalResult> | null }) {
  const uid = useId();
  const [showLog, setShowLog] = useState(false);
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const [reloading, setReloading] = useState(false);
  const reloadBtn = useRef<HTMLButtonElement>(null);
  const logBox = useRef<HTMLDivElement>(null);
  const sheetClip = useMemo(() => tornClipPath(20261218, { amp: 7, steps: 34 }), []);
  const message = errorText(props.error);
  const records = useMemo(() => (showLog ? sessionRecords() : []), [showLog, props.result]);
  const { shown, hidden } = visibleSlice(records, INLINE_LOG_CAP);
  let lastErr = -1;
  for (let i = shown.length - 1; i >= 0; i--)
    if (shown[i].level === 'ERROR' || shown[i].level === 'CRITICAL') {
      lastErr = i;
      break;
    }

  useEffect(() => {
    reloadBtn.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (showLog && logBox.current) logBox.current.scrollTop = logBox.current.scrollHeight;
  }, [showLog, records]);

  const copyDetails = async () => {
    let tail = '';
    try {
      tail = recordsToText(sessionRecords().slice(-40));
    } catch {
      tail = '';
    }
    const text = errorDetailsText({
      error: message,
      stack: stackOf(props.error) ?? null,
      componentStack: props.componentStack,
      session: currentSessionId(),
      build: buildId(buildInfo()),
      userAgent: navigator.userAgent,
      at: Date.now(),
      page: `${location.pathname}${location.search}`,
      logTail: tail,
    });
    const ok = await copyToClipboard(text);
    setCopied(ok ? 'yes' : 'failed');
    window.setTimeout(() => setCopied('no'), 2500);
  };

  /** The filled-in report opens on GitHub, where it can be read and changed before it is sent. */
  const sendReport = () => {
    let names: string[] = [];
    try {
      names = listSessions().flatMap((s) => [s.project?.name ?? '', s.project?.savedName ?? '']);
    } catch {
      /* none known */
    }
    const details = reportDetails({ build: buildId(buildInfo()), browser: browserName(navigator.userAgent), rounding: roundingLine(), error: message, stack: stackOf(props.error) ?? null, records: sessionRecords(), names });
    window.open(reportUrl('Something came unglued. What I did just before: ', details), '_blank', 'noopener');
  };

  const saveLog = () => {
    const lg = getLogger();
    downloadText(`gluesday-log-${lg.session}.txt`, recordsToText(sessionRecords()));
  };

  return (
    <div className="dg-cs" role="alertdialog" aria-modal="true" aria-labelledby={`${uid}-t`} aria-describedby={`${uid}-d`} data-testid="crash-screen">
      <div className="dg-cs-lift">
        <div className="dg-cs-sheet" style={{ clipPath: sheetClip }}>
          <h1 id={`${uid}-t`} className="dg-cs-title">
            <span className="dg-cs-strip" style={{ ['--cs-clip' as string]: chipClip(7) } as React.CSSProperties}>
              Oops, something came unglued.
            </span>
          </h1>
          <p id={`${uid}-d`} className="dg-cs-text">
            {autosaveLine({ pending: !props.result, autosavedAt: props.result?.autosavedAt ?? null, savedNow: props.result?.savedNow ?? false })}{' '}
            {props.result ? 'Reload Gluesday to carry on: it offers your card back.' : ''}
          </p>
          <div className="dg-cs-actions">
            <Chip
              seed={11}
              primary
              btnRef={reloadBtn}
              onClick={() => {
                setReloading(true);
                void reloadAfter(props.resultPromise ?? null);
              }}
            >
              {reloading ? 'Reloading…' : 'Reload Gluesday'}
            </Chip>
          </div>
          <hr className="dg-cs-rule" />
          <p className="dg-cs-ask">
            <strong>{ASK_LOG_QUESTION}</strong> {ASK_LOG_WHY}
          </p>
          <div className="dg-cs-actions">
            <Chip seed={23} onClick={() => setShowLog(!showLog)} expanded={showLog} controls={`${uid}-log`}>
              {showLog ? 'Hide the log' : 'View log'}
            </Chip>
            <Chip seed={29} onClick={sendReport}>
              Send error report
            </Chip>
            <Chip seed={37} onClick={() => void copyDetails()}>
              {copied === 'yes' ? 'Copied!' : copied === 'failed' ? "Couldn't copy" : 'Copy error details'}
            </Chip>
          </div>
          <p className="dg-cs-error" title={message}>
            {message}
          </p>
          {showLog && (
            <div className="dg-cs-logwrap" id={`${uid}-log`}>
              <div className="dg-cs-log" ref={logBox} role="log" aria-label="This session's log" tabIndex={0}>
                {hidden > 0 && <div className="dg-cs-row is-debug">… {hidden} earlier lines (Save as .txt has them all)</div>}
                {shown.map((r, i) => (
                  <CrashLogRow key={`${r.key}-${i}`} r={r} open={i === lastErr} />
                ))}
                {!records.length && <div className="dg-cs-row">The log is empty.</div>}
              </div>
              <button type="button" className="dg-cs-link" onClick={saveLog}>
                Save as .txt
              </button>
            </div>
          )}
        </div>
        <span className="dg-cs-tape dg-cs-tape-l" aria-hidden />
        <span className="dg-cs-tape dg-cs-tape-r" aria-hidden />
      </div>
    </div>
  );
}

function CrashLogRow({ r, open }: { r: LogRecord; open: boolean }) {
  const cls = `dg-cs-row ${levelClass(r.level)}`;
  if (r.level === 'HEADER') return <div className={cls}>{r.head.replace(/^=+\s*/, '').replace(/\s*=+$/, '')}</div>;
  const p = splitHead(r.head);
  const head = p ? `${p.time}  ${p.level.padEnd(5)}  ${p.source}  ${p.msg}` : r.head;
  if (!r.rest.length) return <div className={cls}>{head}</div>;
  return (
    <details className={cls} open={open || undefined}>
      <summary>{head}</summary>
      <pre>{r.rest.join('\n')}</pre>
    </details>
  );
}

/**
 * Last resort when even the crash screen could not render (React gave up on the root): plain DOM,
 * no React. Does nothing if the root still shows something.
 */
export function showBareCrashPage(reason: string): void {
  try {
    const host = document.getElementById('root');
    if (!host || host.childElementCount > 0 || document.querySelector('.dg-cs')) return;
    const wrap = document.createElement('div');
    wrap.className = 'dg-cs';
    wrap.setAttribute('role', 'alertdialog');
    const lift = document.createElement('div');
    lift.className = 'dg-cs-lift';
    const sheet = document.createElement('div');
    sheet.className = 'dg-cs-sheet';
    try {
      sheet.style.clipPath = tornClipPath(20261218, { amp: 7, steps: 34 });
    } catch {
      /* a plain sheet */
    }
    const h = document.createElement('h1');
    h.className = 'dg-cs-title';
    h.textContent = 'Oops, something came unglued.';
    const p = document.createElement('p');
    p.className = 'dg-cs-text';
    p.textContent = 'Reload Gluesday to carry on: it offers your autosaved card back. The log has the details (Help → Crash log).';
    const err = document.createElement('p');
    err.className = 'dg-cs-error';
    err.textContent = reason;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dg-cs-btn is-primary';
    try {
      b.style.setProperty('--cs-clip', chipClip(11));
    } catch {
      /* a plain button */
    }
    b.textContent = 'Reload Gluesday';
    b.addEventListener('click', () => {
      try {
        getLogger().flushMirror();
      } catch {
        /* ignore */
      }
      location.reload();
    });
    const actions = document.createElement('div');
    actions.className = 'dg-cs-actions';
    actions.appendChild(b);
    sheet.append(h, p, actions, err);
    lift.appendChild(sheet);
    wrap.appendChild(lift);
    document.body.appendChild(wrap);
    b.focus();
  } catch {
    // even that failed: plain text
    try {
      const pre = document.createElement('div');
      pre.className = 'dg-cs-bare';
      pre.setAttribute('role', 'alert');
      pre.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;padding:24px;background:#f4ecdf;color:#2b2118;font:16px/1.5 system-ui,sans-serif;z-index:2147483000;text-align:center';
      pre.textContent = `Oops, something came unglued. Reload the page to carry on: Gluesday offers your autosaved card back. (${reason})`;
      document.body.appendChild(pre);
    } catch {
      /* nothing more to do */
    }
  }
}
