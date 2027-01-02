/** The knot of a bow and of a button's thread (craftbox/knot.ts, CraftLayer.knotV), and that what was tied without the mark is as it was. */
import { describe, expect, it } from 'vitest';
import { bow, BOW_REACH, fromAbove, TIGHT, type KnotLine } from '../knot';
import { buildSprite, yarnLines } from '../sprites';
import { craftSpec, createCraftLayer, type CraftSpec } from '../model';
import { makeOf, twistOf } from '../../raytrace/shape/yarn';
import { MOST_FACES, strandSolids } from '../../three/scene3d/strand';
import { createProject } from '../../model/factory';
import { KNOT_MARK } from '../../model/newMarks';
import type { CraftLayer, Project, Vec2 } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import { olderLook, toNewestLook } from '../../project/newestLook';

const D = 2, SEEDS = Array.from({ length: 40 }, (_, k) => k + 1), tied = (seed: number): KnotLine[] => bow([0, 0], [1, 0], D, seed, 0.25);
const far = ([x, y]: readonly [number, number]): number => Math.hypot(x, y) / D;
/** Where its end leaves the loop: the last time the strand comes back to the knot. */
const split = (l: KnotLine): number => { const on = l.pts.findIndex((p) => far(p) > 2); return on + l.pts.slice(on).findIndex((p) => far(p) < 0.6); };

describe('a bow', () => {
  it('has two turns that go right round what is in the knot: over it, and under it down to the card', () => {
    for (const seed of SEEDS) {
      const [a, b, turns] = tied(seed), top = Math.max(...[a, b].flatMap((l) => l.lift.filter((_, i) => far(l.pts[i]) < 0.5)));
      let over = 0, up = false;
      for (const v of turns.lift) { if (!up && v > top) { over++; up = true; } else if (up && v < 0.05 * D) up = false; }
      expect(over).toBe(2);
      // (both its ends are hidden under the knot, and not cut there)
      for (const k of [0, turns.pts.length - 1]) { expect(turns.lift[k]).toBeLessThan(0.05 * D); expect(far(turns.pts[k])).toBeLessThan(0.6); }
      expect(turns.shut).toEqual([true, true]);
      expect(fromAbove(turns, 0.25)).toHaveLength(2);
    }
  });
  it('is a small lump: 2 to 2.5 times as high and as broad as the strand', () => {
    for (const seed of SEEDS) {
      const t = tied(seed)[2], thick = TIGHT.wrap * D, xs = t.pts.map((p) => p[0]);
      const high = (Math.max(...t.lift) + thick * TIGHT.low) / D, broad = (Math.max(...xs) - Math.min(...xs) + thick) / D;
      expect(high).toBeGreaterThan(2); expect(high).toBeLessThan(2.5);
      expect(broad).toBeGreaterThan(2); expect(broad).toBeLessThan(2.7);
    }
  });
  it('has loops that start narrow and open, one longer than the other, and ends that lie outside them at angles of their own', () => {
    for (const seed of SEEDS) {
      const both = tied(seed).slice(0, 2), longs = both.map((l) => Math.max(...l.pts.slice(0, split(l)).map(far))), ways = both.map((l) => Math.atan2(l.pts[l.pts.length - 1][1], l.pts[l.pts.length - 1][0]));
      for (const l of both) {
        const loop = l.pts.slice(0, split(l)), wide = (at: number): number => { const k = [loop.findIndex((p) => far(p) > at), loop.length - 1 - [...loop].reverse().findIndex((p) => far(p) > at)]; return Math.hypot(loop[k[0]][0] - loop[k[1]][0], loop[k[0]][1] - loop[k[1]][1]) / D; };
        expect(wide(1)).toBeLessThan(1.2);
        expect(wide(2.4)).toBeGreaterThan(1.55);
      }
      expect(Math.abs(longs[0] - longs[1])).toBeGreaterThan(0.1);
      // (one to either side of the way the strand came)
      expect(ways[0] * ways[1]).toBeLessThan(0);
      expect(Math.abs(Math.abs(ways[0]) - Math.abs(ways[1]))).toBeGreaterThan(0.05);
      for (const l of both) for (const p of l.pts) expect(far(p)).toBeLessThan(BOW_REACH);
      // an end runs through no loop
      for (const l of both) for (const e of l.pts.slice(split(l)).filter((p) => far(p) > 2.2)) for (const o of both) for (const q of o.pts.slice(0, split(o))) expect(Math.hypot(e[0] - q[0], e[1] - q[1]) / D).toBeGreaterThan(0.45);
    }
  });
  it('comes down from the knot and lies on the card', () => {
    for (const seed of SEEDS) for (const l of tied(seed).slice(0, 2)) l.lift.forEach((v, i) => { if (far(l.pts[i]) > 2.3) expect(v).toBeLessThan(0.12 * D); });
  });
  it('is the same every time, and another for another seed', () => {
    expect(tied(5)).toEqual(tied(5));
    expect(tied(5)).not.toEqual(tied(6));
  });
});

const px = 8, line: Vec2[] = Array.from({ length: 30 }, (_, i) => [(-20 + (40 * i) / 29) * px, 3 * Math.sin(i / 5) * px]);
const project = (skill: number): Project => { const p = createProject({ dpi: px * 25.4 }); return { ...p, pieceDefaults: { ...p.pieceDefaults, skill } }; };
const strand = (yarn: 'cord' | 'wool', more: Partial<CraftLayer> = {}): CraftLayer => ({ ...createCraftLayer('yarn', 0, 0, { yarn, seed: 7, path: line }), ...more }), button = (more: Partial<CraftLayer> = {}): CraftLayer => ({ ...createCraftLayer('button', 0, 0, { seed: 4 }), ...more });
const old = <T extends CraftLayer>(l: T): T => { const o = { ...l }; delete o.knotV; return o; };
const spec = (skill: number, l: CraftLayer): CraftSpec => ({ ...craftSpec(project(skill), l, 1), skill });

describe.each(['cord', 'wool'] as const)('%s tied by a sure hand', (yarn) => {
  it('has the knot in the lines every view reads, and had a flat coil', () => {
    const now = yarnLines(spec(0.95, strand(yarn)), px), was = yarnLines(spec(0.95, old(strand(yarn))), px);
    expect(now).toHaveLength(7);
    expect(now.filter((l) => l.wound && l.shut?.[0] && l.shut[1])).toHaveLength(2);
    expect(now[0].shut).toEqual([true, true]);
    expect(was).toHaveLength(11);
    expect(was.some((l) => l.shut || l.wound)).toBe(false);
    // (the strand itself lies where it lay)
    now[0].pts.forEach((p, i) => { for (const c of [0, 1]) expect(p[c]).toBeCloseTo(was[0].pts[i][c], 6); });
  });
  it('is no other one where nothing is tied', () => {
    for (const skill of [0.1, 0.5, 0.8]) expect(buildSprite(spec(skill, strand(yarn)), px)).toEqual(buildSprite(spec(skill, old(strand(yarn))), px));
  });
  it('turns evenly all the way round the knot', () => {
    const look = { sizeMm: 3, soft: yarn === 'wool', seed: 3, ...(yarn === 'cord' && { cotton: true as const }) }, turns = yarnLines(spec(0.95, strand(yarn)), px).filter((l) => l.wound && l.shut![1]);
    for (const l of turns) {
      const t = twistOf(l, look, makeOf(look), (x, y) => [x, y], () => 0, () => 0.5, 0.15);
      for (let i = 1; i < t.ax.side.length; i++) expect(t.ax.side[i].reduce((a, v, c) => a + v * t.ax.side[i - 1][c], 0)).toBeGreaterThan(0.9);
      for (const s of [0, t.long]) expect(t.coming(s)).toBe(0);
    }
  });
});

it('in 3D paper a tied strand has faces enough for its bends, and no more than any strand may have', () => {
  for (const yarn of ['cord', 'wool'] as const) {
    const l = strand(yarn), look = { sizeMm: l.sizeMm, soft: yarn === 'wool', seed: 3, ...(yarn === 'cord' ? { cotton: true as const } : { tuft: true as const }) }, lines = yarnLines(spec(0.95, l), px), g = strandSolids({ strand: { lines: () => lines, look, to: (x, y) => [x, y] }, id: 'a', layerId: 'a', color: [1, 1, 1], opacity: 1, version: '1', ground: () => 0, lies: () => 0 });
    let r = g.next();
    while (!r.done) r = g.next();
    const { position: P, index: I } = r.value[0].mesh, at = (i: number): number[] => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
    let most = 0;
    for (let k = 0; k < I.length; k++) { const a = at(I[k]), b = at(I[k % 3 === 2 ? k - 2 : k + 1]); most = Math.max(most, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
    // (on a third of it wool had been spikes of 20 mm)
    expect(most, yarn).toBeLessThan(2.6 * l.sizeMm);
    expect(r.value.reduce((n, q) => n + q.mesh.index.length / 3, 0), yarn).toBeLessThan(1.4 * MOST_FACES);
  }
});

describe('the thread of a button', () => {
  const R = (l: CraftLayer): number => (l.sizeMm / 2) * px;
  it('whose ends are on top is tied, its ends short: none hangs over its rim', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) for (const skill of [0.1, 0.3]) {
      const l = button({ seed }), now = buildSprite(spec(skill, l), px), was = buildSprite(spec(skill, old(l)), px);
      expect(now.alb).not.toEqual(was.alb);
      // (the button itself stands off its middle: where it is solid in both)
      let over = 0;
      for (let i = 0; i < now.w * now.h; i++) { const x = now.x0 + (i % now.w), y = now.y0 + Math.floor(i / now.w); if (now.alb[4 * i + 3] > 250 && now.geo[4 * i] > 0.3 && Math.hypot(x, y) > 1.6 * R(l)) over++; }
      expect(over).toBe(0);
    }
  });
  it('whose stitches go to the back shows nothing of it, as before', () => {
    for (const skill of [0.5, 0.7, 0.95]) expect(buildSprite(spec(skill, button()), px)).toEqual(buildSprite(spec(skill, old(button())), px));
  });
});

describe('the mark', () => {
  it('is on new cord, wool and buttons, and on nothing else', () => {
    expect([createCraftLayer('yarn', 0, 0, { yarn: 'cord' }), createCraftLayer('yarn', 0, 0), createCraftLayer('button', 0, 0), createCraftLayer('yarn', 0, 0, { yarn: 'pipe' }), createCraftLayer('eyes', 0, 0)].map((l) => l.knotV)).toEqual([1, 1, 1, undefined, undefined]);
  });
  it('is read from a file, and only where it belongs', () => {
    const p = project(0.95);
    p.layers = [strand('cord'), strand('wool'), button(), strand('cord', { knotV: 2 as unknown as 1 }), { ...createCraftLayer('eyes', 0, 0), knotV: 1 }, old(strand('cord'))];
    expect(normalizeProject(JSON.parse(JSON.stringify(p))).layers.map((l) => (l as CraftLayer).knotV)).toEqual([1, 1, 1, undefined, undefined, undefined]);
  });
  it('comes to an older card with Update card, which says so where something is tied', () => {
    const say = (skill: number): string => { const p = project(skill); p.layers = [old(strand('cord')), old(button())]; expect(toNewestLook(p).layers.every((l) => (l as CraftLayer).knotV === KNOT_MARK.knotV)).toBe(true); return JSON.stringify(olderLook(p).items); };
    expect(say(0.95)).toContain('tied with a knot');
    expect(say(0.5)).not.toContain('tied with a knot');
  });
});
