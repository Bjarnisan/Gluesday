import { describe, expect, it } from 'vitest';
import { addLattice, emptyDeposit } from '../deposit/format';
import { BESIDE_SLOTS, flakePlaces, glintsUnsure, MOST_PLACES } from '../deposit/places';
import { mulberry32 } from '../../util/random';

const held = (b: readonly number[], x: number, y: number, p: number): boolean => b[0] <= (x - BESIDE_SLOTS) * p + 1e-9 && b[1] <= (y - BESIDE_SLOTS) * p + 1e-9 && b[2] >= (x + 1 + BESIDE_SLOTS) * p - 1e-9 && b[3] >= (y + 1 + BESIDE_SLOTS) * p - 1e-9;

describe('where the flakes of a deposit lie', () => {
  it('one patch is one box round it, and an empty deposit has none', () => {
    expect(flakePlaces(emptyDeposit(100, 100))).toEqual([]);
    const d = emptyDeposit(100, 100), l = addLattice(d, 'gold', 'gold', 0.2);
    for (let y = 100; y < 150; y++) for (let x = 200; x < 300; x++) l.data[y * l.w + x] = 1;
    const [b, ...more] = flakePlaces(d);
    expect(more).toEqual([]);
    expect(b.map((v) => +v.toFixed(3))).toEqual([39.7, 19.7, 60.3, 30.3]);
  });
  it('patches far apart keep a box each; many strays end in a few boxes; every flake of every lattice is in one of them', () => {
    const d = emptyDeposit(177, 127), a = addLattice(d, 'gold', 'gold', 0.2), b = addLattice(d, 'red:chunky', 'red', 1);
    const put = (l: typeof a, x0: number, y0: number, n: number) => { for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) l.data[y * l.w + x] = 1; };
    put(a, 20, 20, 40);
    put(b, 150, 100, 12);
    expect(flakePlaces(d)).toHaveLength(2);
    const e = emptyDeposit(177, 127), c = addLattice(e, 'gold', 'gold', 0.2), r = mulberry32(5);
    for (let i = 0; i < 400; i++) c.data[Math.floor(r() * c.w * c.h)] = 1;
    const list = flakePlaces(e);
    expect(list.length).toBeLessThanOrEqual(MOST_PLACES);
    for (let i = 0; i < c.data.length; i++) if (c.data[i]) expect(list.some((q) => held(q, i % c.w, Math.floor(i / c.w), 0.2))).toBe(true);
  });
});

describe('glints that hang on the last bit of a place', () => {
  const fine = { lattices: [{ pitchMm: 0.2 }] } as unknown as Parameters<typeof glintsUnsure>[0], K = 300 / 25.4, pic = { k: 0.5, x: 0, y: 0 };
  const moved = (x: number, y: number, turn = 0) => [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), x, y];
  it('only where flakes are smaller than a pixel and the pixels lie on the lines, or the pour is turned', () => {
    expect(glintsUnsure(fine, undefined, K, pic)).toBe(false);
    expect(glintsUnsure(fine, moved(15.366, 12.6), K, pic)).toBe(false);
    // (31.5 px down: every pixel's middle is on a line)
    expect(glintsUnsure(fine, moved(76.83, 63), K, pic)).toBe(true);
    expect(glintsUnsure(fine, moved(76.83, 63), K, { ...pic, k: 0.52 })).toBe(false);
    expect(glintsUnsure(fine, moved(15.366, 12.6, 0.3), K, pic)).toBe(true);
    // (close up each flake is drawn: no rounding)
    expect(glintsUnsure(fine, moved(76.5, 63.5, 0.3), K, { ...pic, k: 1 })).toBe(false);
  });
});
