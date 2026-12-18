/**
 * Regressions for the round-2 cut leftovers: knife blow-ups on narrow margin-0 strips, mitred
 * pencil points on narrow stroke ends, kindergarten corner spikes on letters, punched dots
 * dropped as specks, and decorative teeth too large for lettering.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import type { Vec2 } from '../../model/types';
import { pointInRing } from '../../geometry/polygon';
import { Rng } from '../../util/random';
import { analyze } from '../path';
import { leash } from '../strokes';
import { BLADE_FLOOR, bladeScale } from '../decorative';
import { circleRing, lookFor, maskFromRings, source } from './fixtures';

const segD = (p: Vec2, a: Vec2, b: Vec2) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
};
const distTo = (p: Vec2, rings: Vec2[][]) => {
  let d = Infinity;
  for (const r of rings) for (let i = 0; i < r.length; i++) d = Math.min(d, segD(p, r[i], r[(i + 1) % r.length]));
  return d;
};
const insideAny = (p: Vec2, rings: Vec2[][]) => {
  let c = 0;
  for (const r of rings) if (pointInRing(p[0], p[1], r)) c++;
  return c % 2 === 1;
};
/** Farthest the cut reaches outside the source outline (px). */
function growth(cut: Vec2[][], src: Vec2[][]): number {
  let worst = 0;
  for (const r of cut) for (const p of r) if (!insideAny(p, src)) worst = Math.max(worst, distTo(p, src));
  return worst;
}

/** A strip of width w and length L (px) along a rotated axis, ends slanted by a0 / a1 (rad). */
function strip(w: number, L: number, a0: number, a1: number, rot: number, pad: number): { ring: Vec2[]; W: number; H: number } {
  const local: Vec2[] = [[0, 0], [w, Math.tan(a0) * w], [w, L + Math.tan(a1) * w], [0, L]];
  const c = Math.cos(rot), s = Math.sin(rot);
  let ring: Vec2[] = local.map(([x, y]) => [x * c - y * s, x * s + y * c]);
  const mx = Math.min(...ring.map((p) => p[0])), my = Math.min(...ring.map((p) => p[1]));
  ring = ring.map(([x, y]) => [x - mx + pad, y - my + pad] as Vec2);
  const W = Math.ceil(Math.max(...ring.map((p) => p[0])) + pad), H = Math.ceil(Math.max(...ring.map((p) => p[1])) + pad);
  return { ring, W, H };
}

describe('craft knife on narrow strips (margin 0)', () => {
  const MMx = 11.846; // the reported project's build resolution
  const ring: Vec2[] = [[4.59, 73.78], [3.12, 18.81], [17.46, 3.53], [19.33, 73.39]];
  const mask = maskFromRings([ring], 24, 78);

  it('the reported 1.5 mm strip stays within 1 mm of its outline at any skill', () => {
    const look = lookFor('knife', 0.7, { roughness: 0.15, marginMm: 0, seed: 1037 });
    const res = cutPiece(source(mask, look, { key: 'g27.0', seed: 3289880660, outline: [ring], originX: 532, originY: -41, marginMm: 0 }), MMx);
    expect(growth(res.rings, [ring]) / MMx).toBeLessThan(1);
    for (const skill of [0, 0.15, 0.4, 0.7, 1])
      for (let s = 0; s < 40; s++) {
        const l = lookFor('knife', skill, { roughness: 0.15, marginMm: 0, seed: 1000 + s * 7 });
        const r = cutPiece(source(mask, l, { key: 'g27.0', seed: 3289880660, outline: [ring], marginMm: 0 }), MMx);
        expect(growth(r.rings, [ring]) / MMx, `skill ${skill} seed ${1000 + s * 7}`).toBeLessThan(1);
      }
  });

  it('random narrow slanted strips stay within 1 mm (any skill, roughness)', () => {
    const rng = new Rng(4242);
    for (let i = 0; i < 160; i++) {
      const { ring: r, W, H } = strip(rng.range(0.6, 3) * MMx, rng.range(3, 14) * MMx, rng.range(-1.1, 1.1), rng.range(-1.1, 1.1), rng.range(0, Math.PI), 3 * MMx);
      const skill = rng.range(0, 1);
      const look = lookFor('knife', skill, { roughness: rng.range(0, 0.6), marginMm: 0, seed: Math.floor(rng.float() * 1e6) });
      const res = cutPiece(source(maskFromRings([r], W, H), look, { key: 'g' + i, seed: Math.floor(rng.float() * 4e9), outline: [r], marginMm: 0 }), MMx);
      expect(growth(res.rings, [r]) / MMx, `strip ${i} skill ${skill.toFixed(2)}`).toBeLessThan(1);
    }
  });

  it('leash pulls points that stray outside the path back to the allowed distance', () => {
    const sq: Vec2[] = [];
    for (let i = 0; i < 40; i++) sq.push([i, 0]);
    for (let i = 0; i < 40; i++) sq.push([40, i]);
    for (let i = 0; i < 40; i++) sq.push([40 - i, 40]);
    for (let i = 0; i < 40; i++) sq.push([0, 40 - i]);
    const info = analyze(sq, 1);
    // outward normal of the bottom edge (y = 0) points to -y for this orientation or +y; probe both
    const pts: Vec2[] = [[20, -30], [20, 70], [20, 20], [-25, 20]];
    const moved = leash(pts, info, 3);
    expect(moved).toBeGreaterThan(0);
    for (const p of pts) {
      const out = !pointInRing(p[0], p[1], sq);
      if (out) expect(distTo(p, [sq])).toBeLessThan(3.6);
    }
    // an inside point is never moved
    expect(pts[2]).toEqual([20, 20]);
  });
});

describe('knife mitres on narrow stroke ends', () => {
  it('slanted ends of 0.6-1.6 mm strips cut with a margin are bevelled, not pencil points', () => {
    const MMx = 11.846;
    const rng = new Rng(77);
    for (const margin of [0.5, 1])
      for (let i = 0; i < 50; i++) {
        const w = rng.range(0.6, 1.6) * MMx;
        // one acute end (a 25-40 degree corner) per strip
        const a1 = (rng.chance(0.5) ? 1 : -1) * rng.range(0.9, 1.15);
        const { ring, W, H } = strip(w, rng.range(5, 12) * MMx, rng.range(-0.3, 0.3), a1, rng.range(0, Math.PI), (margin + 3) * MMx);
        const skill = rng.range(0.75, 1);
        const look = lookFor('knife', skill, { roughness: 0.15, marginMm: margin, seed: 3 + i });
        const res = cutPiece(source(maskFromRings([ring], W, H), look, { key: 'e' + i, seed: 11 + i, outline: [ring], marginMm: margin }), MMx);
        // a full mitre of such an end sticks out 1.5-3 mm past the margin
        const beyond = growth(res.rings, [ring]) / MMx - margin;
        expect(beyond, `margin ${margin} strip ${i} w ${(w / MMx).toFixed(2)} skill ${skill.toFixed(2)}`).toBeLessThan(0.45 * (w / MMx + 2 * margin) + 0.15);
      }
  });
});

describe('kindergarten scissors on letter strokes', () => {
  /** A block letter "L": 2-2.5 mm strokes, 10 mm tall. */
  function letterL(mm: number, ox: number, oy: number, sw: number): Vec2[] {
    return [[ox, oy], [ox + sw, oy], [ox + sw, oy + 10 * mm - sw], [ox + 6.5 * mm, oy + 10 * mm - sw], [ox + 6.5 * mm, oy + 10 * mm], [ox, oy + 10 * mm]];
  }
  it('corner spikes and hangnails stay under ~0.45 of the stroke width', () => {
    const MMx = 300 / 25.4;
    for (const swMm of [1.8, 2.5]) {
      const sw = swMm * MMx;
      const L = letterL(MMx, 3 * MMx, 3 * MMx, sw);
      const mask = maskFromRings([L], Math.ceil(13 * MMx), Math.ceil(16 * MMx));
      for (let s = 0; s < 24; s++) {
        const look = lookFor('scissors', 0.12, { roughness: 0.5, marginMm: 0, seed: 1000 + s * 17 });
        const res = cutPiece(source(mask, look, { key: 'g' + s, seed: 77 + s, outline: [L], marginMm: 0 }), MMx);
        expect(growth(res.rings, [L]) / sw, `stroke ${swMm} mm seed ${s}`).toBeLessThan(0.45);
      }
    }
  });
});

describe('exact outlines keep small deliberate islands', () => {
  it('punched dots of 0.6-1 mm in one piece all survive at margin 0', () => {
    const MMx = 300 / 25.4;
    for (const diaMm of [0.6, 0.8, 1.0]) {
      const r = (diaMm / 2) * MMx;
      const dots: Vec2[][] = [];
      for (let i = 0; i < 5; i++) dots.push(circleRing((2 + i * 2.2) * MMx, 2 * MMx, r, 48));
      const mask = maskFromRings(dots, Math.ceil(14 * MMx), Math.ceil(4 * MMx));
      for (const tool of ['knife', 'scissors', 'laser'] as const) {
        const look = lookFor(tool, 0.8, { marginMm: 0, seed: 5 });
        const res = cutPiece(source(mask, look, { key: 'g0.0', seed: 9, outline: dots, marginMm: 0 }), MMx);
        const outers = res.rings.filter((q) => {
          let a = 0;
          for (let i = 0; i < q.length; i++) a += q[i][0] * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * q[i][1];
          return Math.abs(a) > 0;
        });
        let hit = 0;
        for (let i = 0; i < 5; i++) if (insideAny([(2 + i * 2.2) * MMx, 2 * MMx], outers)) hit++;
        expect(hit, `${tool} ${diaMm} mm dots`).toBe(5);
      }
    }
  });

  it('a traced mask (no exact outline) still drops specks', () => {
    const MMx = 300 / 25.4;
    const big = circleRing(10 * MMx, 10 * MMx, 6 * MMx, 96);
    const speck = circleRing(19 * MMx, 10 * MMx, 0.3 * MMx, 24);
    const mask = maskFromRings([big, speck], Math.ceil(22 * MMx), Math.ceil(20 * MMx));
    const res = cutPiece(source(mask, lookFor('knife', 0.8, { marginMm: 0, seed: 5 }), { key: 'main', seed: 9 }), MMx);
    expect(insideAny([19 * MMx, 10 * MMx], res.rings)).toBe(false);
  });
});

describe('decorative blades on lettering', () => {
  it('blade scale follows the stroke width with a floor', () => {
    expect(bladeScale(undefined)).toBe(1);
    expect(bladeScale(12)).toBe(1);
    expect(bladeScale(8)).toBe(1);
    expect(bladeScale(5)).toBeLessThanOrEqual(0.42);
    expect(bladeScale(2)).toBe(BLADE_FLOOR);
    // monotonic
    let last = 0;
    for (let f = 0.5; f < 12; f += 0.25) {
      const b = bladeScale(f);
      expect(b).toBeGreaterThanOrEqual(last - 1e-12);
      last = b;
    }
  });

  it('pinking / deckle teeth on a 4 mm letter stroke stay small next to the stroke', () => {
    const MMx = 300 / 25.4;
    const sw = 4 * MMx;
    // block "T": 20 mm, 4 mm strokes
    const T: Vec2[] = [[3, 3], [17, 3], [17, 7], [12, 7], [12, 23], [8, 23], [8, 7], [3, 7]].map(([x, y]) => [x * MMx, y * MMx] as Vec2);
    const mask = maskFromRings([T], Math.ceil(20 * MMx), Math.ceil(26 * MMx));
    for (const tool of ['pinking', 'deckle'] as const)
      for (let s = 0; s < 6; s++) {
        const look = lookFor(tool, 0.8, { marginMm: 0, seed: 40 + s });
        const res = cutPiece(source(mask, look, { key: 'g1.0', seed: 5 + s, outline: [T], marginMm: 0 }), MMx);
        // the stem's centre line stays paper
        for (let y = 8; y <= 22; y += 0.5) expect(insideAny([10 * MMx, y * MMx], res.rings), `${tool} seed ${s} stem y ${y}`).toBe(true);
        // teeth (plus the blade's forced margin) reach at most ~0.45 of the stroke past the outline
        expect(growth(res.rings, [T]) / sw, `${tool} seed ${s}`).toBeLessThan(0.45);
      }
  });
});
