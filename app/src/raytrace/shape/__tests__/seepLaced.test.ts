import { describe, expect, it } from 'vitest';
import { needleShape } from '../../../craftbox/holes';
import { lacedPokes } from '../../../craftbox/lacedPoke';
import { seepReach, seepSpots } from '../../../craftbox/seep';
import { yarnLines } from '../../../craftbox/sprites';
import { squeezedGlue } from '../squeezed';
import { laidLines } from '../yarn';

const PPM = 8;
const spec = (skill: number, v?: 2) => ({ kind: 'yarn' as const, x: 0, y: 0, sizeMm: 3, color: '#b3262c', seed: 7, skill, yarn: 'wool' as const, ...(v && { v }), path: [[-30 * PPM, 0], [30 * PPM, 0]] as [number, number][] });
const bodies = (skill: number, v?: 2) => squeezedGlue(laidLines(yarnLines(spec(skill, v), PPM), 3, (x, y) => [x + 50, y + 30]), 3, 7, (x, y) => [x, y], () => 0, 100, 60);

describe('white glue under new yarn: a thin line that comes out here and there and dries clear', () => {
  it('comes out more often and farther at Daycare than at Kindergarten, and not at all from a God-like hand', () => {
    const [day, kinder, god] = [1, 0.75, 0].map((slop) => seepSpots(120, 60, slop, 7));
    expect(day.length).toBeGreaterThan(kinder.length);
    expect(kinder.length).toBeGreaterThan(0);
    expect(god).toEqual([]);
    const far = (list: typeof day): number => list.reduce((s, q) => s + q.much, 0) / list.length;
    expect(far(day)).toBeGreaterThan(far(kinder));
    // (beyond the yarn's own half width, but no puddle)
    for (const q of day) expect([seepReach(q, 0), Math.max(...Array.from({ length: 99 }, (_, i) => seepReach(q, i / 100))) < 2.4]).toEqual([0, true]);
  });

  it('is clear dried glue in a photo of a new piece; a piece of before keeps its wet white one', () => {
    const now = bodies(0, 2), was = bodies(0);
    expect(now.length).toBeGreaterThan(0);
    expect(new Set(now.map((g) => g.look))).toEqual(new Set(['pva']));
    expect(was.length).toBeGreaterThan(0);
    expect(new Set(was.map((g) => g.look))).toEqual(new Set(['milk']));
    expect(bodies(1, 2)).toEqual([]);
  });
});

describe('the laced holes of a careless hand are holes of version 2', () => {
  const holes = (skill: number) => [needleShape(2.4, skill, 5, 0.6)];

  it('makes one for each careless needle hole, about as wide, and none from a Weekend crafter up', () => {
    const [made] = lacedPokes(holes(0), 1, 9);
    expect([made.poke.f, made.poke.t]).toEqual([2, 'awl']);
    expect(made.poke.d).toBeGreaterThan(1.8);
    expect(made.poke.d).toBeLessThan(3.4);
    expect(made.poke.s).toBeLessThan(lacedPokes(holes(0.25), 0.5, 9)[0].poke.s);
    expect(lacedPokes(holes(0.5), 0, 9)).toEqual([]);
  });
});
