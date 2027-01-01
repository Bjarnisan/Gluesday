/** A sheet with many holes is still one flat sheet in 3D paper and photos: every bit of paper is there, once, and none stands up. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { pointInRing, type Ring } from '../../geometry/polygon';
import type { Project, ShapeLayer, Vec2 } from '../../model/types';
import { LIFE } from '../../raytrace/shape/life';
import { SceneBuilder } from '../../three/scene3d';
import type { Mesh3D } from '../../three/scene3d/types';
import { mat3Apply, mat3Invert } from '../../render/glkit';
import { cardHoles, withHoles } from '../drawn';
import { makeHoles, pokeThrough } from '../make';

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
  E.engine.builder.setWorkers(false);
}, 90000);

const K = 300 / 25.4;
/** A heart of holes, as somebody pricks one. */
function heart(skill: number): Project {
  const p = createProject({ dpi: 300 }), { widthPx: W, heightPx: H } = p.canvas;
  p.id = 'holes-heart';
  p.background = { ...p.background, edge: 'clean' };
  const ring = Array.from({ length: 200 }, (_, i): Vec2 => {
    const a = (i / 199) * 2 * Math.PI;
    return [W / 2 + 23.2 * K * Math.sin(a) ** 3, H / 2 - 1.45 * K * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
  });
  return pokeThrough(p, makeHoles(ring, { tool: 'awl', mm: 1.8, gapMm: 2.2, skill, seed: 31, dpi: 300 }), [], [[[0, 0], [W, 0], [W, H], [0, H]]]).project;
}

type P3 = [number, number, number];
/** The sheet's underside as triangles in world mm, y up (a blade's slanted rim moves the front's points in a little; these lie where the paper was cut). */
function under(m: Mesh3D): P3[][] {
  const g = m.groups.find((q) => q.part === 'back')!, out: P3[][] = [];
  for (let i = g.start; i < g.start + g.count; i += 3) out.push([m.index[i], m.index[i + 1], m.index[i + 2]].map((v): P3 => [m.position[3 * v], m.position[3 * v + 1], m.position[3 * v + 2]]));
  return out;
}
const turn = (p: P3, q: P3, x: number, y: number): number => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
/** Its area; a triangle that lies the wrong way up would mean paper twice in one place. */
function areaOf(tris: P3[][]): number {
  let sum = 0;
  for (const [a, b, c] of tris) {
    const two = -turn(a, b, c[0], c[1]);
    expect(two).toBeGreaterThanOrEqual(-1e-4);
    sum += two / 2;
  }
  return sum;
}
/** The triangles that reach into each square of 2 mm, in their order: a spot is then looked for in its own square only. */
const squares = new WeakMap<P3[][], Map<number, P3[][]>>(), place = (x: number, y: number): number => Math.floor(y / 2) * 10007 + Math.floor(x / 2);
function byPlace(tris: P3[][]): Map<number, P3[][]> {
  const had = squares.get(tris);
  if (had) return had;
  const at = new Map<number, P3[][]>();
  for (const t of tris) {
    const [[ax, ay], [bx, by], [cx, cy]] = t, y1 = Math.floor(Math.max(ay, by, cy) / 2), x1 = Math.floor(Math.max(ax, bx, cx) / 2);
    for (let j = Math.floor(Math.min(ay, by, cy) / 2); j <= y1; j++) for (let i = Math.floor(Math.min(ax, bx, cx) / 2); i <= x1; i++) {
      const k = j * 10007 + i, there = at.get(k);
      if (there) there.push(t);
      else at.set(k, [t]);
    }
  }
  squares.set(tris, at);
  return at;
}
/** How high it lies at a spot; null: a hole. */
function heightAt(tris: P3[][], x: number, y: number): number | null {
  for (const [a, b, c] of byPlace(tris).get(place(x, y)) ?? []) {
    const u = -turn(b, c, x, y), v = -turn(c, a, x, y), w = -turn(a, b, x, y);
    if (u >= 0 && v >= 0 && w >= 0 && u + v + w > 0) return (u * a[2] + v * b[2] + w * c[2]) / (u + v + w);
  }
  return null;
}
const sheet = (p: Project, id: string, photo: boolean): Mesh3D =>
  new SceneBuilder().build(E.engine.renderInput(p), photo ? { photo: LIFE } : {}).sheets.find((s) => (s.layerId ?? s.id) === id && s.kind !== 'film')!.mesh;

describe('the card with a heart of holes', { timeout: 180000 }, () => {
  it.each([[0.5, false], [0.5, true], [1, false], [0.75, true]] as const)('skill %s, photo %s', (skill, photo) => {
    const p = heart(skill), k = p.canvas.dpi / 25.4, wide = p.canvas.widthPx / k, tall = p.canvas.heightPx / k;
    // how much is open, counted spot by spot (holes that meet are one)
    const drawn = withHoles(p), step = 0.05, spots = new Set<number>();
    for (const { ring } of cardHoles(drawn, drawn.burn!.pokes!, undefined)) {
      const r = ring.map(([x, y]): Vec2 => [x / k / step, y / k / step]) as Ring, xs = r.map((q) => q[0]), ys = r.map((q) => q[1]);
      for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) if (pointInRing(x + 0.5, y + 0.5, r)) spots.add(y * 100000 + x);
    }
    const open = spots.size * step * step, tris = under(sheet(p, 'card', photo));
    expect(p.pokes!.list.length).toBeGreaterThan(20);
    expect(Math.abs(areaOf(tris) - (wide * tall - open))).toBeLessThan(0.02 * open + 0.5);
    // a loose card bows a little: with holes it bows just the same, all over (its middle once spanned the bow flat and hid the pieces that lay on it)
    const whole = under(sheet({ ...p, pokes: undefined }, 'card', photo));
    let off = 0, seen = 0;
    for (let y = 6; y < tall; y += 9) for (let x = 6; x < wide; x += 9) {
      const z = heightAt(tris, x, -y), was = heightAt(whole, x, -y);
      if (z === null || was === null) continue;
      seen++;
      off = Math.max(off, Math.abs(z - was));
    }
    expect(seen).toBeGreaterThan(150);
    expect(off).toBeLessThan(0.15);
  });
});

describe('a strip with rows of holes, some of which meet', { timeout: 180000 }, () => {
  it.each([[0.25, 1], [0.5, 2], [0.75, 3], [0.5, 4]] as const)('skill %s, seed %s: nothing is open but the holes', async (skill, seed) => {
    const p = createProject({ dpi: 300 }), { widthPx: W, heightPx: H } = p.canvas, l = createShapeLayer(p, 'rect', '#f1e7cf') as ShapeLayer;
    p.id = 'holes-strip';
    p.layers = [{ ...l, id: 'strip', seed: 5, width: 0.86 * W, height: 30 * K, transform: { ...l.transform, x: W / 2, y: 78 * K, rotation: 0, scale: 1 } }];
    await E.engine.builder.ensure(p, p.layers[0]);
    const built = E.engine.builder.latest('strip')!, m = E.layerMatrix(p.layers[0], built), inv = mat3Invert(m);
    const rings = built.pieces.flatMap((q) => q.rings).map((r) => r.map(([x, y]) => mat3Apply(m, x, y) as Vec2));
    const row = makeHoles([[0.1 * W, 72 * K], [0.9 * W, 80 * K]], { tool: 'awl', mm: 1.8, gapMm: 1.9, skill, seed, dpi: 300 });
    const q = pokeThrough(p, row, [{ id: 'strip', rings, at: (x, y) => mat3Apply(inv, x, y) }], [[[0, 0], [W, 0], [W, H], [0, H]]]).project;
    await E.engine.builder.ensure(q, q.layers[0]);
    expect(q.layers[0].pokes!.list.length).toBeGreaterThan(20);
    const tris = under(sheet(q, 'strip', false)), b = E.engine.builder.latest('strip')!, bm = mat3Invert(E.layerMatrix(q.layers[0], b)), piece = b.pieces[0];
    // every spot of the strip that its own picture calls paper, a tenth of a mm and more from an edge, has paper in 3D too
    const bare: string[] = [];
    for (let Y = 70; Y < 83; Y += 0.13) for (let X = 25.4 * (0.09 * W) / 300; X < 25.4 * (0.91 * W) / 300; X += 0.7) {
      const [x, y] = mat3Apply(bm, X * K, Y * K), i = Math.round(x - piece.x - 0.5), j = Math.round(y - piece.y - 0.5);
      if (i < 0 || j < 0 || i >= piece.width || j >= piece.height || piece.fields[4 * (j * piece.width + i)] < 2.5) continue;
      if (heightAt(tris, X, -Y) === null) bare.push(`${X.toFixed(1)},${Y.toFixed(1)}`);
    }
    expect(bare).toEqual([]);
    areaOf(tris);
  });
});
