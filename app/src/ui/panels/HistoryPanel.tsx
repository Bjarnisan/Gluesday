/**
 * History tab: every undo step by its label, newest on top; click a row to go to that moment (like pressing Undo / Redo
 * that many times). Steps that were undone stay above the current one (dimmed): they can be redone by clicking them.
 * The last row is the start of the kept history. The list is the saved history too: a reopened card shows its steps.
 *
 * `HistoryList` is pure markup (tested as static markup); `HistoryPanel` wires it to the store.
 */
import { createPortal } from 'react-dom';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useStore } from '../../state/store';
import { Panel } from '../kit';
import { usePaneStore } from './paneActive';
import type { Project } from '../../model/types';
import type { HistoryEntryV2 } from '../../project/history/format';
import { createHoverGate, createPreviewCache, diffSummary, drawPreview, layoutPreview, stepProjectAt, type PreviewLayout } from './historyPreview';
import { historyRows, originLabel } from '../../project/history/nav';
import { FILE_HISTORY_STEP_CHOICES, type HistoryLeftOut, type HistoryRow, type StepMeta } from '../../project/history/format';
import { getHistoryPrefs, setFileHistorySteps, setKeepRemovedPictures, subscribeHistoryPrefs, type HistoryPrefs } from '../../project/history/prefs';
import { historyKind, type HistoryKind } from './historyKind';
import { HistoryKindIcon } from './HistoryKindIcon';
import { createRenderedPreviewService, type RenderedPreviewService } from './historyRender';
import { createLivePreviewEngine } from './historyEngine';
import './history.css';

/** "14:05" for a step with a known time, else ''. */
export function stepTime(at: number | null, locale?: string): string {
  if (!at || !Number.isFinite(at)) return '';
  return new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

const STATE_WORD: Record<HistoryRow['state'], string> = { undone: 'undone', current: 'now', done: '', origin: '' };

export function HistoryList(props: {
  rows: HistoryRow[];
  onJump: (offset: number) => void;
  /** Pointer rests on / keyboard focus reaches a step button (never called for the current step). */
  onPreview?: (row: HistoryRow, el: HTMLElement, immediate: boolean) => void;
  /** Pointer left / focus left / pressed (a click or key goes on to jump). */
  onPreviewEnd?: () => void;
}) {
  return (
    <ol className="hist-list" aria-label="Undo history, newest first" data-testid="history-list">
      {props.rows.map((r) => (
        <li key={r.key} className="hist-item">
          <button
            type="button"
            className={`hist-row is-${r.state}`}
            aria-current={r.state === 'current' ? 'step' : undefined}
            // (not a `title`: the sticky-note tooltip drops below the hovered row and so sat on the NEXT row, "Go back to here" over the
            // Start row; the hover preview already says what the row is, and the screen-reader description stays)
            aria-description={r.state === 'current' ? 'This is where the card is now' : r.offset < 0 ? 'Go back to here' : 'Go forward to here'}
            onClick={() => props.onJump(r.offset)}
            onPointerEnter={r.state === 'current' ? undefined : (e) => props.onPreview?.(r, e.currentTarget, false)}
            onPointerLeave={props.onPreviewEnd}
            onFocus={r.state === 'current' ? undefined : (e) => props.onPreview?.(r, e.currentTarget, true)}
            onBlur={props.onPreviewEnd}
            onPointerDown={props.onPreviewEnd}
          >
            <HistoryKindIcon kind={r.state === 'origin' ? 'start' : historyKind(r.label)} />
            <span className="hist-label">{r.label}</span>
            <span className="hist-meta">{[STATE_WORD[r.state], stepTime(r.at)].filter(Boolean).join(' · ')}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** The rows the panel shows (pure, so it is tested without a store). */
export function rowsFor(past: readonly StepMeta[], future: readonly StepMeta[], left: HistoryLeftOut | null): HistoryRow[] {
  return historyRows(past, future, { label: originLabel(left), at: null });
}

/** The two file-history preferences (DOC-054 "Saved cards keep", DOC-056 "Also keep photos you removed"); pure markup. */
export function HistoryPrefsControls(props: { prefs: HistoryPrefs; onSteps: (n: number) => void; onKeepRemoved: (on: boolean) => void }) {
  return (
    <div className="hist-prefs" data-testid="history-prefs">
      <label className="hist-pref">
        <span>Saved cards keep</span>
        <select value={props.prefs.steps} onChange={(e) => props.onSteps(Number(e.target.value))} aria-label="Saved cards keep">
          {FILE_HISTORY_STEP_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n === 0 ? 'Off' : `${n} steps`}
            </option>
          ))}
        </select>
      </label>
      <label className="hist-pref">
        <input type="checkbox" checked={props.prefs.keepRemovedPictures} onChange={(e) => props.onKeepRemoved(e.target.checked)} />
        <span>Also keep photos you removed, so removing them can be undone</span>
      </label>
      <p className="hist-note">Applies to saved files. A kept photo travels with the file (up to 8 MB).</p>
    </div>
  );
}

function HistoryPrefsPanel() {
  const prefs = useSyncExternalStore(subscribeHistoryPrefs, getHistoryPrefs, getHistoryPrefs);
  return <HistoryPrefsControls prefs={prefs} onSteps={setFileHistorySteps} onKeepRemoved={setKeepRemovedPictures} />;
}

const PREVIEW_W = 220;
const PREVIEW_H = 160;

interface Hover {
  row: HistoryRow;
  /** Button rectangle (viewport px) when shown. */
  rect: { left: number; top: number; bottom: number; right: number };
}

/** The floating preview: a vector layout thumbnail, the step's label and time, one line of difference from now. pointer-events: none, so it never blocks the button. */
export function HistoryPreviewPopover(props: { layout: PreviewLayout; rendered?: ImageBitmap | null; label: string; kind?: HistoryKind; time: string; summary: string; rect: Hover['rect']; viewportW: number; viewportH: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { layout, rendered } = props;
  // the real render once it is ready (the card as photographed), the layout drawing until then or when it is unavailable
  const cw = rendered ? rendered.width : layout.width;
  const ch = rendered ? rendered.height : layout.height;
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    if (rendered) {
      g.clearRect(0, 0, cw, ch);
      g.drawImage(rendered, 0, 0);
    } else drawPreview(g, layout);
  }, [layout, rendered, cw, ch]);
  const boxW = PREVIEW_W + 20;
  // beside the panel (to the left of the button), or to the right when there is no room; kept on screen
  let left = props.rect.left - boxW - 8;
  if (left < 8) left = Math.min(props.rect.right + 8, Math.max(8, props.viewportW - boxW - 8));
  const top = Math.max(8, Math.min(props.rect.top, props.viewportH - PREVIEW_H - 90));
  return (
    <div className="hist-preview" role="tooltip" data-testid="history-preview" style={{ left, top, width: boxW }}>
      <canvas ref={ref} width={cw} height={ch} className="hist-preview-canvas" aria-hidden="true" />
      <div className="hist-preview-label">
        {props.kind ? <HistoryKindIcon kind={props.kind} /> : null}
        <span>{props.label}</span>
      </div>
      {props.time ? <div className="hist-preview-meta">{props.time}</div> : null}
      {props.summary ? <div className="hist-preview-meta">{props.summary}</div> : null}
      {rendered ? null : <div className="hist-preview-meta">Layout only for now: the paper look shows once it is drawn.</div>}
    </div>
  );
}

export function HistoryPanel() {
  // frozen while this tab is hidden (Activity would still re-render it on every store change)
  const past = usePaneStore((s) => s.past);
  const future = usePaneStore((s) => s.future);
  const left = usePaneStore((s) => s.historyLeft);
  const jumpBy = useStore((s) => s.jumpBy);
  const project = usePaneStore((s) => s.project);
  const [hover, setHover] = useState<Hover | null>(null);
  const cache = useRef(createPreviewCache<PreviewLayout>());
  const gate = useRef<ReturnType<typeof createHoverGate> | null>(null);
  const pendingRow = useRef<Hover | null>(null);
  if (!gate.current) {
    gate.current = createHoverGate({
      timers: { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
      onShow: () => setHover(pendingRow.current),
      onHide: () => setHover(null),
    });
  }
  // gone on Escape, scroll anywhere (the panel list included) and when the panel unmounts
  useEffect(() => {
    const g = gate.current as ReturnType<typeof createHoverGate>;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') g.cancel();
    };
    const onScroll = (): void => g.cancel();
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('wheel', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('wheel', onScroll, true);
      g.cancel();
    };
  }, []);
  // the history moved under the pointer (a jump, an edit): the shown preview is stale
  useEffect(() => {
    gate.current?.cancel();
  }, [past, future]);
  const onPreview = (row: HistoryRow, el: HTMLElement, immediate: boolean): void => {
    const r = el.getBoundingClientRect();
    pendingRow.current = { row, rect: { left: r.left, top: r.top, bottom: r.bottom, right: r.right } };
    gate.current?.enter(row.key, immediate);
  };
  const shown = useMemo(() => {
    if (!hover) return null;
    const p = stepProjectAt(past as HistoryEntryV2<Project>[], future as HistoryEntryV2<Project>[], project, hover.row.offset);
    if (!p) return null;
    return { p, layout: cache.current.get(hover.row.key, () => layoutPreview(p, PREVIEW_W, PREVIEW_H)) };
  }, [hover, past, future, project]);
  // the rendered preview: one lazily created offscreen engine for the life of the panel (created on the first hover, idle time)
  const svc = useRef<RenderedPreviewService<Project, ImageBitmap> | null>(null);
  const [, bump] = useState(0);
  useEffect(
    () => () => {
      svc.current?.dispose();
      svc.current = null;
    },
    [],
  );
  const stepKey = hover ? (hover.row.key === 'origin' ? `origin:${past.length}` : hover.row.key) : null;
  useEffect(() => {
    if (!shown || !stepKey) return;
    if (!svc.current) {
      const idle = (fn: () => void): void => {
        const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
        if (ric) ric(fn, { timeout: 1500 });
        else window.setTimeout(fn, 50);
      };
      svc.current = createRenderedPreviewService<Project, ImageBitmap>({ create: createLivePreviewEngine, schedule: idle, onReady: () => bump((n) => n + 1) });
    }
    svc.current.request(stepKey, shown.p);
    return () => svc.current?.cancel();
  }, [stepKey, shown]);
  const rendered = stepKey ? svc.current?.peek(stepKey) ?? null : null;
  const rows = useMemo(
    () =>
      rowsFor(
        past.map((e, i) => ({ id: e.id ?? `p${i}`, label: e.label, at: e.at ?? 0 })),
        future.map((e, i) => ({ id: e.id ?? `f${i}`, label: e.label, at: e.at ?? 0 })),
        left,
      ),
    [past, future, left],
  );
  return (
    <div className="hist-panel" data-testid="history-panel">
      <Panel title={`History (${Math.max(0, rows.length - 1)})`} className="hist-steps">
        {rows.length <= 1 ? (
          <p className="hist-empty" data-testid="history-empty">
            Nothing to undo yet. Move, cut or glue a piece and every step lands here, newest on top.
          </p>
        ) : (
          <p className="hist-note">Click a step to go there. Edit from there and the steps after it are replaced.</p>
        )}
        <HistoryList rows={rows} onJump={(o) => jumpBy(o)} onPreview={onPreview} onPreviewEnd={() => gate.current?.leave()} />
      </Panel>
      {hover && shown ? createPortal(
        <HistoryPreviewPopover
          layout={shown.layout}
          rendered={rendered}
          label={hover.row.label}
          kind={hover.row.state === 'origin' ? 'start' : historyKind(hover.row.label)}
          time={stepTime(hover.row.at)}
          summary={diffSummary(shown.p, project)}
          rect={hover.rect}
          viewportW={window.innerWidth}
          viewportH={window.innerHeight}
        />,
        // to the page body: a transformed ancestor in the side panel would otherwise make this fixed box relative to itself (off screen)
        document.body,
      ) : null}
      <Panel title="Saved with the card" tone="alt" className="hist-saved">
        <HistoryPrefsPanel />
      </Panel>
    </div>
  );
}
