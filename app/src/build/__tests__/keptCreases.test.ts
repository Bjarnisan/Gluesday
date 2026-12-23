/**
 * DOC-168: a piece fetched back from the desk after it was crumpled keeps the creases of its ball: the crumple's own crease
 * network (fx/crumple.ts), not a stand-in, drawn as flat facets with sharp creases of different strength between them.
 */
import { describe, expect, it } from 'vitest';
import { keptPieces, flattenedCreases } from '../keptPiece';
import type { BuiltPiece } from '../types';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { getPaperType } from '../../model/papers';
import { facetStats } from '../../fx/crumple';

const K = 8; // px per mm
const W = 90, H = 70; // mm

/** A plain 90 x 70 mm piece of `paper`, all of it inside its outline, crumpled with `seed` and flattened out. */
function flattened(paper: string, seed = 77, base = 200) {
  const w = W * K, h = H * K, pad = 4;
  const fields = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fields[4 * (y * w + x)] = Math.min(x, y, w - x, h - y) - pad;
  const p = createProject();
  const look = resolveLook(p, createShapeLayer(p, 'rect'));
  const piece = { key: 'main', x: 0, y: 0, width: w, height: h, pad, albedo: { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(base) }, fields, glue: null, rings: [[[pad, pad], [w - pad, pad], [w - pad, h - pad], [pad, h - pad]]], version: 'v', paper: getPaperType(paper as 'printer'), look } as unknown as BuiltPiece;
  const [out] = keptPieces([piece], { map: { v: 1, creased: seed }, buildScale: 1, pxPerMm: K, tag: 't' });
  const B = (x: number, y: number) => out.fields[4 * (Math.floor(y) * w + Math.floor(x)) + 2];
  const rgb = (x: number, y: number) => out.albedo.data[4 * (Math.floor(y) * w + Math.floor(x))];
  // the network as the piece lays it out: centred on the piece, in px
  const net = flattenedCreases(seed, paper, W, H);
  const at = (q: readonly number[]): [number, number] => [(q[0] + W / 2) * K, (q[1] + H / 2) * K];
  return { out, w, h, B, rgb, net, at };
}

/** Distance from (x, y) to the side a-b. */
function toSide(x: number, y: number, a: readonly number[], b: readonly number[]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
}

const inside = (x: number, y: number, w: number, h: number) => x > 12 && y > 12 && x < w - 12 && y < h - 12;

describe('DOC-168: a crumpled piece put back keeps its creases', () => {
  it('the creases of the network are grooves, and a facet between them is flat', () => {
    const t = flattened('printer');
    expect(facetStats(t.net).triangles).toBeGreaterThan(0.2);
    // along each crease, most of the way: a groove (B); some creases fade out near one end, so not at every point
    let on = 0, n = 0;
    for (const c of t.net.creases) {
      const a = t.at(c.a), b = t.at(c.b);
      for (const u of [0.2, 0.35, 0.5]) {
        const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u;
        if (!inside(x, y, t.w, t.h)) continue;
        n++;
        if (t.B(x, y) > 0.2) on++;
      }
    }
    expect(n).toBeGreaterThan(50);
    expect(on / n).toBeGreaterThan(0.7);
    // in a facet, away from its creases: no groove, and one colour (flat, not shaded across)
    let flat = 0, facets = 0, open = 0;
    for (const f of t.net.facets) {
      const ring = f.ring.map((i) => t.at(t.net.points[i]));
      const cx = ring.reduce((s, q) => s + q[0], 0) / ring.length, cy = ring.reduce((s, q) => s + q[1], 0) / ring.length;
      // (half the way to its nearest side: well clear of the creases around it)
      const r = Math.min(...ring.map((q, i) => toSide(cx, cy, q, ring[(i + 1) % ring.length]))) / 2;
      if (r < 1.5 * K || !inside(cx, cy, t.w, t.h)) continue;
      facets++;
      const v = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dy]) => t.rgb(cx + dx, cy + dy));
      if (Math.max(...v) - Math.min(...v) <= 1) flat++;
      if ([[0, 0], [r, 0], [0, r]].every(([dx, dy]) => t.B(cx + dx, cy + dy) < 0.02)) open++;
    }
    expect(facets).toBeGreaterThan(5);
    expect(flat / facets, 'flat').toBeGreaterThan(0.85);
    expect(open / facets, 'open').toBeGreaterThan(0.85);
  });

  it('the facets lean each their own way, and the creases are not all the same strength', () => {
    const t = flattened('printer');
    const tones = new Set<number>();
    const strengths: number[] = [];
    for (const f of t.net.facets) {
      const ring = f.ring.map((i) => t.at(t.net.points[i]));
      const cx = ring.reduce((s, q) => s + q[0], 0) / ring.length, cy = ring.reduce((s, q) => s + q[1], 0) / ring.length;
      if (inside(cx, cy, t.w, t.h)) tones.add(t.rgb(cx, cy));
    }
    for (const c of t.net.creases) {
      const a = t.at(c.a), b = t.at(c.b);
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
      if (inside(x, y, t.w, t.h) && t.B(x, y) > 0.05) strengths.push(t.B(x, y));
    }
    expect(tones.size).toBeGreaterThan(8);
    expect(Math.max(...strengths) / Math.min(...strengths)).toBeGreaterThan(2);
  });

  it('tissue has many fine creases, card few: and only card shows its core in pale broken lines', () => {
    // (the mean groove at the middle of each crease: card's are strong, tissue's mostly faint)
    const depth = (t: ReturnType<typeof flattened>) => {
      const v = t.net.creases.map((c) => {
        const a = t.at(c.a), b = t.at(c.b);
        return t.B((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      });
      return v.reduce((s, x) => s + x, 0) / v.length;
    };
    const tissue = flattened('tissue', 77, 120);
    const card = flattened('cardstock', 77, 120);
    expect(tissue.net.creases.length).toBeGreaterThan(2 * card.net.creases.length);
    expect(depth(card)).toBeGreaterThan(1.2 * depth(tissue));
    const pale = (t: ReturnType<typeof flattened>) => {
      let n = 0;
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (t.rgb(x, y) > 160) n++;
      return n;
    };
    expect(pale(card)).toBeGreaterThan(100);
    expect(pale(tissue)).toBe(0);
  });

  it('the same seed gives the same piece, another seed other creases', () => {
    const a = flattened('printer', 5), b = flattened('printer', 5), c = flattened('printer', 6);
    expect(a.out.fields).toEqual(b.out.fields);
    expect(a.out.albedo.data).toEqual(b.out.albedo.data);
    expect(c.out.fields).not.toEqual(a.out.fields);
  });
  it('the Ray traced paper gets the same creases: inside the piece, each along its groove, fewer on card than on tissue', () => {
    const t = flattened('printer');
    const folds = t.out.creases ?? [];
    expect(folds.length).toBeGreaterThan(10);
    for (const f of folds) {
      for (const q of [f.a, f.b]) {
        expect(q[0]).toBeGreaterThanOrEqual(-1e-6);
        expect(q[1]).toBeGreaterThanOrEqual(-1e-6);
        expect(q[0]).toBeLessThanOrEqual(t.w + 1e-6);
        expect(q[1]).toBeLessThanOrEqual(t.h + 1e-6);
      }
      const mx = (f.a[0] + f.b[0]) / 2, my = (f.a[1] + f.b[1]) / 2;
      if (inside(mx, my, t.w, t.h)) expect(t.B(mx, my)).toBeGreaterThan(0.05);
    }
    expect((flattened('cardstock').out.creases ?? []).length).toBeLessThan((flattened('tissue').out.creases ?? []).length);
  });
});
