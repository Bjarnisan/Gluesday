/**
 * Top of the selected-piece panel: one line saying whether the picked piece is Loose (dry fit), Glued, Taped or on foam
 * pads, with a button to flip it: "Fix in place" sticks a loose piece down, "Make loose" lifts a stuck one back to a dry
 * fit. With several picked: a count and the same button for all of them. A taped piece gets "Lift the tape"; a strip of
 * tape says what it holds. A glue smear holds nothing by itself, so it offers to fix the loose pieces it crosses. Words
 * come from holdState.ts (the same as the Layers list and the
 * status bar). It says how the piece lies, so it is the same at Simple and at All settings (`data-level-chrome`): the setting
 * behind it is "Stuck down with" in the Glue section, and the word Glue is a link to it.
 */
import type { Layer, Project, TapeHolds } from '../../model/types';
import { holdsOf } from '../../model/tapeHold';
import { looseCrossed } from './crossing';
import { fixPieces, liftStrips, liftTape, loosenPieces } from './holdActions';
import { isStickable, moveNote, pieceHold } from './holdState';
import { GLUE_JUMP, jumpToSection } from './JumpStrip';
import { storedMode } from '../../state/mode';
import { costOfLook } from '../../state/moveCost';
import { tapedMap } from '../../state/tapedMap';
import { effectiveLook } from './layerOps';

export function HoldNote({ project, layers }: { project: Project; layers: Layer[] }) {
  if (!layers.length) return null;
  const stickable = layers.filter(isStickable);
  const ids = stickable.map((l) => l.id);
  const loose = stickable.filter((l) => pieceHold(project, l).kind === 'loose').length;
  const taped = stickable.filter((l) => tapedMap(project).has(l.id)).map((l) => l.id);
  // a picked strip that holds something comes off from its own panel too
  const strip = layers.length === 1 && layers[0].kind === 'tape' && holdsOf(project, layers[0]).ids.length ? layers[0].id : null;
  const liftBtn = taped.length || strip ? (
    <button type="button" className="pp-hold-btn" data-testid="lift-tape" title="Take the tape off, so the piece can move. Ctrl+Z puts it back." onClick={() => (strip ? liftStrips([strip]) : liftTape(taped))}>
      Lift the tape
    </button>
  ) : null;
  const fixBtn =
    loose > 0 ? (
      <button type="button" className="pp-hold-btn" data-testid="fix-in-place" title="Stick the piece down where it is: glue, tape or foam as the style says." onClick={() => fixPieces(ids)}>
        Fix in place
      </button>
    ) : stickable.length > taped.length ? (
      <button type="button" className="pp-hold-btn" data-testid="make-loose" title="Lift the piece off again: loose again and free to move." onClick={() => loosenPieces(ids)}>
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
        <span className="pp-hold-sub">
          {h.kind === 'loose' ? ' · just laid down, nothing holds it' : taped.length ? ` · ${h.tip}` : l.kind === 'tape' ? ` · ${tapeHoldsText(holdsOf(project, l))}` : isStickable(l) ? ` · ${moveNote(storedMode(project), costOfLook(effectiveLook(project, l))).short}` : ''}
        </span>
        {isStickable(l) && !taped.length && (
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
        {liftBtn}
        {!taped.length && fixBtn}
      </div>
    );
  }
  if (!stickable.length) return null;
  return (
    <div className="pp-hold" title="Loose = laid down, nothing holds it. Everything else is held by glue, tape or foam pads." data-testid="hold-note" data-level-chrome="status">
      <b>{loose === 0 ? 'All held' : loose === stickable.length ? 'All loose' : `${loose} loose, ${stickable.length - loose} held`}</b>
      {liftBtn}
      {fixBtn}
    </div>
  );
}

function tapeHoldsText(holds: TapeHolds): string {
  const n = holds.ids.length;
  if (!n) return holds.card ? 'stuck to the card, holding no piece' : 'holding no piece';
  const what = n === 1 ? '1 piece' : `${n} pieces`;
  return holds.card ? `holding ${what} to the card` : `stuck on ${what}, not on the card`;
}
