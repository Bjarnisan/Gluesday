// The pictures of a held piece made in the Renderer (heldStrip): no fault leaves them half made, and a piece without pictures of its own
// is never put together from them (render/heldAbove.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RenderLayer } from '../contracts';
import type { GLKit } from '../glkit';
import { HeldAbove, heldPicked } from '../heldAbove';
import { Renderer } from '../Renderer';
import { ThreeRenderer } from '../../three/render/ThreeRenderer';

const lay = (id: string): RenderLayer => ({ layer: { id, kind: 'shape' }, built: null, layerMatrix: Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]) }) as unknown as RenderLayer;
const ls = Array.from({ length: 6 }, (_, i) => lay(`l${i}`));
const tick = () => new Promise((ok) => setTimeout(ok, 0));
const target = (width: number, height: number) => ({ width, height, textures: [{}], fbo: {}, dispose: () => {} });
const gl = () => ({ RGBA16F: 4, RGBA: 5, HALF_FLOAT: 6, SCISSOR_TEST: 1, enable() {}, disable() {}, isEnabled: () => false, scissor() {}, viewport() {} });
const kit = (float = true) => ({ gl: gl(), colorBufferFloat: float, programAsync: async () => ({}), target }) as unknown as GLKit;

/** Pictures begun for layer 2, the whole frame as one strip; `see`: the piece lets light through (no pictures of its own). */
async function begun(see: boolean) {
  const h = new HeldAbove(kit(), () => true), frame = {}, through = (rl: RenderLayer) => see && rl.layer.id === 'l2';
  h.begin(frame, ['b'], ls, ls, false, through);
  await tick();
  expect(h.ahead(frame, ['b'], ls, ['l2'], through)).toBe(true);
  return { h, box: h.nextStrip(100, 300, () => [10, 10, 40, 40], 300)! };
}
/** A Renderer with nothing but what heldStrip uses; `draw` stands for drawing the scene. */
function renderer(draw: () => void = () => {}) {
  const seen = { aside: 0 };
  const r: Record<string, unknown> = {
    kit: kit(), floatTargets: true, heldApron: null, heldKeep: 0, reaches: null,
    looksRound: () => ({ scene: 0, capture: 0 }), noteMemory: () => {}, asideFor: () => (seen.aside++, {}), putIn: () => {},
    drawScene: draw, blit: () => {}, dropUnder: () => {}, copyHeight: () => {},
  };
  const strip = (ha: HeldAbove, box: number[], f: Record<string, unknown>, exact = false) =>
    (Renderer.prototype as unknown as { heldStrip: (...a: unknown[]) => void }).heldStrip.call(r, { layers: ls }, { scale: 1, cx0: 0, cy0: 0, cx1: 100, cy1: 300, w: 100, h: 300 }, f, ha, box, exact);
  return { strip, seen, r };
}

describe('the pictures made in the Renderer', () => {
  it('a piece that lets light through, made over the whole frame: put aside and back, not put together from pictures it has not', async () => {
    const { h, box } = await begun(true), { strip, seen } = renderer(), f = { w: 100, h: 300, acc: { fbo: {} }, held: null };
    expect(box).toEqual([0, 0, 100, 300]);
    expect(() => strip(h, box, f)).not.toThrow();
    expect([h.making, h.ready(), h.canLay(), seen.aside]).toEqual([null, true, false, 1]);
  });
  it('made at the press: the frame stays exact, as no picture may follow (a click), and the next piece pressed gets its own', async () => {
    for (const exact of [false, true]) {
      const { h, box } = await begun(false), { strip, seen } = renderer(), f = { w: 100, h: 300, acc: { fbo: {} }, held: null } as Record<string, unknown>;
      h.whole = () => {};
      strip(h, box, f, exact);
      expect([h.ready(), !!f.loose, seen.aside]).toEqual([true, !exact, exact ? 1 : 0]);
    }
  });
  it('they are drawn on the sheet that is on screen, not on one worked out again', async () => {
    const { h, box } = await begun(true), was: unknown[] = [], { strip, r } = renderer(() => void was.push(r.heldDrawn)), f = { w: 100, h: 300, acc: { fbo: {} }, held: null };
    strip(h, box, f);
    expect([was, r.heldDrawn]).toEqual([[true, true], false]);
  });
  it('a strip that goes wrong: the pictures go, nothing is left being made, the frame is drawn exactly again', async () => {
    const { h, box } = await begun(false), { strip } = renderer(() => { throw new Error('lost'); }), f = { w: 100, h: 300, acc: { fbo: {} }, held: null } as Record<string, unknown>;
    expect(() => strip(h, box, f)).toThrow('lost');
    expect([h.making, h.ready(), h.why, f.loose]).toEqual([null, false, 'fault', true]);
  });
});

describe('without float targets', () => {
  afterEach(() => void delete (globalThis as { __heldAboveOn?: boolean }).__heldAboveOn);
  it('the trial is off: nothing is made', async () => {
    (globalThis as { __heldAboveOn?: boolean }).__heldAboveOn = true;
    const out = [];
    for (const float of [false, true]) {
      const h = new HeldAbove(kit(float)), frame = {};
      h.begin(frame, ['b'], ls, ls, false, () => false);
      await tick();
      out.push(h.ahead(frame, ['b'], ls, ['l2'], () => false) && !!h.nextStrip(100, 300));
    }
    expect(out).toEqual([false, true]);
  });
});

describe('the pictures made at once in a drag (heldAllNow)', () => {
  afterEach(() => (delete (globalThis as { __heldAboveOn?: boolean }).__heldAboveOn, heldPicked([])));
  /** A Renderer with nothing but what heldAllNow uses; the piece (card px) at `card`, the frame drawn over `shown`, at `zoom` (dpr 2). */
  async function drag(card: number[], shown: number[], zoom = 1, holds = () => true) {
    (globalThis as { __heldAboveOn?: boolean }).__heldAboveOn = true;
    heldPicked(['l2']);
    const h = new HeldAbove(kit(), () => true), f = { w: 100, h: 300, loose: false, sceneKey: 'k', held: null };
    h.begin(f, ['b'], ls, ls, false, () => false);
    await tick();
    const made: number[][] = [];
    const r: Record<string, unknown> = {
      kit: { ...kit(), gl: { ...gl(), isContextLost: () => false }, pendingCount: 0 }, heldAt: { f, r: { scale: 1 } }, heldInput: { layers: ls }, heldAbove: h,
      heldShown: () => true, heldBase: () => ['b'], holdsPictures: holds, drawnShown: shown, drawnView: { zoom, dpr: 2 }, heldCard: null, heldWaits: {}, heldAllMs: [], heldMade: false, heldPast: false, heldOut: false,
      pieceBoxOf(this: Record<string, unknown>) { this.heldCard = card; return [10, 10, 40, 40]; },
      // (the set is made, then dropped again before it is used: as when the frame grows)
      heldStrip: (_i: unknown, _r: unknown, _f: unknown, _h: unknown, box: number[]) => made.push(box),
    };
    const now = (later = false) => (Renderer.prototype as unknown as { heldAllNow: (later: boolean) => void }).heldAllNow.call(r, later);
    return { r, now, made };
  }
  it('at the press a piece that reaches past what is drawn makes nothing; the next picture of the drag makes it', async () => {
    const { r, now, made } = await drag([90, 10, 130, 40], [0, 0, 100, 300]);
    now();
    expect([made.length, r.heldPast, r.heldWaits]).toEqual([0, true, { past: 1 }]);
    now(true);
    expect(made.length).toBe(1);
  });
  it('with the whole card in view (zoom x dpr not above 1) the press makes them as before, the piece past what is drawn or not', async () => {
    const { r, now, made } = await drag([90, 10, 130, 40], [0, 0, 100, 300], 0.4);
    now();
    expect([made.length, r.heldPast, r.heldWaits]).toEqual([1, false, {}]);
  });
  it('in 3D paper (ThreeRenderer) nothing is made, at the press nor later; the everyday renderer makes them', async () => {
    const three = (ThreeRenderer.prototype as unknown as { holdsPictures: () => boolean }).holdsPictures, plain = (Renderer.prototype as unknown as { holdsPictures: () => boolean }).holdsPictures;
    const { now, made } = await drag([10, 10, 40, 40], [0, 0, 100, 300], 0.4, three);
    now();
    now(true);
    expect([made.length, plain.call({})]).toEqual([0, true]);
  });
  it('a small card: made once while the button is down and nothing has moved, and not again at the first move; a crowded one waits for the move', async () => {
    for (const [layers, want] of [[6, 1], [40, 0]] as const) {
      const { r, now, made } = await drag([10, 10, 40, 40], [0, 0, 100, 300]), turns: (() => void)[] = [];
      vi.stubGlobal('requestAnimationFrame', (f: () => void) => turns.push(f));
      vi.stubGlobal('cancelAnimationFrame', () => {});
      const P = Renderer.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
      Object.assign(r, { heldTimer: null, heldTried: false, heldFence: null, heldInput: { layers: Array.from({ length: layers }, (_, i) => ls[i] ?? lay(`l${i}`)) }, heldSoon: P.heldSoon, heldAllNow: P.heldAllNow, looksRound: () => ({ scene: 0, capture: 0 }), dropAside() {} });
      (r.kit as Record<string, unknown>).hand = () => 2;
      const ha = r.heldAbove as HeldAbove, all = (r.heldInput as { layers: typeof ls }).layers;
      ha.begin((r.heldAt as { f: object }).f, ['b'], all, all, false, () => false);
      await tick();
      ha.ready = () => made.length > 0;
      (r.heldSoon as () => void)();
      for (let i = 0; i < 4 && turns.length; i++) turns.shift()!();
      expect([layers, made.length, r.heldMade]).toEqual([layers, want, false]);
      if (want) (now(), expect(made.length).toBe(1));
    }
    vi.unstubAllGlobals();
  });
  it('made at the press: not again before the next picture of the drag is drawn', async () => {
    const { r, now, made } = await drag([10, 10, 40, 40], [0, 0, 100, 300]);
    now();
    now(true);
    expect([made.length, r.heldPast, r.heldWaits]).toEqual([1, false, { again: 1 }]);
  });
});
