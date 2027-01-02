/**
 * Writing in several colours, as it is filmed: one pen in the hand at a time. Everything of the first colour is written, then the pen is put away and
 * the next one fetched, as few times as there are colours. Only the film goes by this order: the strokes, and what lies on the card, are the same.
 * Pure.
 */
import type { TextLayer } from '../model/types';

/** What one pen writes: its colour, and its strokes by their place in the order they are laid out. */
export interface Turn { colour: string; strokes: number[] }

/** The pens in the order their colours first come, each with its strokes as they follow each other. */
export function turnsOf(strokes: readonly { color: string }[]): Turn[] {
  const by = new Map<string, Turn>();
  strokes.forEach(({ color }, i) => {
    const t = by.get(color);
    if (t) t.strokes.push(i);
    else by.set(color, { colour: color, strokes: [i] });
  });
  return [...by.values()];
}

/** Frames one change takes, and the most that all changes of one piece of writing may take together (a good second). */
export const CHANGE = 4, CHANGES_MOST = 14;
export const changeFrames = (changes: number): number => Math.min(CHANGES_MOST, CHANGE * Math.max(0, changes));
/** `frames` shared out over the changes as evenly as whole ones go: with very many pens some are changed between two frames. */
export const shareOut = (changes: number, frames: number): number[] => {
  const all = Math.min(frames, CHANGE * changes);
  return Array.from({ length: changes }, (_, i) => Math.round(((i + 1) * all) / changes) - Math.round((i * all) / changes));
};

/** How many pens this writing may take (the script counts with it before anything is laid out: never fewer than there will be). */
export function pensOf(l: Pick<TextLayer, 'text' | 'palette' | 'letterColors' | 'colorMode'>): number {
  // (a letter may be written as two: ß, …)
  const n = [...l.text.replace(/\s/g, '')].reduce((a, c) => a + Math.max([...c.toUpperCase()].length, c === '…' ? 3 : 1), 0), own = (l.letterColors ?? []).slice(0, n), palette = l.palette?.length ? l.palette : ['#222222'];
  const left = n - own.filter((c) => c !== null).length, rest = l.colorMode === 'single' ? palette.slice(0, 1) : palette;
  return Math.min(n, new Set([...own.filter((c) => c !== null), ...(left > 0 ? rest : [])]).size);
}

/** One frame of a change: whose pen is seen, and how far on its way out of the picture (0 at its work, 1 gone). */
export function changing(j: number, frames: number): { next: boolean; away: number } {
  if (frames < 2) return { next: true, away: 0.5 };
  const u = (j + 0.5) / frames;
  return u < 0.5 ? { next: false, away: 2 * u } : { next: true, away: 2 - 2 * u };
}

/** One picture of writing: so much of the line (the strokes one after the other) is there. Either the tip is on stroke `on`, or the pen for stroke `to` is being fetched. */
export type Picture = { left: number; on: number } | { left: number; to: number; j: number; of: number };
/**
 * The pictures of a piece of writing whose strokes are so long, and stand pen by pen (`inks`): `frames` in which it is written, and up to `change` more
 * in which the hand changes pens. What a pen wrote is whole before the next one is fetched.
 */
export function picturesOf(lengths: readonly number[], inks: readonly (string | undefined)[], frames: number, change = 0): Picture[] {
  const out: Picture[] = [], ends: number[] = [];
  lengths.forEach((l, i) => ends.push((ends[i - 1] ?? 0) + l));
  const starts = inks.flatMap((c, i) => (i && c !== inks[i - 1] ? [i] : [])), pauses = shareOut(starts.length, change), all = ends[ends.length - 1] ?? 0;
  let on = 0, changed = 0;
  for (let f = 1; f <= frames && lengths.length; f++) {
    const left = (all * f) / frames;
    while (on < lengths.length - 1 && left > ends[on] + 1e-9) on++;
    for (; changed < starts.length && starts[changed] <= on; changed++) {
      const to = starts[changed], of = pauses[changed];
      for (let j = 0; j < of; j++) out.push({ left: ends[to - 1], to, j, of });
    }
    out.push({ left, on });
  }
  return out;
}
