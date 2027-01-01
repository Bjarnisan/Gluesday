/** Cotton wool (RND-230): a wad nothing shows through, the same for a seed, in every view; a tuft of an older card stays as it was, to the bit. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import type { CraftLayer } from '../../model/types';
import { packProject, unpackProject } from '../../project/zip';
import { needsOfCard } from '../../raytrace/photo/needs';
import { pomMeshes } from '../../raytrace/shape/pom';
import type { RtMaterial } from '../../raytrace/scene';
import { cottonGround } from '../../three/scene3d/cotton';
import { craftSolids, raiseOnCraft, type CraftSite } from '../../three/scene3d/craft';
import { pressPoms } from '../../three/scene3d/pom';
import type { Solid3D } from '../../three/scene3d/types';
import { COTTON_FINE, cottonMesh, type CottonLook } from '../cotton';
import { cottonLook, createCraftLayer, craftSpec, craftTopMm } from '../model';
import { buildSprite } from '../sprites';

// (node:crypto without @types/node: the app tsconfig is browser-only)
const cryptoName = 'node:crypto';
const { createHash } = (await import(/* @vite-ignore */ cryptoName)) as { createHash(kind: string): { update(b: Uint8Array): void; digest(as: string): string } };

const PPM = 8;
const tuft = (over: Partial<CottonLook> = {}): CottonLook => ({ sizeMm: 24, seed: 5, slop: 0.5, ...over });
const drift: CottonLook['path'] = [[-40, 6], [-10, -4], [15, 3], [40, 0]];
const project = createProject();
const site = (layer: CraftLayer, over: Partial<CraftSite> = {}): CraftSite => ({ layer, sprite: buildSprite(craftSpec(project, layer, (PPM * 25.4) / project.canvas.dpi), PPM), spriteVersion: 's', at: [1 / PPM, 0, 0, -1 / PPM, 0, 0], ground: () => 0.3, version: 'v', skill: 0.5, cotton: cottonLook(project, layer), ...over });
const part = (s: Solid3D[], p: string): Solid3D => s.find((q) => q.pom?.part === p)!;
const old = (l: CraftLayer): CraftLayer => { const o = { ...l }; delete o.cottonV; return o; };

/** Its volume, and how many of its edges do not meet another. */
function closed(m: { position: Float32Array; index: Uint32Array }): { volume: number; open: number } {
  const at = new Map<string, number>(), p = m.position;
  let volume = 0;
  for (let t = 0; t < m.index.length; t += 3) {
    const v = [m.index[t], m.index[t + 1], m.index[t + 2]], [a, b, c] = v.map((k) => p.subarray(3 * k, 3 * k + 3));
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    v.forEach((q, o) => { const n = v[(o + 1) % 3]; at.set(`${q}|${n}`, (at.get(`${q}|${n}`) ?? 0) + 1); at.set(`${n}|${q}`, (at.get(`${n}|${q}`) ?? 0) - 1); });
  }
  return { volume, open: [...at.values()].filter((n) => n).length };
}

describe('its shape', () => {
  it('is the same for a seed and another for another', () => {
    const a = cottonMesh(tuft(), COTTON_FINE.live);
    expect(cottonMesh(tuft(), COTTON_FINE.live)).toEqual(a);
    expect(cottonMesh(tuft({ seed: 6 }), COTTON_FINE.live).inside.position).not.toEqual(a.inside.position);
  });
  for (const [name, look] of [['8 mm', { sizeMm: 8 }], ['12 mm', { sizeMm: 12 }], ['24 mm', {}], ['60 mm', { sizeMm: 60 }], ['a drift', { path: drift }]] as const)
    it.each([1, 2, 3])(`${name}, seed %i: a closed wad on the card, no higher than the shadows count with (single fibres a little)`, (seed) => {
      for (const slop of [0, 0.5, 1]) {
        const look2 = tuft({ ...look, seed, slop }), { inside, fur } = cottonMesh(look2, COTTON_FINE.live), { volume, open } = closed(inside);
        expect(open).toBe(0);
        expect(volume).toBeGreaterThan(0);
        for (const [p, over] of [[inside, 0], [fur, 2]] as const) {
          expect(p.position.every(Number.isFinite) && p.normal.every(Number.isFinite)).toBe(true);
          const top = craftTopMm('cotton', look2.sizeMm) + over;
          for (let i = 2; i < p.position.length; i += 3) if (!(p.position[i] > -0.05 && p.position[i] < top)) expect.fail(`a point at ${p.position[i]} mm, of ${top}`);
        }
      }
    });
  it('a sheep of 8 tufts is no load for a view that is drawn many times a second', () => {
    let n = 0;
    for (let seed = 1; seed <= 8; seed++) n += Object.values(cottonMesh(tuft({ seed }), COTTON_FINE.live)).reduce((a, p) => a + p.index.length / 3, 0);
    expect(n).toBeLessThan(130000);
  });
});

describe('on the card', () => {
  it.each([12, 24])('of %i mm: nothing shows through the middle, and its rim gets thin', (sizeMm) => {
    for (const seed of [1, 2, 3, 4]) {
      const s = site(createCraftLayer('cotton', 0, 0, { sizeMm, seed })).sprite, at = (x: number, y: number): number => s.alb[4 * (Math.round(y - s.y0) * s.w + Math.round(x - s.x0)) + 3];
      let solid = 0, haze = 0;
      for (let i = 3; i < s.alb.length; i += 4) { if (s.alb[i] > 250) solid++; else if (s.alb[i] > 12) haze++; }
      for (let k = 0; k < 12; k++) expect(at(Math.cos(k) * 0.2 * sizeMm * PPM, Math.sin(k) * 0.2 * sizeMm * PPM)).toBeGreaterThan(250);
      expect(solid / PPM ** 2).toBeGreaterThan(0.35 * sizeMm ** 2);
      expect(haze).toBeGreaterThan(0.1 * solid);
    }
  });
  it('is a wad with fibres on it, finer for a photo, and moving it makes nothing anew', () => {
    const s = site(createCraftLayer('cotton', 0, 0, { seed: 9 })), all = craftSolids(s), n = (q: Solid3D[]): number => part(q, 'fur').mesh.index.length;
    expect(all.filter((q) => q.pom?.wool).map((q) => q.pom!.part)).toEqual(['inside', 'fur']);
    expect(all.some((q) => q.skin?.wool)).toBe(false);
    expect(n(craftSolids({ ...s, photo: true }))).toBeGreaterThan(2 * n(all));
    expect(part(craftSolids({ ...s, at: [1 / PPM, 0, 0, -1 / PPM, 30, 0] }), 'fur').pom!.shade).toBe(part(all, 'fur').pom!.shade);
  });
  it('lies on what is under it and sinks beside a step; what is glued on later lies on it', () => {
    const step = (x: number): number => (x > 0 ? 1.3 : 0.3), lies = cottonGround({ ground: step }, -20, -20, 20, 20);
    expect([lies(10, 0), lies(-12, 3)].map((v) => +v.toFixed(2))).toEqual([1.3, 0.3]);
    for (let x = -19; x < 19; x += 0.5) { expect(lies(x, 1)).toBeGreaterThan(step(x) - 0.2); expect(Math.abs(lies(x + 0.5, 1) - lies(x, 1))).toBeLessThan(0.35); }
    const s = site(createCraftLayer('cotton', 0, 0, { seed: 9 })), g = { x0: -20, y0: -20, w: 81, h: 81, cell: 0.5, z: new Float32Array(81 * 81).fill(0.3) };
    const top = raiseOnCraft(g as never, s, craftSolids(s));
    expect(top).not.toBeNull();
    // (pushed into it, not on top of it)
    expect(g.z[40 * 81 + 40]).toBeGreaterThan(2);
    expect(g.z[40 * 81 + 40]).toBeLessThan(4.5);
    expect(g.z[0]).toBeCloseTo(0.3, 5);
  });
  it('what is glued on it presses it down, wad and fibres, and only where it lies', () => {
    const list = craftSolids(site(createCraftLayer('cotton', 0, 0, { seed: 9 }))), was = list.map((q) => q.mesh.position.slice()), id = list[0].layerId!, lid = 3;
    const plate: Solid3D = { id: 'plate', layerId: 'plate', kind: 'foam', mesh: { position: Float32Array.from([-4, -4, lid, 4, -4, lid, 4, 4, lid, -4, 4, lid]), normal: new Float32Array(12), index: Uint32Array.from([0, 1, 2, 0, 2, 3]) }, meshVersion: 'p', color: [1, 1, 1], roughness: 1, opacity: 1, ior: 1.5 };
    list.push(plate);
    pressPoms([], list, new Map([[id, 0], ['plate', 1]]));
    for (const name of ['inside', 'fur']) {
      const n = list.findIndex((q) => q.pom?.part === name), p = list[n].mesh.position;
      for (let i = 0; i < p.length; i += 3) {
        const [x, y] = [Math.abs(p[i]), Math.abs(p[i + 1])];
        if (x < 3.5 && y < 3.5) expect(p[i + 2]).toBeLessThanOrEqual(lid);
        if (x > 5 || y > 5) expect(p[i + 2]).toBe(was[n][i + 2]);
      }
    }
  });
  it('the tracer gets white fibres that light goes through, on a wad it does not', () => {
    const all = craftSolids(site(createCraftLayer('cotton', 0, 0, { sizeMm: 12, seed: 9 }))), of = (p: string): RtMaterial[] => { const m: RtMaterial[] = [], s = part(all, p); pomMeshes(s, s.mesh.position, s.mesh.normal, (x) => m.push(x) - 1); return m; };
    expect(of('inside').map((m) => m.transmit)).toEqual([0]);
    for (const m of of('fur')) { expect(m.transmit).toBeGreaterThan(0.3); expect(Math.min(...m.color)).toBeGreaterThan(0.75); }
  });
});

describe('a tuft of before', () => {
  // (as the commit before this one drew it: its picture, and its body in 3D paper)
  const print = (...a: ArrayBufferView[]): string => { const h = createHash('sha1'); for (const q of a) h.update(new Uint8Array(q.buffer, q.byteOffset, q.byteLength)); return h.digest('hex').slice(0, 16); };
  it.each([
    [24, 0.5, undefined, 'fdc734a8a6295c13', 'ba7014db1a23033c'],
    [12, 0, undefined, '8214f339ac4b1f5b', 'b2d7d87abfee0374'],
    [22, 0.75, [[-200, 0], [0, 30], [200, 0]] as [number, number][], '3397c3c076128076', '230fd609b279b385'],
  ] as const)('of %i mm by a hand of %f is the same to the bit', (sizeMm, skill, path, picture, body) => {
    const sprite = buildSprite({ kind: 'cotton', x: 0, y: 0, sizeMm, color: '#f6f5f2', seed: 77, skill, ...(path ? { path: path.map(([x, y]): [number, number] => [x, y]) } : {}) }, PPM);
    const layer = old(createCraftLayer('cotton', 0, 0, { sizeMm, seed: 77 }));
    expect(print(sprite.alb, sprite.nrm, sprite.geo, sprite.ext)).toBe(picture);
    expect(cottonLook(project, layer)).toBeNull();
    expect(print(...craftSolids({ layer, sprite, spriteVersion: 's', at: [1 / PPM, 0, 0, -1 / PPM, 0, 0], ground: () => 0.3, version: 'v', skill, cotton: cottonLook(project, layer) }).flatMap((q) => [q.mesh.position, q.mesh.normal, q.mesh.index]))).toBe(body);
  });
  it('and one that burned keep the cloud in a photo, new ones do without', () => {
    const l = createCraftLayer('cotton', 0, 0), has = (q: CraftLayer): boolean => needsOfCard({ ...project, layers: [q] }).has('wool');
    expect([has(l), has(old(l)), has({ ...l, burn: {} as never })]).toEqual([false, true, true]);
    expect(cottonLook(project, { ...l, burn: {} as never })).toBeNull();
  });
  it('stays one when it is saved and opened; a new one stays new, and nothing else gets the mark', () => {
    const l = createCraftLayer('cotton', 10, 20), layers = [l, old(l), { ...l, cottonV: 7 as unknown as 2 }, { ...createCraftLayer('button', 0, 0), cottonV: 2 as const }];
    expect(unpackProject(packProject({ ...project, layers }, [])).project.layers.map((q) => (q.kind === 'craft' ? q.cottonV : 'x'))).toEqual([2, undefined, undefined, undefined]);
  });
});
