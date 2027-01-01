/** What a lamp gives a white sheet, asked at kept spots of it (light.ts spotsOf): the very sum that one makes who works each of them out. */
import { expect, it } from 'vitest';
import { mulberry32 } from '../../../util/random';
import { counted } from '../../../util/__tests__/workOf';
import type { RtLight, V3 } from '../../scene';
import { flatOf, glow, SHAPE } from '../light';
import { seenOf } from '../places/shade';

const r = mulberry32(4), some = (k: number): V3 => [(r() - 0.5) * k, (r() - 0.5) * k, (r() - 0.5) * k];
const lamp = (shape: number): RtLight => { const [x, y, z] = some(2000); return { center: [x, y, 100 + Math.abs(z)], u: some(400), v: some(400), dir: some(2), radiance: [1, 1, 1], shape } as unknown as RtLight; };
/** The same, spot by spot. */
function plain(l: RtLight, p: V3, n: V3, N: number, askew: boolean): number {
  let e = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = (askew ? ((i + 0.5) / N + (j * 0.618) / N) % 1 : (i + 0.5) / N) * 2 - 1, b = (askew ? ((j + 0.5) / N + (i * 0.618) / N) % 1 : (j + 0.5) / N) * 2 - 1;
    const d = [0, 1, 2].map((k) => l.center[k] + l.u[k] * a + l.v[k] * b - p[k]), r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const c = Math.max(0, d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) * Math.max(0, -(d[0] * l.dir[0] + d[1] * l.dir[1] + d[2] * l.dir[2]));
    e += (glow(l.shape ?? 0, a, b) * c) / (r2 * r2);
  }
  return (e * 4 * Math.hypot(...l.u) * Math.hypot(...l.v)) / (N * N) / Math.PI;
}

it.each(Object.entries(SHAPE))('a lamp that is %s', (_, shape) => {
  for (let k = 0; k < 20; k++) {
    const l = lamp(shape), p = some(200), n = some(2), flat = plain(l, p, [0, 0, 1], 48, false), seen = plain(l, p, n, 14, true);
    expect(flatOf(l, p)).toBeCloseTo(flat, 12);
    expect(seenOf(l, p, [], n)).toBeCloseTo(seen, 12);
  }
});

// (the last test of the file: util/__tests__/workOf.ts)
it('how bright a spot of a lamp is, is found out once for each kind of lamp', async () => {
  await counted(() => import('../light'), (m, workOf) => {
    const one = lamp(m.SHAPE.window), first = workOf(() => m.flatOf(one, [0, 0, 0]));
    expect(workOf(() => m.flatOf({ ...one, center: [300, 200, 900] }, [5, 0, 0]))).toBeLessThan(0.5 * first);
  });
});
