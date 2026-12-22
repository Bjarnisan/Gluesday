/**
 * Top of the selected-piece panel: one line saying whether the picked piece is Loose (dry fit), Glued, Taped or on foam
 * pads, with a button to flip it: "Fix in place" sticks a loose piece down, "Make loose" lifts a stuck one back to a dry
 * fit. With several picked: a count and the same button for all of them. Words come from holdState.ts (the same as the
 * Layers list and the status bar). It says how the piece lies, so it is the same at Simple and at All settings
 * (`data-level-chrome`): the setting behind it is "Stuck down with".
 */
import type { Layer, Project } from '../../model/types';
import { fixInPlace, loosen } from '../../state/pieceDefaults';
import { isStickable, moveNote, pieceHold } from './holdState';
import { storedMode } from '../../state/mode';

export function HoldNote({ project, layers }: { project: Pick<Project, 'styleId' | 'pieceDefaults' | 'editMode'>; layers: Layer[] }) {
  if (!layers.length) return null;
  const stickable = layers.filter(isStickable);
  const ids = stickable.map((l) => l.id);
  const loose = stickable.filter((l) => pieceHold(project, l).kind === 'loose').length;
  const fixBtn =
    loose > 0 ? (
      <button type="button" className="pp-hold-btn" data-testid="fix-in-place" title="Stick the piece down where it is: glue, tape or foam as the style says." onClick={() => fixInPlace(ids)}>
        Fix in place
      </button>
    ) : stickable.length > 0 ? (
      <button type="button" className="pp-hold-btn" data-testid="make-loose" title="Lift the piece off again: back to a dry fit, free to move." onClick={() => loosen(ids)}>
        Make loose
      </button>
    ) : null;
  if (layers.length === 1) {
    const h = pieceHold(project, layers[0]);
    return (
      <div className={`pp-hold pp-hold-${h.kind}`} title={h.tip} data-testid="hold-note" data-level-chrome="status">
        <b>{h.text}</b>
        <span className="pp-hold-sub">{h.kind === 'loose' ? ' · just laid down, nothing holds it' : isStickable(layers[0]) ? ` · ${moveNote(storedMode(project)).short}` : ''}</span>
        {isStickable(layers[0]) && <span className="pp-hold-sub"> (change under "Stuck down with")</span>}
        {fixBtn}
      </div>
    );
  }
  if (!stickable.length) return null;
  return (
    <div className="pp-hold" title="Loose = laid down, nothing holds it. Everything else is held by glue, tape or foam pads." data-testid="hold-note" data-level-chrome="status">
      <b>{loose === 0 ? 'All held' : loose === stickable.length ? 'All loose' : `${loose} loose, ${stickable.length - loose} held`}</b>
      {loose > 0 && loose < stickable.length ? (
        <>
          <button type="button" className="pp-hold-btn" data-testid="fix-in-place" onClick={() => fixInPlace(ids)}>
            Fix in place
          </button>
        </>
      ) : (
        fixBtn
      )}
    </div>
  );
}
