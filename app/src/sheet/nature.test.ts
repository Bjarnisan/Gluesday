import { describe, expect, it } from 'vitest';
import { getPaperType } from '../model/papers';
import { flocShare, natureOf } from '../model/pulp';
import { paperPbr } from '../three/material/params';
import { cardColour, dyeSplit, flawless, sheetColour, sheetNature } from './nature';

const card = (id: string, skill = 0.5) => ({ id, styleId: 'classic', pieceDefaults: { skill } }) as never;
const BLUE = [0.03, 0.12, 0.35] as const, WHITE = [0.92, 0.9, 0.85] as const;
const lum = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe('how uneven a sheet of paper is', () => {
  it('is the same for all pieces of one sheet, and different on another card', () => {
    expect(sheetNature(card('a'), 'construction', BLUE)).toEqual(sheetNature(card('a'), 'construction', BLUE));
    expect(new Set(['a', 'b', 'c', 'd', 'e'].map((id) => sheetNature(card(id), 'construction', BLUE)!.share)).size).toBe(5);
  });

  it('is as strong as in the photo, which asks the same rule with the same words', () => {
    const n = natureOf('a', 'construction', BLUE)!, s = sheetNature(card('a'), 'construction', BLUE)!;
    expect(s.share).toBeCloseTo(flocShare(n, lum(BLUE)), 10);
    expect(s.mm).toBe(n.flocMm);
    expect(s.grain).toBe(n.grain);
  });

  it('asks for a sheet by its own colour: unprinted by what it is, printed by its paper, not by the ink', () => {
    const own = [0.1, 0.2, 0.3] as const, stock = getPaperType('cardstock'), dyed = getPaperType('construction');
    expect(sheetColour(stock, 'none', own, '#ff0000')).toBe(own);
    expect(sheetColour(stock, 'inkjet', null, '#ff0000')).toEqual(cardColour(stock.coreColor));
    expect(sheetColour(dyed, 'inkjet', null, '#ff0000')).toEqual([1, 0, 0]);
    expect(sheetColour(stock, 'silhouette', null, '#ff0000')).toEqual([1, 0, 0]);
  });

  it('the best hands use calm paper, and coated paper has no flocs', () => {
    expect(flawless(card('a', 1))).toBe(true);
    expect(sheetNature(card('a', 1), 'construction', BLUE)).toBeUndefined();
    for (const id of ['glossy-photo', 'foil', 'magazine']) expect(sheetNature(card('a'), id, BLUE), id).toBeUndefined();
  });

  it('coloured construction paper is clearly cloudier than before in 3D, white card hardly', () => {
    const cv = (id: string, c: readonly [number, number, number], on: boolean): number =>
      paperPbr(getPaperType(id as never), 'front', { print: 'none', pale: 0.5 * (lum(c) + Math.min(...c)), lum: lum(c), nature: on ? sheetNature(card('a'), id, c) : undefined }).mottleCv;
    expect(cv('construction', BLUE, true)).toBeGreaterThan(3 * cv('construction', BLUE, false));
    expect(cv('cardstock', WHITE, true)).toBeLessThan(0.012);
    expect(sheetNature(card('a'), 'cardstock', WHITE)!.share).toBeLessThan(0.006);
  });
});

describe('uneven dye', () => {
  it('is as strong in lightness as asked, and leaves the light a sheet throws back', () => {
    const R = (c: readonly number[], d: number): number[] => c.map((v) => { const ks = (((1 - v) ** 2) / (2 * v)) * Math.exp(d); return 1 / (1 + ks + Math.sqrt(ks * ks + 2 * ks)); });
    for (const c of [[0.03, 0.16, 0.43], [0.58, 0.014, 0.023], [0.013, 0.2, 0.05], [0.27, 0.59, 0.79]] as [number, number, number][]) {
      const s = 0.03, k = dyeSplit(c), to = R(c, k.dye * s).map((v) => v * (1 - k.plain * s));
      expect(1 - lum(to) / lum(c)).toBeCloseTo(s, 2);
      const top = c.indexOf(Math.max(...c)), low = c.indexOf(Math.min(...c));
      expect(1 - to[top] / c[top]).toBeLessThan(0.8 * (1 - to[low] / c[low]));
    }
  });
});
