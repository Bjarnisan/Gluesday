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
 * (The third answer, 'as if glued all along', needs the move recorder, which is not built yet.)
 */
export async function requestEditMode(mode: EditMode): Promise<boolean> {
  const s = useStore.getState();
  if (storedMode(s.project) === mode) return true;
  const leavingDry = mode !== 'dry-fit' && cardMode(s.project, 'select', '').id === 'dry-fit';
  const loose = leavingDry ? loosePieces() : [];
  if (loose.length) {
    const ok = await confirmBox({
      title: `Switch to ${EDIT_MODE_NAME[mode]}?`,
      message: `${loose.length} ${loose.length === 1 ? 'piece is' : 'pieces are'} just laid down. Start from here: they are glued down now, and moving one later leaves a peel mark. Or keep dry fitting.`,
      confirmLabel: 'No, start from here',
      cancelLabel: 'Keep dry fitting',
    });
    if (!ok) return false;
    const n = fixInPlace(loose);
    setEditMode(mode);
    useStore.getState().setUi({ status: `${n} ${n === 1 ? 'piece' : 'pieces'} glued down. ${EDIT_MODE_NAME[mode]} from here.` });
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
