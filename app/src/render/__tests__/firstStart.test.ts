// A first start: the card is shown when what IT is drawn with is there, not when every drawing program is (Renderer.warmFor, GluePass.stillFor).
import { describe, expect, it, vi } from 'vitest';
import { createGluePass, glueProgramList } from '../../glue/gluePass';
import { glueNeeds } from '../../glue/needs';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { Layer, Project } from '../../model/types';
import type { GLKit } from '../glkit';
import { RENDER_PROGRAMS, Renderer } from '../Renderer';

/** A kit that makes a program when it is told to. */
function fakeKit() {
  const asked: string[] = [], end = new Map<string, () => void>(), there = new Set<string>();
  const base = { isContextLost: () => false };
  const gl = new Proxy(base, { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : k === k.toUpperCase() ? 1 : () => null) });
  const kit = {
    gl,
    colorBufferFloat: false,
    asked,
    programAsync: (n: string) => (asked.push(n), new Promise<void>((res) => end.set(n, () => (there.add(n), res())))),
    isReady: () => false, // (nothing is primed: there is no graphics chip here)
    program: vi.fn(),
    texture: () => ({}),
    target: () => ({ bind() {}, bindDrawBuffers() {}, dispose() {}, textures: [{}] }),
    gpuIdle: () => Promise.resolve(),
  };
  const finish = async (which: (n: string) => boolean): Promise<void> => {
    for (const [n, f] of end) if (which(n)) f();
    for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0));
  };
  return { kit: kit as unknown as GLKit, asked, finish };
}
function rig() {
  const k = fakeKit(), glue = createGluePass(k.kit);
  const r = Object.assign(Object.create(Renderer.prototype), { kit: k.kit, glue, cache: { dummyTex: () => null }, warming: null, warmDone: false, firstDone: false, firstWarm: null, tableWait: null, laterCame: null, glitterThere: false, warmTimes: {}, invalidate: vi.fn(), prime: vi.fn(), paper() {}, paper2() {}, wear() {}, crumple() {}, optical: () => ({ grainTexture() {} }), prefetchFullPiece() {} }) as Renderer;
  return { ...k, glue, r };
}
const LATER = /^(render-table|glue-tape-\d|glue-surface-[56])$/;
const card = (...layers: Layer[]): Project => ({ ...createProject({ styleId: 'kindergarten' }), layers });
const shown = (r: Renderer, project: Project): { yet: boolean } => {
  const s = { yet: false };
  void r.warmFor(() => ({ project, beside: [] })).then(() => (s.yet = true));
  return s;
};

describe('the programs of a first start', () => {
  it('are all asked for in one go (or the browser would not keep them), those of every card first', () => {
    const { r, asked } = rig();
    void r.warmUp();
    expect([...asked].sort()).toEqual([...RENDER_PROGRAMS.map(([n]) => n), ...glueProgramList().map(([n]) => n)].sort());
    const from = asked.findIndex((n) => LATER.test(n));
    expect(asked.slice(from).every((n) => LATER.test(n))).toBe(true);
    expect(asked.slice(from)).toHaveLength(8);
  });

  it('an empty card waits for none of the large ones; files and the other modes wait for all', async () => {
    const { r, finish } = rig(), p = card(), s = shown(r, p);
    let all = false;
    void r.warmUp().then(() => (all = true));
    await finish((n) => !LATER.test(n) && n !== 'render-piece');
    expect([s.yet, r.ready]).toEqual([false, false]);
    await finish((n) => !LATER.test(n));
    expect([s.yet, r.ready, all]).toEqual([true, true, false]);
    await finish(() => true);
    expect(all).toBe(true);
    expect(r.stillFor(p)).toEqual([]);
  });

  it('a card with tape waits for its own tape, and for no other', async () => {
    const base = card(), tape = { ...createTapeLayer(base, 100, 100), tape: 'washi' as const }, p = card(tape), { r, finish } = rig(), s = shown(r, p);
    await finish((n) => !LATER.test(n));
    expect(s.yet).toBe(false);
    await finish((n) => n === 'glue-tape-1');
    expect(s.yet).toBe(false);
    await finish((n) => n === 'glue-tape-2');
    expect(s.yet).toBe(true);
    expect(r.coming()).toEqual(['tape', 'glue']);
    await finish(() => true);
    expect(r.coming()).toEqual([]);
  });

  it('a card on a table waits for the table: without it there is no picture', async () => {
    const base = card(), on = (showSurface: boolean): Project => ({ ...base, finish: { ...base.finish, showSurface } }), { r, finish } = rig(), s = shown(r, on(true));
    await finish((n) => !LATER.test(n));
    expect(r.tableFor(on(false))).toBeNull();
    expect(r.tableFor(on(true))).not.toBeNull();
    expect(s.yet).toBe(false);
    await finish((n) => n === 'render-table');
    expect(r.tableFor(on(true))).toBeNull();
    expect(s.yet).toBe(true);
  });
});

describe('tape laid before its program is there', () => {
  it('is left out of the picture, which says what it lacks; it is drawn when the program has come', async () => {
    const { glue, finish } = rig();
    void glue.warmUp('later');
    const p = card(), tape = { ...createTapeLayer(p, 100, 100), tape: 'masking' as const }, lack = vi.fn();
    const ctx = { project: p, pxPerMm: 4, view: [1, 0, 0, 0, 1, 0, 0, 0, 1], targetSize: [100, 100], target: { bindDrawBuffers() {} }, lack } as never;
    const rl = { layer: tape, look: {}, layerMatrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] } as never;
    glue.drawTapeLayer(ctx, tape, rl);
    expect(lack).toHaveBeenCalledTimes(1);
    expect(lack.mock.calls[0][0]).toBe("the shader 'glue-tape-1'");
    expect(lack.mock.calls[0][2]).toEqual([tape.id]);
    await finish((n) => n === 'glue-tape-1');
    await lack.mock.calls[0][1];
    expect(glue.stillFor!(card(tape))).toEqual([]);
  });
});

describe('what tape and glue a card draws with', () => {
  it('counts strips, squeezed glue, and what holds the pieces down', () => {
    const p = card(), shape = createShapeLayer(p, 'star');
    const taped = { ...shape, look: { ...shape.look, glue: { type: 'tape-corners' as const } } }, hot = { ...shape, look: { ...shape.look, glue: { type: 'hot-glue' as const } } };
    expect(glueNeeds(card(taped)).tapes.size).toBe(1);
    expect([...glueNeeds(card(hot)).glues]).toEqual(['hot-glue']);
    expect(glueNeeds(card(), [createTapeLayer(p, 0, 0)]).tapes.size).toBe(1);
  });
});
