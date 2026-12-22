/** A thrown-away piece fetched back from the desk: as it lay there, in one edit, and an ordinary piece afterwards. */
import { describe, expect, it } from 'vitest';
import { keptPieces } from '../../build/keptPiece';
import type { BuiltPiece } from '../../build/types';
import { createProject, createShapeLayer } from '../../model/factory';
import { normalizeFromDesk } from '../../model/fromDesk';
import type { Project } from '../../model/types';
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
    expect(l.fromDesk).toEqual({ v: 1, creased: after.desk!.events[0].sd });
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

  it('cuts the built piece to the kept part and shows bare paper along the tear', () => {
    const w = 40, h = 20;
    const fields = new Float32Array(w * h * 4);
    for (let k = 0; k < w * h; k++) fields[4 * k] = 3;
    const piece = { key: 'main', x: 0, y: 0, width: w, height: h, pad: 4, albedo: { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(200) }, fields, glue: null, rings: [], version: 'v' } as unknown as BuiltPiece;
    const [out] = keptPieces([piece], { map: { v: 1, keep: [[0, 0, 20, 0, 20, 20, 0, 20]], torn: [[20, 0, 20, 20]] }, buildScale: 1, pxPerMm: 4, tag: 't' });
    const at = (x: number, y: number) => 4 * (y * w + x);
    expect(out.fields[at(5, 10)]).toBeGreaterThan(0);
    expect(out.fields[at(30, 10)]).toBeLessThan(0);
    expect(out.fields[at(19, 10) + 1]).toBeLessThan(-23); // (outside the printed skin)
    expect(Math.max(...out.rings.flat().map((p) => p[0]))).toBeLessThan(22);
    expect(out.version).not.toBe('v');
  });
});
