/**
 * "Fix in place", "Make loose" and "Lift the tape" as people use them (the piece panel, the right-click menu, the note after
 * a tug): the change to the card, and the line that says what is different now.
 */
import type { ID, Layer, Project } from '../../model/types';
import { tapedSets } from '../../model/tapeHold';
import { fixInPlace, loosen } from '../../state/pieceDefaults';
import { storedMode } from '../../state/mode';
import { COST_OF_MOVING, moveCost } from '../../state/moveCost';
import { useStore } from '../../state/store';

const say = (status: string) => useStore.getState().setUi({ status });

export function fixPieces(ids: readonly ID[]): number {
  const n = fixInPlace(ids);
  if (!n) return 0;
  const project = useStore.getState().project, mode = storedMode(project);
  const one = n === 1;
  const then =
    mode === 'keeps' ? 'Moving a stuck piece is not allowed on this card.' : mode === 'dry-fit' ? 'Moving a stuck piece still leaves no mark on this card.' : `Moving ${one ? 'it' : 'one'} now ${COST_OF_MOVING[moveCost(project, ids)?.cost ?? 'mark']}.`;
  say(`${one ? 'Stuck down' : `${n} pieces stuck down`} in place. ${then}`);
  return n;
}

export function loosenPieces(ids: readonly ID[]): number {
  const n = loosen(ids);
  if (n) say(n === 1 ? 'Loose again: it moves freely.' : `${n} pieces loose again: they move freely.`);
  return n;
}

/**
 * Takes off the tape that holds these pieces (the strips that reach the card; for pieces only tied to each other, all of
 * theirs). One undo step; the pieces stay picked. Returns how many strips came off.
 */
export function liftTape(pieceIds: readonly ID[]): number {
  const s = useStore.getState();
  const off = new Set(tapedSets(s.project).filter((set) => set.pieces.some((p) => pieceIds.includes(p.id))).flatMap((set) => (set.anchors.length ? set.anchors : set.tapes).map((t) => t.id)));
  return liftStrips([...off]);
}

export function liftStrips(tapeIds: readonly ID[]): number {
  const s = useStore.getState();
  const n = s.project.layers.filter((l) => l.kind === 'tape' && tapeIds.includes(l.id)).length;
  if (!n) return 0;
  s.updateProject((d) => {
    d.layers = d.layers.filter((l) => !(l.kind === 'tape' && tapeIds.includes(l.id)));
  }, { label: 'Lift the tape' });
  useStore.setState({ selection: useStore.getState().selection.filter((id) => !tapeIds.includes(id)) });
  say(`${n === 1 ? 'Tape lifted' : `${n} strips of tape lifted`}. You can move it now. Ctrl+Z puts the tape back.`);
  return n;
}

/** Said after a strip of tape was laid: what it holds, in the pieces' own names. */
export function tapeLaidNote(project: Project, tape: Layer): string {
  const holds = tape.kind === 'tape' ? tape.holds : undefined;
  if (!holds?.ids.length) return 'Tape laid. Ctrl+Z takes it back.';
  const what = holds.ids.length === 1 ? `“${project.layers.find((l) => l.id === holds.ids[0])?.name ?? 'the piece'}”` : `${holds.ids.length} pieces`;
  return holds.card ? `Tape laid. It holds ${what} to the card.` : `Tape laid. It joins ${what}: ${holds.ids.length === 1 ? 'it takes the tape along' : 'they move together'}.`;
}
