/**
 * Long lettering breaks into more lines at spaces and keeps its letter size (owner decision, 22 Dec). Only lettering added
 * from now on carries `TextLayer.wrap`; the typed text is never changed, the breaks exist in the layout only.
 *
 * The width is kept in cap heights, so changing Letter height or dragging a handle never moves a break. Pure.
 */
import type { Project, TextLayer } from './types';

/** The share of the card's width a line may take. */
export const WRAP_CARD_FRACTION = 0.92;

export const cardWidthMm = (p: Pick<Project, 'canvas'>): number => (p.canvas.widthPx / p.canvas.dpi) * 25.4;

/** The wrap of lettering just added at its default size and place. */
export function newWrap(p: Pick<Project, 'canvas'>, layer: Pick<TextLayer, 'sizeMm' | 'transform'>): NonNullable<TextLayer['wrap']> {
  return { caps: (cardWidthMm(p) * WRAP_CARD_FRACTION) / Math.max(1, layer.sizeMm), x: layer.transform.x, y: layer.transform.y, sizeMm: layer.sizeMm };
}

/** The letter height the person chose: another one than it has while its font made it smaller (TextLayer.fontFit, never trusted). */
export function chosenSizeMm(layer: Pick<TextLayer, 'sizeMm' | 'fontFit'>): number {
  const f = layer.fontFit, mm = f?.mm === layer.sizeMm ? f.chosenMm : 0;
  return Number.isFinite(mm) && mm > layer.sizeMm && mm <= 200 ? mm : layer.sizeMm;
}

/** Whether the owner has moved or resized the lettering since it was added. */
export function wasArranged(layer: Pick<TextLayer, 'sizeMm' | 'transform' | 'wrap' | 'fontFit'>): boolean {
  const w = layer.wrap;
  if (!w) return false;
  const t = layer.transform;
  return Math.abs(t.x - w.x) > 0.5 || Math.abs(t.y - w.y) > 0.5 || t.scale !== 1 || (t.aspect ?? 1) !== 1 || chosenSizeMm(layer) !== w.sizeMm;
}

/**
 * Splits one typed line into lines that fit, breaking at spaces only (a single word that is too long stays whole).
 * `width` gives the width of a run of items as it would be set.
 */
export function breakAtSpaces<T>(items: T[], isSpace: (it: T) => boolean, width: (run: T[]) => number, max: number): T[][] {
  const out: T[][] = [];
  let start = 0;
  let lastBreak = -1; // index of the first item of the latest word that has a word before it on this line
  let seenWord = false;
  for (let i = 0; i < items.length; i++) {
    if (isSpace(items[i])) continue;
    if (i > start && isSpace(items[i - 1]) && seenWord) lastBreak = i;
    seenWord = true;
    if (lastBreak > start && width(items.slice(start, i + 1)) > max) {
      let end = lastBreak;
      while (end > start && isSpace(items[end - 1])) end--;
      out.push(items.slice(start, end));
      start = lastBreak;
      i = start - 1; // set the carried word again from its start
      lastBreak = -1;
      seenWord = false;
    }
  }
  out.push(items.slice(start));
  return out;
}

/** How many characters the longest line has and how many lines there are, roughly (about one cap height per letter). */
export function estimateLines(layer: Pick<TextLayer, 'text' | 'wrap'>): { longest: number; lines: number } {
  let lines = layer.text.split('\n').map((l) => [...l]);
  if (layer.wrap) {
    const max = layer.wrap.caps;
    lines = lines.flatMap((l) => breakAtSpaces(l, (c) => /\s/.test(c), (run) => run.length, max));
  }
  return { longest: Math.max(1, ...lines.map((l) => l.length)), lines: lines.length };
}
