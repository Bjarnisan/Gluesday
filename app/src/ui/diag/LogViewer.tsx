/**
 * The "Crash log" dialog (crash-safe autosave brief, section G): Help → Crash log…, the crash note's
 * [View log], the error toast's [View log].
 *
 * - Session picker ("Last session (closed unexpectedly)", "This session", older ones) and a level
 *   filter (All / Warnings + errors / Errors).
 * - The lines come from the log file (GET /api/log?session=…) merged with the browser's own copy
 *   (diag/logSource), so it works when the AI helper is down, is an older version, or never got a
 *   crash's last lines. This session's view follows new lines live.
 * - Ruled notepad paper, monospace; errors stand out, stacks fold open (the last error's is open).
 * - Draws at most the last 2,000 lines ("Show earlier lines" adds more), so a 5,000-line log
 *   never freezes it.
 * - [Open log file] [Show in folder] (POST /api/log/open), [Copy all], [Save as .txt] (works
 *   offline), the AI helper's log, and the log file's path as selectable text.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, ChoiceChips, Dialog, Field, IconButton, Select } from '../kit';
import { toast } from '../project/overlays';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { MoreSettings } from '../level/MoreSettings';
import { NOTEPAD, PrintSheet } from '../project/paper';
import { getLogger } from '../../diag/log';
import { currentSessionId, lastSessionAssessment, listSessions } from '../../diag/session';
import {
  downloadText,
  entriesToRecords,
  filterRecords,
  loadServerLog,
  loadSessionLog,
  openLogFile,
  recordsToText,
  type BackendLogState,
  type LevelFilter,
  type LogRecord,
  type SessionLog,
} from '../../diag/logSource';
import { countRecords, countsText, lastErrorIndex, levelClass, rawLineClass, sessionLabel, splitHead, visibleSlice } from './model';
import { openReport } from './DiagHost';
import type { LogViewerOptions } from './types';

export const RENDER_CAP = 2000;

type ServerLog = { lines: string[]; path: string | null; folder: string | null; backend: BackendLogState };

/** Copies text; falls back to a hidden textarea where the clipboard API is not allowed. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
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

function backendNote(state: BackendLogState | undefined, which: 'app' | 'server'): string {
  if (which === 'server') {
    if (state === 'old') return "The AI helper running now is an older version that can't show its log here. Restart Gluesday.";
    if (state === 'offline') return "The AI helper isn't running, so its log can't be read from here.";
    return '';
  }
  if (state === 'old') return 'The AI helper running now is an older version without a log file. Restart Gluesday; until then this shows the copy kept in the browser.';
  if (state === 'offline') return "The AI helper isn't running, so this shows the copy kept in the browser.";
  return '';
}

/** `initialData`: lines that are already read (the level coverage test renders the viewer without reading a log). */
export function LogViewer({ opts, onClose, initialData }: { opts: LogViewerOptions; onClose: () => void; initialData?: SessionLog }) {
  const me = currentSessionId();
  const crashed = opts.crashedSession ?? lastSessionAssessment()?.crash?.session.id ?? null;
  const sessions = useMemo(() => listSessions(), []);
  const [session, setSession] = useState<string>(opts.session ?? me ?? crashed ?? sessions[0]?.id ?? '');
  const [which, setWhich] = useState<'app' | 'server'>(opts.which ?? 'app');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [data, setData] = useState<SessionLog | null>(initialData ?? null);
  const [server, setServer] = useState<ServerLog | null>(null);
  const [cap, setCap] = useState(RENDER_CAP);
  const [loading, setLoading] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  /**
   * After the next render: 'bottom' scrolls to the newest line (new data), 'keep' only if it was at
   * the bottom (live lines), 'anchor' keeps the lines in view where they were (earlier lines added).
   */
  const stick = useRef<'bottom' | 'keep' | 'anchor' | null>('bottom');
  /** For 'anchor': the distance from the scroll position to the end, before the earlier lines came. */
  const anchor = useRef(0);
  /** The newest entry of this session already in the view (live lines append after it). */
  const liveSeq = useRef(0);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      if (which === 'server') setServer(await loadServerLog());
      else if (session) {
        const d = await loadSessionLog(session);
        liveSeq.current = session === me ? (getLogger().entries().at(-1)?.seq ?? 0) : 0;
        setData(d);
      }
      stick.current = 'bottom';
    } finally {
      setLoading(false);
    }
  }, [which, session, me]);
  useEffect(() => {
    setCap(RENDER_CAP);
    void reload();
  }, [reload]);

  // this session: follow new lines. Only the new ones are added (the rows already drawn stay as
  // they are); the file part is re-read on Refresh.
  useEffect(() => {
    if (which !== 'app' || !session || session !== me) return;
    let timer = 0;
    const off = getLogger().subscribe(() => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        const fresh = getLogger()
          .entries()
          .filter((e) => e.seq > liveSeq.current);
        if (!fresh.length) return;
        liveSeq.current = fresh[fresh.length - 1].seq;
        // new lines are on their way to the log file (shipped every 2 s): not marked "browser copy"
        const added = entriesToRecords(fresh, session).map((r) => ({ ...r, origin: 'both' as const }));
        setData((d) => {
          if (!d || d.session !== session) return d;
          stick.current = 'keep';
          return { ...d, records: [...d.records, ...added] };
        });
      }, 700);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [which, session, me]);

  const records: LogRecord[] = useMemo(() => (data ? filterRecords(data.records, level) : []), [data, level]);
  const { shown, hidden } = visibleSlice(records, cap);
  const rawLines = server?.lines ?? [];
  const rawShown = visibleSlice(rawLines, cap);
  const counts = useMemo(() => countRecords(data?.records ?? []), [data]);
  const lastErr = useMemo(() => lastErrorIndex(records), [records]);
  const allText = which === 'server' ? rawLines.join('\n') : recordsToText(records);
  const path = which === 'server' ? server?.path : data?.path;
  const backend = which === 'server' ? server?.backend : data?.backend;
  const fileOk = backend === 'ok';

  // keep the newest lines in view
  const atBottom = useRef(true);
  useLayoutEffect(() => {
    const el = logRef.current;
    if (!el) return;
    if (stick.current === 'anchor') el.scrollTop = el.scrollHeight - anchor.current;
    else if (stick.current === 'bottom' || (stick.current === 'keep' && atBottom.current)) el.scrollTop = el.scrollHeight;
    stick.current = null;
  });

  /** "Show earlier lines": they go above, and the lines being read stay where they are. */
  const showEarlier = () => {
    const el = logRef.current;
    if (el) {
      anchor.current = el.scrollHeight - el.scrollTop;
      stick.current = 'anchor';
    }
    setCap(cap + RENDER_CAP);
  };
  const moreLabel = (n: number) => {
    const add = Math.min(RENDER_CAP, n);
    return `Show ${add.toLocaleString('en-GB')} earlier line${add === 1 ? '' : 's'}${n > add ? ` (${n.toLocaleString('en-GB')} hidden)` : ''}`;
  };
  const empty = which === 'server' ? !rawLines.length : !records.length;

  const jumpToError = () => {
    if (lastErr < 0) return;
    const firstShown = records.length - shown.length;
    if (lastErr < firstShown) setCap(records.length - lastErr + 50);
    requestAnimationFrame(() => logRef.current?.querySelector<HTMLElement>(`[data-i="${lastErr}"]`)?.scrollIntoView({ block: 'center' }));
  };

  const open = async (w: 'app' | 'server' | 'folder') => {
    const r = await openLogFile(w);
    if (!r.ok) toast(r.message ?? 'Could not open it.', 'warn', 8000);
  };
  const copyAll = async () => {
    const ok = await copyText(allText);
    toast(ok ? `Copied the log (${(which === 'server' ? rawLines.length : records.length).toLocaleString('en-GB')} lines).` : "Copying isn't allowed here. Use “Save as .txt” instead.", ok ? 'ok' : 'warn');
  };
  const save = () => downloadText(which === 'server' ? 'gluesday-ai-helper-log.txt' : `gluesday-log-${session || 'session'}.txt`, allText);

  const sessionOptions = sessions.map((s) => ({ value: s.id, label: sessionLabel(s, me, crashed) }));
  if (session && !sessionOptions.some((o) => o.value === session)) sessionOptions.unshift({ value: session, label: session === crashed ? 'Last session (closed unexpectedly)' : `Session ${session}` });

  // Ctrl+A selects the log, not the whole page
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a' && logRef.current && !(e.target as HTMLElement).closest('select')) {
      e.preventDefault();
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(logRef.current);
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  };

  const unavailable = fileOk ? undefined : backend === 'old' ? 'The AI helper running now is an older version: restart Gluesday' : "The AI helper isn't running";
  const lastErrRecord = lastErr >= 0 ? records[lastErr] : null;

  return (
    <LevelScope id="dialog:crash-log" title="Crash log" level="simple" chip="manual" contains="session, filter, refresh">
    <Dialog
      title="Crash log"
      icon="file"
      onClose={onClose}
      width="min(1060px, 96vw)"
      className="dg-viewer"
      seed="crash-log-viewer"
      footer={
        <>
          <Setting level="all">
            <Button icon="open" onClick={() => void open(which === 'server' ? 'server' : 'app')} disabled={!fileOk} title={unavailable ?? 'Opens the log file in your text editor'}>
              Open log file
            </Button>
          </Setting>
          <Setting level="all">
            <Button onClick={() => void open('folder')} disabled={!fileOk} title={unavailable ?? 'Shows the log file in its folder'}>
              Show in folder
            </Button>
          </Setting>
          <Setting level="simple">
            <Button
              onClick={() => {
                onClose();
                openReport({ session: session || undefined });
              }}
              title="Shows what goes along before anything is sent"
            >
              Send error report
            </Button>
          </Setting>
          <Setting level="more">
            <Button icon="duplicate" onClick={() => void copyAll()} disabled={empty}>
              Copy all
            </Button>
          </Setting>
          <Setting level="simple">
            <Button icon="download" onClick={save} disabled={empty} title="Saves what is shown here as a text file (works without the AI helper)">
              Save as .txt
            </Button>
          </Setting>
          <span className="pp-spacer" />
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="dg-viewer-body" onKeyDown={onKeyDown}>
        <div className="dg-viewer-bar">
          {which === 'app' ? (
            <>
              <Setting level="more">
                <Select label="Session" value={session} options={sessionOptions} onChange={setSession} />
              </Setting>
              <Setting level="more">
              <Field label="Show">
                <ChoiceChips
                  value={level}
                  columns={3}
                  options={[
                    { value: 'all', label: 'All' },
                    { value: 'warn', label: 'Warnings + errors' },
                    { value: 'error', label: 'Errors' },
                  ]}
                  onChange={(v) => setLevel(v as LevelFilter)}
                />
              </Field>
              </Setting>
            </>
          ) : (
            <p className="dg-viewer-what">The AI helper's own log: what the local AI server wrote, and its crash reports.</p>
          )}
          <span className="pp-spacer" />
          <span className="dg-viewer-tools">
            <Setting level="all" keepWhen={which === 'server'}>
              <Button size="sm" icon={which === 'server' ? 'undo' : 'gear'} active={which === 'server'} onClick={() => setWhich(which === 'server' ? 'app' : 'server')} title={which === 'server' ? "Back to Gluesday's log" : "The AI helper's own log"}>
                {which === 'server' ? "Gluesday's log" : 'AI helper log'}
              </Button>
            </Setting>
            <Setting level="more">
              <IconButton icon="refresh" label="Read the log again" size="sm" onClick={() => void reload()} disabled={loading} />
            </Setting>
            <MoreSettings />
          </span>
        </div>
        <div className="dg-viewer-info">
          {path ? (
            <span className="dg-path">
              Log file: <span className="dg-select">{path}</span>
            </span>
          ) : (
            backend && <span className="dg-path dg-path-note">{backendNote(backend, which)}</span>
          )}
          <span className="pp-spacer" />
          {which === 'app' && data && (
            <span className="dg-counts">
              {countsText(counts)}
              {fileOk && data.browserOnly > 0 ? ` · ${data.browserOnly} only in the browser's copy` : ''}
            </span>
          )}
          {which === 'app' && lastErrRecord && (
            <Setting level="more">
              <button type="button" className="dg-link" onClick={jumpToError}>
                Go to the last error
              </button>
            </Setting>
          )}
        </div>
        <div className="dg-log-paper pp-sheeted">
        <PrintSheet seed="crash-log-paper" edges={NOTEPAD} amp={2} />
        <div className="dg-log" ref={logRef} role="log" aria-label="Log lines" tabIndex={0} onScroll={(e) => (atBottom.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 40)}>
          {loading && !data && !server && <div className="dg-loading dg-empty">Reading the log…</div>}
          {which === 'server' ? (
            <>
              {rawShown.hidden > 0 && (
                <button type="button" className="dg-more" onClick={showEarlier}>
                  {moreLabel(rawShown.hidden)}
                </button>
              )}
              {rawShown.shown.map((l, i) => (
                <div key={i} className={`dg-row dg-raw ${rawLineClass(l)}`}>
                  {l || ' '}
                </div>
              ))}
              {server && !rawLines.length && <div className="dg-row dg-empty">{server.backend === 'ok' ? "The AI helper hasn't written anything yet." : 'Nothing to show.'}</div>}
            </>
          ) : (
            <>
              {hidden > 0 && (
                <button type="button" className="dg-more" onClick={showEarlier}>
                  {moreLabel(hidden)}
                </button>
              )}
              {shown.map((r, i) => {
                const idx = hidden + i;
                return <LogRow key={`${r.key}-${idx}`} r={r} idx={idx} open={idx === lastErr} browserOnly={fileOk && r.origin === 'browser'} />;
              })}
              {data && !records.length && <div className="dg-row dg-empty">Nothing logged{level !== 'all' ? ' at this level' : ''}.</div>}
            </>
          )}
        </div>
        </div>
      </div>
    </Dialog>
    </LevelScope>
  );
}

/**
 * One log line. Memoised: live lines only add rows. No tooltips on rows (they would cover the lines
 * being read): a line only the browser's copy has gets a small visible mark instead.
 */
const LogRow = memo(function LogRow({ r, idx, open, browserOnly }: { r: LogRecord; idx: number; open: boolean; browserOnly: boolean }) {
  const cls = `dg-row ${levelClass(r.level)} ${browserOnly ? 'is-browser-only' : ''}`;
  const only = browserOnly ? (
    <span className="dg-only" aria-label="(only in the browser's copy: it never reached the log file)">
      browser copy
    </span>
  ) : null;
  if (r.level === 'HEADER') {
    const text = r.head.replace(/^=+\s*/, '').replace(/\s*=+$/, '');
    if (!r.rest.length)
      return (
        <div className={cls} data-i={idx}>
          <span className="dg-hdr">{text}</span>
          {only}
        </div>
      );
    return (
      <details className={cls} data-i={idx}>
        <summary>
          <span className="dg-hdr">{text}</span>
          {only}
        </summary>
        <pre className="dg-stack">{r.rest.join('\n')}</pre>
      </details>
    );
  }
  const p = splitHead(r.head);
  const cells = p ? (
    <>
      <span className="dg-t">{p.time}</span>
      <span className="dg-lv">{p.level}</span>
      <span className="dg-src">{p.source}</span>
      <span className="dg-msg">{p.msg}</span>
      {only}
    </>
  ) : (
    <span className="dg-msg">{r.head}</span>
  );
  if (!r.rest.length)
    return (
      <div className={cls} data-i={idx}>
        {cells}
      </div>
    );
  return (
    <details className={cls} data-i={idx} open={open || undefined}>
      <summary>{cells}</summary>
      <pre className="dg-stack">{r.rest.join('\n')}</pre>
    </details>
  );
});
