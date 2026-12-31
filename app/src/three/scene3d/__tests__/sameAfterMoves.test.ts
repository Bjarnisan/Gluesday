/**
 * The scene depends on the card alone, not on what was done before: pieces on hot glue are moved about and put back, and every mesh is
 * what a program just started makes of the same card, bit for bit. The hot glue is worked out as in the browser: asked for in workers,
 * quick first, slow after a quiet moment, the card built again whenever more has come. The workers are the real ones' code run in this
 * thread, each with modules of its own; only the two solvers that take seconds are stood in for by something plainly not the quick one.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { GlueLayer, Project, ShapeLayer } from '../../../model/types';
import type { Scene3D } from '..';

type Scope = { onmessage: ((e: { data: unknown }) => void) | null; postMessage(m: unknown): void };
type Ask = { id: number; job?: object; slow?: boolean; press?: { over?: true; above?: { slow?: boolean } } };
type Shaped = { height: Float32Array; by: string };
type Answer = { shape?: Shaped; pressed?: { part: { shape: Shaped }; over?: { top: Float32Array; base: Float32Array } } };
const g = globalThis as unknown as Record<string, unknown>;
g.requestAnimationFrame ??= () => 0;

const idle: Record<'hot' | 'map', Scope[]> = { hot: [], map: [] };
/** What is still being worked out; while `held`, slow jobs wait (a hand that goes on before they are through). */
let busy = 0, held = false;
const waiting: (() => void)[] = [];
class InPage {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror = null;
  private dead = false;
  private readonly kind: 'hot' | 'map';
  private readonly scope: Scope;
  constructor(url: unknown, private readonly o?: { name?: string }) {
    this.kind = String(url).includes('hotMap') ? 'map' : 'hot';
    this.scope = idle[this.kind].pop()!;
  }
  postMessage(m: Ask): void {
    if (held && this.o?.name === 'hot-glue-settle') return void waiting.push(() => this.dead || this.postMessage(m));
    const ask = structuredClone(m), slow = !!ask.slow || !!ask.press;
    busy++;
    setTimeout(() => {
      busy--;
      if (this.dead) return;
      ask.slow = false;
      if (ask.press?.above) ask.press.above.slow = false;
      const out: unknown[] = [];
      this.scope.postMessage = (r) => out.push(structuredClone(r));
      this.scope.onmessage!({ data: ask });
      for (const r of out as Answer[]) {
        const s = slow && (r.shape ?? r.pressed?.part.shape);
        if (s) { s.height.forEach((v, k) => (s.height[k] = 0.9 * v)); s.by = 'slow'; }
        const over = r.pressed?.over;
        if (s && over) over.top.forEach((_, k) => (over.top[k] = over.base[k] + s.height[k]));
        if (!this.dead) this.onmessage?.({ data: r });
      }
    }, 0);
  }
  terminate(): void {
    if (!this.dead) idle[this.kind].push(this.scope);
    this.dead = true;
  }
}

/** The program as it is when it has just been started: nothing kept from another. */
async function started() {
  delete g.Worker;
  for (const [kind, n] of [['hot', 6], ['map', 1]] as const) while (idle[kind].length < n) {
    vi.resetModules();
    const scope: Scope = { onmessage: null, postMessage: () => {} };
    vi.stubGlobal('self', scope);
    await (kind === 'hot' ? import('../../../glue/hotSim/worker') : import('../../../glue/hotMap.worker'));
    vi.unstubAllGlobals();
    idle[kind].push(scope);
  }
  vi.resetModules();
  g.Worker = InPage;
  const { engine } = await import('../../../engine/Engine');
  engine.builder.setWorkers(false);
  const { SceneBuilder } = await import('..'), builder = new SceneBuilder(), { glueStats } = await import('../glue');
  return { engine, builder, glueStats, cache: await import('../../../glue/hotSim/cache'), ...(await import('../../../model/factory')), ...(await import('../../../model/newMarks')), ...(await import('../../../util/random')) };
}
type Program = Awaited<ReturnType<typeof started>>;
afterAll(() => { delete g.Worker; vi.unstubAllGlobals(); });

type Place = { x: number; y: number; r?: number };
type Places = Record<string, Place>;
/** Shares of the card's size; under, low, on: a sheet the glue runs over the edge of, one between the two lines, and one on both. */
const HOME: Places = { under: { x: 0.35, y: 0.4 }, low: { x: 0.62, y: 0.5, r: 0.2 }, on: { x: 0.5, y: 0.46, r: 0.3015 } };
const ORDER = ['under', 'line', 'low', 'cross', 'on'];
const LINES: Record<string, [number, number][]> = { line: [[0.25, 0.42], [0.5, 0.44], [0.75, 0.42]], cross: [[0.44, 0.34], [0.5, 0.46], [0.47, 0.58]] };

function card(w: Program, places: Places, order: readonly string[]): Project {
  w.setSeededRandom(1);
  const p = w.createProject({ dpi: 100 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'same';
  p.background = { ...p.background, overEdge: 'out' };
  p.layers = order.map((id) => {
    if (LINES[id]) {
      const l: GlueLayer = w.createGlueLayer(p);
      return { ...l, id, seed: id.length, glue: 'hot-glue', laid: w.glueLaid('hot-glue', 0.5), strokes: [{ widthMm: 4, points: LINES[id].map(([x, y]) => [x * W, y * H]) }] } as GlueLayer;
    }
    const l = w.createShapeLayer(p, 'rect', '#c03028') as ShapeLayer, at = places[id];
    return { ...l, id, seed: 10 + id.length, width: 0.2 * W, height: 0.15 * W, transform: { ...l.transform, x: at.x * W, y: at.y * H, scale: 1, rotation: at.r ?? 0 } };
  });
  w.setSeededRandom(null);
  return p;
}
/** The card with its pieces elsewhere, as the store changes it: what stays is the very same object. */
function moved(w: Program, was: Project, places: Places, order: readonly string[]): Project {
  const old = new Map(was.layers.map((l) => [l.id, l]));
  return { ...was, layers: card(w, places, order).layers.map((l) => {
    const o = old.get(l.id)!, t = o.transform;
    return t.x === l.transform.x && t.y === l.transform.y && t.rotation === l.transform.rotation ? o : { ...o, transform: l.transform };
  }) };
}

const soon = (): Promise<void> => new Promise((r) => setTimeout(r, 2));
/** A hand rests there with the pieces and goes on (ThreeRenderer.restAt): the glue is asked for, nothing is built. */
async function rest(w: Program, p: Project): Promise<void> {
  held = true;
  w.builder.hotGlue(w.engine.renderInput(p));
  do await soon(); while (busy);
  held = false;
}
/** Let go there, and built again whenever more has come, until nothing is on its way (ThreeRenderer.heldScene, rebuilt). */
async function letGo(w: Program, p: Project) {
  for (const l of p.layers) await w.engine.builder.ensure(p, l);
  for (const go of waiting.splice(0)) go();
  const input = w.engine.renderInput(p), ids = p.layers.map((l) => l.id), fields = w.glueStats.fields;
  let later = false, gen = -1, builds = 0, scene: Scene3D;
  w.builder.hotGlue(input);
  do {
    if (gen !== w.cache.hotSimGeneration()) {
      gen = w.cache.hotSimGeneration();
      later = false;
      scene = w.builder.build(input, { later: () => (later = true) });
      builds++;
    }
    await soon();
  } while (later || busy || gen !== w.cache.hotSimGeneration() || w.cache.slowShapePending(ids));
  return { scene: scene!, builds, fields: w.glueStats.fields - fields };
}

/** Which meshes are not the same to the bit: how many corner points, from which one on, and by how much. */
function differs(a: Scene3D, b: Scene3D): string {
  return differences(a, b).join('\n');
}
function differences(a: Scene3D, b: Scene3D): string[] {
  const A = [...a.sheets, ...a.solids], B = [...b.sheets, ...b.solids];
  if (A.map((q) => q.id).join() !== B.map((q) => q.id).join()) return [`the meshes: ${A.map((q) => q.id).join()} / ${B.map((q) => q.id).join()}`];
  return A.flatMap((q, i) => (['position', 'normal', 'index'] as const).flatMap((k) => {
    const u = q.mesh[k], v = B[i].mesh[k];
    if (u.length !== v.length) return [`${q.id} ${k}: ${u.length / 3} / ${v.length / 3}`];
    const off = new Set<number>();
    let most = 0;
    for (let n = 0; n < u.length; n++) if (!Object.is(u[n], v[n])) { off.add(Math.floor(n / 3)); most = Math.max(most, Math.abs(u[n] - v[n])); }
    return off.size ? [`${q.id} ${k}: ${off.size} of ${u.length / 3}, from ${[...off][0]} on, up to ${most}`] : [];
  }));
}
/** What a program just started makes of the card as it is now. */
async function anew(p: Project): Promise<Scene3D> {
  return (await letGo(await started(), structuredClone(p))).scene;
}

describe('a card with hot glue after its pieces were moved', { timeout: 240000 }, () => {
  it('and put back after many places is the card just opened, mesh for mesh', async () => {
    const w = await started();
    let p = card(w, HOME, ORDER);
    const first = (await letGo(w, p)).scene;
    expect(first.solids.filter((s) => s.kind === 'glue').length, 'glue there').toBeGreaterThan(1);
    // (once, and straight back: all of it is still there, and nothing is made in the background)
    p = moved(w, p, { ...HOME, on: { x: 0.52, y: 0.46, r: 0.3 } }, ORDER);
    expect(differs((await letGo(w, p)).scene, first), 'moved, it is another').not.toBe('');
    p = moved(w, p, HOME, ORDER);
    const back = await letGo(w, p);
    expect(differs(back.scene, first), 'put back').toBe('');
    expect([back.builds, back.fields], 'one build, each line of glue once').toEqual([1, 2]);
    // (more places than pressed glue is kept for, over the edge of the card and in another order too)
    for (let n = 1; n <= 7; n++) (p = moved(w, p, { ...HOME, on: { x: 0.5 + 0.01 * n, y: 0.47, r: 0.3 } }, ORDER)), await letGo(w, p);
    p = moved(w, p, { ...HOME, low: { x: 1.02, y: 0.5 } }, ORDER);
    await letGo(w, p);
    p = moved(w, p, HOME, ['low', 'line', 'under', 'cross', 'on']);
    await letGo(w, p);
    p = moved(w, p, HOME, ORDER);
    expect(differs((await letGo(w, p)).scene, first), 'put back after many places').toBe('');
    expect(differs(first, await anew(p)), 'and as a program just started makes it').toBe('');
  });

  it('and turned a sixth of a degree is that card, not the one before', async () => {
    const w = await started();
    let p = card(w, HOME, ORDER);
    await letGo(w, p);
    p = moved(w, p, { ...HOME, on: { ...HOME.on, r: 0.3045 } }, ORDER);
    expect(differs((await letGo(w, p)).scene, await anew(p))).toBe('');
  });

  it('and let go where the hand had rested before is the card just opened with them there', async () => {
    const w = await started(), there: Places = { ...HOME, on: { x: 0.52, y: 0.46, r: 0.3 } };
    let p = card(w, HOME, ORDER);
    await letGo(w, p);
    for (let n = 1; n <= 4; n++) (p = moved(w, p, { ...HOME, on: { x: 0.5 + 0.01 * n, y: 0.47, r: 0.3 } }, ORDER)), await letGo(w, p);
    // (a rest there, one at home, whose glue has settled, and one there again)
    for (const at of [there, HOME, there]) await rest(w, moved(w, p, at, ORDER));
    p = moved(w, p, there, ORDER);
    expect(differs((await letGo(w, p)).scene, await anew(p))).toBe('');
  });
});
