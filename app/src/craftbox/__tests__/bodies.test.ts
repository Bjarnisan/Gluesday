/**
 * Things of the craft box that are bodies of their own (CraftLayer.bodyV): each of two googly eyes lies on what is under it, and a pom-pom that
 * fire was at is a smaller, charred ball in all three views; of a tinsel stem the bare wires are left. One without the mark is what it was.
 */
import { describe, expect, it } from 'vitest';
import { emptyGrid, encodeBurn, type BurnMap } from '../../model/burn';
import { createProject } from '../../model/factory';
import { craftSolids, raiseOnCraft, type CraftSite } from '../../three/scene3d/craft';
import type { Solid3D } from '../../three/scene3d';
import { pomMeshes } from '../../raytrace/shape/pom';
import type { RtMaterial, RtMesh } from '../../raytrace/scene';
import { craftSpec, createCraftLayer, eyePair } from '../model';
import { toneOf } from '../pompom';
import { buildSprite, yarnLines } from '../sprites';
import { tinselMeshes } from '../../raytrace/shape/tinsel';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { packProject, unpackProject } from '../../project/zip';
import type { CraftLayer } from '../../model/types';

const K = 300 / 25.4, PPM = 6;
/** The picture of a thing, painted once: many bodies here are asked of the same one on other ground. */
const painted = new Map<string, ReturnType<typeof buildSprite>>();
function site(layer: CraftLayer, ground: (x: number, y: number) => number = () => 0.3): CraftSite {
  const project = { ...createProject(), pieceDefaults: { skill: 1 } } as ReturnType<typeof createProject>, mm = project.canvas.dpi / 25.4;
  const spec = { ...craftSpec(project, layer, PPM / mm), skill: 1 };
  const key = JSON.stringify(spec), sprite = painted.get(key) ?? buildSprite(spec, PPM, 1);
  painted.set(key, sprite);
  // (an object of its own for each: what is worked out of a picture is kept by it)
  return { layer, sprite: { ...sprite }, spriteVersion: 'v', at: [1 / PPM, 0, 0, -1 / PPM, 0, 0], ground, version: 'g', skill: 1, pxPerMm: mm };
}
const body = (s: Solid3D[]) => s.find((q) => q.skin?.part === 'body')!;
const spots = (q: Solid3D) => Array.from({ length: q.mesh.position.length / 3 }, (_, i) => [...q.mesh.position.subarray(3 * i, 3 * i + 3)]);

describe('two googly eyes', () => {
  const pair = (over: Partial<CraftLayer> = {}) => ({ ...createCraftLayer('eyes', 0, 0, { sizeMm: 16, seed: 5 }), ...over });
  const [left, right] = eyePair(16, 1, 5), cliff = (x: number) => (x < 0 ? 3.3 : 0.3);
  const lowest = (q: Solid3D, e: { x: number; y: number; r: number }) => Math.min(...spots(q).filter(([x, y]) => Math.hypot(x - e.x, y + e.y) < e.r + 0.3).map((p) => p[2]));
  it('each lies on what is under it: the one on the card does not hang as high as the one on a thick piece', () => {
    const q = body(craftSolids(site(pair(), cliff)));
    expect([lowest(q, left), lowest(q, right)].map((v) => +v.toFixed(1))).toEqual([3.3, 0.3]);
    const was = body(craftSolids(site(pair({ bodyV: undefined }), cliff)));
    expect([lowest(was, left), lowest(was, right)].map((v) => +v.toFixed(1))).toEqual([3.3, 3.3]);
  });
  it('one that is half on an edge leans on it, and goes into nothing', () => {
    const edge = (x: number) => (x > right.x ? 1.8 : 0.3), q = body(craftSolids(site(pair(), edge))), own = spots(q).filter(([x, y]) => Math.hypot(x - right.x, y + right.y) < right.r);
    const at = (want: number) => own.filter(([x, , z]) => Math.abs(x - want) < 1 && z < 3).reduce((m, p) => Math.min(m, p[2]), 9);
    expect(at(right.x + 6) - at(right.x - 6)).toBeGreaterThan(0.8);
    // (what is under it is felt at spots under a millimetre apart: right at a step that is not looked at)
    for (const [x, , z] of own) if (Math.abs(x - right.x) > 0.8) expect(z).toBeGreaterThan(edge(x) - 0.15);
    // (and what is glued on it later lies on it as it lies)
    const g = { x0: -30, y0: -15, w: 120, h: 60, cell: 0.5, z: new Float32Array(7200).fill(0.3) };
    raiseOnCraft(g as never, site(pair(), edge), [q]);
    const top = (x: number) => g.z[30 * 120 + Math.round((x + 30) / 0.5)];
    expect(top(left.x)).toBeGreaterThan(2);
    expect(top(right.x)).toBeGreaterThan(top(left.x) + 0.4);
  });
  it('lying on a level card the pair is what it was, to the bit', () => {
    const [now, was] = [pair(), pair({ bodyV: undefined })].map((l) => body(craftSolids(site(l))));
    expect(now.mesh.position).toEqual(was.mesh.position);
    expect(now.mesh.normal).toEqual(was.mesh.normal);
  });
});

/** Fire from the right: char from x = 0 on, gone from x = 3 mm on. */
function fromRight(all = false): BurnMap {
  const px = K, half = 16 * px, n = 64, cell = (2 * half) / n, g = emptyGrid(-half, -half, cell, n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) * cell - half) / px;
    g.scorch[j * n + i] = all ? 255 : Math.max(0, Math.min(255, 255 * ((x + 3) / 5)));
    g.gone[j * n + i] = all || x > 3 ? 255 : 0;
  }
  return encodeBurn(g);
}

describe.each(['tinsel', 'fluffy'] as const)('a burnt pom-pom, %s', (pom) => {
  const ball = (over: Partial<CraftLayer> = {}) => ({ ...createCraftLayer('pompom', 0, 0, { sizeMm: 24, seed: 5, color: '#b3202c', pom }), ...over });
  const fur = (s: Solid3D[]) => s.find((q) => q.pom?.part === 'fur')!;
  it('is a ball still: as round from the side, smaller where the fire was, whole where it was not', () => {
    const whole = spots(fur(craftSolids(site(ball())))), burnt = spots(fur(craftSolids(site(ball({ burn: fromRight() })))));
    const box = (p: number[][], k: number) => [Math.min(...p.map((q) => q[k])), Math.max(...p.map((q) => q[k]))];
    const [l0, r0] = box(whole, 0), [l1, r1] = box(burnt, 0);
    expect(l1).toBeLessThan(0.8 * l0);
    expect(r1).toBeLessThan(0.72 * r0);
    expect(r1).toBeGreaterThan(0.35 * r0);
    // (a body with a height on the burnt side too, not a slab or a hole)
    const side = burnt.filter((p) => p[0] > 3);
    expect(box(side, 2)[1] - box(side, 2)[0]).toBeGreaterThan(6);
    expect(Math.min(...burnt.map((p) => p[2]))).toBeGreaterThan(0.25);
  });
  it('is black where the fire was and has its colour where it was not', () => {
    const q = fur(craftSolids(site(ball({ burn: fromRight() })))), p = q.mesh.position, tones = (on: (x: number) => boolean) => { const t: number[] = []; for (let i = 0; i < p.length / 3; i++) if (on(p[3 * i])) t.push(toneOf(q.pom!.shade[2 * i])); return t.sort((a, b) => a - b)[t.length >> 1]; };
    expect(tones((x) => x > 4)).toBeLessThan(0.15);
    expect(tones((x) => x < -5)).toBeGreaterThan(0.8);
    // in a photo: a few shades of it, the darkest next to black
    const looks: RtMaterial[] = [];
    for (const s of craftSolids(site(ball({ burn: fromRight() })))) if (s.pom) pomMeshes(s, s.mesh.position, s.mesh.normal, (m) => looks.push(m) - 1);
    expect(Math.min(...looks.map((m) => Math.max(...m.color)))).toBeLessThan(0.12);
  });
  it('Standard shows the same ball: dark and smaller on that side, with no hole in it', () => {
    const now = site(ball({ burn: fromRight() })).sprite, was = site(ball()).sprite, at = (s: typeof now, x: number, y = 0) => { const k = 4 * ((Math.round(y * PPM) - s.y0) * s.w + Math.round(x * PPM) - s.x0); return [s.alb[k], s.alb[k + 3]]; };
    // (the fire had burnt all of it away from 3 mm on)
    for (const x of [3.3, 4]) expect(at(now, x)[1]).toBeGreaterThan(180);
    expect(at(now, 3.6)[0]).toBeLessThan(0.35 * at(was, 3.6)[0]);
    expect(at(was, 9)[1]).toBeGreaterThan(180);
    expect(at(now, 9)[1]).toBeLessThan(60);
    expect(at(now, -7)[0]).toBeGreaterThan(0.6 * at(was, -7)[0]);
  });
  it('burnt right through it is a small black lump, and one of before has its picture', () => {
    const lump = spots(fur(craftSolids(site(ball({ burn: fromRight(true) })))));
    const wide = Math.max(...lump.map((p) => p[0])) - Math.min(...lump.map((p) => p[0]));
    expect(wide).toBeLessThan(14);
    expect(wide).toBeGreaterThan(6);
    const old = craftSolids(site(ball({ burn: fromRight(), bodyV: undefined })));
    expect(old.some((q) => q.pom)).toBe(false);
  });
});

describe('a burnt tinsel stem', () => {
  const stem = (over: Partial<CraftLayer> = {}): CraftLayer => ({ ...createCraftLayer('yarn', 0, 0, { yarn: 'tinsel', seed: 9, color: '#c0202c', path: [[-15 * K, 0], [15 * K, 0]] }), ...over });
  const project = { ...createProject(), pieceDefaults: { skill: 1 } } as ReturnType<typeof createProject>, mm = project.canvas.dpi / 25.4;
  const lineOf = (l: CraftLayer) => yarnLines({ ...craftSpec(project, l, 1), skill: 1 }, mm)[0];
  const photo = (l: CraftLayer) => tinselMeshes([lineOf(l)], { sizeMm: 6, seed: 9 }, 0, () => 0.3, 0);
  const points = (m: RtMesh) => Array.from({ length: m.positions.length / 3 }, (_, i) => [...m.positions.subarray(3 * i, 3 * i + 3)]);
  it('keeps its wires: bent a little and sunk where the fire was, straight and high where it was not', () => {
    const was = lineOf(stem()), now = lineOf(stem({ burn: fromRight() })), { char, rest } = now.burnt!, n = was.pts.length;
    expect(was.burnt).toBeUndefined();
    expect(now.pts).toHaveLength(n);
    const off = now.pts.map((p, i) => Math.hypot(p[0] - was.pts[i][0], p[1] - was.pts[i][1])), hot = was.pts.flatMap(([x], i) => (x > 4 ? [i] : [])), cold = was.pts.flatMap(([x], i) => (x < -9 ? [i] : []));
    expect(Math.max(...hot.map((i) => off[i]))).toBeGreaterThan(1);
    expect(Math.max(...off)).toBeLessThan(6);
    expect(Math.max(...cold.map((i) => off[i]))).toBeLessThan(0.1);
    expect(Math.max(...hot.map((i) => rest[i]))).toBeLessThan(0.75 * rest[0]);
    expect(Math.min(...hot.map((i) => char[i]))).toBeGreaterThan(0.95);
    expect(Math.max(...cold.map((i) => char[i]))).toBe(0);
    // (a wire that bends, not one that breaks)
    for (let i = 1; i < n; i++) expect(Math.hypot(now.pts[i][0] - now.pts[i - 1][0], now.pts[i][1] - now.pts[i - 1][1])).toBeLessThan(0.8);
  });
  it('in Standard and 3D paper they are black and all in one, where there was nothing', () => {
    const l = stem({ burn: fromRight() }), s = buildSprite({ ...craftSpec(project, l, PPM / mm), skill: 1 }, PPM, 1), { pts } = lineOf(l);
    for (const [x, y] of pts) if (x > 4) {
      const k = 4 * ((Math.round(y * PPM) - s.y0) * s.w + Math.round(x * PPM) - s.x0);
      expect(s.alb[k + 3], `${x}`).toBeGreaterThan(200);
      expect(Math.max(s.alb[k], s.alb[k + 1], s.alb[k + 2]), `${x}`).toBeLessThan(70);
    }
  });
  it('in a photo it is a body as well: bare black wires low over the card, no whole film on them', () => {
    const now = photo(stem({ burn: fromRight() })), was = photo(stem()), right = (m: RtMesh) => points(m).filter((p) => p[0] > 5);
    expect(was.burnt).toBeUndefined();
    expect(right(was.body).length).toBeGreaterThan(200);
    expect(right(now.body)).toHaveLength(0);
    expect(right(now.hairs)).toHaveLength(0);
    expect(Math.max(...points(now.burnt!).map((p) => p[0]))).toBeGreaterThan(12);
    expect(Math.max(...right(now.burnt!).map((p) => p[2]))).toBeLessThan(3);
    expect(Math.min(...points(now.burnt!).map((p) => p[2]))).toBeGreaterThan(0.3);
    expect(points(now.body).filter((p) => p[0] < -11)).toEqual(points(was.body).filter((p) => p[0] < -11));
  });
  it('one of before, one that stands, and one that no fire was at are what they were; the mark is saved', () => {
    expect(craftSpec(project, stem({ burn: fromRight(), bodyV: undefined }), 1).fire).toBeUndefined();
    expect(craftSpec(project, stem({ burn: fromRight(), handle: { heightMm: 30, lean: 0, ends: 'twisted' } }), 1).fire).toBeUndefined();
    const [a, b] = [stem(), stem({ bodyV: undefined })].map((l) => site(l).sprite);
    expect(a).toEqual(b);
    const p = { ...project, layers: [stem({ burn: fromRight() })] }, back = unpackProject(packProject(p, [])).project.layers[0] as CraftLayer;
    expect(back.bodyV).toBe(1);
    expect(createCraftLayer('yarn', 0, 0, { yarn: 'pipe' }).bodyV).toBeUndefined();
    const old = { ...p, layers: [stem({ burn: fromRight(), bodyV: undefined })] };
    expect(olderLook(old).items.map((i) => i.id)).toContain('burntStem');
    expect((toNewestLook(old).layers[0] as CraftLayer).bodyV).toBe(1);
  });
});
