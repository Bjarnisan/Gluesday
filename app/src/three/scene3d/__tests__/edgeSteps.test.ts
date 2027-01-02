// A piece cut out with fire, in 3D paper: how ragged fire is (burn/rag.ts) and how far every spot is from the edge are worked out the first time they are
// asked, each in one go. That was inside one step of the sheet, and the page stood still for 45 to 75 and for 20 ms of a zoom over a card just opened.
// Counted as work (util/__tests__/workOf.ts), not timed.
import { expect, it } from 'vitest';
import type { Ring } from '../../../geometry/polygon';
import { counted } from '../../../util/__tests__/workOf';
import type { Mesh3D } from '../types';

/** A square sheet of `mm`, its lower left corner at 0, 0, in cells of 5 mm. */
function square(mm: number): Mesh3D {
  const n = mm / 5, position: number[] = [], index: number[] = [], at = (i: number, j: number): number => j * (n + 1) + i;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) position.push(5 * i, 5 * j, 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) index.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  return { position: Float32Array.from(position), normal: Float32Array.from(position, (_, k) => (k % 3 === 2 ? 1 : 0)), index: Uint32Array.from(index), groups: [{ part: 'front', start: 0, count: index.length }] } as unknown as Mesh3D;
}

it('what a burnt sheet asks first is made in small parts, and the sheet is the same as made at once', async () => {
  const mm = 60, ring: Ring = [[0, 0], [mm, 0], [mm, mm], [0, mm]];
  await counted(async () => ({ ...(await import('../burntSheet')), ...(await import('../edgeFire')), ...(await import('../../../burn/rag')), ...(await import('../../../geometry/cutAway')), ...(await import('../../../util/steps')) }), (m, workOf) => {
    const sheet = (): Generator<void, Mesh3D> => {
      const fire = m.edgeFire([ring]), mesh = square(mm);
      let lift: ReturnType<typeof m.edgeLift> | null = null;
      return m.thinSteps(mesh, fire, 0.25, { key: 'k', at: (x, y) => (lift ??= m.edgeLift(fire, m.boxOf(mesh), m.RIM_LIFT.piece, 'k')).at(x, y) });
    };
    const steps = sheet(), each: number[] = [];
    let made: Mesh3D | undefined;
    for (let over = false; !over; ) each.push(workOf(() => { const r = steps.next(); over = !!r.done; if (r.done) made = r.value; }));
    // (the whole of one of the two by itself; the other, the tile of 512 x 512, is several times as much)
    const field = workOf(() => m.distanceTo([ring], 8)(0, 0)), texels = m.RAG_N ** 2, most = Math.max(...each), said = `${each.length} steps, the largest ${each.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 4).map(([v, i]) => `${v} (${i})`).join(', ')}; the field alone ${field}`;
    expect(each.reduce((a, b) => a + b), said).toBeGreaterThan(texels);
    expect(most, said).toBeLessThan(field / 2);
    expect(made!.position).toEqual(m.finish(sheet()).position);
  });
}, 60_000);
