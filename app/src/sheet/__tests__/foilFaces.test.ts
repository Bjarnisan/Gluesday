/** Foil has few large faces whatever the size of the piece (RND-235): only with the mark foiledAs 3, in all three views, and a card of before keeps its many small ones. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Project } from '../../model/types';
import { olderLook, toNewestLook } from '../../project/newestLook';
import bodySrc from '../../raytrace/matter/body.ts?raw';
import { sheetMaterials } from '../../raytrace/materials';
import { NEEDS, type Need } from '../../raytrace/photo/needs';
import { LIFE } from '../../raytrace/shape/life';
import { traceWgsl } from '../../raytrace/shaders';
import { paperMaterialsForSheet } from '../../three/material/fromSheet';
import { facesData, facetData } from '../../three/material/noise';
import { SceneBuilder, type Sheet3D } from '../../three/scene3d';
import { FACES, faceFoil, fleckOf, photoFoil } from '../foilRelief';

type Slope = (x: number, y: number) => [number, number];
const slopeOf = (h: (x: number, y: number) => number): Slope => (x, y) => [(h(x + 0.05, y) - h(x - 0.05, y)) / 0.1, (h(x, y + 0.05) - h(x, y - 0.05)) / 0.1];
/** How far apart, mm, two spots are whose slopes have only half in common: about how large its faces are. */
function alike(s: Slope): number {
  const at = Array.from({ length: 1500 }, (_, i) => [3 + ((i * 0.618034) % 1) * 120, 3 + ((i * 0.754878) % 1) * 120, i * 2.4] as const), a = at.map(([x, y]) => s(x, y)), all = a.reduce((t, [p, q]) => t + p * p + q * q, 0);
  for (let d = 0.1; d < 20; d += 0.1) if (at.reduce((t, [x, y, g], i) => { const b = s(x + d * Math.cos(g), y + d * Math.sin(g)); return t + a[i][0] * b[0] + a[i][1] * b[1]; }, 0) < 0.5 * all) return d;
  return 20;
}
/** The slopes of a packed relief, one tile so many mm wide. */
const packed = (d: Uint8Array, n: number, tile: number): Slope => (x, y) => { const o = 4 * ((Math.floor((y / tile) * n) % n) * n + (Math.floor((x / tile) * n) % n)); return [d[o] - 128, d[o + 1] - 128]; };

describe('the faces of foil', () => {
  it('are far larger in a photo than they were, and smaller again where it was crumpled hard', () => {
    const [was, smooth, hard] = [photoFoil(0, fleckOf(5), 0.42), faceFoil(fleckOf(5), 0.42, 0), faceFoil(fleckOf(5), 0.42, 1)].map((f) => alike(slopeOf(f.height)));
    expect(smooth).toBeGreaterThan(1.5 * was);
    expect(hard).toBeLessThan(smooth);
    expect(hard).toBeGreaterThan(was);
  });
  it('are far larger in Standard and 3D paper, laid at the same size', () => {
    const was = alike(packed(facetData(512), 512, 38.4)), now = alike(packed(facesData(), 512, 38.4));
    expect(now).toBeGreaterThan(1.5 * was);
  });
  it('are as steep on the whole as the facets were, and come out the same every time', () => {
    const mean = (d: Uint8Array): number => { let s = 0; for (let i = 0; i < d.length; i += 4) s += (d[i] - 128) ** 2 + (d[i + 1] - 128) ** 2; return Math.sqrt(s / (d.length / 4)); };
    const a = facesData(256);
    expect(mean(a) / mean(facetData(256))).toBeCloseTo(1, 1);
    expect(facesData(256)).toEqual(a);
  });
  it('are the same sums in the shader of a photo and in the heights its edge goes by', () => {
    for (const part of ['wide[0]', 'wide[1]', 'few[0]', 'few[1]', 'deep[0]', 'deep[1]', 'fold']) expect(bodySrc).toContain(`\${FACES.${part}.toFixed(2)}`);
    for (const line of ['let q = p / wide + fract(m.fleck.w * vec2f(7.13, 13.7)) * 97.0;', 'let bent = q + 0.55 * vec2f(vnoise(q * 0.5 + 31.0), vnoise(q * 0.5 + 87.0));', 'MAT_TURN * bent / 3.1, bent / vec2f(8.5, 6.0)']) expect(bodySrc.split('fn foilFaces')[1]).toContain(line);
    expect(FACES.wide[0]).toBeGreaterThan(FACES.wide[1]);
  });
  it('are not in the shader of a card without them', () => {
    expect(traceWgsl('photo', new Set<Need>(NEEDS.filter((n) => n !== 'faces')))).not.toMatch(/foilFaces|faceBow|FACE_/);
    expect(traceWgsl('photo', new Set<Need>(['foil', 'mirror', 'lain', 'faces'])).split('fn foilFaces')).toHaveLength(2);
  });
});

describe('a card with a star of foil', { timeout: 60000 }, () => {
  let E: typeof import('../../engine/Engine');
  beforeAll(async () => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
    E = await import('../../engine/Engine');
    E.engine.builder.setWorkers(false);
  });
  const card = (foiledAs: Project['foiledAs'], wrinkle = 0.4, type: 'foil' | 'glitter' | 'cardstock' = 'foil'): Project => {
    const p = createProject({ dpi: 100 }), l = createShapeLayer(p, 'star', '#d8a93a');
    p.id = 'foil-star'; p.foiledAs = foiledAs;
    l.id = 'star'; l.seed = 4242; l.look = { ...l.look, paper: { ...l.look.paper, type, wrinkle, printMode: 'none' } };
    p.layers = [l];
    return p;
  };
  const sheet = async (p: Project, photo: boolean): Promise<Sheet3D> => {
    for (const l of p.layers) await E.engine.builder.ensure(p, l);
    return new SceneBuilder().build(E.engine.renderInput(p), photo ? { photo: LIFE } : {}).sheets.find((s) => s.layerId === 'star' && s.kind === 'paper')!;
  };
  it('tells a photo how hard it was crumpled, and is not wrinkled a second time with the small folds of paper', async () => {
    const now = sheetMaterials(await sheet(card(3), true), { quality: 'photo' }).front, was = sheetMaterials(await sheet(card(2), true), { quality: 'photo' }).front;
    expect(now.paper!.faces).toBe(0.4);
    expect(now.smoothed).toBeUndefined();
    expect(was.paper).not.toHaveProperty('faces');
    expect(was.smoothed).toBeDefined();
  });
  it('has the large faces in 3D paper, by the same program', async () => {
    const look = async (mark: 2 | 3, wrinkle: number) => { const m = paperMaterialsForSheet(await sheet(card(mark, wrinkle), false), {}).front; return m.userData.paperUniforms as Record<string, { value: { name: string; x: number; y: number } }>; };
    const was = await look(2, 0.4), smooth = await look(3, 0), hard = await look(3, 1);
    expect(was.pCrumpleTex.value.name).toBe('paper-foil');
    expect(smooth.pCrumpleTex.value.name).toBe('paper-foil-faces');
    expect(hard.pCrumple.value.x).toBeLessThan(smooth.pCrumple.value.x);
    expect(hard.pCrumple.value.y).toBeGreaterThan(smooth.pCrumple.value.y);
  });
  it('leaves glitter and plain card alone', async () => {
    for (const type of ['glitter', 'cardstock'] as const) for (const photo of [true, false]) {
      const p = card(3, 0.4, type), a = await sheet(p, photo), b = await sheet({ ...p, foiledAs: 2 }, photo);
      expect(a.material).toEqual(b.material);
      expect(a.mesh.position).toEqual(b.mesh.position);
    }
  });
  it('gets them by "Update the card", which says so', () => {
    const old = card(2);
    expect(olderLook(old).items.map((i) => i.id)).toContain('foilFaces');
    expect(olderLook(old).items.map((i) => i.id)).not.toContain('foilGoes');
    expect(toNewestLook(old).foiledAs).toBe(3);
    expect(olderLook(card(2, 0.4, 'cardstock')).items.map((i) => i.id)).not.toContain('foilFaces');
  });
});
