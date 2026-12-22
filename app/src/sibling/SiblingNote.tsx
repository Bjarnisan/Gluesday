/** The one place to see and undo what the little sibling just made: a slip of paper in the corner of the desk. */
import { useStore } from '../state/store';
import { keepSibling, notNow, SIBLING_TEXT as T, takeOffSibling, useSibling } from './choice';
import './note.css';

export function SiblingNote() {
  const fresh = useSibling((s) => s.fresh);
  const layers = useStore((s) => s.project.layers);
  if (!fresh.length) return null;
  const made = layers.filter((l) => fresh.includes(l.id));
  if (!made.length) return null;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div className="sibling-note" role="note" data-testid="sibling-note" onPointerDown={stop} onDoubleClick={stop} onContextMenu={stop}>
      <p>
        <b>{T.noteTitle}</b> {made.map((l) => l.name.toLowerCase()).join(', ')}
      </p>
      <button type="button" title={T.keepHint} onClick={keepSibling}>
        {T.keep}
      </button>
      <button type="button" title={T.offHint} onClick={() => takeOffSibling(fresh)}>
        {T.off}
      </button>
      <button type="button" title={T.notNowHint} onClick={notNow}>
        {T.notNow}
      </button>
    </div>
  );
}
