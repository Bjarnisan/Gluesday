/**
 * Words too long to cut out letter by letter: the first line or sentence is cut out, the rest is printed on a small
 * paper that is cut out and glued on (docs/MINIMAL_VERSION.md 6.4). Pure: decides the split, the lines and the size;
 * note.ts draws it. The note is set in a typewriter face, so every letter is equally wide and nothing has to be measured.
 */
import { hashSeed } from '../util/random';

/**
 * Cut-out letters lower than this (mm), or more lines than this, are more work than anyone would do. When there is a
 * first sentence to cut out the note comes a little sooner; without one, smaller letters are better than none.
 */
export const LEAST_CUT_MM = { withHead: 6.5, alone: 5 };
export const MOST_CUT_LINES = 4;
/** Width of a typewriter letter, and the step from line to line, in font sizes. */
export const LETTER_W = 0.6;
export const LINE_H = 1.28;
const HEAD_MOST = 40;
/** Font sizes tried, largest first (mm; 4.2 mm is 12 point). The last ones are for many short lines only. */
const SIZES = [5.4, 5, 4.6, 4.2, 3.9, 3.5, 3];

export interface Note {
  asset: string;
  lines: string[];
  /** Size of the paper, of the letters and of the free edge (mm). */
  w: number;
  h: number;
  size: number;
  pad: number;
}

/** What is cut out, and what is printed. No good first line = everything is printed; no word is added or lost. */
export function splitWords(text: string): { head: string; rest: string } {
  const t = text.trim();
  const at = t.indexOf('\n');
  if (at > 0 && at <= HEAD_MOST) return { head: t.slice(0, at).trim(), rest: t.slice(at + 1).trim() };
  const line = at > 0 ? t.slice(0, at) : t;
  // a full stop after a number is no end ("17. mai")
  const end = /^.{1,38}?(?:[!?…]+|[^\d\s.]\.+)(?=\s)/u.exec(line) ?? /^.{2,28}?,(?=\s)/u.exec(line);
  return end ? { head: end[0], rest: t.slice(end[0].length).trim() } : { head: '', rest: t };
}

/** Breaks between words; a word longer than a line is broken where the line ends. */
function wrap(text: string, most: number): string[] {
  const out: string[] = [];
  for (const par of text.split('\n')) {
    let line = '';
    for (const word of par.split(/\s+/).filter(Boolean)) {
      if (line && [...line].length + 1 + [...word].length <= most) {
        line += ` ${word}`;
        continue;
      }
      if (line) out.push(line);
      let left = [...word];
      while (left.length > most) {
        out.push(left.slice(0, most).join(''));
        left = left.slice(most);
      }
      line = left.join('');
    }
    if (line) out.push(line);
  }
  return out;
}

/** The note for `rest` on a card of w x h mm: the largest letters that fit in the place there is. */
export function layoutNote(rest: string, card: { w: number; h: number }, pad: number): Note {
  const wide = card.w > card.h;
  const mostW = Math.min(card.w - 22, wide ? 140 : 106), mostH = card.h * (wide ? 0.34 : 0.3);
  const make = (text: string, size: number): Note => {
    let most = Math.floor((mostW - 2 * pad) / (size * LETTER_W));
    const lines = wrap(text, most);
    // as narrow as it can be with as many lines: no single word left on the last one
    for (let even = wrap(text, --most); most > 8 && even.length === lines.length; even = wrap(text, --most)) lines.splice(0, lines.length, ...even);
    const w = Math.max(1, ...lines.map((l) => [...l].length)) * size * LETTER_W + 2 * pad;
    return { asset: `a_note_${hashSeed('note', lines.join('\n'), size, pad).toString(36)}`, lines, w, h: lines.length * size * LINE_H + 2 * pad, size, pad };
  };
  for (const size of SIZES) {
    const n = make(rest, size);
    if (n.h <= mostH) return n;
  }
  // very many short lines: they run on
  const flat = rest.replace(/\s*\n\s*/g, ' ');
  return SIZES.map((size) => make(flat, size)).find((n) => n.h <= mostH) ?? make(flat, SIZES[SIZES.length - 1]);
}
