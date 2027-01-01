/** Tinsel beside something hard: its strips go round it, they do not lie on top of it (craftbox/aside.ts, CraftLayer.stemV 2). */
import { expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { packProject, unpackProject } from '../../project/zip';
import { tinselMeshes } from '../../raytrace/shape/tinsel';
import type { CraftLayer } from '../../model/types';
import { createCraftLayer } from '../model';
import type { YarnLine } from '../sprites';

/** A stem along x, `y` mm beside the middle of an eye of 12 mm that stands 3.4 mm high, on a card of 0.3 mm. */
const line = (y: number): YarnLine => ({ pts: Array.from({ length: 61 }, (_, i) => [i - 30, y] as [number, number]), lift: new Array<number>(61).fill(0), thin: 1 } as unknown as YarnLine);
const eye = (x: number, y: number): number => (Math.hypot(x, y) < 6 ? 3.7 : 0.3);
/** The points of its film: how many lie on the eye, more than a fifth of a mm in from its rim, and the furthest any two ends of one strip part are from each other. */
const film = (y: number, round: boolean, ground: (x: number, y: number) => number = eye) => {
  const m = tinselMeshes([line(y)], { sizeMm: 6, seed: 9, ...(round ? { round: true as const } : {}) }, 0.2, ground, 0), P = [...m.body.positions, ...m.hairs.positions];
  let on = 0;
  for (let i = 0; i < P.length; i += 3) if (Math.hypot(P[i], P[i + 1]) < 5.8 && P[i + 2] < ground(P[i], P[i + 1]) + 0.1) on++;
  return { on, all: P.length / 3, P };
};

it('a stem close beside an eye keeps its film off it; before, much of it lay on top', () => {
  for (const y of [6.8, 7.5, 8.3]) {
    const was = film(y, false), now = film(y, true);
    expect(now.all).toBe(was.all); // (not a strip less)
    expect(was.on, `${y}`).toBeGreaterThan(25);
    expect(now.on, `${y}`).toBeLessThan(0.08 * was.on);
  }
});
it('no strip is torn or drawn long by it', () => {
  const longest = (P: number[]): number => { let m = 0; for (let i = 0; i < P.length; i += 12) m = Math.max(m, Math.hypot(P[i] - P[i + 6], P[i + 1] - P[i + 7], P[i + 2] - P[i + 8])); return m; };
  expect(longest(film(7.5, true).P)).toBeLessThan(1.6 * longest(film(40, true).P));
});
it('on the card, over a low sheet and over the eye itself it lies as before, to the bit', () => {
  const sheet = (x: number): number => (x > 2 ? 0.7 : 0.3);
  for (const [y, ground] of [[40, eye], [0, sheet], [0, () => 3.7]] as const) expect(film(y, true, ground).P).toEqual(film(y, false, ground).P);
});
it('only new tinsel does it; the mark is saved, and a card with an older stem is told', () => {
  expect((['tinsel', 'pipe'] as const).map((yarn) => createCraftLayer('yarn', 0, 0, { yarn }).stemV)).toEqual([2, 1]);
  const p = createProject(), l = createCraftLayer('yarn', 100, 100, { yarn: 'tinsel', path: [[-50, 0], [50, 0]] }), old = { ...l, stemV: 1 as const };
  expect(unpackProject(packProject({ ...p, layers: [l, old, { ...l, yarn: 'pipe' }] }, [])).project.layers.map((q) => (q as CraftLayer).stemV)).toEqual([2, 1, undefined]);
  expect(olderLook({ ...p, layers: [old] }).items.map((i) => i.id)).toContain('stemRound');
  expect(olderLook({ ...p, layers: [l] }).items.map((i) => i.id)).not.toContain('stemRound');
  expect((toNewestLook({ ...p, layers: [old] }).layers[0] as CraftLayer).stemV).toBe(2);
});
