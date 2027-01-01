/**
 * The sheets of a photo laid by workers and the page together (sceneBeside.ts, three/scene3d/apart.ts, abreast.ts): the scene is the one the page makes
 * alone, to the bit, whoever lays what and whichever comes back first; where a worker falls over or none can start; and when a piece is moved.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { everyKind } from '../../../harness/scenes/everyKind';
import { createCraftLayer } from '../../../craftbox/model';
import { paperOver } from '../../../craftbox/underPaper';
import { createShapeLayer } from '../../../model/factory';
import type { Project } from '../../../model/types';
import type { RenderInput } from '../../../render/contracts';
import { SceneBuilder, type Scene3D } from '../../../three/scene3d';
import { sameBits } from '../../../three/scene3d/build';
import { cutOut, heightsAt, putBack } from '../../../three/scene3d/apart';
import { latticeUnder, makeGrid } from '../../../three/scene3d/heightfield';
import { memoryOf } from '../../memory';
import type { Workers } from '../beside';
import { laid } from '../lay.worker';
import { LIFE } from '../life';
import { sceneBeside, type SceneJob } from '../sceneBeside';
import { forgetSettled } from '../settled';

// (the grain of the paper under the pens is baked on a canvas, which node has none of)
vi.mock('../../../build/marks/tooth', () => ({ toothSampler: () => (x: number, y: number, o: { tooth: number }) => void (o.tooth = Math.sin(40 * x) * Math.cos(40 * y)) }));

let card: Project, input: RenderInput, moved: RenderInput, alone: Scene3D, movedAlone: Scene3D;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const { engine } = await import('../../../engine/Engine');
  engine.builder.setWorkers(false);
  card = await everyKind(false);
  // (a heap: torn, folded, of foil, burnt, each over the edge of the one before; and some by themselves)
  // (and a cord that one of them is glued on over)
  card.layers.push(Object.assign(createCraftLayer('yarn', card.canvas.widthPx * 0.9, card.canvas.heightPx * 0.8, { yarn: 'cord' }), { id: 'cord', seed: 9 }));
  const tools = ['scissors', 'torn', 'folded', 'burned', 'knife', 'torn', 'scissors', 'pinking', 'scissors'] as const;
  tools.forEach((tool, i) => {
    const l = createShapeLayer(card, i & 1 ? 'heart' : 'star', '#2f7d4f');
    Object.assign(l, { id: `heap-${i}`, seed: 70 + i, look: { ...l.look, cut: { ...l.look.cut, tool }, ...(i === 6 ? { paper: { ...l.look.paper, type: 'foil' } } : {}) } });
    // (stuck down by a messy hand: smears beside the piece, films that the next one of the heap lies on)
    l.look.glue = { ...l.look.glue, type: 'glue-stick', mess: 1, amount: 1 };
    l.transform.x = card.canvas.widthPx * (i < 6 ? 0.3 + 0.04 * i : 0.2 + 0.1 * i);
    l.transform.y = card.canvas.heightPx * (i < 6 ? 0.4 : 0.8);
    card.layers.push(l);
  });
  for (const l of card.layers) await engine.builder.ensure(card, l);
  input = engine.renderInput(card);
  if (!paperOver(input.layers, input.layers.find((l) => l.layer.id === 'cord')!, card.canvas.dpi / 25.4)?.pieces.length) throw new Error('no paper over the cord');
  const other = structuredClone(card);
  other.layers.find((l) => l.id === 'heap-2')!.transform.x += 12;
  for (const l of other.layers) await engine.builder.ensure(other, l);
  moved = engine.renderInput(other);
  alone = new SceneBuilder().build(input, { photo: LIFE });
  const at = alone.sheets.findIndex((q) => q.kind === 'film' && q.layerId === 'heap-1');
  if (at < 0 || !alone.sheets.slice(at).some((q) => q.layerId === 'heap-3')) throw new Error('no film in the heap');
  const b = new SceneBuilder();
  b.build(input, { photo: LIFE });
  movedAlone = b.build(moved, { photo: LIFE });
}, 180000);
beforeEach(() => { forgetSettled(); waiting = []; asked = []; });

/** What was asked and is not answered. A worker answers when it is told to, or falls over at its nth question. */
let silent = false;
let waiting: (() => void)[] = [], asked: { lay?: string; known: number }[] = [];
function pretend(failAt = Infinity): Worker {
  const w = { told: null as ((e: unknown) => void) | null, onerror: null as (() => void) | null, gone: false, terminate() { this.gone = true; },
    // (it says that it is there as soon as somebody listens; `silent`: it never does)
    set onmessage(f: (e: unknown) => void) { this.told = f; if (!silent) f({ data: { ready: true } }); },
    postMessage({ id, job }: { id: number; job: SceneJob }, give: ArrayBuffer[]) {
      // (as a real one: what it is given is gone from here, and nothing may be a function)
      const own = structuredClone(job, { transfer: give }), bad = asked.push('lay' in job ? { lay: job.lay.id, known: own && 'lay' in own ? own.lay.settled.length : 0 } : { known: 0 }) >= failAt;
      waiting.push(() => {
        if (this.gone) return;
        if (bad) return this.onerror?.();
        const got = laid(own);
        this.told?.({ data: { id, got: structuredClone(got, { transfer: memoryOf(got) }) } });
      });
    } };
  return w as unknown as Worker;
}
/** Runs it as the photo does. `pick`: what is answered next when the page can do no more; `eager`: one is answered at every stop besides. */
function built(beside: Workers, pick: (n: number) => number, { eager = false, b = new SceneBuilder(), of = input } = {}): Scene3D {
  const steps = b.buildSteps(of, { photo: LIFE, beside });
  for (let idle = 0; ; ) {
    const r = steps.next();
    if (r.done) return beside.close(), r.value;
    const stuck = beside.waits && !beside.waits.done;
    if (stuck && !waiting.length && ++idle > 100) throw new Error('it waits for what nobody makes');
    if (waiting.length && (eager || stuck)) waiting.splice(pick(waiting.length), 1)[0]();
  }
}
const bare = (s: Scene3D): unknown => ({ version: s.version, top: s.topMm, sheets: s.sheets.map(({ id, mesh, meshVersion, materialVersion, creases }) => ({ id, mesh, meshVersion, materialVersion, creases })), solids: s.solids.map(({ id, mesh, meshVersion, above }) => ({ id, mesh, meshVersion, above })) });
const same = (a: Scene3D, b: Scene3D = alone): boolean => sameBits(bare(a), bare(b));

describe('sheets of a photo that workers and the page lay together', { timeout: 90000 }, () => {
  it('are the same to the bit, whether the last asked is answered first or all are answered at once', () => {
    expect(same(built(sceneBeside(2, () => pretend()), (n) => n - 1))).toBe(true);
    const ids = asked.map((a) => a.lay ?? '');
    // (the page had its share as well: it does not wait for those that nobody has begun)
    expect(ids.some((id) => id.startsWith('heap-'))).toBe(true);
    waiting = []; asked = [];
    forgetSettled();
    expect(same(built(sceneBeside(4, () => pretend()), () => 0, { eager: true }))).toBe(true);
    expect(asked.filter((a) => a.lay).length).toBeGreaterThan(8);
  });
  it('are laid by the page where a worker falls over, and where none can start', () => {
    expect(same(built(sceneBeside(2, () => pretend(3)), () => 0))).toBe(true);
    asked = []; waiting = [];
    forgetSettled();
    expect(same(built(sceneBeside(2, () => { throw new Error('no workers here'); }), () => 0))).toBe(true);
    expect(asked).toEqual([]);
  });
  it('are laid by the page while the workers are still loading', () => {
    silent = true;
    try {
      expect(same(built(sceneBeside(2, () => pretend()), () => 0))).toBe(true);
      expect(asked).toEqual([]);
    } finally {
      silent = false;
    }
  });
  it('are the same after a piece was moved, and only what lies about it is laid again', () => {
    const b = new SceneBuilder();
    built(sceneBeside(2, () => pretend()), () => 0, { eager: true, b });
    const before = asked.length;
    asked = []; waiting = [];
    let fetched: number;
    expect(same(built(sceneBeside(2, () => pretend()), (n) => n - 1, { eager: true, b, of: moved }), movedAlone)).toBe(true);
    expect(asked.length).toBeLessThan(before);
    // (for a few sheets nobody is fetched)
    asked = []; waiting = [];
    fetched = 0;
    expect(same(built(sceneBeside(2, () => (fetched++, pretend())), (n) => n - 1, { eager: true, b, of: moved }), movedAlone)).toBe(true);
    expect([asked.length, fetched]).toEqual([0, 0]);
  });
  it('know what settled before: a card that is built anew settles nothing again', () => {
    const was = built(sceneBeside(4, () => pretend()), () => 0, { eager: true });
    expect(asked.every((a) => !a.known)).toBe(true);
    const sheets = asked.filter((a) => a.lay).length;
    asked = []; waiting = [];
    expect(same(built(sceneBeside(4, () => pretend()), () => 0, { eager: true }), was)).toBe(true);
    // (those that lie on something and settle at all take it along)
    expect(asked.filter((a) => a.known > 0).length).toBeGreaterThan(sheets / 3);
  });
});

describe('a part of the lattice for a worker', () => {
  it('has the heights under a sheet where they were, at the edge of the card too, and says NaN beyond', () => {
    const g = makeGrid(-2, -30, 22, 2, 0, 0.5), other = g.z.map((_, k) => -k);
    g.z.forEach((_, k) => (g.z[k] = k));
    for (const b of [{ x0: 3.2, y0: -20.1, x1: 9.9, y1: -11.3 }, { x0: -5, y0: -40, x1: 3, y1: -25 }, { x0: 18, y0: -2, x1: 40, y1: 9 }]) {
      const c = cutOut(g, other, b), at = latticeUnder(g, b.x0, b.y0, b.x1, b.y1), z = heightsAt(c, c.ground, at), y = heightsAt(c, c.bare, at), whole = putBack(c);
      for (let j = 0, k = 0; j < at.h; j++) for (let i = 0; i < at.w; i++, k++) {
        const o = Math.min(g.h - 1, at.j0 + j) * g.w + Math.min(g.w - 1, at.i0 + i);
        if (z[k] !== g.z[o] || y[k] !== other[o] || whole.z[o] !== g.z[o]) expect.fail(`at ${i} ${j}`);
      }
      expect(whole.z.some((v) => v !== v)).toBe(true);
      expect(heightsAt(c, c.ground, { i0: c.i + c.w, j0: c.j, w: 2, h: 2 }).every((v) => v !== v || c.i + c.w >= g.w)).toBe(true);
    }
  });
});
