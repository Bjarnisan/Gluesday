/**
 * Cards that are built by turns, a step of one and a step of the other, come out as each does alone. What a build keeps on its builder is put back after every pause
 * (build.ts pause), and what is kept for the card made last (life.ts: its slow waves) is held on to over a pause.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createCraftLayer } from '../../../craftbox/model';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project, ShapeLayer } from '../../../model/types';
import { LIFE } from '../../../raytrace/shape/life';
import type { RenderInput } from '../../../render/contracts';
import { finish } from '../../../util/steps';
import { buildScene3D, SceneBuilder, type Scene3D } from '..';

let build: (p: Project) => Promise<RenderInput>;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  build = async (p) => (await E.engine.renderInputs([p]))[0];
}, 120_000);

/** Three sheets that lap, on a card so thick, and over a cord: which sheets lie over one is something a build keeps in hand. */
function card(id: string, thicknessMm: number, cord = false): Project {
  const made = createProject({ dpi: 100 }), MM = 100 / 25.4, p: Project = { ...made, id, background: { ...made.background, paper: { ...made.background.paper, thicknessMm } } };
  p.layers = [0, 1, 2].map((i) => {
    const s = createShapeLayer(p, 'rect', '#c33') as ShapeLayer;
    return { ...s, id: `${id}${i}`, seed: 5 + i, width: 40 * MM, height: 30 * MM, transform: { ...s.transform, x: (40 + 15 * i) * MM, y: 50 * MM, rotation: 3 * i } } as ShapeLayer;
  });
  if (cord) p.layers.unshift({ ...createCraftLayer('yarn', 10 * MM, 50 * MM, { yarn: 'cord', sizeMm: 2.6, color: '#d9c9a3', seed: 5, path: Array.from({ length: 60 }, (_, k): [number, number] => [1.5 * k * MM, 2 * Math.sin(k / 9) * MM]) }), id: `${id}-cord` });
  return p;
}
const same = (a: Scene3D, b: Scene3D): void => {
  expect(a.sheets.length).toBe(b.sheets.length);
  a.sheets.forEach((q, k) => expect(q.mesh.position, `${q.layerId} ${q.kind}`).toEqual(b.sheets[k].mesh.position));
};

type Kept = { hand(): object };
describe('two cards built by turns', () => {
  it.each([['a photo', true], ['3D paper', false]] as const)('whatever step of one the other comes in at, one builder goes on with what it had, in %s', async (_, photo) => {
    const opts = photo ? { photo: LIFE } : {}, mine = await build(card('c', 0.3, true)), other = new SceneBuilder(), one = new SceneBuilder(), work = one.buildSteps(mine, opts);
    other.build(await build(card('d', 0.9)), opts);
    const theirs = (other as unknown as Kept).hand();
    let r = work.next(), steps = 0;
    for (; !r.done; r = work.next()) Object.assign(one, theirs), steps++;
    expect(steps).toBeGreaterThan(20);
    same(r.value, buildScene3D(mine, opts));
  }, 120_000);

  it('each keep their own slow waves, whatever step the other comes in at', async () => {
    const mine = card('a', 0.3), other = card('b', 0.3), [W, H] = [mine.canvas.widthPx, mine.canvas.heightPx].map((v) => (v * 25.4) / 100);
    const whole = (p: Project) => finish(LIFE.kept(p, W, H))!, at = (k: { slow?: (x: number, y: number) => number }): number[] => Array.from({ length: 40 }, (_, i) => k.slow!(3 + 3.3 * i, -4 - 2.2 * i));
    whole(other);
    const alone = at(whole(mine));
    expect(at(whole(other))).not.toEqual(alone);
    for (let stop = 1, more = true; more; stop++) {
      whole(other);
      const work = LIFE.kept(mine, W, H);
      let r = work.next(), n = 1;
      for (; !r.done && n < stop; n++) r = work.next();
      more = !r.done;
      if (!r.done) whole(other);
      while (!r.done) r = work.next();
      expect(at(r.value!), `the other came after step ${stop}`).toEqual(alone);
    }
  }, 120_000);
});
