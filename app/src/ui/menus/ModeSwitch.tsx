/**
 * The editing-mode switch (DOC-092): the question "Moving a stuck piece:" and its three answers in the status bar (the Edit
 * menu has the same choice as a radio group). A narrow window shows the question and the chosen answer only; a click on it
 * opens the three. Picking one is one undoable step labelled with the mode (DOC-091). With no mode
 * chosen yet, the part for the derived mode is lit. Leaving "leaves no mark" while loose pieces are on the card asks first
 * (DOC-087/088). Also listens for the "tug" warning (a refused move) and says it on the status line.
 */
import type * as React from 'react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useStore } from '../../state/store';
import { EDIT_MODES, EDIT_MODE_NAME, EDIT_MODE_TIP, MOVE_QUESTION, TAPE_TUG_MESSAGE, TUG_MESSAGE, moveSentence, onTug, storedMode, type EditMode } from '../../state/mode';
import { liftStrips } from '../panels/holdActions';
import { fixInPlace } from '../../state/pieceDefaults';
import { tapedSets } from '../../model/tapeHold';
import type { Layer } from '../../model/types';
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
  }, { label: moveSentence(mode) });
  s.setUi({ status: EDIT_MODE_TIP[mode] });
}

/** The pieces that are laid down but not stuck (what leaving Dry fit would glue). */
function loosePieces(): string[] {
  const p = useStore.getState().project;
  return p.layers.filter((l) => isStickable(l) && pieceHold(p, l).kind === 'loose').map((l) => l.id);
}

/**
 * The switch as people use it: leaving "leaves no mark" with loose pieces on the card asks first whether every placed piece
 * is glued down now. Returns whether the card ended up in `mode`.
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
    const text = `${one ? '1 piece is' : `${loose.length} pieces are`} only laid on the card. Choosing “${EDIT_MODE_NAME[mode]}” glues ${one ? 'it' : 'them'} where ${one ? 'it lies' : 'they lie'}. ${
      mode === 'keeps' ? `After that ${one ? 'it' : 'they'} can’t be moved until you choose another answer.` : 'If you move a glued piece later, it peels off and leaves a mark.'
    }`;
    const ok = await confirmBox({
      title: one ? 'Glue the loose piece down?' : `Glue the ${loose.length} loose pieces down?`,
      message: text,
      confirmLabel: one ? 'Glue it down' : 'Glue them down',
      cancelLabel: one ? 'Keep it loose' : 'Keep them loose',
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
        }, { label: 'Peel marks from earlier moves' });
      }
    }
    clearRecordedMoves(s.project.id);
    useStore.getState().setUi({ status: `${n} ${n === 1 ? 'piece' : 'pieces'} glued down${asIf && marks ? `, with ${marks} ${marks === 1 ? 'mark' : 'marks'} from earlier moves` : ''}. ${mode === 'keeps' ? 'Moving a stuck piece is now not allowed.' : 'Moving one now leaves a mark.'}${settling ? ` ${settling}.` : ''}` });
    return true;
  }
  setEditMode(mode);
  return true;
}

/** A refused move says so next to the card too, with the way out on a button: the status line alone was missed. */
const TUG_NOTE_MS = 6000;

/** The note on screen and what it was said about: it leaves at once when that is no longer so. */
let note: { close: () => void; key: string; until: number; project: string; past: number; strips: readonly Layer[] } | null = null;

function stillTrue(n: NonNullable<typeof note>): boolean {
  const s = useStore.getState();
  if (s.project.id !== n.project || s.past.length < n.past) return false; // (another card, or undone)
  if (!n.strips.length) return storedMode(s.project) === 'keeps';
  const holding = new Set(tapedSets(s.project).flatMap((set) => set.anchors.map((t) => t.id)));
  return n.strips.every((t) => holding.has(t.id) && s.project.layers.includes(t));
}

function dropTugNote(): void {
  if (!note) return;
  note.close();
  note = null;
  const ui = useStore.getState().ui;
  if (ui.status === TAPE_TUG_MESSAGE || ui.status === TUG_MESSAGE) useStore.setState({ ui: { ...ui, status: '' } });
}

function showTugNote(tapes: readonly string[]): void {
  const key = tapes.join();
  if (note && note.key === key && Date.now() < note.until) return; // (a drag asks many times: one note)
  note?.close();
  const s = useStore.getState();
  const close = tapes.length
    ? toast('Tape holds that piece, so it does not slide.', 'warn', TUG_NOTE_MS, {
        label: tapes.length === 1 ? 'Lift the tape' : `Lift the tape (${tapes.length} strips)`,
        onClick: () => void liftStrips(tapes),
      })
    : toast('This piece is stuck, and moving a stuck piece is not allowed.', 'warn', TUG_NOTE_MS, {
        label: 'Allow it (leaves a mark)',
        onClick: () => void requestEditMode('stuck'),
      });
  note = { close, key, until: Date.now() + TUG_NOTE_MS, project: s.project.id, past: s.past.length, strips: s.project.layers.filter((l) => tapes.includes(l.id)) };
}

/** Says every refused move, and takes the note back the moment it stops being true. Returns how to stop. */
export function watchTugs(): () => void {
  const offTug = onTug((_, tapes) => {
    const ui = useStore.getState().ui;
    useStore.setState({ ui: { ...ui, status: tapes.length ? TAPE_TUG_MESSAGE : TUG_MESSAGE } });
    showTugNote(tapes);
  });
  const offStore = useStore.subscribe((s, p) => {
    if (note && (s.project !== p.project || s.past !== p.past) && !stillTrue(note)) dropTugNote();
  });
  return () => {
    offTug();
    offStore();
    note = null;
  };
}

/** Below this width the three answers do not fit beside the rest of the status bar (measured in the app). */
export const NARROW_QUERY = '(max-width: 1199px)';

const narrowList = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(NARROW_QUERY) : null);
const useNarrow = (): boolean =>
  useSyncExternalStore(
    (changed) => {
      const list = narrowList();
      list?.addEventListener?.('change', changed);
      return () => list?.removeEventListener?.('change', changed);
    },
    () => !!narrowList()?.matches,
    () => false,
  );

/**
 * Arrow keys walk the answers. They only move: picking one changes the card (and may ask first), so that stays with Enter,
 * Space or a click. The keys stop here, so they do not also nudge the selected piece.
 */
function arrowFocus(e: React.KeyboardEvent<HTMLElement>): void {
  const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  e.stopPropagation();
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  all[(all.indexOf(e.target as HTMLElement) + step + all.length) % all.length]?.focus();
}

/** `shown` = the mode that is lit now (the chosen one, else the derived one). */
export function ModeSwitch({ shown }: { shown: EditMode }) {
  useEffect(watchTugs, []);
  const narrow = useNarrow();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  // the opened answers close on Escape and on a press anywhere else
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', away, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', away, true);
    };
  }, [open]);

  const answers = (
    <span className="pk-mode-switch" role="radiogroup" aria-label="Moving a stuck piece" data-testid="mode-switch" onKeyDown={arrowFocus}>
      {EDIT_MODES.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={m === shown}
          tabIndex={m === shown ? 0 : -1}
          className={`pk-mode-opt${m === shown ? ' on' : ''}`}
          title={EDIT_MODE_TIP[m]}
          data-testid={`mode-${m}`}
          onClick={() => {
            setOpen(false);
            void requestEditMode(m);
          }}
        >
          {EDIT_MODE_NAME[m]}
        </button>
      ))}
    </span>
  );

  return (
    <Setting level="simple">
      <span className="pk-move-q" ref={box}>
        <span className="pk-move-label" title={EDIT_MODE_TIP[shown]}>
          {MOVE_QUESTION}
        </span>
        {narrow ? (
          <>
            <button type="button" className="pk-move-now" aria-haspopup="true" aria-expanded={open} title={`${moveSentence(shown)}. Click to choose.`} data-testid="mode-now" onClick={() => setOpen(!open)}>
              {EDIT_MODE_NAME[shown]} <span aria-hidden>▴</span>
            </button>
            {open && <span className="pk-move-pop">{answers}</span>}
          </>
        ) : (
          answers
        )}
      </span>
    </Setting>
  );
}
