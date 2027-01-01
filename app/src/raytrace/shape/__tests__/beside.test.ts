/**
 * A photo's sheets settled in workers, side by side (beside.ts, three/scene3d/abreast.ts): the scene is the one made one after the other, whichever
 * worker answers first; what settled is known the next time; and without workers, or when one falls over, the page does it.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { everyKind } from '../../../harness/scenes/everyKind';
import { createShapeLayer } from '../../../model/factory';
import type { RenderInput } from '../../../render/contracts';
import { SceneBuilder, type Scene3D } from '../../../three/scene3d';
import { sameBits } from '../../../three/scene3d/build';
import { finish } from '../../../util/steps';
import { forgetSettled, settleBeside, settledBytes, settlers, type Workers } from '../beside';
import { LIFE } from '../life';
import { rest, type Plate } from '../plate';

// (the grain of the paper under the pens is baked on a canvas, which node has none of)
vi.mock('../../../build/marks/tooth', () => ({ toothSampler: () => (x: number, y: number, o: { tooth: number }) => void (o.tooth = Math.sin(40 * x) * Math.cos(40 * y)) }));

let input: RenderInput, alone: Scene3D;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const { engine } = await import('../../../engine/Engine');
  engine.builder.setWorkers(false);
  const p = await everyKind(false);
  // (a heap of pieces, each on the one before, and some that lie by themselves)
  for (let i = 0; i < 9; i++) {
    const l = createShapeLayer(p, i & 1 ? 'heart' : 'star', '#2f7d4f');
    Object.assign(l, { id: `heap-${i}`, seed: 70 + i });
    l.transform.x = p.canvas.widthPx * (i < 6 ? 0.3 + 0.04 * i : 0.2 + 0.1 * i);
    l.transform.y = p.canvas.heightPx * (i < 6 ? 0.4 : 0.8);
    p.layers.push(l);
  }
  for (const l of p.layers) await engine.builder.ensure(p, l);
  input = engine.renderInput(p);
  alone = new SceneBuilder().build(input, { photo: LIFE });
}, 120000);
beforeEach(forgetSettled);

/** A worker that answers when it is told to (`waiting`), or falls over at its nth question. */
let waiting: (() => void)[] = [], asked = 0;
function pretend(failAt = Infinity): Worker {
  const w = { onmessage: null as ((e: unknown) => void) | null, onerror: null as (() => void) | null, gone: false, terminate() { this.gone = true; },
    postMessage({ id, p, rounds }: { id: number; p: Plate; rounds: number[] }) {
      const bad = ++asked >= failAt, own = structuredClone(p);
      waiting.push(() => {
        if (this.gone) return;
        if (bad) return this.onerror?.();
        finish(rest(own, rounds));
        this.onmessage?.({ data: { id, z: own.z } });
      });
    } };
  return w as unknown as Worker;
}
/** Runs it as the photo does. `pick`: which of the questions under way is answered next, when the page can do no more. */
function built(beside: Workers, pick: (n: number) => number): { scene: Scene3D; most: number } {
  const steps = new SceneBuilder().buildSteps(input, { photo: LIFE, beside });
  let most = 0;
  for (;;) {
    const r = steps.next();
    if (r.done) return { scene: r.value, most };
    most = Math.max(most, waiting.length);
    if (beside.waits && !beside.waits.done) waiting.splice(pick(waiting.length), 1)[0]();
  }
}
const bare = (s: Scene3D): unknown => ({ version: s.version, top: s.topMm, sheets: s.sheets.map(({ id, mesh, meshVersion, materialVersion }) => ({ id, mesh, meshVersion, materialVersion })), solids: s.solids.map(({ id, mesh, above, meshVersion }) => ({ id, above, meshVersion, position: mesh.position })) });

describe('sheets of a photo that settle side by side', () => {
  it('are the same to the bit, though the last asked is answered first', () => {
    waiting = []; asked = 0;
    const { scene, most } = built(settleBeside(3, () => pretend()), (n) => n - 1);
    expect(most).toBeGreaterThan(2);
    expect(sameBits(bare(scene), bare(alone))).toBe(true);
  }, 60000);
  it('are done on the page where a worker falls over, and known the next time: nothing is asked again', () => {
    waiting = []; asked = 0;
    expect(sameBits(bare(built(settleBeside(2, () => pretend(4)), (n) => n >> 1).scene), bare(alone))).toBe(true);
    expect(settledBytes()).toBeGreaterThan(0);
    asked = 0;
    expect(sameBits(bare(built(settleBeside(2, () => pretend()), () => 0).scene), bare(alone))).toBe(true);
    expect(asked).toBe(0);
    forgetSettled();
    expect(settledBytes()).toBe(0);
  }, 60000);
  it('are asked of nobody where no worker can start', () => {
    const p: Plate = { w: 6, h: 5, cell: 0.4, z: new Float32Array(30).fill(1), low: new Float32Array(30), to: new Float32Array(30), hold: new Float32Array(30), press: 1e-3, limit: new Float32Array(30).fill(0.05) };
    const beside = settleBeside(2, () => { throw new Error('no workers here'); }), ask = beside.rest(p, [12]);
    expect([ask.done, ask.got]).toEqual([true, null]);
    beside.keep(ask, p.z);
    expect(beside.rest(p, [12]).got).toEqual(p.z);
    expect(beside.rest({ ...p, press: 2e-3 }, [12]).got).toBeNull();
  });
  it('leave two cores to the program, and take two workers at most on the battery', () => {
    expect([1, 2, 4, 6, 16].map((c) => settlers(c, false))).toEqual([1, 1, 2, 4, 4]);
    expect([1, 4, 16].map((c) => settlers(c, true))).toEqual([1, 2, 2]);
  });
});
