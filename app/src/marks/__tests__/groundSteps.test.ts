// The plan of what hands leave on a card looks at the outline and the colour of every piece first. On a full card that was one stop of the page, 22 to
// 35 ms, in the middle of whatever a hand was doing (a zoom). Counted as work (util/__tests__/workOf.ts), not timed.
import { expect, it } from 'vitest';
import type { RenderLayer } from '../../render/contracts';
import { createProject } from '../../model/factory';
import { counted } from '../../util/__tests__/workOf';

/** A card full of round pieces, each an outline of `points` points on a picture of 40 x 40 texels. */
function full(count: number, points: number): RenderLayer[] {
  const ring = Array.from({ length: points }, (_, i) => [20 + 18 * Math.cos((2 * Math.PI * i) / points), 20 + 18 * Math.sin((2 * Math.PI * i) / points)]), texels = 40 * 40 * 4;
  return Array.from({ length: count }, (_, n) => {
    const data = new Uint8Array(texels).fill(40 + n), fields = new Float32Array(texels).fill(3);
    const piece = { key: 'p', x: 0, y: 0, width: 40, height: 40, rings: [ring], albedo: { data, width: 40, height: 40 }, fields, paper: { id: 'construction' }, look: { paper: { printMode: 'none' } } };
    return { layer: { id: `l${n}`, kind: 'shape', seed: n }, built: { pieces: [piece] }, layerMatrix: [1, 0, 0, 0, 1, 0, 30 * (n % 12), 30 * Math.floor(n / 12), 1] } as unknown as RenderLayer;
  });
}

it('the pieces of a full card are looked at one by one, and it is the same as all at once', async () => {
  const project = createProject({ name: 'T' }), layers = full(150, 400);
  await counted(() => import('../ground'), ({ Ground }, workOf) => {
    const whole = workOf(() => new Ground(project, layers, 10)), steps = Ground.inSteps(project, layers, 10), each: number[] = [];
    let made: InstanceType<typeof Ground> | undefined;
    for (let over = false; !over; ) each.push(workOf(() => { const r = steps.next(); over = !!r.done; if (r.done) made = r.value; }));
    expect(made!.pieces).toHaveLength(150);
    expect(made!.pieces).toEqual(new Ground(project, layers, 10).pieces);
    expect(whole).toBeGreaterThan(150 * 400);
    // (of 150 pieces no step does more than two)
    expect(Math.max(...each) / whole, `${each.length} steps, the largest ${Math.max(...each)} of ${whole}`).toBeLessThan(2 / 150);
  });
}, 60_000);
