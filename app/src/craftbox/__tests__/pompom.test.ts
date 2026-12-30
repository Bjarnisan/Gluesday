/** The pom-pom (RND-226): the same ball every time for a seed, standing on the card, in every view; saved and opened as it was. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import type { CraftLayer } from '../../model/types';
import { packProject, unpackProject } from '../../project/zip';
import { bothSides } from '../../raytrace/shape/pom';
import { craftSolids, type CraftSite } from '../../three/scene3d/craft';
import { pressPoms } from '../../three/scene3d/pom';
import type { Solid3D } from '../../three/scene3d/types';
import { CRAFT_DEFAULTS, createCraftLayer, craftSpec, craftTopMm } from '../model';
import { placeCraft } from '../place';
import { POM_FINE, pomForm, pomMesh, pomStrips, pomTopMm, type PomLook } from '../pompom';
import { buildSprite } from '../sprites';

const ball = (over: Partial<PomLook> = {}): PomLook => ({ sizeMm: 20, seed: 5, slop: 0.3, tinsel: true, ...over });
const live = (look: PomLook) => pomMesh(look, POM_FINE.live);
const PPM = 8;
/** A ball standing in the middle of nothing, as the scene builder puts it there. */
const site = (layer: CraftLayer, over: Partial<CraftSite> = {}): CraftSite => ({ layer, sprite: buildSprite(craftSpec(createProject(), layer, 1), PPM), spriteVersion: 's', at: [1 / PPM, 0, 0, -1 / PPM, 0, 0], ground: () => 0.3, version: 'v', skill: 0.7, ...over });
const part = (s: Solid3D[], p: string): Solid3D => s.find((q) => q.pom?.part === p)!;
const range = (p: Float32Array, k: number): [number, number] => {
  let lo = Infinity, hi = -Infinity;
  for (let i = k; i < p.length; i += 3) (lo = Math.min(lo, p[i])), (hi = Math.max(hi, p[i]));
  return [lo, hi];
};

describe('its shape', () => {
  it('is the same for a seed and another for another', () => {
    expect(live(ball()).fur.position).toEqual(live(ball()).fur.position);
    expect(pomStrips(ball())).toEqual(pomStrips(ball()));
    expect(pomStrips(ball({ seed: 6 }))[0]).not.toEqual(pomStrips(ball())[0]);
  });
  it.each([6, 20, 50])('of %i mm: nothing goes through the card or above the height the shadows count with', (sizeMm) => {
    for (const seed of [1, 2, 3]) for (const slop of [0, 1]) for (const p of Object.values(live(ball({ sizeMm, seed, slop })))) {
      const [lo, hi] = range(p.position, 2);
      expect(lo).toBeGreaterThan(-0.25);
      expect(hi).toBeLessThan(pomTopMm(sizeMm));
      expect(p.position.every(Number.isFinite) && p.normal.every(Number.isFinite)).toBe(true);
    }
  });
  it('most strips end at one trimmed distance past the heart, a few go on much further', () => {
    const look = ball({ sizeMm: 45 }), form = pomForm(look), far = pomStrips(look).map((s) => { const e = s.line[s.line.length - 1]; return Math.hypot(e[0] - form.mid[0], e[1] - form.mid[1], e[2] - form.mid[2]) / form.R; }).sort((a, b) => a - b);
    expect(far[Math.floor(far.length / 2)]).toBeGreaterThan(0.85);
    expect(far[Math.floor(far.length * 0.9)]).toBeLessThan(1.15);
    expect(far[far.length - 1]).toBeGreaterThan(1.25);
  });
  it('a plain fluffy one has no film', () => expect([pomStrips(ball({ tinsel: false })).length, live(ball({ tinsel: false })).film.index.length]).toEqual([0, 0]));
  it('a view that draws it again and again has not too many triangles', () => {
    const n = (look: PomLook): number => Object.values(live(look)).reduce((a, p) => a + p.index.length / 3, 0);
    expect(n(ball())).toBeLessThan(25000);
    expect(n(ball({ sizeMm: 50 }))).toBeLessThan(60000);
  });
});

describe('on the card', () => {
  const layer = createCraftLayer('pompom', 0, 0, { seed: 9 });
  it('red, 2 cm and with tinsel, unless asked otherwise', () => {
    expect([layer.sizeMm, layer.color, layer.pom]).toEqual([20, CRAFT_DEFAULTS.pompom.color, 'tinsel']);
    expect(placeCraft({ craft: 'pompom', sizeMm: 12, color: '#2459a8', yarn: 'wool', pom: 'fluffy' }, [[30, 40], [90, 40]], 10)).toMatchObject({ craft: 'pompom', sizeMm: 12, pom: 'fluffy', transform: { x: 30, y: 40 } });
  });
  it('is never cut in two at the edge of a card that trims the rest', () => {
    const at = (craft: 'pompom' | 'button', trims: boolean) => placeCraft({ craft, sizeMm: 20, color: '#c4161c', yarn: 'wool', trims }, [[0, 40]], 10)!.overEdge;
    expect([at('pompom', true), at('pompom', false), at('button', true)]).toEqual(['out', undefined, undefined]);
  });
  it('stands nearly as high as it is wide, on what is under it', () => {
    const [lo, hi] = range(part(craftSolids(site(layer)), 'fur').mesh.position, 2);
    expect(lo).toBeGreaterThan(0.29);
    expect(hi - 0.3).toBeGreaterThan(0.65 * layer.sizeMm);
    expect(hi - 0.3).toBeLessThan(craftTopMm('pompom', layer.sizeMm));
  });
  it('for a photo it is made much finer, and moving it makes nothing anew', () => {
    const s = site(layer), n = (q: Solid3D[]): number => part(q, 'fur').mesh.index.length;
    expect(n(craftSolids({ ...s, photo: true }))).toBeGreaterThan(1.3 * n(craftSolids(s)));
    expect(part(craftSolids({ ...s, at: [1 / PPM, 0, 0, -1 / PPM, 30, 0] }), 'film').pom!.shade).toBe(part(craftSolids(s), 'film').pom!.shade);
  });
  it('its faces look where their triangles do, turned over or not', () => {
    for (const x of [1, -1]) {
      const m = part(craftSolids(site({ ...layer, seed: 11 }, { at: [x / PPM, 0, 0, -1 / PPM, 0, 0] })), 'film').mesh, p = m.position;
      let right = 0;
      for (let t = 0; t < m.index.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((o) => 3 * m.index[t + o]), u = [0, 1, 2].map((o) => p[b + o] - p[a + o]), v = [0, 1, 2].map((o) => p[c + o] - p[a + o]);
        if ((u[1] * v[2] - u[2] * v[1]) * m.normal[a] + (u[2] * v[0] - u[0] * v[2]) * m.normal[a + 1] + (u[0] * v[1] - u[1] * v[0]) * m.normal[a + 2] > 0) right++;
      }
      expect(right / (m.index.length / 3)).toBeGreaterThan(0.97);
    }
  });
  it('what is glued on top of it presses its strips down', () => {
    const all = craftSolids(site(layer)), lid = 0.75 * layer.sizeMm;
    const plate: Solid3D = { id: 'plate', layerId: 'plate', kind: 'foam', mesh: { position: Float32Array.from([-4, -4, lid, 4, -4, lid, 4, 4, lid, -4, 4, lid]), normal: new Float32Array(12), index: Uint32Array.from([0, 1, 2, 0, 2, 3]) }, meshVersion: 'p', color: [1, 1, 1], roughness: 1, opacity: 1, ior: 1.5 };
    const before = part(all, 'film').mesh.position.slice(), above = (p: Float32Array): number => { let n = 0; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 3.5 && Math.abs(p[i + 1]) < 3.5 && p[i + 2] > lid) n++; return n; };
    expect(above(before)).toBeGreaterThan(5);
    const list = [...all, plate];
    pressPoms([], list, new Map([[layer.id, 0], ['plate', 1]]));
    expect(above(part(list, 'film').mesh.position)).toBe(0);
    // (the ball itself is kept: another card may have it too)
    expect(part(all, 'film').mesh.position).toEqual(before);
    const under = [...all, plate];
    pressPoms([], under, new Map([[layer.id, 1], ['plate', 0]]));
    expect(under[1]).toBe(all[1]);
  });
});

it('the tracer gets a second face behind every one, looking the other way', () => {
  const m = bothSides(Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), Uint32Array.from([0, 1, 2]), 0.01);
  expect([...m.indices]).toEqual([0, 1, 2, 3, 5, 4]);
  expect([m.normals[2], m.normals[11]]).toEqual([1, -1]);
  expect(m.positions[2] - m.positions[11]).toBeCloseTo(0.02, 5);
});

describe('saving', () => {
  const read = (l: unknown): CraftLayer => unpackProject(packProject({ ...createProject(), layers: [l as CraftLayer] }, [])).project.layers[0] as CraftLayer;
  it('comes back as it was, of either kind', () => {
    for (const pom of ['tinsel', 'fluffy'] as const) expect(read(createCraftLayer('pompom', 10, 20, { pom, sizeMm: 33, color: '#1f7a3f' }))).toMatchObject({ craft: 'pompom', pom, sizeMm: 33, color: '#1f7a3f' });
  });
  it('what makes no sense is put right, and nothing else gets the field', () => {
    expect(read({ ...createCraftLayer('pompom', 0, 0), pom: 'silk', sizeMm: 900 })).toMatchObject({ pom: 'tinsel', sizeMm: 50 });
    expect('pom' in read({ ...createCraftLayer('button', 0, 0), pom: 'fluffy' })).toBe(false);
  });
});
