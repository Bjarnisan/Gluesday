/** An unpractised hand goes round a curve in a few soft sweeps with tighter turns between (cut/roundByHand.ts, CUT-246): no more polygons for circles, and nothing else changes. */
import { beforeAll, describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { turnedByHand } from '../roundByHand';
import { hasSelfIntersections, resample, signedArea, type Ring } from '../../geometry/polygon';
import { shapeSources } from '../../build/shapes';
import { createProject, createShapeLayer, NEW_PIECE_MARKS } from '../../model/factory';
import { getStyle } from '../../model/styles';
import { resolveLook } from '../../model/look';
import type { ShapeLayer, Vec2 } from '../../model/types';
import type { CutResult } from '../../build/types';
import { normalizeProject } from '../../project/zip';
import { circleRing, MM, source, starRing } from './fixtures';
import { measureRound, REAL, type Measured } from './roundMeasure';

const p = createProject(), SEEDS = Array.from({ length: 12 }, (_, k) => 100 + 37 * k), DEG = 180 / Math.PI;
function cut(outline: Ring[], skill: number, drawV: ShapeLayer['drawV'], seed: number): CutResult {
  const l: ShapeLayer = { ...createShapeLayer(p, 'circle', '#d83a3a'), drawV, seed, look: { cut: { tool: 'scissors', skill, seed }, paper: { type: 'construction' } } };
  return cutPiece(source({ width: 0, height: 0, data: new Uint8Array(0) }, resolveLook(p, l), { seed, outline }), MM);
}
const round = (mm: number): Ring => circleRing(0, 0, (mm / 2) * MM);
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

/** Walks round the edge in steps of a quarter of a mm: how much it turns over each mm to either side (degrees), one way positive. */
function turning(ring: Ring): number[] {
  const q = resample(ring, 0.25 * MM, true), n = q.length, k = 4, s = Math.sign(signedArea(q));
  return q.map((b, i) => {
    const a = q[(i + n - k) % n], c = q[(i + k) % n], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
    return s * Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * DEG;
  });
}
/** Share of the edge that is dead straight; and the corners: how many, and how evenly they are spread (0 as in a regular polygon). */
function look(ring: Ring): { straight: number; corners: number; uneven: number } {
  const t = turning(ring), n = t.length, at: number[] = [];
  for (let i = 0; i < n; i++) if (Math.abs(t[i]) > 13 && t.every((v, j) => Math.min((i - j + n) % n, (j - i + n) % n) > 5 || Math.abs(v) <= Math.abs(t[i])) && (!at.length || i - at[at.length - 1] > 6)) at.push(i);
  const gaps = at.map((a, k) => ((at[(k + 1) % at.length] - a + n) % n) || n), m = mean(gaps.length ? gaps : [1]);
  return { straight: t.filter((v) => Math.abs(v) < 1.2).length / n, corners: at.length, uneven: gaps.length < 3 ? 1 : Math.sqrt(mean(gaps.map((g) => (g - m) ** 2))) / m };
}

describe('a circle of 44 mm', () => {
  const made = new Map<string, CutResult[]>(), of = (skill: number, v: 12 | 13): Ring[] => made.get(`${skill} ${v}`)!.map((c) => c.rings[0]);
  beforeAll(() => {
    for (const skill of [0, 0.25, 0.4]) for (const v of [12, 13] as const) made.set(`${skill} ${v}`, SEEDS.map((s) => cut([round(44)], skill, v, s)));
  }, 120000);

  it('the measure knows a circle from a polygon', () => {
    expect(look(round(44)).straight).toBeLessThan(0.05);
    const twelve = look(circleRing(0, 0, 22 * MM, 12));
    expect(twelve.straight).toBeGreaterThan(0.6);
    expect(twelve.corners).toBe(12);
    expect(twelve.uneven).toBeLessThan(0.05);
  });

  it('Daycare: a few turns at uneven places and bent sides between them, where pieces made before were polygons', () => {
    const skill = 0;
    const now = of(skill, 13).map(look), was = of(skill, 12).map(look);
    expect(mean(was.map((q) => q.straight))).toBeGreaterThan(0.7);
    expect(mean(now.map((q) => q.straight))).toBeLessThan(0.42);
    expect(mean(now.map((q) => q.corners))).toBeLessThan(0.55 * mean(was.map((q) => q.corners)));
    expect(mean(now.map((q) => q.uneven))).toBeGreaterThan(1.3 * mean(was.map((q) => q.uneven)));
  });

  it('... and no circle either: flat places, tighter turns, off the line and further off on one side', () => {
    const rings = of(0, 13), far = (r: Ring): number[] => r.map((q) => Math.hypot(q[0], q[1]) / MM - 22);
    for (const r of rings) expect(Math.max(...far(r)) - Math.min(...far(r))).toBeGreaterThan(1.2);
    expect(mean(rings.map((r) => Math.max(...turning(r))))).toBeGreaterThan(18);
    expect(mean(rings.map((r) => look(r).straight))).toBeGreaterThan(0.24);
    expect(mean(rings.map((r) => look(r).corners))).toBeGreaterThan(2.5);
  });

  it('Kindergarten: short snips with small blunt corners, as on three real circles cut by a child', () => {
    const middle = (v: readonly number[]): number => v.slice().sort((a, b) => a - b)[v.length >> 1], KEYS = ['straight', 'over12', 'over20', 'off', 'shape'] as const, all = new Map<string, Measured[]>(), said: string[] = [`real: ${KEYS.map((k) => `${k} ${REAL[k].join(', ')}`).join('; ')}`];
    for (const [name, skill] of [['Daycare', 0], ['Kindergarten', 0.25]] as const) for (const v of [12, 13] as const) {
      const m = Array.from({ length: 40 }, (_, i) => measureRound(cut([round(44)], skill, v, 100 + 37 * i).rings[0]));
      all.set(`${name} ${v}`, m);
      said.push(`${name} ${v === 12 ? 'before' : 'now'}: ${KEYS.map((k) => `${k} ${middle(m.map((q) => q[k])).toFixed(k === 'shape' ? 2 : 1)} (${Math.min(...m.map((q) => q[k])).toFixed(2)} to ${Math.max(...m.map((q) => q[k])).toFixed(2)})`).join('; ')}`);
    }
    console.log(said.join('\n'));
    expect(measureRound(round(44)).straight).toBeCloseTo(17, 0);
    const now = all.get('Kindergarten 13')!, was = all.get('Kindergarten 12')!;
    expect(middle(now.map((q) => q.straight))).toBeGreaterThan(24);
    expect(middle(now.map((q) => q.straight))).toBeLessThan(32);
    expect(middle(now.map((q) => q.over12))).toBeGreaterThanOrEqual(8);
    expect(middle(now.map((q) => q.over12))).toBeLessThanOrEqual(13);
    for (const q of now) { expect(q.over20).toBeLessThanOrEqual(3); expect(q.off).toBeLessThan(4.5); expect(Math.abs(q.shape - 1)).toBeLessThan(0.1); }
    expect(middle(was.map((q) => q.over20))).toBeGreaterThan(8);
  }, 120_000);

  it('from Daycare to Kindergarten and on to Weekend crafter it goes over little by little', () => {
    const at = [0, 0.06, 0.12, 0.19, 0.25, 0.31, 0.38, 0.44, 0.49].map((skill) => { const m = Array.from({ length: 24 }, (_, i) => measureRound(cut([round(44)], skill, 13, 100 + 37 * i).rings[0])); return { straight: mean(m.map((q) => q.straight)), over12: mean(m.map((q) => q.over12)), off: mean(m.map((q) => q.off)) }; });
    for (const [i, a] of at.entries()) if (i) for (const [k, most] of [['straight', 4.5], ['over12', 2.6], ['off', 0.9]] as const) expect(Math.abs(a[k] - at[i - 1][k]), `${k} ${i}: ${at.map((q) => q[k].toFixed(1)).join(' ')}`).toBeLessThan(most);
  }, 120_000);

  it('what Daycare does to a true circle: more paper on one side, and sweeps of very uneven length', () => {
    const ring = round(44), by = SEEDS.map((seed) => turnedByHand(ring, { pxPerMm: MM, ladder: 0, seed, slits: [], drawn: () => [], line: [ring] }) as Ring);
    // (how far the middle of the piece has gone from the middle of what was drawn)
    expect(mean(by.map((r) => { const q = resample(r, MM, true); return Math.hypot(mean(q.map((v) => v[0])), mean(q.map((v) => v[1]))) / MM; }))).toBeGreaterThan(0.6);
    // (from one turn to the next: the longest way is several times the shortest)
    expect(mean(by.map((r) => { const t = turning(r), at = t.flatMap((v, i) => (v > 9 && v >= Math.max(...t.slice(Math.max(0, i - 12), i + 13)) ? [i] : [])), g = at.slice(1).map((a, k) => a - at[k]); return Math.max(...g) / Math.min(...g); }))).toBeGreaterThan(2.5);
  });

  it('the better the hand, the nearer to the line; whole, and the same every time', () => {
    const off = (skill: number): number => mean(of(skill, 13).map((r) => mean(resample(r, MM, true).map((q) => Math.abs(Math.hypot(q[0], q[1]) / MM - 22)))));
    expect(off(0)).toBeGreaterThan(off(0.25));
    expect(off(0.25)).toBeGreaterThan(off(0.4));
    expect(off(0)).toBeLessThan(2);
    for (const skill of [0, 0.25, 0.4]) for (const c of made.get(`${skill} 13`)!) { expect(c.rings.length).toBe(1); expect(hasSelfIntersections(c.rings[0])).toBe(false); }
    expect(cut([round(44)], 0.25, 13, SEEDS[3])).toEqual(made.get('0.25 13')![3]);
  });
});

describe('what stays', () => {
  const box = (w: number, h: number): Ring => [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]): Vec2 => [x * MM, y * MM]);
  it('straight sides: a square, a strip and a star are cut as before to the last bit', () => {
    for (const ring of [box(24, 24), box(40, 5), starRing(0, 0, 28 * MM, 12 * MM)]) for (const skill of [0, 0.1, 0.25, 0.4]) for (const s of SEEDS.slice(0, 4)) expect(cut([ring], skill, 13, s)).toEqual(cut([ring], skill, 12, s));
  }, 120000);
  it('Weekend crafter and better hands', () => {
    for (const skill of [0.5, 0.75, 1]) for (const mm of [6, 44]) expect(cut([round(mm)], skill, 13, 9)).toEqual(cut([round(mm)], skill, 12, 9));
  });
});

describe('other things with something round on them', () => {
  /** Half a disc: a round side and a straight one. */
  const half: Ring = [...Array.from({ length: 91 }, (_, i): Vec2 => [26 * MM * Math.cos((i * Math.PI) / 90), 26 * MM * Math.sin((i * Math.PI) / 90)])];
  it('half a disc is round on its round side and has straight snips on the other', () => {
    for (const skill of [0, 0.25]) {
      const part = (v: 12 | 13, straight: boolean): number => mean(SEEDS.map((s) => {
        const r = cut([half], skill, v, s).rings[0], q = resample(r, 0.25 * MM, true), t = turning(r), on = q.map((z) => (z[1] < 4 * MM) === straight && Math.abs(z[0]) < 24 * MM);
        return t.filter((w, i) => on[i] && Math.abs(w) < 1.2).length / on.filter(Boolean).length;
      }));
      expect(part(13, false)).toBeLessThan(0.45);
      expect(part(12, false)).toBeGreaterThan(0.65);
      expect(part(13, true)).toBeGreaterThan(0.6);
    }
  });
  it('a heart is round at every seed: what the hand takes for a corner on the way does not make it a bow', async () => {
    for (const skill of [0, 0.25, 0.4]) for (const mm of [20, 42]) for (const seed of SEEDS) {
      const [now, was] = await Promise.all(([13, 12] as const).map(async (drawV) => {
        const l: ShapeLayer = { ...createShapeLayer(p, 'heart', '#c33030'), drawV, seed, width: mm * MM, height: mm * MM, look: { cut: { tool: 'scissors', skill, seed } } }, [q] = await shapeSources(l, { project: p, style: getStyle(p.styleId), pxPerMm: MM, buildScale: 1, look: resolveLook(p, l) });
        return cutPiece(q, MM).rings;
      }));
      expect(now, `${skill} ${mm} ${seed}`).not.toEqual(was);
    }
  }, 120000);
  it('a thing with more corners than curves keeps its points: the bow of a bell is cut as before, the bell is round', async () => {
    for (const skill of [0, 0.25]) for (const seed of SEEDS.slice(0, 4)) {
      const [now, was] = await Promise.all(([13, 12] as const).map(async (drawV) => {
        const l: ShapeLayer = { ...createShapeLayer(p, 'bell', '#d8a020'), drawV, seed, width: 24 * MM, height: 24 * MM, look: { cut: { tool: 'scissors', skill, seed } } }, look = resolveLook(p, l);
        return (await shapeSources(l, { project: p, style: getStyle(p.styleId), pxPerMm: MM, buildScale: 1, look })).map((q) => ({ key: q.key, cut: cutPiece(q, MM) }));
      }));
      for (const [i, q] of now.entries()) if (/bow/i.test(q.key)) expect(q.cut.rings, q.key).toEqual(was[i].cut.rings);
      expect(now.some((q) => /bow/i.test(q.key))).toBe(true);
      expect(now.filter((q, i) => JSON.stringify(q.cut.rings) !== JSON.stringify(was[i].cut.rings)).length).toBeGreaterThan(0);
    }
  });
  it('above Kindergarten what has straight sides too is left to the hand that steers, all the way: softer than before', () => {
    const at = (v: 12 | 13): number => mean(SEEDS.map((s) => look(cut([half], 0.3, v, s).rings[0]).straight));
    expect(at(13)).toBeLessThan(at(12) - 0.1);
  });
  it('a thin bow of paper is not cut through, and small and large rounds and the hole of a ring hold together', () => {
    const bow = (wide: number): Ring => { const h = (r: number): Ring => Array.from({ length: 81 }, (_, k): Vec2 => [r * MM * Math.cos(Math.PI * (1 + k / 80)), r * MM * Math.sin(Math.PI * (1 + k / 80))]); return [...h(40), ...h(40 - wide).reverse()]; };
    for (const skill of [0, 0.25, 0.4]) for (const s of SEEDS.slice(0, 6)) {
      for (const wide of [3, 6]) {
        const c = cut([bow(wide)], skill, 13, s), was = cut([bow(wide)], skill, 12, s), all = (q: CutResult): number => q.rings.reduce((n, r) => n + signedArea(r), 0);
        expect(c.rings.length, `${wide} ${skill} ${s}`).toBe(was.rings.length);
        expect(all(c) / all(was)).toBeGreaterThan(0.8);
      }
      for (const mm of [9, 14, 90]) for (const r of cut([round(mm)], skill, 13, s).rings) { expect(hasSelfIntersections(r)).toBe(false); expect(signedArea(r) / signedArea(cut([round(mm)], skill, 12, s).rings[0])).toBeGreaterThan(0.85); }
    }
    const ring = cut([round(60), round(28).reverse()], 0.25, 13, 5).rings;
    expect(ring.map((r) => Math.sign(signedArea(r)))).toEqual([1, -1]);
    expect(look(ring[1]).straight).toBeLessThan(0.5);
  }, 120000);
});

it('new pieces have the mark, it is kept, and older ones are cut as before', () => {
  const l = createShapeLayer(p, 'circle', '#ff0000');
  expect([l.drawV, NEW_PIECE_MARKS.drawV]).toEqual([13, 13]);
  for (const drawV of [12, 13] as const) expect(normalizeProject({ ...p, layers: [{ ...l, drawV }] }).layers[0].drawV).toBe(drawV);
  expect(resolveLook(p, { ...l, drawV: 12 }).cut.roundByHand).toBeUndefined();
  expect(resolveLook(p, l).cut.roundByHand).toBe(true);
});
