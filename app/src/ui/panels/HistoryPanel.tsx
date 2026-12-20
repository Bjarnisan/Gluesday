/**
 * History tab: every undo step by its label, newest on top; click a row to go to that moment (like pressing Undo / Redo
 * that many times). Steps that were undone stay above the current one (dimmed): they can be redone by clicking them.
 * The last row is the start of the kept history. The list is the saved history too: a reopened card shows its steps.
 *
 * `HistoryList` is pure markup (tested as static markup); `HistoryPanel` wires it to the store.
 */
import { useMemo } from 'react';
import { useStore } from '../../state/store';
import { historyRows, originLabel } from '../../project/history/nav';
import type { HistoryLeftOut, HistoryRow, StepMeta } from '../../project/history/format';
import './history.css';

/** "14:05" for a step with a known time, else ''. */
export function stepTime(at: number | null, locale?: string): string {
  if (!at || !Number.isFinite(at)) return '';
  return new Date(at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

const STATE_WORD: Record<HistoryRow['state'], string> = { undone: 'undone', current: 'now', done: '', origin: '' };

export function HistoryList(props: { rows: HistoryRow[]; onJump: (offset: number) => void }) {
  return (
    <ol className="hist-list" aria-label="Undo history, newest first" data-testid="history-list">
      {props.rows.map((r) => (
        <li key={r.key} className="hist-item">
          <button
            type="button"
            className={`hist-row is-${r.state}`}
            aria-current={r.state === 'current' ? 'step' : undefined}
            title={r.state === 'current' ? 'This is where the card is now' : r.offset < 0 ? 'Go back to here' : 'Go forward to here'}
            onClick={() => props.onJump(r.offset)}
          >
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

export function HistoryPanel() {
  const past = useStore((s) => s.past);
  const future = useStore((s) => s.future);
  const left = useStore((s) => s.historyLeft);
  const jumpBy = useStore((s) => s.jumpBy);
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
      <p className="hist-note">Click a step to go there. Edit from there and the steps after it are replaced.</p>
      <HistoryList rows={rows} onJump={(o) => jumpBy(o)} />
    </div>
  );
}
