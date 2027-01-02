/**
 * Writing with a bite that was punched, burnt or stained afterwards (marks/gripParts.ts): the ink is laid anew from its grip on the sheets that are there,
 * and a photo looks at nothing but the grip, so what was done to the ink has to be done to that. Writing from before (bite 1) keeps its look.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Project, TextLayer } from '../../model/types';
import type { MarkTool } from '../marks/types';
import { emptyGrid, encodeBurn } from '../../model/burn';
import { emptySpill, encodeSpill } from '../../model/spill';
import { setSeededRandom } from '../../util/random';
import type { BuiltPiece } from '../types';

vi.mock('../marks/tooth', () => {
  const n = 1024, tile = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 4; c++) tile[i * 4 + c] = 128 + 60 * Math.sin((i % n) / (7 + c)) * Math.cos(Math.floor(i / n) / (9 + c));
  return { paperData: () => ({ tile, warp: new Uint8Array(1024).fill(128) }), toothSampler: () => () => {} };
});
const { createProject, createShapeLayer, createTapeLayer, createTextLayer } = await import('../../model/factory');
const { engine } = await import('../../engine/Engine');
const { buildScene3D } = await import('../../three/scene3d');
const { inkFilm } = await import('../../raytrace/films');

setSeededRandom(7); // (one card, one hand, every time)
const base = createProject({ sizeMm: { w: 70, h: 50 } } as never), mm = base.canvas.dpi / 25.4, PENS = ['crayon', 'felt', 'pencil', 'ballpoint'] as const;
const WORD = createTextLayer(base, 'mmmmm');
setSeededRandom(null);
/** A word in the middle of the card (always the same card: its id is the hand that writes). */
function card(tool: MarkTool, bite: 1 | 2, more: object, id: string): Project {
  const p = structuredClone(base), l = structuredClone(WORD);
  Object.assign(l, { id: `w${id}`, seed: 9, sizeMm: 12, written: { v: 1, tool, e: 4, flow: 2, bite, dent: 1, hand: 'plain' } }, more);
  l.transform = { ...l.transform, x: 35 * mm, y: 25 * mm };
  return { ...p, layers: [l] };
}
const HOLE = { pokes: { v: 1, list: [{ x: 0, y: 0, d: 12, t: 'punch', s: 1, n: 5, f: 2 }] } };
const fire = (() => { const g = emptyGrid(-120, -120, 4, 60, 60); for (let j = 0; j < 60; j++) for (let i = 0; i < 60; i++) g.gone[j * 60 + i] = Math.hypot(i - 30, j - 30) < 20 ? 255 : 0; return { burn: encodeBurn(g) }; })();
const cocoa = (() => { const s = emptySpill(-200, -150, 5, 80, 60); for (let i = 0; i < 80 * 60; i++) s.bytes[i] = s.bytes[2 * 80 * 60 + i] = 200; return { spill: encodeSpill(s) }; })();

async function input(p: Project) {
  for (const l of p.layers) await engine.builder.ensure(p, l);
  return engine.renderInput(p, false, false, false);
}
/** The ink as it is shown (Standard and 3D paper lay the same picture), and as a film in a photo. */
async function seen(p: Project): Promise<{ shown: BuiltPiece; three: BuiltPiece; photo: (x0: number, x1: number, r: number) => number }> {
  const i = await input(p), shown = i.layers[0].built!.pieces[0], inks = buildScene3D(i).inks, q = inks[0], film = inkFilm(q, true)!;
  expect(film.grip).toBeDefined();
  return {
    shown, three: q.piece,
    photo: (x0, x1, r) => within(film.tex.data, film.tex.width, film.tex.height, shown.x + film.crop[0] * shown.width, shown.y + film.crop[1] * shown.height, x0, x1, r),
  };
}
/** The mean of how much ink there is between x0 and x1 mm from the middle of the word, up and down as far as r mm. */
function within(d: ArrayLike<number>, w: number, h: number, ox: number, oy: number, x0: number, x1: number, r: number): number {
  let s = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x + ox > x0 * mm && x + ox < x1 * mm && Math.abs(y + oy) < r * mm) (s += d[(y * w + x) * 4 + 3]), n++;
  return s / Math.max(1, n);
}
const ink = (p: BuiltPiece, x0: number, x1: number, r: number): number => within(p.albedo.data, p.width, p.height, p.x, p.y, x0, x1, r);

beforeAll(() => {
  const g = globalThis as { requestAnimationFrame?: unknown };
  g.requestAnimationFrame ??= () => 0;
  engine.builder.setWorkers(false);
});

describe('writing made now', () => {
  for (const [what, done] of [['punched', HOLE], ['burnt', fire]] as const)
    it(`is gone where it was ${what}, with every pen and in every view, and nowhere else`, async () => {
      for (const tool of PENS) {
        const plain = await seen(card(tool, 2, {}, `${what}-${tool}-plain`)), now = await seen(card(tool, 2, done, `${what}-${tool}`));
        expect(ink(plain.shown, -3, 3, 3), tool).toBeGreaterThan(1);
        for (const v of ['shown', 'three'] as const) {
          expect(ink(now[v], -3, 3, 3), `${tool} ${v}`).toBeLessThan(0.02 * ink(plain[v], -3, 3, 3));
          expect(ink(now[v], -18, -11, 4) / ink(plain[v], -18, -11, 4), `${tool} ${v}`).toBeGreaterThan(0.9);
        }
        expect(now.photo(-3, 3, 3), `${tool} photo`).toBeLessThan(0.02 * plain.photo(-3, 3, 3));
        expect(now.photo(-18, -11, 4) / plain.photo(-18, -11, 4), `${tool} photo`).toBeGreaterThan(0.9);
      }
    }, 60000);

  it('burns the same where the page does it in one go as where the workers do', async () => {
    const { burnPieces } = await import('../burnPiece'), p = card('ballpoint', 2, {}, 'fresh'), burnt = card('ballpoint', 2, fire, 'by the workers');
    for (const q of [p, burnt]) for (const l of q.layers) await engine.builder.ensure(q, l);
    const at = (q: Project): BuiltPiece => engine.builder.latest(q.layers[0].id)!.pieces[0], [made] = burnPieces([at(p)], { map: fire.burn, buildScale: 1, pxPerMm: mm, tag: 'b' });
    expect(made.ink!.grip).toEqual(at(burnt).ink!.grip);
    expect(made.ink!.grip!.press).not.toEqual(at(p).ink!.grip!.press);
  });

  it('keeps its stain when it is laid', async () => {
    const blue = (d: ArrayLike<number>): number => { let a = 0, b = 0; for (let k = 0; k < d.length; k += 4) (a += d[k + 3]), (b += d[k + 2]); return b / a; };
    const plain = await seen(card('crayon', 2, { palette: ['#3060c0'], colorMode: 'single' }, 'dry')), wet = await seen(card('crayon', 2, { palette: ['#3060c0'], colorMode: 'single', ...cocoa }, 'wet'));
    expect(blue(wet.shown.albedo.data)).toBeLessThan(0.9 * blue(plain.shown.albedo.data));
    expect(blue(wet.shown.ink!.grip!.rgba)).toBeLessThan(0.9 * blue(plain.shown.ink!.grip!.rgba));
  });
});

describe('writing that comes after the hole', () => {
  const at = (q: { x0: number; y0: number }) => ({ ...q, x0: q.x0 + 35 * mm, y0: q.y0 + 25 * mm });
  const CARD_HOLE = { pokes: { v: 1, list: [{ ...HOLE.pokes.list[0], x: 35 * mm, y: 25 * mm }] } } as Partial<Project>, CARD_FIRE = { burn: at(fire.burn) } as Partial<Project>;
  const on = (bite: 1 | 2, more: Partial<Project>, id: string, below: Project['layers'] = []): Project => { const p = card('felt', bite, {}, id); return { ...p, ...more, layers: [...below, ...p.layers] }; };
  const word = async (p: Project): Promise<BuiltPiece> => (await input(p)).layers.at(-1)!.built!.pieces[0];
  const whole = () => word(on(2, {}, 'no hole'));

  it('has none over it, and the rest of it as on a whole card', async () => {
    const w = await whole();
    for (const [n, hole] of [['poked', CARD_HOLE], ['burnt', CARD_FIRE]] as const) {
      const q = await word(on(2, hole, `after ${n}`)), was = await word(on(1, hole, `before ${n}`));
      expect(ink(q, -3, 3, 3), n).toBeLessThan(0.02 * ink(w, -3, 3, 3));
      expect(q.ink!.grip!.press.some((v, i) => v > 0 && Math.hypot((i % q.width) + q.x, Math.floor(i / q.width) + q.y) < 4 * mm), n).toBe(false);
      expect(ink(q, -18, -11, 4), n).toBe(ink(w, -18, -11, 4));
      expect(was.albedo.data, n).toEqual(w.albedo.data);
    }
  });

  it('goes over a piece or a strip of tape that covers the hole', async () => {
    const w = await whole(), s = createShapeLayer(base, 'rect', '#f0e0c0'), t = createTapeLayer(base, 0, 0);
    Object.assign(s, { id: 'patch', width: 24 * mm, height: 24 * mm, transform: { ...s.transform, x: 35 * mm, y: 25 * mm, rotation: 0 } });
    Object.assign(t, { id: 'strip', lengthMm: 24, widthMm: 24, transform: { ...t.transform, x: 35 * mm, y: 25 * mm, rotation: 0.3 } });
    for (const l of [s, t]) expect(ink(await word(on(2, CARD_HOLE, `over ${l.id}`, [l])), -3, 3, 3), l.id).toBeGreaterThan(0.7 * ink(w, -3, 3, 3));
    // (the strip cut shorter: the hole is open again)
    const p = on(2, CARD_HOLE, 'over strip', [{ ...t, lengthMm: 2 } as typeof t]);
    expect(ink(await word(p), -3, 3, 3)).toBeLessThan(0.7 * ink(w, -3, 3, 3));
  });

  it('is laid anew when the hole comes and when it goes, and is the same with a hole beside it', async () => {
    const p = on(2, {}, 'later'), w = await word(p), holed = await word({ ...p, ...CARD_HOLE }), again = await word({ ...p, ...CARD_HOLE });
    expect(holed.version).not.toBe(w.version);
    expect(again).toBe(holed);
    // (a hole beside the word is none of its business)
    const beside = { ...p, pokes: { v: 1, list: [{ ...CARD_HOLE.pokes!.list[0], x: 6 * mm, y: 6 * mm, d: 6 }] } } as Project;
    expect((await word(beside)).albedo.data).toEqual(w.albedo.data);
    expect((await word(p)).albedo.data).toEqual(w.albedo.data);
  });
});

describe('writing from before', () => {
  it('shows over the hole as it did, and untouched it is the same dot for dot as writing made now', async () => {
    const was = await seen(card('crayon', 1, HOLE, 'was')), whole = await seen(card('crayon', 1, {}, 'whole')), now = await seen(card('crayon', 2, {}, 'now'));
    expect(ink(was.shown, -3, 3, 3)).toBeGreaterThan(0.9 * ink(whole.shown, -3, 3, 3));
    expect(was.shown.ink!.grip).toEqual(expect.objectContaining({ tool: 'crayon' }));
    expect(now.shown.albedo.data).toEqual(whole.shown.albedo.data);
    expect(now.shown.ink!.map).toEqual(whole.shown.ink!.map);
  });
});
