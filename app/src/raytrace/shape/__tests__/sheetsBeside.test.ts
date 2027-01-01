/**
 * The sheets of a photo made by workers and the page together (sheetsBeside.ts, crew.ts, sheetWork.ts): the scene is the one the page makes alone, to
 * the bit, whoever makes what and whichever answers first; and where a worker falls over, or none can start, the page does it.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { ShapeLayer } from '../../../model/types';
import { SceneBuilder, type Scene3D } from '../../../three/scene3d';
import { sameBits } from '../../../three/scene3d/build';
import { setSeededRandom } from '../../../util/random';
import { finish } from '../../../util/steps';
import { fromScene3D, fromScene3DSteps, type AdapterOptions } from '../../fromScene3d';
import { letGo, memoryOf, ownCopy, resized } from '../../memory';
import type { RtScene } from '../../scene';
import { crew } from '../crew';
import { LIFE } from '../life';
import { makers, sheetsBeside, type SheetsBeside } from '../sheetsBeside';
import { sheetWork, type SheetAsk } from '../sheetWork';

const options = (sc: Scene3D): AdapterOptions => ({ quality: 'photo', ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: sc.widthMm, height: sc.heightMm }, seed: 1 });
/** The same scene as if nobody had made its sheets before: what is kept is known by these objects. */
const anew = (sc: Scene3D): Scene3D => ({
  ...sc,
  sheets: sc.sheets.map((s) => ({ ...s, mesh: { ...s.mesh }, material: { ...s.material, albedo: s.material.albedo && { ...s.material.albedo }, fields: s.material.fields && { ...s.material.fields } } })),
});

let scene: Scene3D, alone: RtScene;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const { engine } = await import('../../../engine/Engine');
  engine.builder.setWorkers(false);
  setSeededRandom(1);
  const p = createProject({ dpi: 100 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'sheets-beside';
  const piece = (id: string, kind: 'rect' | 'star' | 'heart', x: number, y: number, seed: number, tool: 'burned' | 'scissors' | 'torn'): ShapeLayer => {
    const l = createShapeLayer(p, kind, '#c03028') as ShapeLayer;
    return { ...l, id, seed, width: 0.25 * W, height: 0.25 * W, transform: { ...l.transform, x: x * W, y: y * H, scale: 1, rotation: 0 }, look: { ...l.look, cut: { ...l.look.cut, tool } } };
  };
  p.layers = [piece('burnt', 'rect', 0.3, 0.3, 7, 'burned'), piece('torn', 'heart', 0.4, 0.4, 8, 'torn'), piece('cut', 'star', 0.7, 0.4, 9, 'scissors'), piece('burnt too', 'heart', 0.6, 0.7, 10, 'burned'), piece('torn too', 'rect', 0.3, 0.7, 11, 'torn')];
  setSeededRandom(null);
  for (const l of p.layers) await engine.builder.ensure(p, l);
  scene = new SceneBuilder().build(engine.renderInput(p), { photo: LIFE });
  alone = fromScene3D(anew(scene), options(scene));
}, 120000);

/** What was asked and is not answered yet. A worker answers when it is told to, or falls over at its nth question. */
let waiting: (() => void)[] = [], asked: string[] = [];
function pretend(failAt = Infinity): Worker {
  const w = { onmessage: null as ((e: unknown) => void) | null, onerror: null as (() => void) | null, gone: false, terminate() { this.gone = true; },
    postMessage({ id, job }: { id: number; job: SheetAsk }, give: ArrayBuffer[]) {
      // (as a real one: what it is given is gone from here, and nothing may be a function)
      const own = structuredClone(job, { transfer: give }), bad = asked.push(job.sheet.id) >= failAt;
      waiting.push(() => {
        if (this.gone) return;
        if (bad) return this.onerror?.();
        const got = finish(sheetWork(own));
        this.onmessage?.({ data: { id, got: structuredClone(got, { transfer: memoryOf(got) }) } });
      });
    } };
  return w as unknown as Worker;
}
/** Runs it as the photo does. `pick`: which question is answered next, when the page can do no more; `eager`: one is answered at every stop besides. */
function made(beside: SheetsBeside, pick: (n: number) => number, eager = false): RtScene {
  waiting = []; asked = [];
  const steps = fromScene3DSteps(anew(scene), { ...options(scene), beside });
  for (let idle = 0; ; ) {
    const r = steps.next();
    if (r.done) return beside.close(), r.value;
    if (beside.waits && !waiting.length && ++idle > 100) throw new Error('it waits for what nobody makes');
    if (waiting.length && (eager || (beside.waits && !beside.waits.done))) waiting.splice(pick(waiting.length), 1)[0]();
  }
}

describe('sheets of a photo that workers and the page make together', { timeout: 60000 }, () => {
  it('are the same to the bit, whether the last asked is answered first or all are answered at once', () => {
    expect(sameBits(made(sheetsBeside(2, () => pretend()), (n) => n - 1), alone)).toBe(true);
    // (burnt, torn and cut ones, and the page had its share)
    expect(asked.some((id) => id.includes('burnt')) && asked.some((id) => id.includes('torn'))).toBe(true);
    expect(sameBits(made(sheetsBeside(3, () => pretend()), () => 0, true), alone)).toBe(true);
    expect(asked.length).toBeGreaterThan(4);
  });
  it('are made by the page where a worker falls over, and where none can start', () => {
    expect(sameBits(made(sheetsBeside(2, () => pretend(2)), () => 0), alone)).toBe(true);
    expect(sameBits(made(sheetsBeside(2, () => { throw new Error('no workers here'); }), () => 0), alone)).toBe(true);
    expect(asked).toEqual([]);
  });
  it('are made by the page while it waits: a slow worker holds up no more than what it has', () => {
    let held = 0;
    const beside = sheetsBeside(1, () => pretend()), steps = fromScene3DSteps(anew(scene), { ...options(scene), beside });
    waiting = []; asked = [];
    // (it never answers of its own accord: by the time the page has to wait it has made all that nobody had begun)
    for (let r = steps.next(); !r.done; r = steps.next()) if (beside.waits && !beside.waits.done) { held ||= asked.length; waiting.shift()!(); }
    expect(held).toBe(asked.length);
    expect(asked.length).toBeLessThanOrEqual(3);
  });
});

describe('a crew', () => {
  const worker = (log: number[]) => () => { const w = { onmessage: null as ((e: unknown) => void) | null, terminate() {}, postMessage: ({ id, job }: { id: number; job: number }) => void (log.push(job), setTimeout(() => w.onmessage?.({ data: { id, got: 2 * job } }))) }; return w as unknown as Worker; };
  it('has few jobs on their way, by number and by size, and makes each only when it goes', async () => {
    const log: number[] = [], c = crew<number, number>(1, worker(log)), ready: number[] = [], add = (job: number, bytes: number) => c.add(() => (ready.push(job), { job }), bytes);
    const small = [1, 2, 3, 4, 5].map((k) => add(k, 10)), first = log.slice();
    expect(first).toEqual([1, 2]);
    expect(ready).toEqual(first);
    // (the page takes one that nobody has begun; one that is on its way it cannot have)
    expect([c.take(small[4]), c.take(small[4]), c.take(small[0])]).toEqual([true, false, false]);
    c.waits = small[3];
    await c.there();
    expect(small.map((t) => t.got)).toEqual([2, 4, 6, 8, null]);
    const large = crew<number, number>(1, worker((log.length = 0, log)));
    for (const k of [6, 7]) large.add(() => ({ job: k }), 8e6);
    expect(log).toEqual([6]);
    large.close();
    c.close();
  });
  it('lets nobody wait for ever when it is closed', async () => {
    const c = crew<number, number>(1, () => ({ terminate() {}, postMessage() {} }) as unknown as Worker);
    c.waits = c.add(() => ({ job: 1 }), 1);
    const w = c.there();
    c.close();
    await w;
  });
  it('sends its workers home when nothing more comes, each after its last job, and fetches them again for the next', async () => {
    const log: number[] = [], gone: number[] = [];
    let made = 0;
    const c = crew<number, number>(2, () => { const n = ++made, w = worker(log)(); w.terminate = () => void gone.push(n); return w; });
    c.warm();
    expect(made).toBe(2);
    const t = c.add(() => ({ job: 1 }), 1);
    c.noMore();
    // (the one that has nothing to do goes at once)
    expect(gone).toEqual([2]);
    c.waits = t;
    await c.there();
    expect([t.got, gone]).toEqual([2, [2, 1]]);
    const u = (c.waits = c.add(() => ({ job: 5 }), 1));
    await c.there();
    expect([u.got, made]).toEqual([10, 4]);
    c.close();
  });
  it('has one worker on up to four cores and on the battery, else two', () => {
    expect([1, 4, 6, 32].map((n) => makers(n, false))).toEqual([1, 1, 2, 2]);
    expect(makers(32, true)).toBe(1);
  });
});

describe('memory that is handed on', () => {
  it('grows and shrinks a list with all that is in it, also where a browser cannot move memory', () => {
    const of = (): Float32Array => Float32Array.from([1, 2, 3, 4]), plain = of();
    Object.defineProperty(plain.buffer, 'transfer', { value: undefined });
    for (const a of [of(), plain]) {
      const big = resized(a, 6);
      expect([...big]).toEqual([1, 2, 3, 4, 0, 0]);
      expect([...resized(big, 3)]).toEqual([1, 2, 3]);
    }
    // (a part of a larger list: the rest of that is somebody else's)
    const whole = of(), part = resized(whole.subarray(1, 3), 4);
    expect([[...part], [...whole]]).toEqual([[2, 3, 0, 0], [1, 2, 3, 4]]);
    expect([...resized(whole.subarray(0, 2), 3)]).toEqual([1, 2, 0]);
  });
  it('copies a job once, a list that stands in it twice as one, and leaves its own alone', () => {
    const a = new Float32Array([1, 2, 3]), job = { x: a, deep: [{ y: a, n: 5, no: null }], part: a.subarray(1) }, own = ownCopy(job), give = memoryOf(own);
    expect(own).toEqual(job);
    expect([own.x === own.deep[0].y, own.x === a, give.length]).toEqual([true, false, 2]);
    letGo(own);
    letGo(own);
    expect([own.x.length, a.length]).toEqual([0, 3]);
  });
});
