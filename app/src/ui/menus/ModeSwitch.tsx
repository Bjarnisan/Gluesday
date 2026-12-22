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
import { confirmBox, toast } from '../project/overlays';
import { Setting } from '../level/Setting';

/** Switches the card to `mode` as one undo step (no question asked). */
export function setEditMode(mode: EditMode): void {
  const s = useStore.getState();
  if (storedMode(s.project) === mode) return;
  s.updateProject((d) => {
    d.editMode = mode;
  }, { label: EDIT_MODE_NAME[mode] });
  s.setUi({ status: EDIT_MODE_TIP[mode] });
}

/** The pieces that are laid down but not stuck (what leaving Dry fit would glue). */
function loosePieces(): string[] {
  const p = useStore.getState().project;
  return p.layers.filter((l) => isStickable(l) && pieceHold(p, l).kind === 'loose').map((l) => l.id);
}

/**
 * The switch as people use it: leaving Dry fit for Stuck down / For keeps with loose pieces on the card asks 'start from here'
 * (every placed piece is glued down now) or 'keep dry fitting'. Returns whether the card ended up in `mode`.
 * The title asks one question and every button says what it does (none starts with Yes or No). A third button shows when the
 * move recorder holds dry-fit moves of those pieces: it also adds the marks those moves would have left (its own undo step).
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
    const one = loose.length === 1;
    const text = `${one ? '1 piece is' : `${loose.length} pieces are`} only laid on the card. ${EDIT_MODE_NAME[mode]} glues ${one ? 'it' : 'them'} where ${one ? 'it lies' : 'they lie'}. ${
      mode === 'keeps' ? `After that ${one ? 'it' : 'they'} can’t be moved until you pick another mode.` : 'If you move a glued piece later, it peels off and leaves a mark.'
    }`;
    const ok = await confirmBox({
      title: one ? 'Glue the loose piece down?' : `Glue the ${loose.length} loose pieces down?`,
      message: text,
      confirmLabel: one ? 'Glue it down' : 'Glue them down',
      cancelLabel: 'Keep dry fitting',
      // (the count is of the moves; how many marks they leave depends on the glue each piece gets, known once they are glued)
      extra: moves.length ? { label: `Glue down, with marks from ${moves.length} earlier ${moves.length === 1 ? 'move' : 'moves'}`, onPick: () => void (asIf = true) } : undefined,
    });
    if (!ok) return false;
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
    useStore.getState().setUi({ status: `${n} ${n === 1 ? 'piece' : 'pieces'} glued down${asIf && marks ? `, with ${marks} ${marks === 1 ? 'mark' : 'marks'} from earlier moves` : ''}. ${mode === 'keeps' ? 'Locked in place now.' : 'Moving one now leaves a mark.'}${settling ? ` ${settling}.` : ''}` });
    return true;
  }
  setEditMode(mode);
  return true;
}

/** A refused move says so next to the card too, with the way out on a button: the status line alone was missed. */
const TUG_NOTE_MS = 6000;
let tugNoteUntil = 0;
function showTugNote(): void {
  if (Date.now() < tugNoteUntil) return; // (a drag asks many times: one note)
  tugNoteUntil = Date.now() + TUG_NOTE_MS;
  toast('This piece is locked in place: the card is in For keeps.', 'warn', TUG_NOTE_MS, {
    label: 'Switch to Stuck down',
    onClick: () => {
      tugNoteUntil = 0;
      void requestEditMode('stuck');
    },
  });
}

/** `shown` = the mode that is lit now (the chosen one, else the derived one the status chip shows). */
export function ModeSwitch({ shown }: { shown: EditMode }) {
  useEffect(
    () =>
      onTug(() => {
        const ui = useStore.getState().ui;
        useStore.setState({ ui: { ...ui, status: TUG_MESSAGE } });
        showTugNote();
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
