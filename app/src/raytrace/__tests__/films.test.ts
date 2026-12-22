/** Painted films (tape, glue, glitter): cut to their paint, laid on the card as one face, dimming what lies below. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createGlueLayer, createProject, createTapeLayer } from '../../model/factory';
import { SceneBuilder, type Scene3D } from '../../three/scene3d';
import { packAtlas, withGutter } from '../atlas';
import { FILM_CELLS, cutFilm, paintedTriangles, type RtFilm } from '../films';
import { fromScene3D } from '../fromScene3d';
import type { RtScene } from '../scene';

/** w x h px, clear but for a block. */
function picture(w: number, h: number, x0: number, y0: number, x1: number, y1: number): Uint8Array {
  const d = new Uint8Array(w * h * 4);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d.set([90, 80, 70, 128], 4 * (y * w + x));
  return d;
}

describe('cutFilm', () => {
  it('keeps the paint and one clear texel round it', () => {
    const f = cutFilm(picture(200, 100, 50, 20, 90, 60), 200, 100)!;
    expect([f.tex.width, f.tex.height]).toEqual([42, 42]);
    expect(f.crop).toEqual([49 / 200, 19 / 100, 42 / 200, 42 / 100]);
    expect(Array.from(f.tex.data.subarray(0, 4))).toEqual([0, 0, 0, 0]);
    expect(Array.from(f.tex.data.subarray(4 * 43, 4 * 44))).toEqual([90, 80, 70, 128]);
  });

  it('does not run past the picture, and gives nothing for an empty one', () => {
    const f = cutFilm(picture(40, 30, 0, 0, 40, 30), 40, 30)!;
    expect(f.crop).toEqual([0, 0, 1, 1]);
    expect(f.tex.data).toHaveLength(40 * 30 * 4);
    expect(cutFilm(new Uint8Array(400), 10, 10)).toBeNull();
  });

  it('keeps what only mirrors, and cuts the skin as the paint', () => {
    const skin = new Uint8Array(200 * 100 * 4);
    skin.set([188, 188, 90, 40], 4 * (70 * 200 + 120));
    const f = cutFilm(picture(200, 100, 50, 20, 90, 60), 200, 100, skin)!;
    expect(f.crop).toEqual([49 / 200, 19 / 100, 73 / 200, 53 / 100]);
    expect([f.skin!.width, f.skin!.height]).toEqual([f.tex.width, f.tex.height]);
    const at = 4 * ((70 - 19) * 73 + 120 - 49);
    expect(Array.from(f.skin!.data.subarray(at, at + 4))).toEqual([188, 188, 90, 40]);
  });

  it('drops the triangles without paint and no others', () => {
    const f = cutFilm(picture(256, 256, 10, 10, 60, 60), 256, 256)!;
    expect(f.cells).toHaveLength(FILM_CELLS ** 2);
    // three triangles: on the paint, reaching into it from outside, far away
    const uv = new Float32Array([0.1, 0.1, 0.12, 0.1, 0.1, 0.12, 0.2, 0.2, 0.5, 0.2, 0.2, 0.5, 0.8, 0.8, 0.9, 0.8, 0.8, 0.9]);
    const index = new Uint32Array([9, 9, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(Array.from(paintedTriangles(f, uv, index, 3, 9))).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('atlas', () => {
  it('takes a picture as large as a page, without a gutter there', () => {
    const { slots, pages } = packAtlas([{ width: 64, height: 60 }, { width: 10, height: 10 }], 64);
    expect(pages).toBe(2);
    expect(slots[0]).toEqual({ page: 0, x: 0, y: 2 });
    const t = { width: 2, height: 1, data: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]) };
    expect(Array.from(withGutter(t, 0, 0))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(withGutter(t)).toHaveLength(6 * 5 * 4);
  });
});

describe('fromScene3D with painted films', () => {
  let sc: Scene3D;
  const convert = (films?: Map<string, RtFilm>): RtScene =>
    fromScene3D(sc, { ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: sc.widthMm, height: sc.heightMm }, seed: 1, films });
  const painted = (): RtFilm => cutFilm(picture(300, 300, 0, 0, 300, 300), 300, 300)!;

  beforeAll(async () => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
    const { engine } = await import('../../engine/Engine');
    engine.builder.setWorkers(false);
    const p = createProject({ dpi: 100 });
    p.id = 'ray-films';
    const x = 0.5 * p.canvas.widthPx, y = 0.5 * p.canvas.heightPx;
    const tape = { ...createTapeLayer(p, x, y), id: 'tape' };
    const glue = (id: string) => ({ ...createGlueLayer(p), id, strokes: [{ widthMm: 9, points: [[x, y], [x + 40, y + 10]] as [number, number][] }] });
    p.layers = [glue('a'), glue('b'), tape];
    sc = new SceneBuilder().build(engine.renderInput(p));
  }, 90000);

  it('gives tape a face that casts a shadow and one below it, glue one face without a shadow', () => {
    const rt = convert(new Map([['tape', painted()], ['a', painted()]]));
    const films = rt.meshes.filter((m) => rt.materials[m.material].film).map((m) => ({ m, f: rt.materials[m.material].film! }));
    expect(films.map(({ f }) => [f.shadow, !!f.under])).toEqual([[false, false], [true, false], [true, true]]);
    const [glue, top, under] = films.map(({ m }) => m);
    expect(rt.materials[glue.material]).toMatchObject({ transmit: 0, f0: 0, tooth: 0 }); // relief and gloss are in the picture
    // the lower face is turned round and half the tape's thickness down
    const t = rt.materials[top.material].thicknessMm, v = 3 * top.indices[0];
    expect(under.normals[v + 2]).toBeCloseTo(-top.normals[v + 2], 6);
    expect(top.positions[v + 2] - under.positions[v + 2]).toBeCloseTo((t / 2) * top.normals[v + 2], 4);
  });

  it('keeps two films in one place apart, the later one on top', () => {
    const rt = convert(new Map([['a', painted()], ['b', painted()]]));
    const [a, b] = rt.meshes.filter((m) => rt.materials[m.material].film);
    expect(b.positions[2] - a.positions[2]).toBeCloseTo(0.004, 4);
    expect(b.positions[0]).toBe(a.positions[0]);
  });

  it('leaves out a film nothing is painted on, and draws plain tape when there are no pictures at all', () => {
    expect(convert(new Map()).materials.some((m) => m.film)).toBe(false);
    expect(convert(new Map()).meshes).toHaveLength(4); // table, card front, back, edge
    expect(convert().meshes).toHaveLength(7); // + the plain strip
  });
});
