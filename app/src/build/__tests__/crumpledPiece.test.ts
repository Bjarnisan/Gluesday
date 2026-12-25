/**
 * DOC-168: a piece fetched back since 25 Dec 2026 (fromDesk.folds 2, build/crumpledPiece.ts) has short ridges and uneven
 * faces, not lines ruled across it; one fetched back before keeps the drawing it had.
 */
import { describe, expect, it } from 'vitest';
import { crumpledSheet } from '../crumpledPiece';
import { keptPieces } from '../keptPiece';
import { normalizeFromDesk } from '../../model/fromDesk';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { getPaperType } from '../../model/papers';
import type { BuiltPiece } from '../types';

const K = 8, W = 62, H = 46;

function flattened(folds: 2 | undefined, seed = 77) {
  const w = W * K, h = H * K, pad = 4;
  const fields = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fields[4 * (y * w + x)] = Math.min(x, y, w - x, h - y) - pad;
  const p = createProject();
  const look = resolveLook(p, createShapeLayer(p, 'rect'));
  const piece = { key: 'main', x: 0, y: 0, width: w, height: h, pad, albedo: { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(180) }, fields, glue: null, rings: [[[pad, pad], [w - pad, pad], [w - pad, h - pad], [pad, h - pad]]], version: 'v', paper: getPaperType('printer'), look } as unknown as BuiltPiece;
  const [out] = keptPieces([piece], { map: { v: 1, creased: seed, ...(folds ? { folds } : {}) }, buildScale: 1, pxPerMm: K, tag: 't' });
  const tones: number[] = [];
  for (let y = 16; y < h - 16; y += 3) for (let x = 16; x < w - 16; x += 3) tones.push(out.albedo.data[4 * (y * w + x)]);
  return { out, tones };
}
const spread = (v: number[]) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / v.length) / m; };

describe('DOC-168: a flattened ball, drawn anew', () => {
  it('covers the box in small triangles; no ridge runs far across it', () => {
    const s = crumpledSheet(7, W, H, 6);
    let area = 0;
    for (const [a, b, c] of s.tris) {
      const [p, q, r] = [s.pts[a], s.pts[b], s.pts[c]];
      const cx = (p[0] + q[0] + r[0]) / 3, cy = (p[1] + q[1] + r[1]) / 3;
      if (cx >= 0 && cy >= 0 && cx <= W && cy <= H) area += Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2;
    }
    expect(area).toBeGreaterThan(0.85 * W * H);
    expect(area).toBeLessThan(1.15 * W * H);
    const inside = s.ridges.filter((r) => r.a[0] > 0 && r.a[1] > 0 && r.a[0] < W && r.a[1] < H);
    expect(inside.length).toBeGreaterThan(80);
    for (const r of inside) expect(Math.hypot(r.a[0] - r.b[0], r.a[1] - r.b[1])).toBeLessThan(20);
    expect(inside.filter((r) => r.up).length).toBeGreaterThan(0.2 * inside.length);
    expect(inside.filter((r) => !r.up).length).toBeGreaterThan(0.2 * inside.length);
  });

  it('its faces are seen: light and dark as of paper that was flattened again', () => {
    const t = flattened(2);
    expect(spread(t.tones)).toBeGreaterThan(0.025);
    expect(spread(t.tones)).toBeLessThan(0.09);
    expect(t.out.creases!.length).toBeGreaterThan(15);
  });

  it('one fetched back before is drawn as it was, and the mark is kept only with creases', () => {
    const old = flattened(undefined);
    expect(old.out.albedo.data).not.toEqual(flattened(2).out.albedo.data);
    expect(normalizeFromDesk({ v: 1, creased: 3 })).toEqual({ v: 1, creased: 3 });
    expect(normalizeFromDesk({ v: 1, creased: 3, folds: 2 })).toEqual({ v: 1, creased: 3, folds: 2 });
    expect(normalizeFromDesk({ v: 1, folds: 2 })).toBeUndefined();
  });
});
