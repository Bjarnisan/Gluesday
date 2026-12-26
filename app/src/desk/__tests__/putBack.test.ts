/** A thrown-away piece fetched back from the desk: as it lay there, in one edit, and an ordinary piece afterwards. */
import { describe, expect, it } from 'vitest';
import { keptPieces } from '../../build/keptPiece';
import type { BuiltPiece } from '../../build/types';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { getPaperType } from '../../model/papers';
import { normalizeFromDesk } from '../../model/fromDesk';
import type { Project } from '../../model/types';
import PIECE_SHADER from '../../render/shaders/piece.ts?raw';
import { tearOf } from '../../fx/tear';
import { normalizeProject } from '../../project/zip';
import { putBackScrap, takeable } from '../putBack';
import { recordDesk } from '../record';
import { deskScene, placedRings } from '../scene';
import type { PlacedScrap } from '../types';

/** A card whose one piece has been thrown away: torn in half, or as `want` says. */
function thrown(want: 'half' | 'whole'): { before: Project; after: Project } {
  for (let i = 0; i < 400; i++) {
    const p = createProject();
    const l = createShapeLayer(p, 'rect');
    l.id = `piece${i}`;
    l.transform = { ...l.transform, rotation: 0.3 };
    p.layers = [l];
    const tear = tearOf(p, l, p.updatedAt);
    if (want === 'half' ? tear?.kind !== 'half' : tear) continue;
    const after = recordDesk(p, { ...p, layers: [] }).project;
    const scraps = deskScene(after).scraps;
    if (want === 'half' ? scraps.length === 2 : scraps.length === 1 && scraps[0].kind === 'piece') return { before: p, after };
  }
  throw new Error(`no ${want} in 400 cards`);
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const fetch = (p: Project, s: PlacedScrap, total: number, at: [number, number] = [50, 60]) => {
  const d = clone(p);
  const id = putBackScrap(d, { scrap: s, total, at, now: 1000 });
  return { d, l: d.layers.find((x) => x.id === id)! };
};

describe('putting a thrown-away piece back', () => {
  it('brings a whole piece back as an ordinary layer, turned as it lay, and clears it from the desk', () => {
    const { before, after } = thrown('whole');
    const [s] = deskScene(after).scraps;
    expect(takeable(after, s)).toBe(true);
    const { d, l } = fetch(after, s, 1);
    expect(l.id).not.toBe(before.layers[0].id);
    expect(l.fromDesk).toBeUndefined();
    expect(l.transform.rotation).toBeCloseTo(s.rot, 6);
    const mm = 25.4 / d.canvas.dpi;
    expect(l.transform.x * mm).toBeCloseTo(50, 0);
    expect(l.transform.y * mm).toBeCloseTo(60, 0);
    expect(deskScene(d).scraps).toHaveLength(0);
  });

  it('brings back only the half that was taken; the other one stays where it lay and can follow', () => {
    const { after } = thrown('half');
    const [a, b] = deskScene(after).scraps;
    const first = fetch(after, a, 2);
    expect(first.l.fromDesk?.keep?.length).toBeGreaterThan(0);
    expect(first.l.fromDesk?.torn?.length).toBeGreaterThan(0);
    const left = deskScene(first.d).scraps;
    expect(left).toHaveLength(1);
    expect([left[0].key, left[0].x, left[0].y, left[0].rot]).toEqual([b.key, b.x, b.y, b.rot]);
    const second = fetch(first.d, left[0], 2);
    expect(second.d.layers).toHaveLength(2);
    expect(deskScene(second.d).scraps).toHaveLength(0);
    expect(second.d.desk?.events.some((e) => e.k === 'discard') ?? false).toBe(false);
  });

  it('flattens a crumpled ball: the whole piece, with its creases', () => {
    const { after } = thrown('whole');
    after.desk!.events = after.desk!.events.map((e) => (e.k === 'discard' ? { ...e, how: 'ball' as const } : e));
    const [s] = deskScene(after).scraps;
    expect(s.kind).toBe('ball');
    const { l } = fetch(after, s, 1);
    expect(l.fromDesk).toEqual({ v: 1, creased: after.desk!.events[0].sd, folds: 2 });
  });

  it('keeps everything through saving and opening', () => {
    const { after } = thrown('half');
    const [a] = deskScene(after).scraps;
    const { d } = fetch(after, a, 2);
    const read = normalizeProject(clone(d), []);
    expect(read.layers[0].fromDesk).toEqual(d.layers[0].fromDesk);
    expect(read.desk).toEqual(d.desk);
    expect(placedRings(deskScene(read).scraps[0])).toEqual(placedRings(deskScene(d).scraps[0]));
    expect(normalizeFromDesk({ v: 1, keep: [[0, 0, Number.NaN, 1, 2, 2]] })).toBeUndefined();
  });

  /** A square of paper, 30 mm, of which the left 20 mm are kept: torn along x = 20 mm, cut everywhere else. */
  function half(printMode: 'photo' | 'silhouette', slit = false) {
    const k = 8, w = 30 * k, h = 30 * k;
    const fields = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fields[4 * (y * w + x)] = Math.min(x, y, w - x, h - y) - 4;
    if (slit) for (let x = 0; x < 40; x++) for (let y = 118; y < 121; y++) fields[4 * (y * w + x)] = -1;
    const p = createProject();
    const look = resolveLook(p, createShapeLayer(p, 'rect'));
    const piece = { key: 'main', x: 0, y: 0, width: w, height: h, pad: 4, albedo: { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(200) }, fields, glue: null, rings: [[[4, 4], [w - 4, 4], [w - 4, h - 4], [4, h - 4]]], version: 'v', paper: getPaperType('construction'), look: { ...look, paper: { ...look.paper, printMode } } } as unknown as BuiltPiece;
    const [out] = keptPieces([piece], { map: { v: 1, keep: [[0, 0, 160, 0, 160, 240, 0, 240]], torn: [[160, 0, 160, 240]] }, buildScale: 1, pxPerMm: k, tag: 't' });
    return { out, k, w, g: (x: number, y: number) => out.fields[4 * (y * w + x) + 1], d: (x: number, y: number) => out.fields[4 * (y * w + x)] };
  }
  /** Along the run at column x0: how far (px) from the outline the printed skin ends, row by row. */
  const band = (t: ReturnType<typeof half>) =>
    Array.from({ length: 160 }, (_, i) => {
      const y = 40 + i;
      let x = 200;
      while (x > 0 && t.d(x, y) <= 0) x--; // the outline
      let n = 0;
      while (n < 40 && t.g(x - n, y) < -0.5 && t.g(x - n, y) + 24 <= 0) n++; // past the skin: bare paper
      return { x, n };
    });

  it('shows the core along the torn run and nothing of it along a cut one', () => {
    const t = half('photo');
    const rows = band(t);
    expect(rows.reduce((a, r) => a + r.n, 0) / rows.length).toBeGreaterThan(1.5); // px of bare paper, 0.2 mm
    for (let y = 40; y < 200; y++) expect(t.g(5, y)).toBe(0); // (the cut edge on the far side: no second line)
    // and the outline is frayed, not ruled
    const xs = rows.map((r) => r.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(2);
    expect(t.d(5, 100)).toBe(1);
    expect(t.out.version).not.toBe('v');
    expect(t.d(230, 100)).toBeLessThan(0);
  });

  it('gives a dyed sheet the narrow rim of its own tear cut', () => {
    const mean = (t: ReturnType<typeof half>) => band(t).reduce((a, r) => a + r.n, 0) / 160;
    expect(mean(half('silhouette'))).toBeLessThan(mean(half('photo')));
  });

  it('does not turn a slit of the scissors into a notch of the outline, where glue and shadow would run out', () => {
    const near = (t: ReturnType<typeof half>) => Math.max(...t.out.rings.flat().filter(([, y]) => y > 100 && y < 140).map(([x]) => Math.min(x, 100)).filter((x) => x < 100));
    expect(near(half('photo', true))).toBeLessThan(8); // px: the left side stays where the cut drew it
  });

  it('is drawn as torn by the piece shader, whatever cut the rest of the piece', () => {
    expect(PIECE_SHADER).toContain('torn = torn || (!card && F.g < -0.5);');
    expect(PIECE_SHADER).toContain('cutEdge(torn ? 2 : u_tool,');
  });
});
