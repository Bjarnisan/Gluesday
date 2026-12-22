/** What the full app shows of the quick card: the way back, for a card made there, and one note the first time. */
import { useStore } from '../state/store';
import { Button } from '../ui/kit';
import { closeNote, openQuick, useQuickEntry } from './entry';
import { T } from './text';

export function QuickLink() {
  const mine = useStore((s) => !!s.project.quick);
  return mine ? <Button size="sm" onClick={() => void openQuick()}>{T.back}</Button> : null;
}

export function QuickNote() {
  const note = useQuickEntry((s) => s.note);
  return note ? (
    <div role="status" style={NOTE}>
      <span>{T.note}</span>
      <Button size="sm" onClick={closeNote}>{T.noteOk}</Button>
    </div>
  ) : null;
}

const NOTE: React.CSSProperties = {
  position: 'fixed', top: 74, left: '50%', translate: '-50% 0', zIndex: 60, display: 'flex', gap: 14, alignItems: 'center', padding: '10px 16px', maxWidth: 'calc(100vw - 24px)', boxSizing: 'border-box',
  background: 'var(--ui-note)', color: 'var(--ui-note-ink)', font: '19px/1.3 var(--ui-font)', boxShadow: '0 4px 14px rgba(0, 0, 0, 0.45)',
};
