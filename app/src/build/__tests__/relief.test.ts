/** Reliefs that a worker makes in another hand while the one before stays on screen (build/relief.ts, render/sheetSoon.ts, glue/gluePass.ts). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InProcessWorker, settle } from './fakeWorker';
import { PieceWorkerPool } from '../worker/pool';
import { buildStrokeMap } from '../../glue/strokes';
import { createGluePass } from '../../glue/gluePass';
import { createGlueLayer, createProject } from '../../model/factory';
import { getStyle } from '../../model/styles';
import type { GlueLayer, GlueStroke, Project } from '../../model/types';
import type { GLKit } from '../../render/glkit';
import { sheetLight } from '../../render/sheetDraw';
import type { RigGpu } from '../../render/contracts';
import { SheetSoon } from '../../render/sheetSoon';
import { cardSheet, cardSheetSpec } from '../../sheet/card';
import { bakeSheetMap, liftedCorner, lightSlopes, rimOf, sheetAtRest } from '../../sheet/sheet';
import type { ReliefAsk, ReliefMade } from '../relief';

const m = vi.hoisted(() => ({ pool: null as unknown }));
vi.mock('../worker/pool', async (orig) => ({ ...(await orig<object>()), getPiecePool: () => m.pool }));

const stroke: GlueStroke = { widthMm: 5, points: Array.from({ length: 12 }, (_, i) => [20 + 9 * i, 40 + 6 * Math.sin(i)]) };
const card = (skill: number, id = 'p1'): Project => ({ ...createProject({ dpi: 60 }), id, pieceDefaults: { skill } });
const inWorkers = () => (m.pool = new PieceWorkerPool(1, () => new InProcessWorker() as unknown as Worker));

afterEach(() => {
  m.pool = null;
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('made in a worker', () => {
  it('a stroke and a sheet are what the page itself makes, to the byte', async () => {
    vi.stubGlobal('Worker', class {});
    inWorkers();
    const { reliefSoon } = await import('../relief'), spec = cardSheetSpec(card(0.3))!, s = sheetAtRest(spec);
    for (const [type, film] of [['pva', true], ['pva', false], ['glue-stick', true], ['spray', false]] as const) {
      const args: Extract<ReliefAsk, { what: 'stroke' }>['args'] = [type, stroke, 60 / 25.4, 77, 0.5, 0.2, undefined, film];
      expect(await reliefSoon({ what: 'stroke', args })).toEqual({ what: 'stroke', map: buildStrokeMap(...args) });
    }
    expect(await reliefSoon({ what: 'sheet', spec })).toEqual({ what: 'sheet', rim: rimOf(s), corner: liftedCorner(s), slopes: lightSlopes(s), map: bakeSheetMap(s) });
  });

  it('no workers, or one that fails: null, and from then on it is made here', async () => {
    const { reliefSoon } = await import('../relief'), ask: ReliefAsk = { what: 'sheet', spec: cardSheetSpec(card(0.3))! };
    expect(reliefSoon(ask)).toBeNull();
    vi.stubGlobal('Worker', class {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    m.pool = { usable: true, submit: () => ({ promise: Promise.reject(new Error('gone')) }) };
    expect(await reliefSoon(ask)).toBeNull();
    expect(reliefSoon(ask)).toBeNull();
  });

  it('the light on a sheet is the same from the slopes that came with it', () => {
    const s = sheetAtRest(cardSheetSpec(card(0.1))!), rig = { n: 1, pos: new Float32Array([-0.5, -0.5, 0.7, 0]), col: new Float32Array([0.6, 0.6, 0.6, 1]), fall: new Float32Array([1, 0, 1 / 0.7, 1]), sh: new Float32Array(27).fill(0.1), occ: [0, 0, 1 / 9e4, 0.2] } as unknown as RigGpu;
    expect(sheetLight(s, rig, 0.8, lightSlopes(s))).toEqual(sheetLight(s, rig, 0.8));
  });
});

/** A worker that answers when it is told to. */
function byHand() {
  const asked: { ask: ReliefAsk; answer: (r: ReliefMade | null) => void }[] = [];
  return { asked, soon: (ask: ReliefAsk) => new Promise<ReliefMade | null>((answer) => void asked.push({ ask, answer })) };
}
const made = (ask: ReliefAsk): ReliefMade => {
  if (ask.what !== 'sheet') throw new Error('not a sheet');
  const s = sheetAtRest(ask.spec);
  return { what: 'sheet', rim: rimOf(s), corner: liftedCorner(s), slopes: lightSlopes(s), map: bakeSheetMap(s) };
};

describe('the sheet of the card on screen (SheetSoon)', () => {
  it('stays while the new one is made, one at a time, and says so; then it is the very sheet the page would make', async () => {
    const w = byHand(), s = new SheetSoon(w.soon), first = s.of(card(0.5), false)!;
    expect([first.key, s.wait]).toEqual([cardSheet(card(0.5))!.key, null]);
    expect(s.of(card(0.4), false)).toBe(first);
    expect(s.of(card(0.3), false)).toBe(first);
    expect(w.asked).toHaveLength(1);
    const { wait } = s;
    w.asked[0].answer(made(w.asked[0].ask));
    await wait;
    expect(s.wait).toBeNull();
    // (the hand went on meanwhile: the next picture shows .4 and asks for .3)
    expect(s.of(card(0.3), false)!.key).toBe(cardSheet(card(0.4))!.key);
    w.asked[1].answer(made(w.asked[1].ask));
    await s.wait;
    const now = s.of(card(0.3), false)!, own = cardSheet(card(0.3))!;
    expect([now.key, now.rim, now.corner, now.map().data]).toEqual([own.key, own.rim, own.corner, own.map().data]);
    expect([now.sheet.height(12, 30), now.sheet.slope(12, 30), now.sheet.tone(12, 30), now.sheet.w]).toEqual([own.sheet.height(12, 30), own.sheet.slope(12, 30), own.sheet.tone(12, 30), own.sheet.w]);
    expect(w.asked).toHaveLength(2);
  });

  it('another card, another size, creases, or no worker: at once', () => {
    const w = byHand(), s = new SheetSoon(w.soon);
    s.of(card(0.5), false);
    for (const p of [card(0.5, 'p2'), { ...card(0.5, 'p2'), canvas: { ...card(0.5).canvas, widthPx: 200 } }, card(0.4, 'p3')]) expect(s.of(p, false)!.key).toBe(cardSheet(p)!.key);
    const flat = { ...card(0.4, 'p3'), finish: { ...card(0.4).finish, handling: 0 } };
    expect(s.of(flat, false)).toBeNull();
    expect(w.asked).toHaveLength(0);
    const alone = new SheetSoon(() => null);
    alone.of(card(0.5), false);
    expect(alone.of(card(0.2), false)!.key).toBe(cardSheet(card(0.2))!.key);
  });

  it('of a card just opened is made ahead, and taken if it is there by then; not that of another card', async () => {
    const w = byHand(), s = new SheetSoon(w.soon), p = card(0.45, 'opened');
    s.foresee(p, false);
    w.asked[0].answer(made(w.asked[0].ask));
    await settle();
    const got = s.of(p, false)!, own = cardSheet(p)!;
    expect(got).not.toBe(own);
    expect([got.key, got.rim, got.corner, got.map().data]).toEqual([own.key, own.rim, own.corner, own.map().data]);
    s.foresee(card(0.45, 'one'), false);
    w.asked[1].answer(made(w.asked[1].ask));
    await settle();
    expect(s.of(card(0.45, 'two'), false)!.key).toBe(cardSheet(card(0.45, 'two'))!.key);
    s.foresee(card(0.45, 'slow'), false);
    expect(s.of(card(0.45, 'slow'), false)!.key).toBe(cardSheet(card(0.45, 'slow'))!.key);
  });

  it('begun while the card is asked about, it is not begun again, nor forgotten, when the card is opened', async () => {
    const w = byHand(), s = new SheetSoon(w.soon), p = card(0.45, 'asked');
    s.foresee(p, false);
    w.asked[0].answer(made(w.asked[0].ask));
    await settle();
    s.foresee({ ...p }, false);
    expect(w.asked).toHaveLength(1);
    expect(s.of(p, false)).not.toBe(cardSheet(p));
  });

  it('what comes too late for a card that is gone is not shown', async () => {
    const w = byHand(), s = new SheetSoon(w.soon);
    s.of(card(0.5), false);
    s.of(card(0.4), false);
    const { wait } = s, other = s.of(card(0.5, 'p2'), false);
    w.asked[0].answer(made(w.asked[0].ask));
    await wait;
    expect(s.of(card(0.5, 'p2'), false)).toBe(other);
  });
});

describe('a stroke of glue in another hand', () => {
  /** What is uploaded is told by its bytes. */
  function rig() {
    const up: Uint8Array[] = [];
    const base = { isContextLost: () => false };
    const gl = new Proxy(base, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : k === k.toUpperCase() ? 1 : () => ({})) });
    const prog: unknown = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => prog) });
    const kit = { gl, colorBufferFloat: false, isReady: () => true, program: () => prog, texture: (o: { data?: ArrayBufferView }) => (o.data && up.push(new Uint8Array(o.data.buffer, o.data.byteOffset, o.data.byteLength)), {}), target: () => ({ bind() {}, bindDrawBuffers() {}, dispose() {}, textures: [{}] }), drawQuad() {} };
    const glue = createGluePass(kit as unknown as GLKit);
    const draw = (p: Project, layer: GlueLayer, olderWillDo: boolean) => {
      const lack = vi.fn(), n = up.length;
      const ctx = { project: p, pxPerMm: 60 / 25.4, view: [1, 0, 0, 0, 1, 0, 0, 0, 1], targetSize: [400, 400], target: { bind() {}, bindDrawBuffers() {} }, layers: [], style: getStyle(p.styleId), lack, olderWillDo } as never;
      glue.drawGlueLayer(ctx, layer, { layer, built: null, look: {}, layerMatrix: [1, 0, 0, 0, 1, 0, 0, 0, 1], baseHeightMm: 0, elevationMm: 0 } as never);
      return { lacks: lack.mock.calls.map((c) => c[0] as string), until: lack.mock.calls[0]?.[1] as Promise<void> | undefined, layers: lack.mock.calls[0]?.[2], uploads: up.slice(n).filter((d) => d.length > 1000) };
    };
    return { draw, up, glue };
  }
  const layerOf = (p: Project, more: Partial<GlueLayer> = {}): GlueLayer => ({ ...createGlueLayer(p), glue: 'pva', id: 'g', seed: 5, strokes: [stroke], ...more, laid: undefined }) as GlueLayer;

  it('the one there stays, and the picture says so; a file, a stroke that is being painted and the first one do not wait', async () => {
    vi.stubGlobal('Worker', class {});
    inWorkers();
    const { draw, up } = rig(), a = card(0.5), b = card(0.1), l = layerOf(a);
    expect(draw(a, l, true)).toMatchObject({ lacks: [], uploads: [{}] });
    const later = draw(b, l, true);
    expect(later).toMatchObject({ lacks: ['the glue in another hand'], layers: ['g'], uploads: [] });
    // (asked again while it is made: no second one)
    expect(draw(card(0.2), l, true).until).toBe(later.until);
    const n = up.length;
    await later.until;
    await settle();
    const [came] = up.slice(n).filter((d) => d.length > 1000);
    expect(draw(b, l, true)).toMatchObject({ lacks: [], uploads: [] });
    // the same bytes as made at once, as for a file
    const at = rig();
    expect(at.draw(b, l, false).uploads[0]).toEqual(came);
    expect(at.draw(a, l, false)).toMatchObject({ lacks: [], uploads: [{}] });
    const longer = { ...l, strokes: [{ ...stroke, points: [...stroke.points, [140, 50]] }] } as GlueLayer;
    expect(draw(b, longer, true)).toMatchObject({ lacks: [], uploads: [{}] });
  });

  it('of a card just opened comes from the workers with its pieces: left out until it is there, never from a file', async () => {
    vi.stubGlobal('Worker', class {});
    inWorkers();
    const p = card(0.3), l = layerOf(p), open = { ...p, layers: [l] } as Project, { draw, up, glue } = rig();
    glue.foresee!(open);
    const first = draw(open, l, true);
    expect(first).toMatchObject({ lacks: ['the glue of a card just opened'], layers: ['g'], uploads: [] });
    await first.until;
    const then = draw(open, l, true), at = rig();
    expect(then).toMatchObject({ lacks: [], uploads: [{}] });
    expect(at.draw(open, l, false).uploads[0]).toEqual(then.uploads[0]);
    // a file that is made at once does not wait for the worker
    const other = rig();
    other.glue.foresee!(open);
    expect(other.draw(open, l, false)).toMatchObject({ lacks: [], uploads: [{}] });
    void up;
  });
});
