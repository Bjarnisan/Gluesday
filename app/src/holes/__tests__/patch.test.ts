/** Holes laid into a sheet for a photo (raytrace/shape/poked.ts): where no hole is, the sheet stays whole, also where the patches of a row of holes overlap. */
import { describe, expect, it } from 'vitest';
import type { Poke } from '../../model/pokes';
import type { RtMaterial, RtMesh, RtScene } from '../../raytrace/scene';
import { punched } from '../../raytrace/shape/poked';
import { liftMm } from '../form';
import type { PlacedHole } from '../whole';

const THICK = 0.3, UP = 1.2, W = 40, H = 20;
const PAPER = { color: [0.8, 0.8, 0.8], roughness: 0.9, f0: 0.04, thicknessMm: THICK } as unknown as RtMaterial;
/** A flat sheet of squares of 1 mm. */
function face(z: number, facing: 1 | -1): RtMesh {
  const p: number[] = [], n: number[] = [], t: number[] = [], f: number[] = [], w = W + 1;
  for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) { p.push(i, j, z); n.push(0, 0, facing); t.push(i / W, j / H); }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const a = j * w + i; if (facing > 0) f.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); else f.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  return { positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(t), indices: Uint32Array.from(f), material: 0, layerId: 'card' };
}
const scene = (): RtScene => ({ meshes: [face(UP, 1), face(UP - THICK, -1)], materials: [PAPER] }) as unknown as RtScene;
const hole = (x: number, y: number, t: Poke['t'], d: number, n: number, s = 0.5): PlacedHole => ({ poke: { x: 0, y: 0, d, t, s, n, f: 2 }, x, y, m: [1, 0, 0, 1], grain: { angle: 0, strength: 0.5 }, fibreMm: 0.8, fuzz: 1, film: false });
const run = (rt: RtScene, holes: PlacedHole[]): RtScene => { const g = punched(rt, new Map([['card', holes]])); for (;;) { const r = g.next(); if (r.done) return r.value; } };
/** Places (mm) a ray from above falls through, at least so far from the middle of every hole. */
function gaps(rt: RtScene, holes: readonly PlacedHole[], clear: (h: PlacedHole) => number): string[] {
  const out: string[] = [], step = 0.13, cell = new Map<string, number[][]>();
  for (const m of rt.meshes) for (let i = 0; i < m.indices.length; i += 3) {
    const v = [0, 1, 2].flatMap((k) => [m.positions[3 * m.indices[i + k]], m.positions[3 * m.indices[i + k] + 1]]);
    for (let y = Math.floor(Math.min(v[1], v[3], v[5])); y <= Math.max(v[1], v[3], v[5]); y++) for (let x = Math.floor(Math.min(v[0], v[2], v[4])); x <= Math.max(v[0], v[2], v[4]); x++) { const k = `${x},${y}`; const had = cell.get(k); if (had) had.push(v); else cell.set(k, [v]); }
  }
  for (let y = 4.031; y < H - 4; y += step) for (let x = 2.017; x < W - 2; x += step) {
    if (holes.some((h) => Math.hypot(h.x - x, h.y - y) < clear(h))) continue;
    const hit = (cell.get(`${Math.floor(x)},${Math.floor(y)}`) ?? []).some(([a, b, c, d, e, f]) => {
      const s = (c - a) * (y - b) - (d - b) * (x - a), u = (e - c) * (y - d) - (f - d) * (x - c), w = (a - e) * (y - f) - (b - f) * (x - e), q = 2e-5;
      return (s >= -q && u >= -q && w >= -q) || (s <= q && u <= q && w <= q);
    });
    if (!hit) out.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return out;
}

describe('holes laid into a sheet', () => {
  it('one hole of each tool: the sheet round it is whole', () => {
    for (const [t, d] of [['pin', 0.9], ['awl', 2.2], ['pencil', 4.5], ['punch', 6]] as const) for (const n of [3, 77]) {
      const list = [hole(20, 10, t, d, n)];
      expect(liftMm(list[0].poke, THICK)).toBeLessThan(UP);
      expect(gaps(run(scene(), list), list, (h) => 0.95 * h.poke.d), `${t} ${n}`).toEqual([]);
    }
  });
  it('a row, close together: no gaps where their patches overlap', () => {
    for (const n of [1, 2, 3]) {
      const list = Array.from({ length: 9 }, (_, i) => hole(6 + 3.4 * i, 10 + 0.3 * (i % 3), 'awl', 1.6, 31 * n + 7919 * i));
      expect(gaps(run(scene(), list), list, () => 1.5).length, `row ${n}`).toBe(0);
    }
  });
});
