/** What small hands leave in paper that they held and turned (raytrace/shape/grips.ts): kinks with flat paper between them, not one even wave. */
import { beforeAll, describe, expect, it } from 'vitest';
import { crispOf, gripsOf } from '../grips';
import { kinkHeight, type Kink } from '../kinks';
import { hashSeed } from '../../../util/random';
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
      expect(by[1]).toBeGreaterThan(0.5);
      expect(by[3]).toBeLessThan(0.3);
      expect(by[4]).toBe(0);
    }
    expect(crispOf(1)).toBe(0);
    expect(crispOf(0.25)).toBeGreaterThan(0.7);
  });

  /** Of each line that eases, on a strip and a star: heights across it where it is strongest, a tenth of a mm apart; 0 is the line itself. */
  const across = (skill: number, n = 80): { k: Kink; at: (d: number) => number }[] => [[strip(60, 11)], [star]].flatMap((rings) => many(rings, skill, n).flat().filter((k) => k.eases !== undefined).map((k) => {
    const z = kinkHeight([k]), i = Math.min(k.at.length - 2, Math.max(1, Math.round(k.peak * (k.at.length - 1)))), [a, m, b] = [k.at[0], k.at[i], k.at[k.at.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { k, at: (d: number): number => z(m[0] - ((b[1] - a[1]) / l) * d, m[1] + ((b[0] - a[0]) / l) * d) };
  }));

  it('a line is ONE line: the sheet turns sharply there and nowhere else beside it, so its tone is a peak and never a box', () => {
    const all = across(0.25);
    expect(all.length).toBeGreaterThan(40);
    for (const { k, at } of all) {
      // (how much the slope changes within 1.2 mm)
      const turn = (d: number): number => Math.abs(at(d + 0.6) - 2 * at(d) + at(d - 0.6)) / 0.6, here = turn(0), far = Math.max(k.left, k.right) + 3;
      expect(here).toBeGreaterThan(0.06);
      for (let d = 1.5; d < far; d += 0.25) for (const side of [d, -d]) expect(turn(side), `${side.toFixed(2)} mm beside a line with reaches ${k.left.toFixed(1)} and ${k.right.toFixed(1)}`).toBeLessThan(0.3 * here);
    }
  });

  it('beside it the slope is steepest and eases back to flat within 4 to 15 mm, on one side sooner than on the other', () => {
    for (const { k, at } of across(0.25)) for (const side of [1, -1]) {
      const reach = side > 0 ? k.left : k.right, slope = (t: number): number => Math.abs(at(side * (t * reach + 0.15)) - at(side * (t * reach - 0.15))) / 0.3;
      expect(reach).toBeGreaterThan(2.4);
      expect(reach).toBeLessThan(15.1);
      expect(Math.max(k.left, k.right)).toBeGreaterThan(1.15 * Math.min(k.left, k.right));
      const [near, half, late] = [slope(0.15), slope(0.5), slope(0.85)];
      expect(half).toBeLessThan(0.8 * near);
      expect(late).toBeLessThan(0.45 * near);
      expect(slope(1.1)).toBeLessThan(0.02);
    }
  });

  it('by a few degrees: most 5 to 9, none more than 13', () => {
    const by = across(0.25).map(({ k }) => Math.atan(2 * k.high * (1 / k.left + 1 / k.right)) * (180 / Math.PI)).sort((a, b) => a - b);
    expect(by[Math.floor(0.1 * by.length)]).toBeGreaterThan(4.5);
    expect(by[Math.floor(0.8 * by.length)]).toBeLessThan(9);
    expect(by[by.length - 1]).toBeLessThan(13);
  });

  it('on a strip it begins at an edge, slants, wanders a little, and runs out before the other edge', () => {
    let long = 0, slant = 0;
    for (const k of many([strip(60, 11)], 0.25, 120).flat()) if (k.eases) {
      const [a, b] = [k.at[0], k.at[k.at.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      long++;
      expect(pointInRings(a[0], a[1], [strip(60, 11)])).toBe(false);
      expect(pointInRings(b[0], b[1], [strip(60, 11)])).toBe(true);
      expect(kinkHeight([k])(b[0], b[1])).toBeLessThan(0.005);
      if (Math.abs(Math.asin((a[0] - b[0]) / l)) > 0.15) slant++;
      const off = k.at.map(([x, y]) => Math.abs((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0])) / l);
      expect(Math.max(...off)).toBeGreaterThan(0.03);
      expect(Math.max(...off)).toBeLessThan(1.3);
    }
    expect(long).toBeGreaterThan(20);
    expect(slant / long).toBeGreaterThan(0.75);
  });

  it('of eight strips of a tree some three to five show one, the others are as they came', () => {
    const tree = [62, 54, 46, 38, 30, 22].map((w) => strip(w, 9)), some = tree.flatMap((r) => many([r], 0.25, 50)), with1 = some.filter((k) => k.length).length / some.length;
    expect(with1).toBeGreaterThan(3 / 8);
    expect(with1).toBeLessThan(5.2 / 8);
  });

  it('most of the sheet stays flat between them, and nothing stands up like a tent', () => {
    for (const rings of [[strip(60, 11)], [star], [strip(50, 40)]]) for (const skill of [0, 0.25]) {
      let flat = 0, all = 0, most = 0;
      for (const ks of many(rings, skill, 30)) {
        const z = kinkHeight(ks);
        for (let u = 0.5; u < 60; u++) for (let v = -0.5; v > -44; v--) if (pointInRings(u, v, rings)) { const h = z(u, v); all++; if (h < 0.02) flat++; most = Math.max(most, h); expect(h).toBeGreaterThanOrEqual(0); }
      }
      expect(flat / all).toBeGreaterThan(0.6);
      expect(most).toBeLessThan(2.2);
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
    const high = (mm: number): number => Math.max(...many([strip(60, 11)], 0, 60, mm).flat().map((k) => Math.max(k.high, 4 * k.rest)));
    expect(high(0.6)).toBeLessThan(0.7 * high(PAPER));
    expect(count(many([strip(20, 5)], 0))).toBe(0);
    expect(many([star], 0.1, 5)).toEqual(many([star], 0.1, 5));
  });
});

describe('on a card', () => {
  const STRIPS = Array.from({ length: 8 }, (_, i) => i);
  const card = (handV: Layer['handV'], skill: number): Project => {
    const p = createProject({ dpi: 200, sizeMm: { w: 100, h: 150 } }), K = 200 / 25.4;
    p.id = 'gripped';
    p.layers = [...STRIPS].map((i) => ({ ...createShapeLayer(p, 'rect', '#2f7d43'), id: `l${i}`, handV, seed: 50 + 17 * i, width: 80 * K, height: 12 * K, look: { cut: { tool: 'scissors', skill }, paper: { type: 'construction' } }, transform: { x: 50 * K, y: (12 + 18 * i) * K, rotation: 0, scale: 1, flipX: false } }) as Layer);
    return p;
  };
  const built = async (p: Project, photo: boolean): Promise<Scene3D> => {
    for (const l of p.layers) await engine.builder.ensure(p, l);
    return new SceneBuilder().build(engine.renderInput(p), photo ? { photo: LIFE } : {});
  };
  /** How high the face of a strip is at a place, mm of the card, by its triangles. */
  const height = (s: Scene3D, id: string) => {
    const q = s.sheets.find((m) => m.kind === 'paper' && m.layerId === id)!.mesh, { position: P, index: I, normal: N } = q;
    return (x: number, y: number): number => {
      for (let t = 0; t < I.length; t += 3) {
        const [a, b, c] = [3 * I[t], 3 * I[t + 1], 3 * I[t + 2]];
        if (N[a + 2] < 0.5 || N[b + 2] < 0.5 || N[c + 2] < 0.5) continue;
        const det = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1]), u = ((x - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (y - P[a + 1])) / det, v = ((P[b] - P[a]) * (y - P[a + 1]) - (x - P[a]) * (P[b + 1] - P[a + 1])) / det;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[c + 2] - P[a + 2]);
      }
      return NaN;
    };
  };
  /** Of every line of every strip: how much the sheet turns there within 3 mm, in the scene and as grips.ts has it. */
  const turns = async (p: Project, photo: boolean): Promise<{ seen: number; meant: number }[]> => {
    const scene = await built(p, photo), mm = 25.4 / p.canvas.dpi, out: { seen: number; meant: number }[] = [];
    for (const l of p.layers) {
      const b = engine.renderInput({ ...p, layers: [l] }).layers[0].built!.pieces[0], at = height(scene, l.id), x0 = l.transform.x * mm, y0 = -l.transform.y * mm;
      const kinks = gripsOf({ seed: hashSeed(b.seed, b.key), rings: b.rings.map((r) => r.map(([x, y]): Vec2 => [(x - b.x) * mm, -(y - b.y) * mm])), thicknessMm: PAPER, skill: 0.25 });
      for (const k of kinks) if (k.eases !== undefined) {
        const z = kinkHeight(kinks), i = Math.min(k.at.length - 2, Math.round(k.peak * (k.at.length - 1))), [m, e] = [k.at[i], k.at[k.at.length - 1]], d = Math.hypot(e[0] - k.at[0][0], e[1] - k.at[0][1]), nx = -(e[1] - k.at[0][1]) / d, ny = (e[0] - k.at[0][0]) / d;
        // (the sheet's own mm lie with the piece's picture: its corner is at b.x, b.y of the layer)
        const on = (q: number): number => at(x0 + b.x * mm + m[0] + nx * q, y0 - b.y * mm + m[1] + ny * q), as = (q: number): number => z(m[0] + nx * q, m[1] + ny * q), turn = (f: (q: number) => number): number => (2 * f(0) - f(1.5) - f(-1.5)) / 1.5;
        if (Number.isFinite(turn(on))) out.push({ seen: turn(on), meant: turn(as) });
      }
    }
    return out;
  };
  beforeAll(() => { (globalThis as unknown as { requestAnimationFrame: unknown }).requestAnimationFrame ??= () => 0; engine.builder.setWorkers(false); });

  it.each([false, true])('a child\'s strips have kinks in both views where they lay in a soft wave before (photo: %s)', async (photo) => {
    const now = await turns(card(4, 0.25), photo), was = await turns(card(3, 0.25), photo), mean = (q: { seen: number; meant: number }[]): number => q.reduce((a, t) => a + t.seen / t.meant, 0) / q.length;
    expect(now.length).toBeGreaterThan(2);
    // (the rest of how it lies, and the width of its triangles, take a little off or add a little)
    expect(mean(now)).toBeGreaterThan(0.7);
    expect(mean(now)).toBeLessThan(1.4);
    expect(Math.abs(mean(was))).toBeLessThan(0.3);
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
