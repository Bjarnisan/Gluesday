import { describe, expect, it } from 'vitest';
import type { RtMaterial, RtMesh, RtScene } from '../../scene';
import { cutOut, KNIFE_MM, moved, sidesOf, type Leaf, type P2 } from '../leaves';

const THICK = 0.3;
const material = (over: Partial<RtMaterial> = {}): RtMaterial => ({ color: [1, 1, 1], transmit: 0, thicknessMm: THICK, roughness: 0.6, f0: 0.04, tooth: 0, ...over });

/** A sheet as fromScene3d hands it over: face, back and side, the first two on the same points. */
function sheet(x0: number, y0: number, x1: number, y1: number, top: number, first: number): RtMesh[] {
  const N = 6, positions: number[] = [], normals: number[] = [], uvs: number[] = [], face: number[] = [], back: number[] = [], M = (N + 1) * (N + 1);
  for (const [z, up] of [[top, 1], [top - THICK, -1]]) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    positions.push(x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N, z);
    normals.push(0, 0, up);
    uvs.push(i / N, j / N);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 2, d = a + N + 1;
    face.push(a, b, c, a, c, d);
    back.push(M + a, M + c, M + b, M + a, M + d, M + c);
  }
  const shared = { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs) };
  return [{ ...shared, indices: Uint32Array.from(face), material: first }, { ...shared, indices: Uint32Array.from(back), material: first + 1 }];
}

function scene(): RtScene {
  const ground: RtMesh = { positions: new Float32Array(9), normals: new Float32Array(9), indices: new Uint32Array(3), material: 0 };
  const film: RtMesh = { ...sheet(0, 0, 100, 140, THICK + 0.01, 7)[0], material: 7 };
  return { meshes: [ground, ...sheet(0, 0, 100, 140, THICK, 1), ...sheet(30, 30, 70, 70, 2 * THICK, 4), film], materials: [material(), material(), material(), material(), material(), material(), material(), material({ film: { crop: [0, 0, 1, 1], shadow: false } })], textures: [], lights: [] } as unknown as RtScene;
}

/** Signed as seen from above. */
function area(m: RtMesh | undefined): number {
  if (!m) return 0;
  const P = m.positions;
  let sum = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = m.indices.subarray(t, t + 3);
    sum += ((P[3 * b] - P[3 * a]) * (P[3 * c + 1] - P[3 * a + 1]) - (P[3 * b + 1] - P[3 * a + 1]) * (P[3 * c] - P[3 * a])) / 2;
  }
  return sum;
}
const run = <T>(g: Generator<void, T>): T => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
const of = (rt: RtScene, m: number): RtMesh[] => rt.meshes.filter((x) => x.material === m);
const total = (rt: RtScene, m: number): number => of(rt, m).reduce((s, x) => s + area(x), 0);

/** A door 24 x 20 mm half on the piece, hinge on its left; a crooked one lower down that shares no edge with it. */
const FIRST: Leaf = { poly: [[20, 40], [44, 40], [44, 60], [20, 60]], hinge: 3 };
const SECOND: Leaf = { poly: [[60, 100], [84.3, 98.2], [85.1, 120.4], [59.6, 119.2]], hinge: 0 };

describe('doors cut into a card', () => {
  it('moves the sides of an outline, whichever way round it goes', () => {
    for (const poly of [FIRST.poly, [...FIRST.poly].reverse()]) {
      const by = poly.map(() => 1), out = moved(poly, by), xs = out.map((p) => p[0]), ys = out.map((p) => p[1]);
      expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((v) => +v.toFixed(6))).toEqual([19, 45, 39, 61]);
      expect(sidesOf(out).every((s) => s.at(30, 50) > 0)).toBe(true);
    }
  });

  it('goes through the card, its print and the piece glued over the line, and loses only the width of the knife', () => {
    const rt = scene(), [door] = run(cutOut(rt, [FIRST]));
    const own = 24 - KNIFE_MM, tall = 20 - 2 * KNIFE_MM, gap = (24 + KNIFE_MM) * (20 + 2 * KNIFE_MM);
    expect(total(door, 1)).toBeCloseTo(own * tall, 1);
    expect(total(door, 2)).toBeCloseTo(-own * tall, 1);
    expect(total(door, 7)).toBeCloseTo(own * tall, 1);
    expect(total(door, 4)).toBeCloseTo((14 - KNIFE_MM) * tall, 1);
    expect(total(rt, 1)).toBeCloseTo(14000 - gap, 0);
    expect(total(rt, 4)).toBeCloseTo(1600 - (14 + KNIFE_MM) * (20 + 2 * KNIFE_MM), 1);
  });

  it('gives the paper a side along the cut, facing out, and none at the hinge', () => {
    const rt = scene(), [door] = run(cutOut(rt, [FIRST]));
    for (const [from, out] of [[door, 1], [rt, -1]] as const) {
      const [side] = of(from, 3), P = side.positions, N = side.normals;
      let long = 0;
      for (let k = 0; k < P.length; k += 12) long += Math.hypot(P[k + 6] - P[k], P[k + 7] - P[k + 1]);
      expect(long).toBeGreaterThan(67);
      expect(long).toBeLessThan(69);
      for (let k = 0; k < P.length; k += 3) {
        // (away from the middle of the door for the door, towards it for the hole)
        expect(Math.sign((P[k] - 32) * N[k] + (P[k + 1] - 50) * N[k + 1])).toBe(out);
        expect(P[k] < 20.01 && Math.abs(N[k]) > 0.9).toBe(false);
        expect(P[k + 2] > -1e-6 && P[k + 2] < THICK + 1e-6).toBe(true);
      }
    }
  });

  it('cuts the second door out of what the first has left, with its side too', () => {
    const rt = scene(), [a, b] = run(cutOut(rt, [FIRST, SECOND]));
    expect(total(rt, 1) + total(a, 1) + total(b, 1)).toBeGreaterThan(14000 - 20);
    expect(total(rt, 1) + total(a, 1) + total(b, 1)).toBeLessThan(14000);
    expect(of(b, 3)).toHaveLength(1);
    expect(of(b, 4)).toHaveLength(0);
    expect(of(rt, 3)).toHaveLength(2);
    expect(of(b, 1)[0].uvs!.length / 2).toBe(of(b, 1)[0].positions.length / 3);
  });

  it('has nothing of the door left where the hole is', () => {
    const rt = scene();
    run(cutOut(rt, [FIRST]));
    const inside = sidesOf(FIRST.poly as P2[]);
    for (const m of rt.meshes.slice(1)) for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = m.indices.subarray(t, t + 3), x = (m.positions[3 * a] + m.positions[3 * b] + m.positions[3 * c]) / 3, y = (m.positions[3 * a + 1] + m.positions[3 * b + 1] + m.positions[3 * c + 1]) / 3;
      expect(inside.every((s) => s.at(x, y) > 1e-3)).toBe(false);
    }
  });
});
