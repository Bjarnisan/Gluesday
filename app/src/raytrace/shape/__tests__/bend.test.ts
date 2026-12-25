import { describe, expect, it } from 'vitest';
import { bendOf, givesWay, type Bend, type Bent } from '../bend';

/** A piece W x H mm, glued well all over but for its right end. */
const piece = (seed: number, o: Partial<Bent> = {}): Bent => {
  const W = o.W ?? 34, H = o.H ?? 28;
  return { seed, W, H, thicknessMm: 0.2, much: 1, grain: 0, deep: Math.min(W, H) / 2, on: () => 1, bond: (u) => (u > 0.7 * W ? 0.1 : 0.8), ...o };
};
const many = (n: number, o: Partial<Bent> = {}): (Bend | null)[] => Array.from({ length: n }, (_, i) => bendOf(piece(1000 + 7 * i, o)));
/** Heights on a lattice of `step` mm. */
function heights(b: Bend, W: number, H: number, step = 1): { z: number[][]; low: number; high: number } {
  const z: number[][] = [];
  let low = 1e9, high = -1e9;
  for (let v = 0; v >= -H; v -= step) z.push(Array.from({ length: Math.floor(W / step) + 1 }, (_, i) => { const q = b.z(i * step, v); low = Math.min(low, q); high = Math.max(high, q); return q; }));
  return { z, low, high };
}

describe('the bend of its own that a glued piece has', () => {
  it('goes by the hand and the paper: some pieces lie flat, thick card and good hands leave more of them so, a perfect hand all', () => {
    const share = (o: Partial<Bent>): number => many(200, o).filter(Boolean).length / 200, high = (o: Partial<Bent>): number => many(200, o).reduce((s, b) => s + (b?.high ?? 0), 0) / 200;
    expect(share({})).toBeGreaterThan(0.45);
    expect(share({})).toBeLessThan(0.8);
    expect(share({ much: 0 })).toBe(0);
    expect(share({ much: 0.3 })).toBeLessThan(share({ much: 1.35 }));
    expect(high({ much: 0.3 })).toBeLessThan(0.5 * high({}));
    expect(high({ thicknessMm: 0.35 })).toBeLessThan(0.7 * high({}));
    expect(givesWay(0.1)).toBeGreaterThan(givesWay(0.3));
  });

  it('is the same for the same piece and another for each', () => {
    const a = bendOf(piece(3))!, b = bendOf(piece(3))!, all = many(40).filter((x): x is Bend => !!x).map((x) => heights(x, 34, 28, 4).z.flat().map((q) => q.toFixed(3)).join());
    expect(b?.high).toBe(a?.high);
    expect(new Set(all).size).toBe(all.length);
  });

  it('touches what it lies on, and nowhere stands higher than paper that was glued', () => {
    for (const [W, H] of [[34, 28], [60, 14], [230, 305]] as const) for (const b of many(30, { W, H, much: 1.8 })) {
      if (!b) continue;
      const { low, high } = heights(b, W, H, W > 100 ? 3 : 1);
      expect(low).toBeLessThan(0.03);
      expect(low).toBeGreaterThanOrEqual(0);
      expect(high).toBeLessThan(3);
    }
  });

  it('is flat faces that meet in a fold: most of the bending is on a small part of the piece', () => {
    // (a round hill or a wave bends about as much everywhere: there the tenth that bends most has about a quarter of it)
    let sum = 0, n = 0;
    for (const b of many(60, { W: 60, H: 50, much: 1.3 })) {
      if (!b) continue;
      const { z } = heights(b, 60, 50), bends: number[] = [];
      for (let j = 1; j + 1 < z.length; j++) for (let i = 1; i + 1 < z[0].length; i++) bends.push(Math.abs(z[j][i - 1] + z[j][i + 1] + z[j - 1][i] + z[j + 1][i] - 4 * z[j][i]));
      bends.sort((p, q) => q - p);
      const all = bends.reduce((p, q) => p + q, 0);
      if (all < 1e-6) continue;
      sum += bends.slice(0, Math.round(0.2 * bends.length)).reduce((p, q) => p + q, 0) / all; n++;
    }
    expect(n).toBeGreaterThan(20);
    expect(sum / n).toBeGreaterThan(0.6);
  });

  it('folded once like a roof: two flat faces and one sharp line, from any hand', () => {
    let n = 0, sharp = 0, high = 0;
    for (const b of many(40, { W: 40, H: 36, much: 0, roof: true })) {
      expect(b).not.toBeNull();
      const { z, low } = heights(b!, 40, 36), bends: number[] = [];
      expect(low).toBeGreaterThanOrEqual(0);
      for (let j = 1; j + 1 < z.length; j++) for (let i = 1; i + 1 < z[0].length; i++) bends.push(Math.abs(z[j][i - 1] + z[j][i + 1] + z[j - 1][i] + z[j + 1][i] - 4 * z[j][i]));
      bends.sort((p, q) => q - p);
      const all = bends.reduce((p, q) => p + q, 0);
      sharp += bends.slice(0, Math.round(0.1 * bends.length)).reduce((p, q) => p + q, 0) / all; high += b!.high; n++;
    }
    expect(high / n).toBeGreaterThan(1.3);
    expect(high / n).toBeLessThan(3.6);
    // (the line: a tenth of the piece has most of the bending)
    expect(sharp / n).toBeGreaterThan(0.6);
    // (the control: without it, a hand that bends nothing leaves the piece flat)
    expect(many(40, { W: 40, H: 36, much: 0 }).filter(Boolean).length).toBe(0);
    // and a narrow strip is never folded so
    expect(many(40, { W: 40, H: 10, much: 0, roof: true }).filter(Boolean).length).toBe(0);
  });

  it('stands where the glue holds it least', () => {
    let loose = 0, held = 0;
    for (const b of many(120)) if (b) for (let v = -1; v > -28; v -= 2) for (let u = 1; u < 34; u += 2) if (u > 24) loose += b.z(u, v) / 10; else held += b.z(u, v) / 24;
    expect(loose).toBeGreaterThan(1.3 * held);
  });
});
