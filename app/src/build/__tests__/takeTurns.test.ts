/** Many layers to be made anew at once (the skill of the whole card): they take turns, and nothing is made for a value passed by (builder.ts). */
import { describe, expect, it } from 'vitest';
import { LayerBuilder, buildKey } from '../builder';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Layer, Project } from '../../model/types';
import type { BuiltLayer } from '../types';

const N = 7;
function card(): Project {
  const p = createProject({ dpi: 60 }), kinds = ['star', 'heart', 'circle'] as const;
  p.layers = Array.from({ length: N }, (_, i) => {
    const l = createShapeLayer(p, kinds[i % 3]);
    l.id = `l${i}`;
    l.seed = 100 + i;
    l.width = l.height = 60 + 5 * i;
    return l;
  });
  return p;
}
const at = (p: Project, skill: number): Project => ({ ...p, pieceDefaults: { ...p.pieceDefaults, skill } });
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

interface Begun { id: string; key: string; preview: boolean; over: boolean; up: boolean }
/** A builder that says what it begins, and how much of that goes on at the same time. */
async function rig(o: { atOnce?: number; idleMs?: number } = {}) {
  const b = new LayerBuilder({ workers: false, atOnce: 2, rapidMs: 60_000, idleMs: 60_000, pastBytes: 1e9, ...o }), begun: Begun[] = [], most = { n: 0 };
  const p = at(card(), 0.5), all = (q: Project) => Promise.all(q.layers.map((l) => b.ensure(q, l)));
  await all(p);
  const own = b as unknown as { build(id: string, q: Project, l: Layer, key: string, preview: boolean, signal: AbortSignal): Promise<BuiltLayer> }, build = own.build;
  own.build = function (id, q, l, key, preview, signal) {
    const r: Begun = { id, key, preview, over: false, up: false };
    begun.push(r);
    most.n = Math.max(most.n, begun.filter((x) => !x.over && !x.up).length);
    signal.addEventListener('abort', () => (r.up = true));
    return build.call(this, id, q, l, key, preview, signal).finally(() => (r.over = true));
  };
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 8000 && !ok(); i++) await wait(2);
    expect(ok()).toBe(true);
  };
  return { b, p, all, begun, most, until };
}
const bytes = (built: BuiltLayer | undefined): string => {
  const s: string[] = [built!.version];
  for (const q of built!.pieces) for (const [k, v] of Object.entries(q)) if (ArrayBuffer.isView(v)) s.push(`${k} ${new TextDecoder('latin1').decode(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))}`);
  return s.join('\n');
};

describe('many layers made anew', { timeout: 30_000 }, () => {
  it('while the hand moves: quick looks only, never more at once than there is room for, and every layer has its turn before one has a second', async () => {
    const { b, p, all, begun, most, until } = await rig();
    b.setGesture(true);
    let q = p;
    for (let i = 1; begun.length < 3 * N; i++) {
      void all((q = at(p, 0.5 + 0.001 * (i % 400))));
      await wait(1);
    }
    expect(begun.every((r) => r.preview)).toBe(true);
    expect(most.n).toBeLessThanOrEqual(2);
    for (let turn = 0; turn < 3; turn++) expect(new Set(begun.slice(turn * N, (turn + 1) * N).map((r) => r.id)).size).toBe(N);
    b.setGesture(false);
    await until(() => !b.isBusy());
    expect(q.layers.every((l) => b.isUpToDate(q, l))).toBe(true);
  });

  it('each is begun with the value of that moment: none for a value passed by before its turn, none twice', async () => {
    const { b, p, all, begun, until } = await rig();
    b.setGesture(true);
    void all(at(p, 0.4));
    void all(at(p, 0.3));
    void all(at(p, 0.2));
    await until(() => begun.length === N && begun.every((r) => r.over));
    const now = at(p, 0.2);
    expect(begun.map((r) => r.key).sort()).toEqual(now.layers.map((l) => buildKey(now, l)).sort());
    b.setGesture(false);
    await until(() => !b.isBusy());
    expect(begun.filter((r) => !r.preview)).toHaveLength(N);
    expect(new Set(begun.map((r) => `${r.id} ${r.key} ${r.preview}`)).size).toBe(begun.length);
  });

  it('let go: a quick look at a value passed by is given up, and the card is the one made afresh, to the byte', async () => {
    const { b, p, all, begun, until } = await rig();
    b.setGesture(true);
    void all(at(p, 0.4));
    await until(() => begun.length > 0);
    const last = at(p, 0.8);
    const done = all(last);
    b.setGesture(false);
    const made = await done;
    expect(begun.filter((r) => r.preview && r.key !== buildKey(last, last.layers.find((l) => l.id === r.id)!)).every((r) => r.up)).toBe(true);
    expect(made.every((m) => m && !m.preview)).toBe(true);
    const fresh = new LayerBuilder({ workers: false });
    for (const l of last.layers) expect(bytes(b.latest(l.id))).toBe(bytes((await fresh.ensure(last, l))!));
  });

  it('out of sight waits until the hand rests; the largest in sight comes first', async () => {
    // (the hand rests when the test says so)
    const { b, p, all, begun, until } = await rig({ atOnce: 1 });
    const rest = b as unknown as { idleMs: number; takeTurns(): void; states: Map<string, { timer: number }>; pump(id: string): void };
    const px: Record<string, number> = { l0: 0, l1: 50, l2: 400, l3: 0, l4: 300, l5: 10, l6: 20 };
    b.inSight = (l) => px[l.id];
    b.setGesture(true);
    void all(at(p, 0.7));
    await until(() => begun.length === 5 && begun.every((r) => r.over));
    expect(begun.map((r) => r.id)).toEqual(['l2', 'l4', 'l1', 'l6', 'l5']);
    await wait(30);
    expect(begun).toHaveLength(5);
    // (the thumb is still held, but it rests: whole builds of all of them)
    rest.idleMs = 0;
    for (const [id, st] of rest.states) if (st.timer) (clearTimeout(st.timer), (st.timer = 0), rest.pump(id));
    rest.takeTurns();
    await until(() => !b.isBusy());
    const q = at(p, 0.7);
    expect(q.layers.every((l) => b.isUpToDate(q, l))).toBe(true);
    expect(begun.slice(5).filter((r) => !r.preview).map((r) => r.id).slice(0, 5)).toEqual(['l2', 'l4', 'l1', 'l6', 'l5']);
  });

  it('back at a value that was whole before: nothing is made', async () => {
    const { b, p, all, begun, until } = await rig();
    b.setGesture(true);
    void all(at(p, 0.4));
    await until(() => begun.length > 0);
    const back = all(p);
    b.setGesture(false);
    await back;
    await until(() => !b.isBusy());
    expect(begun.filter((r) => !r.preview)).toHaveLength(0);
    expect(p.layers.every((l) => b.isUpToDate(p, l))).toBe(true);
  });

  it('one click for all of them (no hand at work): whole builds, a few at a time; one that is deleted meanwhile leaves its place', async () => {
    const { b, p, all, begun, most, until } = await rig();
    b.setGesture(false);
    const q = at(p, 0.9), done = all(q);
    await until(() => begun.length > 0);
    b.prune(new Set(q.layers.slice(2).map((l) => l.id)));
    await done;
    expect(begun.every((r) => !r.preview)).toBe(true);
    expect(most.n).toBeLessThanOrEqual(2);
    expect(q.layers.slice(2).every((l) => b.isUpToDate(q, l))).toBe(true);
    expect(b.pendingCount()).toBe(0);
  });

  it('new layers do not stand in line, and neither does a single one that is changed', async () => {
    const { b, p, begun, most } = await rig({ atOnce: 2 });
    const more = card().layers.map((l) => ({ ...l, id: `n${l.id}` }));
    await Promise.all(more.map((l) => b.ensure(p, l)));
    expect(most.n).toBe(N);
    begun.length = 0;
    b.setGesture(false);
    const q = at(p, 0.9);
    await b.ensure(q, q.layers[0]);
    expect(begun.map((r) => r.preview)).toEqual([false]);
  });
});
