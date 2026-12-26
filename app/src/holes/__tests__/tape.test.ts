/** Tape round holes of version 2: its form follows the sheet below, and in a photo it goes down with that sheet and never through it. */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { Poke, PokeTool } from '../../model/pokes';
import type { TapeKind } from '../../model/types';
import type { RtMaterial, RtMesh } from '../../raytrace/scene';
import { tapeDown } from '../../raytrace/shape/pokedTape';
import { COARSE, holeForm, liftMm, type HoleForm } from '../form';
import { outlineOf } from '../lightForm';
import { gleamOf, tapeForm, tapeShape } from '../tapeForm';

const KINDS: TapeKind[] = ['masking', 'washi', 'clear', 'electrical', 'duct'], TOOLS: [PokeTool, number][] = [['pin', 0.9], ['awl', 2.2], ['pencil', 4.5], ['punch', 6]];
const poke = (t: PokeTool, d: number, n: number, s = 0.5): Poke => ({ x: 0, y: 0, d, t, s, n, f: 2 });
const sheet = (q: Poke): HoleForm => holeForm(q, { thickMm: 0.3, roomMm: 0.3 + liftMm(q, 0.3), grain: { angle: 0.3, strength: 0.5 }, fibreMm: 0.8, fuzz: 1 }, COARSE);
/** Length of an outline over that of a circle with the same area. */
const ragged = (ring: readonly (readonly [number, number])[]): number => {
  let area = 0, long = 0;
  ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; area += (x * v - u * y) / 2; long += Math.hypot(u - x, v - y); });
  return long / (2 * Math.sqrt(Math.PI * Math.abs(area)));
};

describe('the form of tape round a hole', () => {
  it('is made of numbers, and beside the hole it is never lower than the sheet', () => {
    for (const kind of KINDS) for (const [t, d] of TOOLS) for (const n of [48271, 96542, 7]) {
      const q = poke(t, d, n), under = sheet(q), f = tapeForm(q, kind, under);
      for (const net of [f.front, f.back, f.side]) for (const v of net.pos) if (!Number.isFinite(v)) throw new Error(`${kind} ${t} ${n}: not a number`);
      for (let a = 0; a < 6.2; a += 0.4) for (let r = f.rimAt(a)[0] + 0.1; r < f.reach; r += 0.2) {
        expect(f.creaseAt(r * Math.cos(a), r * Math.sin(a))).toBeGreaterThanOrEqual(0);
        expect(f.dent(r * Math.cos(a), r * Math.sin(a))).toBeGreaterThanOrEqual(under.dent(r * Math.cos(a), r * Math.sin(a)) - 1e-6);
      }
    }
  });

  it('paper tape tears with corners, plastic is drawn into a round hole; a punch cuts both along the sheet', () => {
    for (const n of [48271, 96542, 144813]) {
      const q = poke('awl', 2.2, n), under = sheet(q);
      expect(ragged(outlineOf(tapeForm(q, 'masking', under)))).toBeGreaterThan(ragged(outlineOf(tapeForm(q, 'clear', under))) + 0.02);
      expect(ragged(outlineOf(tapeForm(q, 'clear', under)))).toBeLessThan(1.05);
    }
    const q = poke('punch', 6, 5), under = sheet(q);
    for (const kind of KINDS) expect(tapeForm(q, kind, under).rimAt(1)[1]).toBeCloseTo(under.rimAt(1)[0], 1);
  });

  it('takes the dent of the sheet that the same push went through', () => {
    const p = createProject(), l = createTapeLayer(p, 0, 0), q = poke('awl', 2.2, 31);
    p.layers = [l];
    const alone = tapeShape(p, l, { ...q });
    p.pokes = { v: 1, list: [q] };
    p.background = { ...p.background, paper: { ...p.background.paper, thicknessMm: 0.6 } };
    expect(tapeShape(p, l, { ...q }).form.front.pos).not.toEqual(alone.form.front.pos);
  });

  it('does not follow a piece that is hidden, by itself or by its group', () => {
    const p = createProject(), l = createTapeLayer(p, 0, 0), piece = createShapeLayer(p, 'circle'), q = poke('awl', 2.2, 31);
    p.layers = [piece, l];
    p.pokes = { v: 1, list: [q] };
    piece.pokes = { v: 1, list: [{ ...q, d: 4 }] };
    const r = (): number => tapeShape(p, l, { ...q }).form.r, on = r();
    piece.visible = false;
    const off = r();
    expect(off).toBeLessThan(on);
    piece.visible = true;
    p.groups = { v: 1, list: [{ id: 'g', name: 'G', visible: false, locked: false }], parent: { [piece.id]: 'g' } };
    expect(r()).toBe(off);
  });

  it('only plastic catches a line of light on its lip', () => {
    const s = { w: 4, h: 4, sdf: new Float32Array(16).fill(0.4), open: new Float32Array(16) };
    expect(gleamOf(s, 'masking', 10, 2, 2, [-1, 0])).toBeNull();
    const g = gleamOf(s, 'clear', 10, 2, 2, [-1, 0])!;
    expect(g[7]).toBeGreaterThan(g[4]);
  });
});

describe('tape in a photo', () => {
  const N = 81, SIZE = 8;
  /** A square net, 8 mm wide, its height from `z`; without what lies nearer than `gap` to its middle. */
  const net = (layerId: string, material: number, z: (x: number, y: number) => number, gap = 0): RtMesh => {
    const positions = new Float32Array(3 * N * N), normals = new Float32Array(3 * N * N), t: number[] = [], at = (i: number): number => (i / (N - 1) - 0.5) * SIZE;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = j * N + i, x = at(i), y = at(j);
      positions.set([x, y, z(x, y)], 3 * o); normals[3 * o + 2] = 1;
      if (i + 1 < N && j + 1 < N && Math.hypot(x, y) >= gap) t.push(o, o + 1, o + N, o + N, o + 1, o + N + 1);
    }
    return { positions, normals, indices: Uint32Array.from(t), material, layerId };
  };
  const dent = (x: number, y: number): number => 0.6 - 0.4 * Math.exp(-(((Math.hypot(x, y) - 1) / 0.5) ** 2)), flat = (): number => 0.6;
  const materials = [{ thicknessMm: 0.3 }, { thicknessMm: 0.05, film: {} }, { thicknessMm: 0.05 }] as unknown as RtMaterial[];

  for (const kind of ['masking', 'clear'] as TapeKind[]) it(`${kind}: goes down with the sheet, never under it, without a triangle on edge`, () => {
    const q = poke('awl', 2, 5), form = tapeForm(q, kind, sheet(q));
    const before = [net('card', 0, flat), net('t', 1, () => 0.63), net('t', 2, () => 0.6)], meshes = [net('card', 0, dent, 1), ...before.slice(1)];
    meshes[1] = net('t', 1, () => 0.63, 0.9);
    // (a sliver, as an outline leaves them)
    meshes[1].indices = Uint32Array.from([...meshes[1].indices, 0, 1, 2]);
    const hole = { poke: q, x: 0, y: 0, m: [1, 0, 0, 1] as [number, number, number, number], grain: { angle: 0, strength: 0 }, fibreMm: 0.4, fuzz: 1, film: kind === 'clear', tape: { kind, form, creaseAt: form.creaseAt } };
    for (const _ of tapeDown([{ id: 't', holes: [hole] }], before, meshes, materials, () => false));
    const { positions: P, normals: V, indices: I } = meshes[1];
    let low = 1;
    for (let k = 0; k < P.length; k += 3) {
      const [x, y, z] = [P[k], P[k + 1], P[k + 2]];
      if (![x, y, z, V[k], V[k + 1], V[k + 2]].every(Number.isFinite)) throw new Error('not a number');
      expect(Math.hypot(V[k], V[k + 1], V[k + 2])).toBeCloseTo(1, 3);
      if (Math.hypot(x, y) > 1.05) expect(z).toBeGreaterThan(dent(x, y));
      low = Math.min(low, z);
    }
    expect(low).toBeLessThan(0.5);
    for (let i = 0; i < I.length; i += 3) {
      const [a, b, c] = [3 * I[i], 3 * I[i + 1], 3 * I[i + 2]];
      expect(Math.abs((P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1]))).toBeGreaterThan(1e-7);
    }
    // its torn side is there, and the sheet itself is left alone
    expect(meshes.length).toBe(4);
    expect(meshes[0].positions).toEqual(net('card', 0, dent, 1).positions);
  });
});
