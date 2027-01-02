/** A drawing with a bite on a card: laid on the sheets it was drawn over, gone with them, and not worked out more than is needed (settle.ts, drawn.ts). */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project, TextLayer } from '../../model/types';
import type { StoredStroke } from '../drawing';
import { emptyGrid, encodeBurn } from '../../model/burn';
import { emptySpill, encodeSpill } from '../../model/spill';
import type { BuiltPiece } from '../types';

vi.mock('../marks/tooth', () => {
  const n = 1024, tile = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 4; c++) tile[i * 4 + c] = 128 + 60 * Math.sin((i % n) / (7 + c)) * Math.cos(Math.floor(i / n) / (9 + c));
  return { paperData: () => ({ tile, warp: new Uint8Array(1024).fill(128) }), toothSampler: () => () => {} };
});
const lay = vi.hoisted(() => ({ n: 0, ms: 0 }));
vi.mock('../marks/bed', async (real) => { const m = await real<typeof import('../marks/bed')>(); return { ...m, layOn: (...a: Parameters<typeof m.layOn>) => { lay.n++; const t = performance.now(); while (performance.now() - t < lay.ms); return m.layOn(...a); } }; });
const { packStroke } = await import('../drawing');
const { createProject, createShapeLayer, createTextLayer } = await import('../../model/factory');
const { engine } = await import('../../engine/Engine');
const { heightAt } = await import('../marks/dent');

const base = createProject({ sizeMm: { w: 70, h: 50 } } as never), mm = base.canvas.dpi / 25.4;
/** A line across the card at height y (mm from its middle), over the sheet whose right edge is in the middle of the card. */
const over = (tool: 'crayon' | 'felt' | 'pencil', y: number): StoredStroke => ({ ...packStroke(tool, '#a02030', tool === 'crayon' ? 3.5 : 1.5, Array.from({ length: 41 }, (_, i) => [-20 + i, y]), 0.5, 3), on: [{ id: 'sheet', m: [1, 0, 0, 0, 1, 0, 15 * mm, 0, 1], r: [[-300, -200, 0, -200, 0, 200, -300, 200]] }] });
function card(strokes: StoredStroke[], more: Partial<TextLayer> = {}, id = 'c'): Project {
  const p = { ...structuredClone(base), id }, s = createShapeLayer(p, 'rect', '#2c5c9e'), l = createTextLayer(p, ' ');
  Object.assign(s, { id: 'sheet', seed: 2, width: 30 * mm, height: 40 * mm });
  s.look = { ...s.look, paper: { ...s.look.paper, thicknessMm: 0.6 } };
  s.transform = { ...s.transform, x: 20 * mm, y: 25 * mm };
  Object.assign(l, { id: `d${id}`, text: '', seed: 9, written: { v: 1, tool: 'crayon', strokes } }, more);
  l.transform = { ...l.transform, x: 35 * mm, y: 25 * mm };
  return { ...p, layers: [s, l] };
}
async function laid(p: Project, onScreen = false): Promise<BuiltPiece[]> {
  for (const l of p.layers) await engine.builder.ensure(p, l);
  return shown(p, onScreen);
}
const shown = (p: Project, onScreen = false): BuiltPiece[] => engine.renderInput(p, false, false, onScreen).layers.find((l) => l.layer.id === p.layers[1].id)!.built!.pieces;
/** How much colour there is a column, over the columns a..b (mm from the middle of the card). */
const colour = (p: BuiltPiece, a: number, b: number): number => { let s = 0; const x0 = Math.round(a * mm) - p.x, x1 = Math.round(b * mm) - p.x; for (let x = x0; x < x1; x++) if (x >= 0 && x < p.width) for (let y = 0; y < p.height; y++) s += p.albedo.data[(y * p.width + x) * 4 + 3]; return s / (x1 - x0); };

beforeAll(() => {
  const g = globalThis as { requestAnimationFrame?: unknown };
  g.requestAnimationFrame ??= () => 0;
  engine.builder.setWorkers(false);
});
beforeEach(() => void ((lay.n = 0), (lay.ms = 0)));

describe('a stroke on the card alone', () => {
  it('comes laid, and is not laid again while it lies there', async () => {
    const p = card([{ ...over('crayon', 0), on: undefined }], {}, 'alone');
    const [a] = await laid(p), n = lay.n;
    expect(n).toBe(1);
    expect(shown(p)[0]).toBe(a);
    expect(shown(p, true)[0]).toBe(a);
    expect(lay.n).toBe(n);
  });
  it('moved it meets other bumps, and the same stroke on a copy of the card those of the copy', async () => {
    const p = card([{ ...over('crayon', 0), on: undefined }], {}, 'moved'), [a] = await laid(p), far = structuredClone(p), copy = { ...structuredClone(p), id: 'copy' };
    copy.layers[1].id = 'of the copy';
    far.layers[1].transform.x += 0.3 * mm;
    const [b] = shown(far), [c] = await laid(copy);
    expect(b.albedo.data).not.toEqual(a.albedo.data);
    expect(b.ink!.grip!.press).toEqual(a.ink!.grip!.press);
    expect(c.albedo.data).not.toEqual(a.albedo.data);
    expect(new Set([a, b, c].map((q) => q.version)).size).toBe(3);
  });
});

describe('a stroke over a piece', () => {
  it('breaks beside the edge of the piece, in every pen, and nowhere else', async () => {
    for (const tool of ['crayon', 'felt', 'pencil'] as const) {
      const parts = await laid(card([over(tool, 0)], {}, `edge-${tool}`)), onCard = parts.find((q) => !q.ink!.on)!, onPiece = parts.find((q) => q.ink!.on)!;
      expect(colour(onCard, 0.3, 0.6), tool).toBeLessThan(0.5 * colour(onCard, 8, 14));
      expect(colour(onPiece, -4, -2), tool).toBeGreaterThan(0.5 * colour(onPiece, -14, -8));
    }
  });
  it('goes with the piece: moved, the piece keeps the very picture that was drawn on it', async () => {
    const p = card([over('crayon', 0)], {}, 'with'), was = (await laid(p)).map((q) => q.albedo.data), n = lay.n, away = structuredClone(p);
    away.layers[0].transform.x += 9 * mm;
    away.layers[0].transform.rotation = 0.4;
    expect(shown(away).map((q) => q.albedo.data)).toEqual(was);
    expect(lay.n).toBe(n);
  });
  it('many of them are laid a few in each picture on the screen, all at once for a file', async () => {
    const p = card(Array.from({ length: 9 }, (_, i) => over('pencil', -12 + 3 * i)), {}, 'many');
    for (const l of p.layers) await engine.builder.ensure(p, l);
    const again = vi.spyOn(engine, 'requestRender').mockImplementation(() => {});
    lay.n = 0;
    lay.ms = 3;
    const all = shown(p, true).length;
    expect(all).toBe(18);
    expect(lay.n).toBeLessThan(9);
    expect(again).toHaveBeenCalled();
    let turns = 1;
    for (; again.mock.calls.length && turns < 40; turns++) again.mockClear(), shown(p, true);
    expect([turns > 2, turns < 40, lay.n]).toEqual([true, true, all]);
    const q = card(Array.from({ length: 9 }, (_, i) => over('pencil', -12 + 3 * i)), {}, 'file');
    await laid(q);
    expect(lay.n).toBe(2 * all);
    again.mockRestore();
  });
});

describe('what was done to a drawing', () => {
  const line = { ...over('pencil', 0), on: undefined }, HOLE = { v: 1, list: [{ x: 10 * mm, y: 0, d: 5, t: 'punch', s: 1, n: 5, f: 2 }] };
  /** The same after it was moved a little: laid anew from its grip. */
  const moved = (p: Project): BuiltPiece => { const far = structuredClone(p); far.layers[1].transform.y += 1.3 * mm; return shown(far)[0]; };
  it('a hole stays a hole when the drawing is laid anew, and the groove of the pencil is gone with it', async () => {
    const p = card([line], { pokes: HOLE } as never, 'hole');
    for (const q of [(await laid(p))[0], moved(p)]) {
      expect(colour(q, 9, 11)).toBeLessThan(0.05 * colour(q, 0, 4));
      const deep = (d: number): number => { let m = 0; for (let y = 0; y < q.height; y++) m = Math.max(m, -heightAt(q.ink!.map, y * q.width + Math.round(d * mm) - q.x)); return m; };
      expect(deep(10)).toBeLessThan(0.6 * deep(2));
    }
  });
  it('so does what a fire took, and a stain stays on it', async () => {
    const g = emptyGrid(-60, -60, 4, 60, 30), s = emptySpill(-100, -100, 5, 60, 40);
    for (let j = 0; j < 30; j++) for (let i = 0; i < 60; i++) g.gone[j * 60 + i] = Math.hypot(i - 45, j - 15) < 8 ? 255 : 0;
    for (let j = 10; j < 30; j++) for (let i = 10; i < 50; i++) s.bytes[j * 60 + i] = s.bytes[2 * 60 * 40 + j * 60 + i] = 200;
    const plain = await laid(card([line], {}, 'plain')), fire = card([line], { burn: encodeBurn(g) } as never, 'fire'), cocoa = card([line], { spill: encodeSpill(s) } as never, 'cocoa');
    await laid(fire);
    await laid(cocoa);
    const at = 120 / mm, burnt = moved(fire);
    expect(colour(burnt, at - 1, at + 1)).toBeLessThan(0.1 * colour(plain[0], at - 1, at + 1));
    expect(colour(burnt, -12, -9)).toBeGreaterThan(0.5 * colour(plain[0], -12, -9));
    const blue = (q: BuiltPiece): number => { let a = 0, b = 0; for (let k = 0; k < q.width * q.height * 4; k += 4) (a += q.albedo.data[k + 3]), (b += q.albedo.data[k + 2]); return b / a; };
    expect(blue(moved(cocoa))).toBeLessThan(0.9 * blue(plain[0]));
  });
  it('drawn over a hole that was there it has none in it, on the card; on a piece over that hole it has', async () => {
    const at = { ...HOLE.list[0], x: 45 * mm, y: 25 * mm }, holed = { pokes: { v: 1, list: [at] } } as Partial<Project>, stroke = { ...over('crayon', 0), s: 77 }; // (one that no other test has drawn)
    const p = card([{ ...stroke, on: undefined }], {}, 'over'), [plain] = await laid(p), q = { ...p, ...holed };
    for (const on of [false, true]) {
      const [now] = shown(q as Project, on);
      expect(colour(now, 9, 11)).toBeLessThan(0.05 * colour(plain, 9, 11));
      expect(colour(now, 0, 4)).toBe(colour(plain, 0, 4));
      // (laid in the page now and not in the worker: away from the hole no dot is another one)
      let other = 0;
      for (let y = 0; y < now.height; y++) for (let x = 0; x < now.width; x++) { const k = 4 * (y * now.width + x), at = (x + now.x) / mm; if (at < 6.5 || at > 13.5) for (let c = 0; c < 4; c++) if (now.albedo.data[k + c] !== plain.albedo.data[k + c]) other++; }
      expect(other).toBe(0);
      expect(shown(q as Project, on)[0]).toBe(now);
    }
    expect(shown(p)[0].albedo.data).toEqual(plain.albedo.data);
    // (a hole elsewhere is none of its business)
    expect(shown({ ...p, pokes: { v: 1, list: [{ ...at, y: 6 * mm }] } } as Project)[0]).toBe(plain);
    // over the sheet: the hole in the card is under it
    const r = card([stroke], {}, 'on sheet'), was = await laid(r), now = shown({ ...r, pokes: { v: 1, list: [{ ...at, x: 25 * mm }] } } as Project), part = (x: BuiltPiece[]) => x.find((k) => k.ink!.on)!;
    expect(part(now).albedo.data).toEqual(part(was).albedo.data);
  });
});
