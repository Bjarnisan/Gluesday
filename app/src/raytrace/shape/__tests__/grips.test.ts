/** What small hands leave in paper that they held and turned (raytrace/shape/grips.ts): kinks with flat paper between them, not one even wave. */
import { beforeAll, describe, expect, it } from 'vitest';
import { crispOf, gripsOf } from '../grips';
import { kinkHeight } from '../kinks';
import { LIFE } from '../life';
import { engine } from '../../../engine/Engine';
import { pointInRings, type Ring } from '../../../geometry/polygon';
import { createProject, createShapeLayer, NEW_PIECE_MARKS } from '../../../model/factory';
import type { Layer, Project, Vec2 } from '../../../model/types';
import { normalizeProject } from '../../../project/zip';
import { SceneBuilder, type Scene3D } from '../../../three/scene3d';

const strip = (w: number, h: number): Ring => [[0, 0], [w, 0], [w, -h], [0, -h]];
const star: Ring = Array.from({ length: 10 }, (_, i): Vec2 => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 10 : 22; return [22 + r * Math.cos(a), -22 + r * Math.sin(a)]; });
const PAPER = 0.22;
/** Of `n` pieces: all their kinks. */
const many = (rings: Ring[], skill: number, n = 60, thicknessMm = PAPER) => Array.from({ length: n }, (_, k) => gripsOf({ seed: 900 + 31 * k, rings, thicknessMm, skill }));
const count = (q: ReturnType<typeof many>): number => q.reduce((s, k) => s + k.length, 0) / q.length;

describe('the kinks of a piece', () => {
  it('fewer from a surer hand, none from a perfect one', () => {
    for (const rings of [[strip(60, 11)], [star]]) {
      const by = [0, 0.25, 0.5, 0.75, 1].map((s) => count(many(rings, s)));
      for (let i = 1; i < by.length; i++) expect(by[i]).toBeLessThan(by[i - 1]);
      expect(by[1]).toBeGreaterThan(1.3);
      expect(by[3]).toBeLessThan(0.3);
      expect(by[4]).toBe(0);
    }
    expect(crispOf(1)).toBe(0);
    expect(crispOf(0.25)).toBeGreaterThan(0.7);
  });

  it('a strip is folded from edge to edge, and is flat on both sides of the fold', () => {
    let folds = 0;
    for (const ks of many([strip(60, 11)], 0.25)) for (const k of ks) {
      const [a, b] = [k.at[0], k.at[k.at.length - 1]];
      // (right across: both ends lie beyond the edge)
      if (!k.even || k.rest || pointInRings(a[0], a[1], [strip(60, 11)]) || pointInRings(b[0], b[1], [strip(60, 11)])) continue;
      folds++;
      const z = kinkHeight([k]), m = k.at[k.at.length >> 1], dx = (b[0] - a[0]) / k.long, dy = (b[1] - a[1]) / k.long;
      const at = (d: number): number => z(m[0] - dy * d, m[1] + dx * d), slope = (d: number): number => (at(d + 0.1) - at(d - 0.1)) / 0.2;
      // (each face is even: as steep near the line as halfway down)
      for (const side of [1, -1]) { const run = side > 0 ? k.left : k.right; expect(Math.abs(slope(side * 0.35 * run) - slope(side * 0.6 * run))).toBeLessThan(0.1 * Math.abs(slope(side * 0.35 * run))); }
      // the two faces meet at 8 degrees or more: that is a line one sees
      expect((Math.atan(Math.abs(slope(0.3 * k.left))) + Math.atan(Math.abs(slope(-0.3 * k.right)))) * (180 / Math.PI)).toBeGreaterThan(8);
    }
    expect(folds).toBeGreaterThan(25);
  });

  it('most of the sheet stays flat between them, and nothing stands up like a tent', () => {
    for (const rings of [[strip(60, 11)], [star], [strip(50, 40)]]) for (const skill of [0, 0.25]) {
      let flat = 0, all = 0, most = 0;
      for (const ks of many(rings, skill, 20)) {
        const z = kinkHeight(ks);
        for (let u = 0.5; u < 60; u++) for (let v = -0.5; v > -44; v--) if (pointInRings(u, v, rings)) { const h = z(u, v); all++; if (h < 0.02) flat++; most = Math.max(most, h); expect(h).toBeGreaterThanOrEqual(0); }
      }
      expect(flat / all).toBeGreaterThan(0.4);
      expect(most).toBeLessThan(2.6);
      expect(most).toBeGreaterThan(0.3);
    }
  });

  it('a bent tip is the tip, not the rest of the piece', () => {
    let bent = 0;
    for (const ks of many([star], 0)) for (const k of ks) if (k.rest) {
      bent++;
      expect(kinkHeight([k])(22, -22)).toBe(0);
      const up = star.filter(([x, y], i) => i % 2 === 0 && kinkHeight([k])(x, y) > 0.1).length;
      expect(up).toBe(1);
    }
    expect(bent).toBeGreaterThan(15);
  });

  it('thick card gives way less; a crumb of paper has none; the same piece has the same ones', () => {
    const high = (mm: number): number => Math.max(...many([strip(60, 11)], 0, 30, mm).flat().map((k) => k.high));
    expect(high(0.6)).toBeLessThan(0.7 * high(PAPER));
    expect(count(many([strip(20, 5)], 0))).toBe(0);
    expect(many([star], 0.1, 5)).toEqual(many([star], 0.1, 5));
  });
});

describe('on a card', () => {
  const card = (handV: Layer['handV'], skill: number): Project => {
    const p = createProject({ dpi: 200, sizeMm: { w: 100, h: 60 } }), K = 200 / 25.4;
    p.id = 'gripped';
    p.layers = [0, 1, 2].map((i) => ({ ...createShapeLayer(p, 'rect', '#2f7d43'), id: `l${i}`, handV, seed: 50 + 17 * i, width: 80 * K, height: 12 * K, look: { cut: { tool: 'scissors', skill }, paper: { type: 'construction' } }, transform: { x: 50 * K, y: (12 + 18 * i) * K, rotation: 0, scale: 1, flipX: false } }) as Layer);
    return p;
  };
  const built = async (p: Project, photo: boolean): Promise<Scene3D> => {
    for (const l of p.layers) await engine.builder.ensure(p, l);
    return new SceneBuilder().build(engine.renderInput(p), photo ? { photo: LIFE } : {});
  };
  /** In how many places its strips bend by more than 6 degrees along their middle (the slope of 1.2 mm against that of the next). */
  const bends = (s: Scene3D): number => {
    const STEP = 1.2;
    let out = 0;
    [0, 1, 2].forEach((i) => {
      const sx = new Float64Array(70), sz = new Float64Array(70), n = new Float64Array(70), y = -(12 + 18 * i), at: [number, number][] = [];
      for (const q of s.sheets) if (q.kind === 'paper' && q.layerId === `l${i}`) for (let k = 0; k < q.mesh.position.length; k += 3) {
        const [x, v, z] = q.mesh.position.subarray(k, k + 3), b = Math.floor((x - 12) / STEP);
        // (faces up: the back of the sheet has no part in it)
        if (Math.abs(v - y) < 0.8 && q.mesh.normal[k + 2] > 0.5 && b >= 0 && b < 63) { sx[b] += x; sz[b] += z; n[b]++; }
      }
      n.forEach((c, b) => { if (c) at.push([sx[b] / c, sz[b] / c]); });
      const slope = at.slice(1).map(([x, z], k) => (z - at[k][1]) / (x - at[k][0]));
      for (let k = 1; k < slope.length; k++) if (Math.abs(slope[k] - slope[k - 1]) > 0.105) out++;
    });
    return out;
  };
  beforeAll(() => { (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame ??= () => 0; engine.builder.setWorkers(false); });

  it.each([false, true])('a child\'s strips are kinked in both views where they lay in a soft wave before (photo: %s)', async (photo) => {
    const was = bends(await built(card(3, 0.25), photo)), now = bends(await built(card(4, 0.25), photo));
    expect(now).toBeGreaterThan(1.5 * was + 2);
  }, 120000);

  it('from a perfect hand they are as they were, to the bit', async () => {
    const [was, now] = [await built(card(3, 1), false), await built(card(4, 1), false)];
    expect(now.sheets.map((s) => [...s.mesh.position])).toEqual(was.sheets.map((s) => [...s.mesh.position]));
  }, 120000);

  it('new pieces have the mark, and it is kept', () => {
    const p = createProject(), l = createShapeLayer(p, 'rect');
    expect([l.handV, NEW_PIECE_MARKS.handV]).toEqual([4, 4]);
    for (const handV of [3, 4] as const) expect(normalizeProject({ ...p, layers: [{ ...l, handV }] }).layers[0].handV).toBe(handV);
  });
});
