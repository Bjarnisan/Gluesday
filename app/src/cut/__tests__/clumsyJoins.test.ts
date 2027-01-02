/** Where two snips of a clumsy hand meet (cut/clumsyJoins.ts): no saw steps and no tabs, and older pieces keep theirs. */
import { beforeAll, describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { cornersOf, joinSnips, noSteps, type Snip } from '../clumsyJoins';
import { straightSnips } from '../handSnips';
import { NearestOn } from '../net';
import type { CutResult } from '../../build/types';
import { hasSelfIntersections, type Ring } from '../../geometry/polygon';
import { createProject, createShapeLayer, NEW_PIECE_MARKS } from '../../model/factory';
import { resolveLook } from '../../model/look';
import type { ShapeLayer, Vec2 } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import { Rng } from '../../util/random';
import { circleRing, MM, source } from './fixtures';

const DEG = 180 / Math.PI;
const turn = (a: Vec2, b: Vec2, c: Vec2): number => {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
  return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * DEG;
};
const len = (a: Vec2, b: Vec2): number => Math.hypot(b[0] - a[0], b[1] - a[1]) / MM;

/** Saw steps: a jump of half a mm to 3.5 mm at a steep angle between two longer runs that go on alike. Measured here in another way than the code looks for them. */
function saws(ring: Ring): number {
  const p = ring.filter((q, i) => len(q, ring[(i + 1) % ring.length]) > 0.1), n = p.length, at = (i: number): Vec2 => p[(i + n) % n];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const l = len(at(i), at(i + 1)), s = turn(at(i - 1), at(i), at(i + 1)), t = turn(at(i), at(i + 1), at(i + 2));
    if (l > 0.5 && l < 3.5 && len(at(i - 1), at(i)) > 2.5 && len(at(i + 1), at(i + 2)) > 2.5 && s * t < 0 && Math.min(Math.abs(s), Math.abs(t)) > 58 && Math.max(Math.abs(s), Math.abs(t)) < 125 && Math.abs(s + t) < 40) k++;
  }
  return k;
}

/** One of the six arcs of the card the owner looked at: half a ring of paper 6 mm wide. */
function arc(i: number): Ring {
  const R = 60 - 7 * i, half = (r: number): Ring => Array.from({ length: 81 }, (_, k): Vec2 => [(65 + r * Math.cos(Math.PI * (1 + k / 80))) * MM, (65 + r * Math.sin(Math.PI * (1 + k / 80))) * MM]);
  return [...half(R), ...half(R - 6).reverse()];
}

const p = createProject();
function cut(outline: Ring[], skill: number, drawV: ShapeLayer['drawV'], seed: number): CutResult {
  const l: ShapeLayer = { ...createShapeLayer(p, 'circle', '#d83a3a'), drawV, seed, look: { cut: { tool: 'scissors', skill, seed }, paper: { type: 'construction' } } };
  return cutPiece(source({ width: 0, height: 0, data: new Uint8Array(0) }, resolveLook(p, l), { seed, outline }), MM);
}

describe('six arcs cut by a child', () => {
  const made = new Map<string, CutResult[]>(), of = (skill: number, v: 11 | 12): CutResult[] => made.get(`${skill} ${v}`)!;
  beforeAll(() => {
    for (const skill of [0, 0.12, 0.24, 0.25]) for (const v of [11, 12] as const) made.set(`${skill} ${v}`, Array.from({ length: 24 }, (_, k) => cut([arc(k % 6)], skill, v, 100 + 13 * k)));
  }, 120000);

  it.each([0, 0.12, 0.24, 0.25])('ladder %s: the edge has no saw steps, where pieces made before have many', (skill) => {
    const count = (v: 11 | 12): number => of(skill, v).reduce((n, c) => n + c.rings.reduce((m, r) => m + saws(r), 0), 0);
    expect(count(12)).toBe(0);
    expect(count(11)).toBeGreaterThan(24);
  });

  it('it is still clumsy: flat snips with corners between them, and marks where the hand missed', () => {
    for (const skill of [0, 0.25]) {
      let hollow = 0, snips = 0, all = 0;
      for (const c of of(skill, 12)) for (const r of c.rings) for (let i = 0; i < r.length; i++) {
        const l = len(r[i], r[(i + 1) % r.length]);
        all += l;
        if (l > 4) snips += l;
        // (a turn into the paper by a good deal: the foot of a wedge or the bottom of a dent)
        if (Math.abs(turn(r[i], r[(i + 1) % r.length], r[(i + 2) % r.length])) > 25 && l < 4) hollow++;
      }
      expect(snips / all).toBeGreaterThan(0.75);
      expect(hollow / 24).toBeGreaterThan(1.5);
    }
  });

  it('the outline is sound, and every slit begins on it', () => {
    for (const skill of [0, 0.24]) for (const c of of(skill, 12)) {
      expect(c.rings.length).toBe(1);
      expect(hasSelfIntersections(c.rings[0])).toBe(false);
      const edge = new NearestOn(c.rings, 3 * MM);
      for (const s of c.slits) expect(edge.at(s.points[0][0], s.points[0][1])[2] / MM).toBeLessThan(0.02);
    }
  });

  it('the same every time', () => expect(cut([arc(0)], 0.24, 12, 5)).toEqual(cut([arc(0)], 0.24, 12, 5)));
});

it('above Kindergarten, and at God-like, nothing changes', () => {
  for (const skill of [0.3, 0.375, 0.5, 0.75, 1]) for (const o of [[arc(1)], [circleRing(30 * MM, 30 * MM, 20 * MM)]]) expect(cut(o, skill, 12, 8)).toEqual(cut(o, skill, 11, 8));
});

it('a step that was drawn stays: stairs', () => {
  const stairs: Ring = [[0, 0], [60, 0], [60, 40], [45, 40], [45, 37.5], [30, 37.5], [30, 35], [15, 35], [15, 32.5], [0, 32.5]].map(([x, y]): Vec2 => [x * MM, y * MM]);
  const drawn = cornersOf([stairs], MM);
  expect(drawn.length / 3).toBe(10);
  expect(noSteps(stairs, { mm: MM, rng: new Rng(1), drawn: () => drawn })).toEqual(stairs);
  // the same line where a straight edge was drawn: every step is laid aslant
  const aslant = noSteps(stairs, { mm: MM, rng: new Rng(1), drawn: () => [] });
  expect(saws(stairs)).toBe(3);
  expect(saws(aslant)).toBe(0);
});

it('a speck smaller than the corners are looked for has an end to it', () => {
  // (the search for its corners went round and round: seen as a page that hung)
  const speck = circleRing(MM, MM, 0.3 * MM);
  expect(cornersOf([speck, circleRing(20 * MM, 20 * MM, 10 * MM)], MM).every(Number.isFinite)).toBe(true);
  for (let seed = 1; seed < 30; seed++) expect(cut([arc(seed % 6), speck], 0.1, 12, seed).rings.length).toBeGreaterThan(0);
});

describe('each mark is a movement of the hand', () => {
  // a round of sixteen snips of 12 mm, one after another
  const at = (i: number): Vec2 => [(40 + 30 * Math.cos((i * Math.PI) / 8)) * MM, (40 + 30 * Math.sin((i * Math.PI) / 8)) * MM];
  const round: Snip[] = Array.from({ length: 16 }, (_, i) => ({ a: at(i), b: at(i + 1), cornerA: false, cornerB: false }));

  it('no mark takes the line sideways: whatever comes of the dice, the edge never turns as much as a square step does', () => {
    let marks = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const r = joinSnips(round, { mm: MM, level: (seed % 5) / 4, rng: new Rng(seed) });
      marks += r.length - 16;
      for (let i = 0; i < r.length; i++) {
        expect(len(r[i], r[(i + 1) % r.length])).toBeGreaterThan(0.1);
        // (a wedge: the new cut comes in aslant over the waste that stays)
        expect(Math.abs(turn(r[i], r[(i + 1) % r.length], r[(i + 2) % r.length]))).toBeLessThan(80);
      }
    }
    expect(marks / 300).toBeGreaterThan(0.5);
  });

  it('a snip begins where the last one ended, and the corners of the drawing are left alone', () => {
    const square: Snip[] = [[0, 0], [20, 0], [20, 20], [0, 20]].map(([x, y], i, all) => ({ a: [x * MM, y * MM] as Vec2, b: [all[(i + 1) % 4][0] * MM, all[(i + 1) % 4][1] * MM] as Vec2, cornerA: true, cornerB: true }));
    for (let seed = 1; seed < 40; seed++) expect(joinSnips(square, { mm: MM, level: 0, rng: new Rng(seed) })).toEqual(square.map((s) => s.b));
  });
});

it('new pieces have the mark, it is kept, and older ones are cut as before', () => {
  const l = createShapeLayer(p, 'circle', '#ff0000');
  expect(l.drawV).toBe(12);
  expect(NEW_PIECE_MARKS.drawV).toBe(12);
  for (const drawV of [11, 12] as const) expect(normalizeProject({ ...p, layers: [{ ...l, drawV }] }).layers[0].drawV).toBe(drawV);
  expect(resolveLook(p, { ...l, drawV: 11 }).cut.clumsyJoins).toBeUndefined();
  expect(resolveLook(p, l).cut.clumsyJoins).toBe(true);
  // (without the last argument the snips are those of the pieces before)
  const ring = circleRing(40 * MM, 40 * MM, 30 * MM), o = { pxPerMm: MM, ladder: 0.1, seed: 3 };
  expect(straightSnips(ring, { ...o, joins: { slits: [], drawn: () => [] } })).not.toEqual(straightSnips(ring, o));
});
