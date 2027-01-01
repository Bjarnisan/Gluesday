/** The count that stands in for a clock (workOf.ts): the same every time, and as many times more as there is more to do. */
import { expect, it } from 'vitest';
import { counted } from './workOf';

it('counts the rounds of loops: the same each time, and as many times more as there is more to do', async () => {
  const rings = (n: number): [number, number][][] => [Array.from({ length: n }, (_, i) => [50 + 40 * Math.cos((2 * Math.PI * i) / n), 50 + 40 * Math.sin((2 * Math.PI * i) / n)])];
  const first = await counted(() => import('../../geometry/polygon'), ({ area }, workOf) => [1000, 1000, 2000].map((n) => { const [r] = rings(n); return workOf(() => area(r)); }));
  expect(first[0]).toBe(first[1]);
  expect(first[0]).toBeGreaterThanOrEqual(1000);
  expect(first[2] / first[0]).toBeGreaterThan(1.9);
  expect(first[2] / first[0]).toBeLessThan(2.1);
  // (read anew, the same again; and what is not ours is not counted)
  expect(await counted(() => import('../../geometry/polygon'), ({ area }, workOf) => { const [r] = rings(1000); return [workOf(() => area(r)), workOf(() => [3, 1, 2].sort())]; })).toEqual([first[0], 0]);
});
