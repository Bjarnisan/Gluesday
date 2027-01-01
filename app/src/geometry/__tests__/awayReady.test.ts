/** The distance to an outline: made in steps beforehand, it gives the numbers it gives when the first of them is asked for. */
import { expect, it } from 'vitest';
import { distanceTo } from '../cutAway';
import type { Ring } from '../polygon';

it('is the same made in steps', () => {
  const ring: Ring = Array.from({ length: 90 }, (_, i) => { const r = 20 + 4 * Math.sin(i), a = (i * Math.PI) / 45; return [30 + r * Math.cos(a), 30 + r * Math.sin(a)]; });
  const one = distanceTo([ring], 12), steps = distanceTo([ring], 12);
  let n = 0;
  for (const _ of steps.ready()) n++;
  expect(n).toBeGreaterThan(3);
  expect([...steps.ready()]).toEqual([]);
  for (let y = -8; y < 70; y += 1.7) for (let x = -8; x < 70; x += 1.3) expect(steps(x, y)).toBe(one(x, y));
  // (asked in the middle of it: the one that was asked for stays)
  const half = distanceTo([ring], 12), on = half.ready();
  on.next();
  const d = half(31, 12);
  for (const _ of on);
  expect(half(31, 12)).toBe(d);
  expect([...distanceTo([]).ready()]).toEqual([]);
});
