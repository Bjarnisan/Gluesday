/** Which thin tips of a glued piece stand up in a photo (shape/life.ts): on some pieces, not on every point of them, by the hand that glued it. */
import { describe, expect, it } from 'vitest';
import type { BuiltPiece } from '../../build/types';
import { sdfFromCoverage } from '../../geometry/edt';
import type { Ring } from '../../geometry/polygon';
import { rasterizeCoverage } from '../../geometry/raster';
import { getPaperType } from '../../model/papers';
import { LIFE } from '../shape/life';

const MM = 0.4, R = 34, PAD = 5;
/** The outline of `n` points, `inner` mm deep, and the places 2 mm in from each point. */
const star = (n: number, inner: number, R1 = R): { ring: Ring; ends: [number, number][] } => {
  const at = (r: number, i: number): [number, number] => { const a = (i / (2 * n)) * 2 * Math.PI - Math.PI / 2; return [R + PAD + r * Math.cos(a), R + PAD + r * Math.sin(a)]; };
  return { ring: Array.from({ length: 2 * n }, (_, i) => at(i % 2 ? inner : R1, i)), ends: Array.from({ length: n }, (_, i) => at(R1 - 2, 2 * i)) };
};
function heights(shape: { ring: Ring; ends: [number, number][] }, skill: number, seed: number): number[] {
  const W = Math.round((2 * R + 2 * PAD) / MM), pad = PAD / MM, d = sdfFromCoverage(rasterizeCoverage([shape.ring.map(([x, y]) => [x / MM, y / MM])], W, W), W, W);
  const fields = new Float32Array(4 * W * W), glue = new Uint8ClampedArray(4 * W * W).fill(255);
  for (let k = 0; k < d.length; k++) fields[4 * k] = Math.min(pad, Math.max(-pad, d[k]));
  const p = { key: 'k', seed, width: W, height: W, pad, x: 0, y: 0, fields, glue, rings: [], paper: getPaperType('construction'), look: { cut: { tool: 'scissors', skill, seed: 7 }, paper: { type: 'construction' }, glue: { type: 'glue-stick', amount: 0.6, mess: 0, lift: 0.1 } } } as unknown as BuiltPiece;
  const z = LIFE.piece(p, { mm: MM, skill, grain: 0, spacing: 0.4 });
  return shape.ends.map(([x, y]) => z(x, -y, 0.6));
}
const SEEDS = Array.from({ length: 40 }, (_, i) => 11 + 31 * i), UP = 0.9;

describe('loose tips', () => {
  const thin = star(5, 14), up = (skill: number): number[] => SEEDS.map((s) => heights(thin, skill, s).filter((z) => z > UP).length);
  const share = (n: number[]): number => n.filter(Boolean).length / n.length;

  it('stand on about 6 of 10 large stars of a Weekend crafter, not on all their points, and the others lie flat', () => {
    const n = up(0.5);
    expect(share(n)).toBeGreaterThan(0.42);
    expect(share(n)).toBeLessThan(0.78);
    expect(n.filter((k) => k > 0 && k < 5).length).toBeGreaterThan(0.6 * n.filter(Boolean).length);
    const flat = SEEDS.filter((_, i) => !n[i]).flatMap((s) => heights(thin, 0.5, s));
    // (a tenth of a mm or three, as every glued edge; a loose tip stands 1 to 3 mm up)
    expect(flat.reduce((s, z) => s + z, 0) / flat.length).toBeLessThan(0.3);
    expect(flat.filter((z) => z < 0.6).length / flat.length).toBeGreaterThan(0.9);
  });

  it('go by the hand: more in Daycare, few from a Master, none at God-like', () => {
    const few = share(up(0.75));
    expect(share(up(0))).toBeGreaterThan(share(up(0.5)));
    expect(few).toBeLessThan(share(up(0.5)));
    expect(few).toBeGreaterThan(0);
    for (const s of SEEDS.slice(0, 10)) for (const z of heights(thin, 1, s)) expect(z).toBeLessThan(0.05);
  });

  it('are the longest one twice as often as another, and that one stands highest', () => {
    // (five points, the first of them a third longer)
    const odd = star(5, 12, 25), first: [number, number] = [R + PAD, PAD];
    odd.ring[0] = first;
    odd.ends[0] = [first[0], first[1] + 2];
    const all = SEEDS.map((s) => heights(odd, 0.5, s)), often = (i: number): number => all.filter((z) => z[i] > 0.6).length, others = [1, 2, 3, 4].map(often);
    expect(often(0)).toBeGreaterThan((1.4 * others.reduce((a, b) => a + b)) / 4);
    expect(often(0)).toBeLessThan(0.8 * SEEDS.length);
    const top = (i: number[]): number => Math.max(...all.flatMap((z) => i.map((k) => z[k])));
    expect(top([0])).toBeGreaterThan(top([1, 2, 3, 4]));
    expect(top([0])).toBeLessThan(3.8);
  });

  it('are thin or long: the corners of a small triangle stay down', () => {
    const wide = star(3, 7, 14);
    expect(SEEDS.flatMap((s) => heights(wide, 0.5, s)).filter((z) => z > UP).length).toBeLessThan(3);
  });
});
