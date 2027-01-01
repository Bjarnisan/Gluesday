/**
 * The torn edge of a card, and what lies across it, made beside the page (build/cardEdgeSoon.ts, Engine.ownSoon): the same to the last bit as the page makes it,
 * the last picture is drawn from until it is there, and without a worker the page makes it as ever.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../model/types';
import type { RenderInput } from '../../render/contracts';

/** A piece worker in this thread: its answers come later, and as copies. */
const work = vi.hoisted(() => ({ there: true, broken: false, asked: [] as string[], handle: null as null | ((m: unknown) => Promise<unknown>) }));
vi.mock('../worker/pool', async (real) => ({
  ...(await real<object>()),
  getPiecePool: () => work.there ? {
    submit: (make: (id: number) => { type: string }) => {
      const m = structuredClone(make(1));
      work.asked.push(m.type);
      return { id: 1, cancel: () => {}, promise: new Promise((r) => setTimeout(r, 5)).then(async () => { if (work.broken) throw new Error('broken'); return { reply: await work.handle!(m) }; }) };
    },
  } : null,
}));
(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= () => 0;

/** The program with nothing kept from another; `card`: torn, a strip over its lower edge and one within it. */
async function started() {
  vi.resetModules();
  const [E, f, o, field, at, soon, h] = await Promise.all([
    import('../../engine/Engine'), import('../../model/factory'), import('../../cut/cardOutline'), import('../cardEdgeField'), import('../cardEdgeAt'), import('../cardEdgeSoon'), import('../worker/handler'),
  ]);
  work.handle = (m) => new Promise((done) => void h.createPieceHandler((r) => done(structuredClone(r)))(m as never));
  const e = new E.Engine({ viewport: false });
  e.builder.setWorkers(false);
  const card = (): Project => {
    const p = f.createProject({ dpi: 120, sizeMm: { w: 70, h: 90 } }), { widthPx: W, heightPx: H } = p.canvas;
    p.id = 'torn beside the page';
    p.createdAt = p.updatedAt = 1;
    p.background = { ...p.background, edge: 'torn' };
    p.finish = { ...p.finish, showSurface: true };
    p.layers = [1, 0.5].map((y, n) => { const l = f.createShapeLayer(p, 'rect', '#2a5cc0'); return { ...l, id: `strip${n}`, seed: 11 + n, width: 0.8 * W, height: 0.16 * H, transform: { ...l.transform, x: 0.5 * W, y: y * H } }; });
    return p;
  };
  return { e, card, ...o, ...field, ...at, ...soon };
}
const bits = (i: RenderInput) => i.layers.map((rl) => [rl.layer.id, rl.layer.fromDesk?.torn, rl.built!.version, rl.built!.pieces.map((p) => [p.key, p.version, p.rings, p.fields])]);
beforeEach(() => { Object.assign(work, { there: true, broken: false, asked: [] }); });

describe('the torn edge of a card, beside the page', { timeout: 120_000 }, () => {
  it.each([undefined, 'front', 'inside-left'] as const)('is the one the page makes (%s)', async (open) => {
    const w = await started(), p = w.card();
    if (open) p.opening = { v: 1, fold: 'side', open, parked: {} };
    const wait = w.edgeSoon(p);
    expect(wait).not.toBeNull();
    expect(w.edgeSoon(p), 'asked for once').toBe(wait);
    await wait;
    expect([w.edgeSoon(p), work.asked]).toEqual([null, ['edge']]);
    const there = w.cardOutline(p)!, field = w.cardEdgeField(there);
    expect(there).toBe(w.outlineMade(w.cardOutlineKey(p)!));
    const own = await started(), here = own.cardOutline(p)!;
    expect(there).toEqual(here);
    expect(field).toEqual(own.cardEdgeField(here));
  });

  it('is nothing to wait for where there is no tear, and the page makes it when no worker can', async () => {
    const w = await started(), p = w.card();
    expect(w.edgeSoon({ ...p, background: { ...p.background, edge: 'scissors' } })).toBeNull();
    work.broken = true;
    const said = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await w.edgeSoon(p);
    said.mockRestore();
    expect(w.edgeSoon(p)).toBeNull();
    expect(w.cardOutline(p)!.torn).toBe(true);
    work.there = false;
    expect((await started()).edgeSoon(p)).toBeNull();
  });
});

describe('a piece across it', { timeout: 120_000 }, () => {
  it('of a card that nobody sees change is torn before it is drawn, to the very same pieces', async () => {
    const w = await started(), p = w.card();
    w.e.setProject(p);
    const [there] = await w.e.renderInputs([p]);
    expect(work.asked).toEqual(['edge', 'kept']);
    work.there = false;
    const own = await started();
    own.e.setProject(p);
    const [here] = await own.e.renderInputs([p]);
    expect(bits(there)).toEqual(bits(here));
    expect(there.layers[0].layer.fromDesk?.torn?.length).toBeGreaterThan(0);
  });

  it('on screen comes when it is there; a file that cannot wait has it at once, and what comes after changes nothing', async () => {
    const w = await started(), p = w.card();
    for (const l of p.layers) await w.e.builder.ensure(p, l);
    w.e.setProject(p);
    const first = w.e.renderInput(p, false, false, true);
    expect([first.layers[0].layer, work.asked]).toEqual([p.layers[0], []]);
    const file = w.e.renderInput(p);
    expect(file.layers[0].layer.fromDesk?.torn?.length).toBeGreaterThan(0);
    await w.e.whenIdle();
    const then = w.e.renderInput(p, false, false, true);
    expect(then.layers[0].built).toBe(file.layers[0].built);
  });

  it('the picture stays that of the last card until the edge is there; with a hand at work the page makes it', async () => {
    const w = await started(), p = w.card(), q: Project = { ...p, pieceDefaults: { ...p.pieceDefaults, skill: 0.1 } }, r: Project = { ...p, pieceDefaults: { ...p.pieceDefaults, skill: 0.9 } };
    const e = w.e as unknown as { edgeAway(p: Project): RenderInput | Project | null | undefined; lastAsked: unknown; viewedAs(): string; interacting: boolean; pictureIsCurrent(): boolean; whenIdle(): Promise<void> };
    w.e.setProject(p);
    expect(e.edgeAway(p), 'no picture of it yet').toBeNull();
    await e.whenIdle();
    expect(e.edgeAway(p)).toBeUndefined();
    const input = w.e.renderInput(p);
    e.lastAsked = { input, as: e.viewedAs() };
    expect([e.edgeAway(q), e.pictureIsCurrent()]).toEqual([input, false]);
    // (it goes on changing: one is made at a time, and is shown before the next)
    expect(e.edgeAway(r)).toBe(input);
    await e.whenIdle();
    expect(e.edgeAway(r)).toBe(q);
    expect(e.edgeAway(r)).toBe(input);
    await e.whenIdle();
    expect([e.edgeAway(r), e.pictureIsCurrent()]).toEqual([undefined, true]);
    e.interacting = true;
    expect(e.edgeAway({ ...p, pieceDefaults: { ...p.pieceDefaults, skill: 0.3 } })).toBeUndefined();
  });
});
