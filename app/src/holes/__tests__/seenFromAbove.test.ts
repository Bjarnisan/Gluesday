/** The outline of a hole (lightForm.ts outlineOf) is what no paper covers, seen from above; and in its picture the highest paper is what shows. */
import { expect, it } from 'vitest';
import { counted } from '../../util/__tests__/workOf';
import { pointInRing, type Ring } from '../../geometry/polygon';
import type { Poke, PokeTool } from '../../model/pokes';
import { COARSE, holeForm, type HoleForm, type Net } from '../form';
import { formStamp, outlineOf } from '../lightForm';

const poke = (t: PokeTool, d: number, s: number, n: number): Poke => ({ x: 0, y: 0, d, t, s, n, f: 2 });
const form = (q: Poke): HoleForm => holeForm(q, { thickMm: 0.3, roomMm: 0.7, grain: { angle: 0.3, strength: 0.5 }, fibreMm: 0.8, fuzz: 1 }, COARSE);
/** What is highest of the nets over a spot, asked triangle by triangle: 0 the front of the sheet, 1 its torn or cut side, 2 its back; null: nothing is there. */
function highest(f: HoleForm, x: number, y: number): number | null {
  let top = -Infinity, is: number | null = null;
  const net = ({ cols, rows, pos }: Net, kind: number): void => {
    const tri = (a: number, b: number, c: number): void => {
      const [ax, ay, bx, by, cx, cy] = [a, b, c].flatMap((v) => [pos[3 * v], pos[3 * v + 1]]), two = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(two) < 1e-12) return;
      const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / two, q = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / two;
      if (v < -1e-6 || q < -1e-6 || v + q > 1 + 1e-6) return;
      const z = (1 - v - q) * pos[3 * a + 2] + v * pos[3 * b + 2] + q * pos[3 * c + 2];
      if (z > top) (top = z), (is = kind);
    };
    for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < cols; i++) { const n = (i + 1) % cols, a = j * cols + i, b = j * cols + n; tri(a, a + cols, b); tri(b, a + cols, b + cols); }
  };
  for (const p of f.dot ? [f, f.dot] : [f]) net(p.front, 0), net(p.back, 2), net(p.side, 1);
  return is;
}

it.each([['pin', 0.9, 0.5, 3], ['awl', 2.2, 0.2, 5], ['awl', 2.2, 1, 6], ['pencil', 4.5, 0.5, 7], ['punch', 6, 0, 8]] as const)('%s of %f mm at skill %f: open where no paper is', (t, d, s, n) => {
  const f = form(poke(t, d, s, n * 48271)), ring = outlineOf(f) as Ring, far = Math.max(...ring.map(([x, y]) => Math.hypot(x, y))), N = 24;
  let other = 0, all = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = far * ((2 * (i + 0.5)) / N - 1), y = far * ((2 * (j + 0.5)) / N - 1);
    // (the ring is the largest opening; a slit beside it is none of it)
    if (!pointInRing(x, y, ring)) continue;
    all++;
    if (highest(f, x, y) !== null) other++;
  }
  expect(all).toBeGreaterThan(60);
  expect(other / all).toBeLessThan(0.06);
});

it.each([['awl', 2.2, 5, 7], ['pencil', 4.5, 7, 11]] as const)('the picture of %s of %f mm shows the paper that is on top', (t, d, n, step) => {
  // (at 45 texels a mm each is asked at its middle; no loose fibres, which are laid over it afterwards)
  const q = poke(t, d, 0.2, n * 48271), f = { ...form(q), fibres: [] }, k = 45, w = Math.ceil(2.2 * f.r * 1.3 * k), { core } = formStamp(q, f, outlineOf(f), 0.7, w, w, w / 2, w / 2, [k, 0, 0, k]), seen = [0, 0, 0];
  let wrong = 0;
  for (let y = 3; y < w; y += step) for (let x = 3; x < w; x += step) {
    const is = highest(f, (x + 0.5 - w / 2) / k, (y + 0.5 - w / 2) / k);
    if (is === null) continue;
    seen[is]++;
    if (Math.abs(core[y * w + x] - [0, 0.92, 0.6][is]) > 1e-6) wrong++;
  }
  expect(Math.min(...seen.slice(0, 2))).toBeGreaterThan(5);
  // (where two of them meet, rounding may take the other)
  expect(wrong).toBeLessThan(0.01 * (seen[0] + seen[1] + seen[2]));
});

// (the last test of the file: util/__tests__/workOf.ts)
it('for its outline it is only asked whether there is paper, once at each spot', async () => {
  const f = form(poke('awl', 2.2, 0.5, 48271));
  await counted(() => import('../lightForm'), (m, workOf) => {
    // (1.75 million when written; 3.1 when every triangle asked every spot again, and how it leans)
    expect(workOf(() => m.outlineOf(f))).toBeLessThan(1.95e6);
  });
});
