/**
 * "Fix in place" and "Make loose" as people use them (the piece panel, the right-click menu, a tape strip): the change itself
 * is state/pieceDefaults.ts, this adds the line that says what is different now.
 */
import type { ID } from '../../model/types';
import { fixInPlace, loosen } from '../../state/pieceDefaults';
import { storedMode } from '../../state/mode';
import { useStore } from '../../state/store';

const say = (status: string) => useStore.getState().setUi({ status });

export function fixPieces(ids: readonly ID[]): number {
  const n = fixInPlace(ids);
  if (!n) return 0;
  const mode = storedMode(useStore.getState().project);
  const one = n === 1;
  const then =
    mode === 'keeps' ? `${one ? 'It is' : 'They are'} locked there (For keeps).` : mode === 'dry-fit' ? 'The card is in Dry fit, so moving still leaves no mark.' : `Moving ${one ? 'it' : 'one'} now leaves a mark.`;
  say(`${one ? 'Stuck down' : `${n} pieces stuck down`} in place. ${then}`);
  return n;
}

export function loosenPieces(ids: readonly ID[]): number {
  const n = loosen(ids);
  if (n) say(n === 1 ? 'Loose again: it moves freely.' : `${n} pieces loose again: they move freely.`);
  return n;
}

/** Said after a strip of tape was laid over a piece that nothing holds. */
export const TAPE_LAID_LOOSE = 'Tape laid. The piece under it can still move: “Fix what it crosses” on the right holds it.';
