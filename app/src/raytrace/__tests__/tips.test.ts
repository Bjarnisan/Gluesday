/** Free tips (shape/tips.ts): which parts of a piece are one, and that each stands up by itself. */
import { describe, expect, it } from 'vitest';
import type { BuiltPiece } from '../../build/types';
import { sdfFromCoverage } from '../../geometry/edt';
import type { Ring } from '../../geometry/polygon';
import { rasterizeCoverage } from '../../geometry/raster';
import { tipsOf } from '../shape/tips';

const MM = 0.2;
/** A piece with these outlines (mm, y down), 5 mm of padding round it: only what tipsOf reads. */
function piece(rings: Ring[], w: number, h: number): BuiltPiece {
  const W = Math.round((w + 10) / MM), H = Math.round((h + 10) / MM), pad = 5 / MM;
  const d = sdfFromCoverage(rasterizeCoverage(rings.map((r) => r.map(([x, y]) => [(x + 5) / MM, (y + 5) / MM])), W, H), W, H);
  const fields = new Float32Array(4 * W * H);
  for (let k = 0; k < d.length; k++) fields[4 * k] = Math.min(pad, Math.max(-pad, d[k]));
  return { width: W, height: H, pad, fields } as unknown as BuiltPiece;
}
const all = (): number => 1;

describe('free tips', () => {
  it('are the teeth of a strip, not its body, and each has its own height', () => {
    const teeth: Ring = [[0, 60]];
    for (let i = 0; i < 5; i++) teeth.push([i * 30, 25], [i * 30 + 15, 0]);
    teeth.push([150, 25], [150, 60]);
    const p = piece([teeth], 150, 60), ups: number[] = [];
    const z = tipsOf(p, MM, (n) => (ups.push(n), 0.5 + 0.1 * n))!;
    // (the two halves of a tooth at the ends of the strip are points as well)
    expect(ups.length).toBeGreaterThanOrEqual(5);
    const tops = [0, 1, 2, 3, 4].map((i) => z(i * 30 + 20, 7));
    for (const t of tops) expect(t).toBeGreaterThan(0.4);
    expect(new Set(tops.map((t) => t.toFixed(3))).size).toBe(5);
    // down at the glued foot, and higher the nearer the point
    for (const x of [20, 80, 130]) expect(z(x, 55)).toBe(0);
    expect(z(50, 7)).toBeGreaterThan(z(50, 14));
    expect(z(50, 14)).toBeGreaterThan(z(50, 21));
    for (const t of tops) expect(t).toBeLessThan(3.1);
  });

  it('are not the corners of a card, anything round, or the strokes of a letter', () => {
    const ring: Ring = Array.from({ length: 80 }, (_, i) => [30 + 30 * Math.cos((i / 80) * 2 * Math.PI), 30 + 30 * Math.sin((i / 80) * 2 * Math.PI)]);
    expect(tipsOf(piece([[[0, 0], [60, 0], [60, 40], [0, 40]]], 60, 40), MM, all)).toBeNull();
    expect(tipsOf(piece([ring], 60, 60), MM, all)).toBeNull();
    expect(tipsOf(piece([[[0, 0], [6, 0], [6, 20], [18, 20], [18, 0], [24, 0], [24, 45], [18, 45], [18, 26], [6, 26], [6, 45], [0, 45]]], 24, 45), MM, all)).toBeNull();
  });

  it('are the five points of a star, and stay down when no tip is free', () => {
    const star: Ring = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 14 : 34, a = (i / 10) * 2 * Math.PI - Math.PI / 2; return [34 + r * Math.cos(a), 34 + r * Math.sin(a)]; });
    const p = piece([star], 68, 68);
    let n = 0;
    const z = tipsOf(p, MM, () => (n++, 1))!;
    expect(n).toBe(5);
    expect(z(34 + 5, 3 + 5)).toBeGreaterThan(0.6);
    expect(z(34 + 5, 34 + 5)).toBe(0);
    expect(tipsOf(p, MM, () => 0)).toBeNull();
  });
});
