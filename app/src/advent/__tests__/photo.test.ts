/** Which doors of the calendar stand open in a photo, and how: the same every time, and none hides what is behind another. */
import { describe, expect, it } from 'vitest';
import type { DoorPlan } from '../layout';
import type { Engine } from '../../engine/Engine';
import { adventOf } from '../../model/advent';
import { createProject } from '../../model/factory';
import { calendarOf, leavesOf, leftOpen, openDoorsOf } from '../photo';

const door = (day: number, x: number, y: number, hinge: DoorPlan['hinge']): DoorPlan => ({ day, label: String(day), hinge, tilt: 0, at: [x + 10, y + 10], box: [x, y, x + 20, y + 20], poly: [[x, y], [x + 20, y], [x + 20, y + 20], [x, y + 20]] }) as unknown as DoorPlan;
const HINGES = ['left', 'right', 'top', 'bottom'] as const;
const doors = Array.from({ length: 24 }, (_, i) => door(i + 1, 25 * (i % 6), 25 * Math.floor(i / 6), HINGES[i % 4]));

describe('the doors of a calendar in a photo', () => {
  it('a door hangs on the side it says, and a double one opens to both sides from its middle', () => {
    for (const [i, h] of (['top', 'right', 'bottom', 'left'] as const).entries()) expect(leavesOf(door(1, 0, 0, h)).map((l) => l.hinge)).toEqual([i]);
    const [a, b] = leavesOf(door(1, 0, 0, 'double'));
    expect([a.poly[a.hinge][0], a.poly[(a.hinge + 1) % 4][0]]).toEqual([0, 0]);
    expect([b.poly[b.hinge][0], b.poly[(b.hinge + 1) % 4][0]]).toEqual([20, 20]);
    expect(Math.max(...a.poly.map((p) => p[0]))).toBe(10);
    expect(Math.min(...b.poly.map((p) => p[0]))).toBe(10);
  });

  it('a quarter of them stand open, the first days, the same ones each time', () => {
    const all = leftOpen(doors, 7, 0.5), open = all.filter((l) => l.open > 0.5).map((l) => l.day);
    expect(openDoorsOf(24)).toBe(6);
    expect(openDoorsOf(1)).toBe(1);
    expect(open).toEqual([1, 2, 3, 4, 5, 6]);
    expect(leftOpen(doors, 7, 0.5)).toEqual(all);
    expect(leftOpen(doors, 8, 0.5)).not.toEqual(all);
    for (const l of all) expect(l.open).toBeLessThan(2.6);
  });

  it('a shut door stands off a little after a clumsy knife, and not at all after a perfect one', () => {
    const shut = (skill: number): number => Math.max(...leftOpen(doors, 7, skill).filter((l) => l.day > 6).map((l) => l.open));
    expect(shut(0)).toBeGreaterThan(0.06);
    expect(shut(0)).toBeLessThan(0.14);
    expect(shut(0.6)).toBeLessThan(0.6 * shut(0));
    expect(shut(1)).toBe(0);
  });

  it('two takes of one calendar are the same scene, piece by piece, and another card has other pieces', async () => {
    const card = (id: string, seed: number) => { const p = createProject({ styleId: 'cutglue' }); return { ...p, id, layers: [], background: { ...p.background, imageAssetId: null }, advent: { ...adventOf(p), seed } } as typeof p; };
    // (no pieces on it: nothing asks the engine)
    const e = {} as Engine, kinds = new Set<string>();
    for (const seed of [1, 7, 23, 51, 90, 404]) {
      const p = card('p_one', seed), [a, b] = [await calendarOf(p, e), await calendarOf(structuredClone(p), e)];
      expect(a.back.layers.length).toBeGreaterThan(openDoorsOf(a.leaves.length));
      expect(b).toEqual(a);
      const ids = [...a.card.layers, ...a.back.layers].map((l) => l.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const l of a.back.layers) kinds.add(l.kind === 'shape' ? l.shape : l.kind);
      const other = await calendarOf({ ...p, id: 'p_two' }, e);
      expect(other.back.layers.map((l) => l.seed)).not.toEqual(a.back.layers.map((l) => l.seed));
    }
    // (snowflakes, baubles, stickers and slips were all among them)
    for (const k of ['snowflake', 'circle', 'text']) expect(kinds).toContain(k);
  });

  it('two that would swing into each other both stay up, and none lies over an open hole', () => {
    // (1 opens to the left, 2 to the right: away from each other. 3 opens to the right, over 4; 5 and 6 fall on the same spot)
    const some = [door(1, 100, 0, 'left'), door(2, 125, 0, 'right'), door(3, 0, 50, 'right'), door(4, 22, 50, 'top'), door(5, 0, 100, 'right'), door(6, 45, 100, 'left'), ...Array.from({ length: 18 }, (_, i) => door(7 + i, 30 * (i % 6), 200 + 30 * Math.floor(i / 6), 'top'))];
    for (let seed = 1; seed < 40; seed++) {
      const at = new Map(leftOpen(some, seed, 0.5).map((l) => [l.day, l.open]));
      expect(at.get(3)!).toBeLessThanOrEqual(1.6);
      expect(at.get(5)!).toBeLessThanOrEqual(1.35);
      expect(at.get(6)!).toBeLessThanOrEqual(1.35);
      expect(at.get(1)!).toBeGreaterThan(1.6);
    }
  });
});
