import { describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../factory';
import { breakAtSpaces, cardWidthMm, estimateLines, newWrap, wasArranged, WRAP_CARD_FRACTION } from '../textWrap';
import { layoutText, type LayoutFont } from '../../fonts/layout';
import type { LetterEnv } from '../../fonts/common';
import type { TextLayer } from '../types';

const split = (s: string, max: number) => breakAtSpaces([...s], (c) => c === ' ', (run) => run.length, max).map((l) => l.join(''));

/** Every letter one cap high wide. */
const font: LayoutFont = { spaceWidth: 0.5, opticalGap: 0, glyph: () => ({ advance: 1, ink: {} as never, data: null }), kern: (p) => p.advance };
const env = { ctx: { look: { cut: { seed: 1 } } }, capPx: 1 } as unknown as LetterEnv;
const lineOf = (layer: TextLayer) => {
  const r = layoutText(layer, font, env);
  const out: string[] = [];
  for (const g of r.glyphs) out[g.line] = (out[g.line] ?? '') + g.ch;
  return out;
};

describe('long lettering breaks into lines', () => {
  it('breaks at spaces only; a word that is too long stays whole', () => {
    expect(split('Merry Christmas Mum', 10)).toEqual(['Merry', 'Christmas', 'Mum']);
    expect(split('to you and me', 9)).toEqual(['to you', 'and me']);
    expect(split('Supercalifragilistic', 5)).toEqual(['Supercalifragilistic']);
    expect(split('a Supercalifragilistic b', 5)).toEqual(['a', 'Supercalifragilistic', 'b']);
    expect(split('  Mum', 2)).toEqual(['  Mum']);
    expect(split('', 2)).toEqual(['']);
  });

  it('only lettering with a wrap is broken, and its text and letter indices stay as typed', () => {
    const p = createProject();
    const old: TextLayer = { ...createTextLayer(p, 'Merry Christmas Mum'), jitter: 0 };
    expect(old.wrap).toBeUndefined();
    expect(lineOf(old)).toEqual(['MerryChristmasMum']);
    const l: TextLayer = { ...old, wrap: { caps: 10, x: 0, y: 0, sizeMm: old.sizeMm } };
    expect(lineOf(l)).toEqual(['Merry', 'Christmas', 'Mum']);
    expect(layoutText(l, font, env).glyphs.map((g) => l.text[g.index]).join('')).toBe('MerryChristmasMum');
    expect(estimateLines(l)).toEqual({ longest: 9, lines: 3 });
    // the width is in cap heights: a bigger letter does not move a break
    expect(lineOf({ ...l, sizeMm: l.sizeMm * 2 })).toEqual(lineOf(l));
  });

  it('the wrap of new lettering fits the card at its letter size, and remembers where it was put', () => {
    const p = createProject();
    const l = createTextLayer(p, 'Hello');
    const wrap = newWrap(p, l);
    expect(wrap.caps * l.sizeMm).toBeCloseTo(cardWidthMm(p) * WRAP_CARD_FRACTION);
    expect(wasArranged({ ...l, wrap })).toBe(false);
    expect(wasArranged({ ...l, wrap, sizeMm: l.sizeMm + 1 })).toBe(true);
    expect(wasArranged({ ...l, wrap, transform: { ...l.transform, x: l.transform.x + 50 } })).toBe(true);
    expect(wasArranged({ ...l, wrap, transform: { ...l.transform, scale: 1.4 } })).toBe(true);
    expect(wasArranged(l)).toBe(false);
  });
});
