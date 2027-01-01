/**
 * The program just started, with the workers of the hot glue run in this thread: the real ones' code, each with modules of its own, so what
 * is asked for comes later and as a copy, as in the browser. Only the two solvers that take seconds are stood in for by something plainly
 * not the quick one.
 */
import { vi } from 'vitest';
import type { Scene3D } from '..';

type Scope = { onmessage: ((e: { data: unknown }) => void) | null; postMessage(m: unknown): void };
type Ask = { id: number; job?: object; slow?: boolean; press?: { over?: true; above?: { slow?: boolean } } };
type Shaped = { height: Float32Array; by: string };
type Answer = { shape?: Shaped; pressed?: { part: { shape: Shaped }; over?: { top: Float32Array; base: Float32Array } } };
const g = globalThis as unknown as Record<string, unknown>;
g.requestAnimationFrame ??= () => 0;

type Kind = 'hot' | 'map' | 'photo';
const idle: Record<Kind, Scope[]> = { hot: [], map: [], photo: [] };
/** What is still being worked out (`busy`), and how much was asked for so far; while `held`, slow jobs wait (a hand that goes on before they are through); 'all': every job does. */
export const work = { busy: 0, asked: 0, held: false as boolean | 'all', /** Workers that cannot be used: 'none' is made, or each says an error to its first job. */ broken: false as false | 'none' | 'dead' };
export const waiting: (() => void)[] = [];
/** From now on only this is held: what waited and is not, goes. */
export const hold = (held: typeof work.held): void => {
  work.held = held;
  for (const go of waiting.splice(0)) go();
};
class InPage {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  private dead = false;
  private readonly kind: Kind;
  private readonly scope: Scope;
  constructor(url: unknown, private readonly o?: { name?: string }) {
    if (work.broken === 'none') throw new Error('no workers here');
    this.kind = String(url).includes('hotMap') ? 'map' : String(url).includes('hotPhoto') ? 'photo' : 'hot';
    this.scope = idle[this.kind].pop()!;
  }
  postMessage(m: Ask): void {
    if (work.held === 'all' || (work.held && this.o?.name === 'hot-glue-settle')) return void waiting.push(() => this.dead || this.postMessage(m));
    const ask = structuredClone(m), slow = !!ask.slow || !!ask.press;
    work.busy++;
    work.asked++;
    setTimeout(() => {
      work.busy--;
      if (this.dead) return;
      if (work.broken) return void this.onerror?.({ message: 'broken' });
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
export async function started() {
  delete g.Worker;
  for (const [kind, n] of [['hot', 6], ['map', 1], ['photo', 4]] as const) while (idle[kind].length < n) {
    vi.resetModules();
    const scope: Scope = { onmessage: null, postMessage: () => {} };
    vi.stubGlobal('self', scope);
    await (kind === 'hot' ? import('../../../glue/hotSim/worker') : kind === 'map' ? import('../../../glue/hotMap.worker') : import('../../../glue/hotPhoto.worker'));
    vi.unstubAllGlobals();
    idle[kind].push(scope);
  }
  vi.resetModules();
  g.Worker = InPage;
  const { engine } = await import('../../../engine/Engine');
  engine.builder.setWorkers(false);
  const { SceneBuilder, follow } = await import('..'), builder = new SceneBuilder(), { glueStats } = await import('../glue');
  return { engine, builder, SceneBuilder, follow, glueStats, cache: await import('../../../glue/hotSim/cache'), ...(await import('../../../model/factory')), ...(await import('../../../model/newMarks')), ...(await import('../../../util/random')) };
}
export type Program = Awaited<ReturnType<typeof started>>;
export const ended = (): void => { delete g.Worker; vi.unstubAllGlobals(); };

const strings = (m: object): unknown => [(m as { strands?: unknown }).strands, (m as { bubbles?: unknown }).bubbles];
/** Which meshes are not the same to the bit: how many corner points, from which one on, and by how much. */
export function differs(a: Scene3D, b: Scene3D): string {
  return differences(a, b).join('\n');
}
function differences(a: Scene3D, b: Scene3D): string[] {
  const A = [...a.sheets, ...a.solids], B = [...b.sheets, ...b.solids];
  if (A.map((q) => q.id).join() !== B.map((q) => q.id).join()) return [`the meshes: ${A.map((q) => q.id).join()} / ${B.map((q) => q.id).join()}`];
  return A.flatMap((q, i) => (['position', 'normal', 'index', 'glue'] as const).flatMap((k) => {
    const u = (q.mesh as unknown as Partial<Record<typeof k, Float32Array>>)[k], v = (B[i].mesh as unknown as Partial<Record<typeof k, Float32Array>>)[k];
    if (!u && !v) return [];
    if (!u || !v) return [`${q.id} ${k}: only one has it`];
    if (u.length !== v.length) return [`${q.id} ${k}: ${u.length / 3} / ${v.length / 3}`];
    const off = new Set<number>();
    let most = 0;
    for (let n = 0; n < u.length; n++) if (!Object.is(u[n], v[n])) { off.add(Math.floor(n / 3)); most = Math.max(most, Math.abs(u[n] - v[n])); }
    // (a photo's threads and bubbles)
    if (k === 'glue' && JSON.stringify([strings(q.mesh)]) !== JSON.stringify([strings(B[i].mesh)])) return [`${q.id}: other threads or bubbles`];
    return off.size ? [`${q.id} ${k}: ${off.size} of ${u.length / 3}, from ${[...off][0]} on, up to ${most}`] : [];
  }));
}
export const soon = (): Promise<void> => new Promise((r) => setTimeout(r, 2));
