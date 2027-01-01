/**
 * The first look at a word that was typed in, spaced anew or made larger: its letters as they were cut last, in the places they have now,
 * with only the letters cut that are new. One key in a centred line moves every other letter by a part of a pixel, so each of them has to be
 * cut again to be exact; a hand that types waited for all of them. That exact cut follows as ever and takes the place of this
 * (builder.ts): what stands at the end is not touched by anything here.
 */
import type { LetterPlace } from '../fonts/lettering';
import type { Layer, PieceLook, TextLayer, Vec2 } from '../model/types';
import type { BuiltLayer, BuiltPiece } from './types';

/** A letter as it was cut: where its middle was, and its pieces (backings too). */
export interface CutLetter { at: Vec2; pieces: BuiltPiece[] }
/** The letters of a word, by what each is cut as. `of`: everything else they go by; `cap`: how high they are, build px. */
export interface CutWord { of: string; cap: number; letters: Map<string, CutLetter> }

/** More new letters than this at once (a text put in) are not waited for one by one: the coarse look at all of them is as quick. */
export const MOST_NEW = 6;

/** Words that are nothing but cut letters: where something lies on them or holds them together, a letter cannot go alone. */
export const lettersGoAlone = (l: Layer, look: PieceLook): l is TextLayer =>
  l.kind === 'text' && !(l.written || l.sticker || l.fromDesk || l.spill || l.burn || l.pokes || l.pinches || l.reverse || l.pricked || look.paper.vinyl !== undefined || look.glue.type === 'tape-corners' || look.glue.type === 'stitched');

/** The layer without what only says which letters there are, how high, and where: two that are the same in this cut a letter the same way. */
export const sameHand = (l: TextLayer): TextLayer => ({ ...l, text: '', letterColors: [], sizeMm: 1, fontFit: undefined, wrap: undefined, letterSpacing: 0, lineSpacing: 1, align: 'center' });

/** Which letter of the text a piece belongs to (`g3`, `g3.1`, `b3`); null: to none alone. */
const letterOf = (key: string): number | null => { const m = /^[a-z]+(\d+)(?:\.|$)/.exec(key); return m ? +m[1] : null; };

/** A word as it was just cut; null if its pieces cannot be told apart by letter. */
export function cutWord(of: string, places: readonly LetterPlace[], cap: number, pieces: readonly BuiltPiece[]): CutWord | null {
  const at = new Map(places.map((p) => [p.index, p] as const)), letters = new Map<string, CutLetter>();
  for (const piece of pieces) {
    const n = letterOf(piece.key), p = n === null ? undefined : at.get(n);
    if (!p) return null;
    const had = letters.get(p.sign);
    if (had) had.pieces.push(piece);
    else letters.set(p.sign, { at: p.at, pieces: [piece] });
  }
  return { of, cap, letters };
}

/** The letters a word has not got yet; null: too many of them, or they are of another height. */
export function newLetters(word: CutWord, places: readonly LetterPlace[], cap: number): LetterPlace[] | null {
  const fresh = places.filter((p) => !word.letters.has(p.sign));
  return fresh.length > MOST_NEW || (fresh.length && cap !== word.cap) || fresh.length === places.length ? null : fresh;
}

/** The word as it stands now, from letters that are all there. `buildScale`: of a layer cut at the height `cap`. */
export function wordMoved(word: CutWord, places: readonly LetterPlace[], cap: number, buildScale: number): Pick<BuiltLayer, 'buildScale' | 'pieces'> {
  // (a word of another height is the same paper seen larger, until it is cut)
  const r = cap / word.cap, backs: BuiltPiece[] = [], letters: BuiltPiece[] = [];
  for (const p of places) {
    const had = word.letters.get(p.sign);
    if (!had) continue;
    const dx = p.at[0] / r - had.at[0], dy = p.at[1] / r - had.at[1];
    for (const q of had.pieces) {
      // (its texels are the same ones: it keeps its version, and is on the graphics card already)
      const piece = { ...q, key: q.key.replace(/\d+/, String(p.index)), x: q.x + dx, y: q.y + dy, rings: q.rings.map((ring) => ring.map(([x, y]): Vec2 => [x + dx, y + dy])) };
      (q.key[0] === 'b' ? backs : letters).push(piece);
    }
  }
  return { buildScale: buildScale / r, pieces: [...backs, ...letters] };
}
