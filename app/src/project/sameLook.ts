/**
 * A card that is made anew in the place of another one (the quick view does that at every choice) is drawn as that one was: an old card keeps
 * its look until the person asks for the new one ("Update the card", updateCard.ts). So it takes the marks of the card it replaces, those of
 * the card and those of its pieces (newestLook.ts MARKS). Only what the marks say: everything else is the new card's own.
 */
import { NEW_CARD_MARKS, NEW_PIECE_MARKS } from '../model/factory';
import type { Layer, Project } from '../model/types';

const CARD = Object.keys(NEW_CARD_MARKS) as (keyof typeof NEW_CARD_MARKS)[];
const PIECE = Object.keys(NEW_PIECE_MARKS) as (keyof typeof NEW_PIECE_MARKS)[];
type Marked = Record<string, unknown>;

/** Lettering has been cut as scraps (`clipV`) on every piece made with this `drawV` or a later one. */
const CLIPPED_SINCE = 6;

/** What of `from` is a mark on `to`: the same values, and none where there was none. */
function copy<T extends object>(to: T, from: object, keys: readonly string[]): T {
  const out = { ...to } as Marked;
  for (const k of keys) {
    const v = (from as Marked)[k];
    if (v === undefined) delete out[k];
    else out[k] = v;
  }
  return out as T;
}

const drawnAs = (l: Layer): number => ('drawV' in l && l.drawV) || 0;
const oldest = (a: Layer, b: Layer): Layer => (drawnAs(b) < drawnAs(a) ? b : a);

/** `next` with the look of `was`. A piece that was on the old card too (the same id) keeps its own marks; a new one is drawn as the oldest of its kind there, or of any. */
export function inTheLookOf<P extends Project>(next: P, was: Project): P {
  const had = new Map(was.layers.map((l) => [l.id, l])), of = (kinds: readonly Layer['kind'][]): Layer | undefined => {
    const all = was.layers.filter((l) => kinds.includes(l.kind) && !(l.kind === 'text' && l.written));
    return all.length ? all.reduce(oldest) : undefined;
  };
  const any = of(['image', 'text', 'shape']);
  const layers = next.layers.map((l) => {
    const same = had.get(l.id), model = same?.kind === l.kind ? same : (of([l.kind]) ?? any);
    // (nothing on the old card to go by: as the card itself says, a card with all of today's marks being a new one)
    if (!model) return CARD.every((k) => was[k] === NEW_CARD_MARKS[k]) ? l : copy(l, {}, PIECE);
    const marked = copy(l, model, PIECE.filter((k) => k !== 'clipV'));
    if (l.kind !== 'text') return marked;
    return copy(marked, model.kind === 'text' ? model : drawnAs(model) >= CLIPPED_SINCE ? NEW_PIECE_MARKS : {}, ['clipV']);
  });
  return { ...copy(next, was, CARD), layers };
}
