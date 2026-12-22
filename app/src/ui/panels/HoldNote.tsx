/**
 * Top of the selected-piece panel: one line saying whether the picked piece is Loose (dry fit), Glued, Taped or on foam
 * pads, with a button to flip it: "Fix in place" sticks a loose piece down, "Make loose" lifts a stuck one back to a dry
 * fit. With several picked: a count and the same button for all of them. A strip of tape or a glue smear holds nothing by
 * itself, so it offers to fix the loose pieces it crosses. Words come from holdState.ts (the same as the Layers list and the
 * status bar). It says how the piece lies, so it is the same at Simple and at All settings (`data-level-chrome`): the setting
 * behind it is "Stuck down with" in the Glue section, and the word Glue is a link to it.
 */
import type { Layer, Project } from '../../model/types';
import { looseCrossed } from './crossing';
import { fixPieces, loosenPieces } from './holdActions';
import { isStickable, moveNote, pieceHold } from './holdState';
import { GLUE_JUMP, jumpToSection } from './JumpStrip';
import { storedMode } from '../../state/mode';

export function HoldNote({ project, layers }: { project: Project; layers: Layer[] }) {
  if (!layers.length) return null;
  const stickable = layers.filter(isStickable);
  const ids = stickable.map((l) => l.id);
  const loose = stickable.filter((l) => pieceHold(project, l).kind === 'loose').length;
  const fixBtn =
    loose > 0 ? (
      <button type="button" className="pp-hold-btn" data-testid="fix-in-place" title="Stick the piece down where it is: glue, tape or foam as the style says." onClick={() => fixPieces(ids)}>
        Fix in place
      </button>
    ) : stickable.length > 0 ? (
      <button type="button" className="pp-hold-btn" data-testid="make-loose" title="Lift the piece off again: back to a dry fit, free to move." onClick={() => loosenPieces(ids)}>
        Make loose
      </button>
    ) : null;
  if (layers.length === 1) {
    const l = layers[0];
    const h = pieceHold(project, l);
    const crossed = looseCrossed(project, l);
    return (
      <div className={`pp-hold pp-hold-${h.kind}`} title={h.tip} data-testid="hold-note" data-level-chrome="status">
        <b>{h.text}</b>
        <span className="pp-hold-sub">{h.kind === 'loose' ? ' · just laid down, nothing holds it' : isStickable(l) ? ` · ${moveNote(storedMode(project)).short}` : ''}</span>
        {isStickable(l) && (
          <span className="pp-hold-sub">
            {' '}
            (change it under{' '}
            <button type="button" className="pp-hold-link" onClick={(e) => jumpToSection(e.currentTarget, GLUE_JUMP.cls)}>
              Glue
            </button>
            )
          </span>
        )}
        {crossed.length > 0 && (
          <>
            <span className="pp-hold-sub"> · {crossed.length === 1 ? 'the piece it crosses is still loose' : `${crossed.length} pieces it crosses are still loose`}</span>
            <button type="button" className="pp-hold-btn" data-testid="fix-crossed" title="Stick down every loose piece this crosses, so it stays where it is." onClick={() => fixPieces(crossed)}>
              Fix what it crosses
            </button>
          </>
        )}
        {fixBtn}
      </div>
    );
  }
  if (!stickable.length) return null;
  return (
    <div className="pp-hold" title="Loose = laid down, nothing holds it. Everything else is held by glue, tape or foam pads." data-testid="hold-note" data-level-chrome="status">
      <b>{loose === 0 ? 'All held' : loose === stickable.length ? 'All loose' : `${loose} loose, ${stickable.length - loose} held`}</b>
      {fixBtn}
    </div>
  );
}
