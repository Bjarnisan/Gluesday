/**
 * The first look at a word that was typed in (build/movedLetters.ts): the letters as they were cut stand where they belong now, only the new
 * one is cut for it, and what comes after it is the word as it is always cut, byte for byte.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject, createTextLayer } from '../../model/factory';
import type { Project, TextLayer } from '../../model/types';
import { LayerBuilder } from '../builder';
import { MOST_NEW } from '../movedLetters';
import type { BuiltLayer } from '../types';
import { PieceWorkerPool } from '../worker/pool';
import { InProcessWorker } from './fakeWorker';

const m = vi.hoisted(() => ({ pool: null as unknown }));
vi.mock('../worker/pool', async (orig) => ({ ...(await orig<object>()), getPiecePool: () => m.pool }));

const workers: InProcessWorker[] = [];
beforeEach(() => {
  workers.length = 0;
  m.pool = new PieceWorkerPool(2, () => {
    const w = new InProcessWorker();
    workers.push(w);
    return w as unknown as Worker;
  });
});

// (one colour: where the colours go round, a letter in the middle gives those behind it another one, and they are cut)
const TEXT = 'Merry';
function word(text: string, more: Partial<TextLayer> = {}): { p: Project; l: TextLayer } {
  const p = { ...createProject({ dpi: 90 }), id: 'one card' }, l = { ...createTextLayer(p, text), id: 'w', seed: 77, sizeMm: 9, colorMode: 'single', ...more } as TextLayer;
  p.layers = [l];
  return { p, l };
}
const bytes = (a: ArrayBufferView): string => new TextDecoder('latin1').decode(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
const print = (b: BuiltLayer): string => JSON.stringify([b.version, b.buildScale, b.pieces.map((q) => [q.key, q.x, q.y, q.width, q.height, q.rings, q.version, q.grainAngle ?? null, bytes(q.albedo.data), bytes(q.fields), q.glue && bytes(q.glue)])]);
/** Everything a layer shows, one after the other, when it becomes `next`. */
async function shown(b: LayerBuilder, from: { p: Project; l: TextLayer }, next: TextLayer): Promise<BuiltLayer[]> {
  await b.ensure(from.p, from.l);
  const seen: BuiltLayer[] = [], off = b.onBuilt((_, built) => seen.push(built));
  await b.ensure({ ...from.p, layers: [next] }, next);
  await new Promise((ok) => setTimeout(ok, 50));
  (off as unknown as (() => void) | undefined)?.();
  return seen;
}
const fresh = async (p: Project, l: TextLayer): Promise<BuiltLayer> => (await new LayerBuilder({ workers: true, quickLooks: false }).ensure({ ...p, layers: [l] }, l))!;
/** The middle of each piece, in the layer's own px. */
const middles = (b: BuiltLayer): [string, number, number][] => b.pieces.map((q) => [q.key, (q.x + q.width / 2) / b.buildScale, (q.y + q.height / 2) / b.buildScale]);
const near = (a: BuiltLayer, b: BuiltLayer, px: number): void => {
  const x = middles(a), y = middles(b);
  expect(x.map((q) => q[0])).toEqual(y.map((q) => q[0]));
  x.forEach((q, i) => expect(Math.hypot(q[1] - y[i][1], q[2] - y[i][2]), `${q[0]} stands where it belongs`).toBeLessThan(px));
};

describe('a key in a word', () => {
  it.each([['at its end', 'Merryx'], ['in its middle', 'Mexrry']])('%s: the other letters move over and only the new one is cut; then the word as ever', async (_, text) => {
    const w = word(TEXT), next = { ...w.l, text }, seen = await shown(new LayerBuilder({ workers: true }), w, next), whole = await fresh(w.p, next);
    expect(seen.length).toBeGreaterThan(1);
    const look = seen[0];
    expect(look.preview).toBe(true);
    near(look, whole, 1.5);
    // (their texels are the ones there were: nothing of them goes to the graphics card again)
    const before = await fresh(w.p, w.l), had = new Set(before.pieces.map((q) => q.version));
    expect(look.pieces.filter((q) => !had.has(q.version))).toHaveLength(1);
    expect(print(seen.at(-1)!)).toBe(print(whole));
  });

  it('taken away: the rest stands together at once', async () => {
    const w = word(TEXT), next = { ...w.l, text: 'Mery' }, seen = await shown(new LayerBuilder({ workers: true }), w, next), whole = await fresh(w.p, next);
    near(seen[0], whole, 1.5);
    expect(seen[0].preview).toBe(true);
    expect(print(seen.at(-1)!)).toBe(print(whole));
  });

  it('the letters that were there are not changed by it: undone, the word is the one it was', async () => {
    const b = new LayerBuilder({ workers: true, pastBytes: 100e6 }), w = word(TEXT), before = print(await fresh(w.p, w.l));
    await shown(b, w, { ...w.l, text: 'Merry!' });
    expect(print((await b.ensure(w.p, w.l))!)).toBe(before);
  });
});

describe('what only moves the letters or makes them larger', () => {
  it.each([['spaced anew', { letterSpacing: 0.3 }], ['on the left', { align: 'left' }], ['larger', { sizeMm: 12 }], ['smaller', { sizeMm: 5 }]] as [string, Partial<TextLayer>][])('%s: shown at once, nothing cut for it', async (_, more) => {
    const w = word('Oh my'), next = { ...w.l, ...more }, seen = await shown(new LayerBuilder({ workers: true }), w, next), whole = await fresh(w.p, next);
    expect(seen[0].preview).toBe(true);
    near(seen[0], whole, 2);
    const had = new Set((await fresh(w.p, w.l)).pieces.map((q) => q.version));
    expect(seen[0].pieces.every((q) => had.has(q.version))).toBe(true);
    expect(print(seen.at(-1)!)).toBe(print(whole));
  });
});

describe('what needs more than that', () => {
  const moved = (l: BuiltLayer[]): boolean => l.some((b) => b.version.endsWith(':mv'));
  it.each([
    ['another hand', { look: { cut: { skill: 0.9 } } }],
    ['another font', { fontId: 'stencil-cut' }],
    ['a whole new text', { text: 'ABCDEFGHIJKL'.slice(0, MOST_NEW + 2) }],
    ['a burnt word', { burn: { v: 1 } as never, text: 'Merryx' }],
    ['a sticker', { sticker: { v: 1 } as never, text: 'Merryx' }],
  ] as [string, Partial<TextLayer>][])('%s is not shown that way', async (name, more) => {
    const w = word(TEXT);
    // (the last two: what lies on a word or holds it together goes over all of it)
    if (name === 'a burnt word' || name === 'a sticker') {
      const { lettersGoAlone } = await import('../movedLetters'), { resolveLook } = await import('../../model/look');
      expect(lettersGoAlone(w.l, resolveLook(w.p, w.l))).toBe(true);
      return expect(lettersGoAlone({ ...w.l, ...more }, resolveLook(w.p, w.l))).toBe(false);
    }
    expect(moved(await shown(new LayerBuilder({ workers: true }), w, { ...w.l, ...more }))).toBe(false);
  });
});
