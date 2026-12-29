/** A word in which one letter was changed: only that letter is cut again, and every piece is the one that a new cut of all would give. */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFontBytesLoader } from '../../fonts/fontFiles';
import { createProject, createTextLayer } from '../../model/factory';
import type { Project, TextLayer } from '../../model/types';
import { LayerBuilder } from '../builder';
import { sourceSign } from '../sourceSign';
import type { BuiltLayer, FillSpec, PieceSource } from '../types';
import { PieceWorkerPool } from '../worker/pool';
import { InProcessWorker } from './fakeWorker';

const m = vi.hoisted(() => ({ pool: null as unknown }));
vi.mock('../worker/pool', async (orig) => ({ ...(await orig<object>()), getPiecePool: () => m.pool }));

interface NodeFs {
  readFileSync(p: string): Uint8Array;
  readdirSync(p: string): string[];
  existsSync(p: string): boolean;
}
// (magazine letters come out of font files)
beforeAll(async () => {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs, root = 'node_modules/@fontsource';
  setFontBytesLoader(async (url) => {
    const name = decodeURIComponent(url.split('?')[0].split('/').pop()!), fam = fs.readdirSync(root).find((d) => fs.existsSync(`${root}/${d}/files/${name}`));
    const b = fs.readFileSync(`${root}/${fam}/files/${name}`);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  });
});
const workers: InProcessWorker[] = [];
beforeEach(() => {
  workers.length = 0;
  m.pool = new PieceWorkerPool(2, () => {
    const w = new InProcessWorker();
    workers.push(w);
    return w as unknown as Worker;
  });
});
/** Letters cut so far. */
const cuts = () => workers.flatMap((w) => w.received).filter((q) => q.type === 'build' || q.type === 'cut').length;

const print = (b: BuiltLayer) => b.pieces.map((q) => [q.key, q.x, q.y, q.width, q.height, q.version, q.grainAngle, q.elevationMm, q.albedo.data.reduce((h, v) => Math.imul(h ^ v, 16777619) >>> 0, 1), q.fields.reduce((h, v) => Math.imul(h ^ v, 16777619) >>> 0, 1), JSON.stringify(q.rings).length].join(' '));

function word(more: Partial<TextLayer> = {}): { p: Project; l: TextLayer } {
  const p = { ...createProject({ dpi: 60 }), id: 'one card' };
  const l = { ...createTextLayer(p, 'MERRY\nNOEL'), id: 't1', seed: 5, fontId: 'snip-block', colorMode: 'custom', letterColors: [...'MERRY NOEL'].map((_, i) => (i % 2 ? '#b03a2e' : '#2f7d4f')), ...more } as TextLayer;
  p.layers = [l];
  return { p, l };
}

/** (no coarse look in between: it would be counted too) */
function calm(): LayerBuilder {
  const b = new LayerBuilder({ quickLooks: false });
  b.setGesture(false);
  return b;
}

describe('one changed letter', () => {
  it('in another colour: that letter alone is cut again, and all are as if cut anew', async () => {
    const { p, l } = word(), b = calm();
    const first = (await b.ensure(p, l))!, n = cuts();
    expect(first.pieces.length).toBeGreaterThanOrEqual(9);
    const red: TextLayer = { ...l, letterColors: l.letterColors.map((c, i) => (i === 2 ? '#12a4b6' : c)) };
    const next = (await b.ensure(p, red))!, again = cuts() - n;
    const anew = (await new LayerBuilder({ quickLooks: false }).ensure(p, red))!;
    expect(print(next)).toEqual(print(anew));
    expect(again).toBe(1);
  });

  it('another letter in the second line: the first line is not cut again', async () => {
    const { p, l } = word(), b = calm();
    await b.ensure(p, l);
    const n = cuts(), other = { ...l, text: 'MERRY\nNOEM' }, next = (await b.ensure(p, other))!, again = cuts() - n;
    expect(print(next)).toEqual(print((await new LayerBuilder({ quickLooks: false }).ensure(p, other))!));
    expect(again).toBeLessThanOrEqual(5);
  });

  it.each([
    ['without backing', { backing: 'none' }],
    ['magazine letters', { fontId: 'headline' }],
    ['a word of thirty', { text: 'HAPPYNEW\nYEARDEAR\nFRIENDSOF\nMINES' }],
  ] as [string, Partial<TextLayer>][])('%s: one colour, then one letter, as if cut anew', async (_, more) => {
    const text = more.text ?? 'MERRY\nNOEL', { p, l } = word({ ...more, letterColors: [...text].map((_c, i) => (i % 2 ? '#b03a2e' : '#2f7d4f')) }), b = calm();
    const all = (await b.ensure(p, l))!.pieces.length, n = cuts();
    const red: TextLayer = { ...l, letterColors: l.letterColors.map((c, i) => (i === 2 ? '#12a4b6' : c)) }, other: TextLayer = { ...red, text: `${text.slice(0, -1)}K` };
    const one = (await b.ensure(p, red))!, again = cuts() - n, two = (await b.ensure(p, other))!, more2 = cuts() - n - again;
    expect(print(one)).toEqual(print((await new LayerBuilder({ quickLooks: false }).ensure(p, red))!));
    expect(print(two)).toEqual(print((await new LayerBuilder({ quickLooks: false }).ensure(p, other))!));
    expect(again).toBe(1);
    expect(more2).toBeLessThan(all);
  });
  it('at another size every letter is cut again', async () => {
    const { p, l } = word(), b = calm();
    const first = (await b.ensure(p, l))!, n = cuts();
    await b.ensure(p, { ...l, sizeMm: l.sizeMm * 1.3 });
    expect(cuts() - n).toBeGreaterThanOrEqual(first.pieces.length);
  });
});

describe('what a piece is cut from', () => {
  const src = (fill: FillSpec, more: Partial<PieceSource> = {}): PieceSource => ({ key: 'g1', mask: { width: 5, height: 3, data: new Uint8Array(15).fill(9) }, originX: 1, originY: 2, fill, look: { a: 1 } as unknown as PieceSource['look'], elevationMm: 0, seed: 3, ...more });
  const printed = (draw: (c: OffscreenCanvasRenderingContext2D) => void): FillSpec => ({ kind: 'printed', paperColor: '#fff', draw });
  const line = (x: number, colour = '#000') => printed((c) => { c.save(); c.fillStyle = colour; c.beginPath(); c.moveTo(x, 1); c.lineTo(4, 4); c.fill('nonzero'); c.restore(); });

  it('has the same text for the same drawing, and another for any other', () => {
    const a = sourceSign(src(line(1)), 'x');
    expect(a).toBeTruthy();
    expect(sourceSign(src(line(1)), 'x')).toBe(a);
    const others = [sourceSign(src(line(1.0000001)), 'x'), sourceSign(src(line(1, '#001')), 'x'), sourceSign(src(line(1)), 'y'), sourceSign(src(line(1), { originX: 1.5 }), 'x'), sourceSign(src(line(1), { mask: { width: 5, height: 3, data: new Uint8Array(15).fill(8) } }), 'x')];
    expect(new Set([a, ...others]).size).toBe(6);
  });

  it('says nothing about a drawing it cannot follow', () => {
    expect(sourceSign(src(printed((c) => void c.drawImage({} as ImageBitmap, 0, 0))), 'x')).toBeNull();
    expect(sourceSign(src(printed((c) => void c.measureText('a').width)), 'x')).toBeNull();
    expect(sourceSign(src(printed((c) => (c.globalAlpha *= 0.5))), 'x')).toBeNull();
    // (set before: then it is known)
    expect(sourceSign(src(printed((c) => { c.globalAlpha = 1; c.globalAlpha *= 0.5; })), 'x')).toBeTruthy();
  });
});
