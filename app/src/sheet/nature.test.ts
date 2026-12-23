import { describe, expect, it } from 'vitest';
import { getPaperType } from '../model/papers';
import { flocShare } from '../model/pulp';
import { paperPbr } from '../three/material/params';
import { flawless, sheetNature } from './nature';

const card = (id: string, skill = 0.5) => ({ id, styleId: 'classic', pieceDefaults: { skill } }) as never;
const BLUE = [0.03, 0.12, 0.35] as const, WHITE = [0.92, 0.9, 0.85] as const;
const lum = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe('how uneven a sheet of paper is', () => {
  it('is the same for all pieces of one sheet, and different on another card', () => {
    expect(sheetNature(card('a'), 'construction', BLUE)).toEqual(sheetNature(card('a'), 'construction', BLUE));
    expect(new Set(['a', 'b', 'c', 'd', 'e'].map((id) => sheetNature(card(id), 'construction', BLUE)!.floc)).size).toBe(5);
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
    expect(flocShare(sheetNature(card('a'), 'cardstock', WHITE)!, lum(WHITE))).toBeLessThan(0.006);
  });
});
