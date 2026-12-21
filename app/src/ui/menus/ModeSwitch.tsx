/**
 * The editing-mode switch (DOC-092): a three-part control in the status bar, Dry fit / Stuck down / For keeps (the Edit menu
 * has the same choice as a radio group). Picking one is one undoable step labelled with the mode (DOC-091). With no mode
 * chosen yet, the part for the derived mode is lit. Leaving Dry fit for a marks mode while loose pieces are on the card asks
 * first (DOC-087/088). Also listens for the "tug" warning (a refused move in For keeps) and says it on the status line.
 */
import { useEffect } from 'react';
import { useStore } from '../../state/store';
import { EDIT_MODES, EDIT_MODE_NAME, EDIT_MODE_TIP, TUG_MESSAGE, onTug, storedMode, type EditMode } from '../../state/mode';
import { fixInPlace } from '../../state/pieceDefaults';
import { clearRecordedMoves, recordedMoves, replayAsGlued } from '../../state/moveRecorder';
import { capPeels } from '../../model/peelMarks';
import { settingSummary } from '../../model/glueCure';
import { resolveLook } from '../../model/look';
import { cardMode, isStickable, pieceHold } from '../panels/holdState';
import { confirmBox } from '../project/overlays';
import { Setting } from '../level/Setting';

/** Switches the card to `mode` as one undo step (no question asked). */
export function setEditMode(mode: EditMode): void {
  const s = useStore.getState();
  if (storedMode(s.project) === mode) return;
  s.updateProject((d) => {
    d.editMode = mode;
  }, { label: EDIT_MODE_NAME[mode] });
}

/** The pieces that are laid down but not stuck (what leaving Dry fit would glue). */
function loosePieces(): string[] {
  const p = useStore.getState().project;
  return p.layers.filter((l) => isStickable(l) && pieceHold(p, l).kind === 'loose').map((l) => l.id);
}

/**
 * The switch as people use it: leaving Dry fit for Stuck down / For keeps with loose pieces on the card asks 'start from here'
 * (every placed piece is glued down now) or 'keep dry fitting'. Returns whether the card ended up in `mode`.
 * A third answer, 'Yes, as if glued all along', shows when the move recorder holds dry-fit moves of those pieces: it adds the
 * marks those moves would have left (as its own undo step). No hover preview or 'N marks' on the button yet.
 */
export async function requestEditMode(mode: EditMode): Promise<boolean> {
  const s = useStore.getState();
  if (storedMode(s.project) === mode) return true;
  const leavingDry = mode !== 'dry-fit' && cardMode(s.project, 'select', '').id === 'dry-fit';
  const loose = leavingDry ? loosePieces() : [];
  if (loose.length) {
    // 'Yes, as if glued all along': the dry-fit moves the recorder kept (state/moveRecorder.ts) count as peels (DOC-087)
    const moves = recordedMoves(s.project.id).filter((m) => loose.includes(m.layerId));
    let asIf = false;
    let countToo = false; // the 'Count the dry-fit moves too' checkbox (DOC-089), off by default
    const text = `${loose.length} ${loose.length === 1 ? 'piece is' : 'pieces are'} just laid down. Start from here: they are glued down now, and moving one later leaves a peel mark. Or keep dry fitting.`;
    const ok = await confirmBox({
      title: `Switch to ${EDIT_MODE_NAME[mode]}?`,
      message: moves.length ? (
        <>
          {text}
          <label style={{ display: 'block', marginTop: 8 }}>
            <input type="checkbox" data-testid="count-dry-fit-moves" onChange={(e) => void (countToo = e.target.checked)} /> Count the dry-fit moves too
          </label>
        </>
      ) : (
        text
      ),
      confirmLabel: 'No, start from here',
      cancelLabel: 'Keep dry fitting',
      // (the count is of the moves; how many marks they leave depends on the glue each piece gets, known once they are glued)
      extra: moves.length ? { label: `Yes, as if glued all along (${moves.length} ${moves.length === 1 ? 'move' : 'moves'})`, onPick: () => void (asIf = true) } : undefined,
    });
    if (!ok) return false;
    asIf = asIf || countToo;
    const n = fixInPlace(loose);
    const settling = settingSummary(useStore.getState().project.layers.filter((l) => loose.includes(l.id)).map((l) => resolveLook(useStore.getState().project, l).glue.type));
    setEditMode(mode);
    let marks = 0;
    if (asIf) {
      const add = replayAsGlued(useStore.getState().project, moves);
      marks = add.length;
      if (marks) {
        useStore.getState().updateProject((d) => {
          d.peels = capPeels([...(d.peels ?? []), ...add]);
        }, { label: 'Peel marks from dry-fit moves' });
      }
    }
    clearRecordedMoves(s.project.id);
    useStore.getState().setUi({ status: `${n} ${n === 1 ? 'piece' : 'pieces'} glued down. ${EDIT_MODE_NAME[mode]} ${asIf ? `as if glued all along${marks ? `: ${marks} peel ${marks === 1 ? 'mark' : 'marks'}` : ''}` : 'from here'}.${settling ? ` ${settling}.` : ''}` });
    return true;
  }
  setEditMode(mode);
  return true;
}

/** `shown` = the mode that is lit now (the chosen one, else the derived one the status chip shows). */
export function ModeSwitch({ shown }: { shown: EditMode }) {
  useEffect(
    () =>
      onTug(() => {
        const ui = useStore.getState().ui;
        useStore.setState({ ui: { ...ui, status: TUG_MESSAGE } });
      }),
    [],
  );
  return (
    <Setting level="simple">
      <span className="pk-mode-switch" role="radiogroup" aria-label="Editing mode" data-testid="mode-switch">
        {EDIT_MODES.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === shown} className={`pk-mode-opt${m === shown ? ' on' : ''}`} title={EDIT_MODE_TIP[m]} data-testid={`mode-${m}`} onClick={() => void requestEditMode(m)}>
            {EDIT_MODE_NAME[m]}
          </button>
        ))}
      </span>
    </Setting>
  );
}
