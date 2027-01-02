/** A page of a newspaper or a magazine on the pieces cut from it (build/printedPage.ts): its columns, how it is cut and turned, what shows through, and whose pieces have it. */
import { beforeAll, describe, expect, it } from 'vitest';
import { setFontBytesLoader } from '../../fonts/fontFiles';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import type { Layer, PaperTypeId, ShapeLayer } from '../../model/types';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { normalizeProject } from '../../project/zip';
import { buildPieces } from '../pieceJobs';
import { paintPage, pageOf, pageReady } from '../printedPage';
import { shapeSources } from '../shapes';
import type { BuiltPiece, SourceContext } from '../types';
import { PieceWorkerPool } from '../worker/pool';
import { InProcessWorker } from './fakeWorker';

beforeAll(async () => {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string): Uint8Array };
  setFontBytesLoader(async (url) => { const b = fs.readFileSync(url.startsWith('/@fs') ? url.slice(4) : `.${url}`); return new Uint8Array(b).buffer as ArrayBuffer; /* (a copy: what readFileSync gives may be a part of a larger buffer, and its own slice is no copy) */ });
  await pageReady();
});

const GROUND = { newspaper: [218, 212, 203], magazine: [244, 242, 238] };
type Kind = keyof typeof GROUND;
/** A sheet of so many mm, at `mm` pixels to a mm. */
function cut(paper: Kind, seed: number, o: { wide?: number; mm?: number; x?: number; y?: number; through?: number; ground?: number[] } = {}): { w: number; d: Uint8ClampedArray } {
  const { wide = 40, mm = 6, x = 0, y = 0, through = 0, ground = GROUND[paper] } = o, w = Math.round(wide * mm), d = new Uint8ClampedArray(4 * w * w);
  for (let k = 0; k < d.length; k += 4) d.set([...ground, 255], k);
  paintPage(d, w, w, Math.round(x * mm), Math.round(y * mm), mm, { paper, seed, through });
  return { w, d };
}
const light = (d: Uint8ClampedArray, k: number): number => 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];

describe('the page', () => {
  it('has its print in two columns, with nothing over the edge of either, and about as much ink as a printed page', () => {
    for (const paper of ['newspaper', 'magazine'] as const) {
      const { plate: [p] } = pageOf(paper), mm = p.w / 96, ink = (x0: number, x1: number, y0: number, y1: number): number => { let sum = 0, n = 0; for (let y = Math.round(y0 * mm); y < y1 * mm; y++) for (let x = Math.round(x0 * mm); x < x1 * mm; x++, n++) sum += p.d[y * p.w + x] / 255; return sum / n; };
      // small print, and the gap beside it at the edge of the page
      expect(ink(2, 46, 100, 128), paper).toBeGreaterThan(0.1);
      expect(ink(2, 46, 100, 128), paper).toBeLessThan(0.3);
      expect(ink(95, 96, 0, 30) + ink(0, 1, 100, 160) + ink(95, 96, 100, 160), paper).toBeLessThan(0.002);
      // (beside the line between the columns)
      expect(ink(46.9, 47.7, 100, 128), paper).toBeLessThan(0.01);
    }
  });

  it('newspaper: dark grey ink on grey paper, and a picture of dots, half of them where it is half dark', () => {
    let dark = 255, n = 0;
    for (let seed = 1; seed < 9; seed++) { const { d } = cut('newspaper', seed); for (let k = 0; k < d.length; k += 4) { dark = Math.min(dark, light(d, k)); if (light(d, k) < 130) n++; } }
    expect(dark).toBeGreaterThan(35);
    expect(dark).toBeLessThan(75);
    expect(n / (8 * 240 * 240)).toBeGreaterThan(0.08);
    // the sky of the picture from near and from far: the same grey
    const [near, , , far] = pageOf('newspaper').plate, mean = (l: typeof near): number => { const mm = l.w / 96; let sum = 0, c = 0; for (let y = Math.ceil(50 * mm); y < 58 * mm; y++) for (let x = Math.ceil(6 * mm); x < 60 * mm; x++, c++) sum += l.d[y * l.w + x]; return sum / c / 255; };
    expect(Math.abs(mean(near) - mean(far))).toBeLessThan(0.03);
    expect(mean(near)).toBeGreaterThan(0.25);
    expect(mean(near)).toBeLessThan(0.65);
  });

  it('magazine: black and coloured letters, a picture in colour, white letters in a box of colour', () => {
    const seen = { red: 0, blue: 0, black: 0, green: 0 };
    for (let seed = 1; seed < 30; seed++) { const { d } = cut('magazine', seed, { mm: 4 }); for (let k = 0; k < d.length; k += 4) { const [r, g, b] = [d[k], d[k + 1], d[k + 2]]; if (r > 150 && g < 70) seen.red++; if (b > 110 && r < 70) seen.blue++; if (r < 50 && g < 50 && b < 50) seen.black++; if (g > 90 && r < 70 && b < 110 && b > 80) seen.green++; } }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(200);
  });

  it('each piece is cut from its own place and way round, the same piece always from the same, at any size', () => {
    const turns = new Set<string>();
    for (let seed = 1; seed < 7; seed++) { const { d } = cut('newspaper', seed); expect(cut('newspaper', seed).d).toEqual(d); turns.add(d.slice(0, 4000).join()); }
    expect(turns.size).toBe(6);
    const small = cut('newspaper', 7, { mm: 4 }), large = cut('newspaper', 7, { mm: 12 }), part = cut('newspaper', 7, { mm: 4, wide: 20, x: 10, y: 10 });
    let off = 0, n = 0;
    for (let y = 1; y < small.w - 1; y += 3) for (let x = 1; x < small.w - 1; x += 3, n++) {
      let sum = 0;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) sum += light(large.d, 4 * ((3 * y + j) * large.w + 3 * x + i)) / 9;
      if (Math.abs(light(small.d, 4 * (y * small.w + x)) - sum) > 40) off++;
    }
    expect(off / n).toBeLessThan(0.02);
    for (let y = 0; y < part.w; y += 5) for (let x = 0; x < part.w; x += 5) expect(Math.abs(light(part.d, 4 * (y * part.w + x)) - light(small.d, 4 * ((y + 40) * small.w + x + 40)))).toBeLessThan(2);
  });

  it('the other side comes through faintly and soft, more the more the sheet lets through', () => {
    const veil = (through: number): number => { const a = cut('newspaper', 3).d, b = cut('newspaper', 3, { through }).d; let most = 0; for (let k = 0; k < a.length; k += 4) most = Math.max(most, light(a, k) - light(b, k)); return most; };
    expect(veil(0.1)).toBeGreaterThan(8);
    expect(veil(0.1)).toBeLessThan(40);
    expect(veil(0.16)).toBeGreaterThan(1.3 * veil(0.1));
  });

  it('a coloured sheet keeps its colour under the ink', () => {
    const { d } = cut('newspaper', 2, { ground: [178, 44, 46] });
    for (let k = 0; k < d.length; k += 40) { expect(d[k]).toBeLessThanOrEqual(178); expect(d[k]).toBeGreaterThan(d[k + 1]); }
  });
});

describe('a piece cut from it', () => {
  const p = createProject({ dpi: 150 }), of = (type: PaperTypeId, more: Partial<ShapeLayer> = {}, paper: object = {}): ShapeLayer => ({ ...createShapeLayer(p, 'heart', '#dad4cb'), id: 'a', seed: 5, width: 240, height: 240, look: { paper: { type, ...paper } }, ...more }) as ShapeLayer;
  const built = async (l: ShapeLayer, pool?: PieceWorkerPool): Promise<BuiltPiece[]> => buildPieces(await shapeSources(l, { look: resolveLook(p, l), buildScale: 1, canvasPxPerMm: 150 / 25.4 } as unknown as SourceContext), { pxPerMm: 150 / 25.4, group: false, pool } as Parameters<typeof buildPieces>[1]);
  const inked = ({ albedo: { data } }: BuiltPiece): number => { let dark = 0, n = 0; for (let k = 0; k < data.length; k += 4) if (data[k + 3] > 250) { n++; if (light(data, k) < 140) dark++; } return dark / n; };

  it('has the print when it is new; one from before is blank, and so is one that is to be plain', async () => {
    for (const type of ['newspaper', 'magazine'] as const) expect(inked((await built(of(type)))[0]), type).toBeGreaterThan(0.03);
    expect(inked((await built(of('newspaper', { pageV: undefined })))[0])).toBe(0);
    expect(inked((await built(of('newspaper', {}, { used: 'plain' })))[0])).toBe(0);
    expect(inked((await built(of('newspaper', { pageV: undefined }, { used: 'page' })))[0])).toBeGreaterThan(0.03);
    expect(inked((await built(of('kraft')))[0])).toBe(0);
  }, 60000);

  it('a worker prints the same', async () => {
    const pool = new PieceWorkerPool(1, () => new InProcessWorker() as unknown as Worker);
    const [b] = await built(of('newspaper'), pool), [a] = await built(of('newspaper'));
    expect(inked(b)).toBeGreaterThan(0.03);
    expect(b.albedo.data).toEqual(a.albedo.data);
  }, 60000);

  it('the other side is in the print, so no view draws one of its own over it; a blank page keeps the old one; the trunk of a tree is no page', async () => {
    const [a] = await built(of('newspaper')), [blank] = await built(of('newspaper', { pageV: undefined }));
    expect(a.look.paper.showThrough).toBe(0);
    expect(a.look.paper.usedThrough).toBeGreaterThan(0.04);
    expect(blank.look.paper.showThrough).toBeUndefined();
    const tree = await built(of('newspaper', { shape: 'tree' })), bare = tree.filter((q) => !q.look.paper.used);
    expect(tree.length - bare.length).toBeGreaterThan(0);
    expect(bare.length).toBeGreaterThan(0);
    for (const q of bare) expect(q.look.paper.usedThrough).toBeUndefined();
  }, 60000);

  it('lettering is never cut from a page, which nobody could read', () => {
    const t = createTextLayer(p, 'Hi');
    for (const used of [undefined, 'page'] as const) expect(resolveLook(p, { ...t, look: { paper: { type: 'newspaper', used } } } as Layer).paper.used).toBeUndefined();
  });

  it('is saved and opened; an old piece brought up to date stays blank, and nothing is said of it', () => {
    const again = (l: object): ShapeLayer => normalizeProject({ ...p, layers: [l as Layer] }).layers[0] as ShapeLayer;
    expect(again(of('newspaper')).pageV).toBe(1);
    expect('pageV' in again({ ...of('newspaper'), pageV: 2 })).toBe(false);
    expect(again(of('newspaper', {}, { used: 'page' })).look.paper?.used).toBe('page');
    const old = { ...p, layers: [of('magazine', { pageV: undefined })] }, now = toNewestLook(old).layers[0] as ShapeLayer;
    expect(olderLook(old).items).toEqual([]);
    expect([now.pageV, now.look.paper?.used]).toEqual([1, 'plain']);
  });
});
