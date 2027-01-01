/** Tape round holes of version 2: its form follows the sheet below, and in a photo it goes down with that sheet and never through it. */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import type { Poke, PokeTool } from '../../model/pokes';
import type { TapeKind } from '../../model/types';
import type { RtMaterial, RtMesh } from '../../raytrace/scene';
import { tapeDown } from '../../raytrace/shape/pokedTape';
import { COARSE, holeForm, liftMm, type HoleForm } from '../form';
import { outlineOf } from '../lightForm';
import { pokeThrough } from '../make';
import { gleamOf, tapeForm, tapeShape } from '../tapeForm';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { packProject, unpackProject } from '../../project/zip';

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

  it('lies on the strip under it, tears by itself and is not bent down twice; a hole made before keeps its shape', () => {
    const p = createProject(), low = createTapeLayer(p, 0, 0), high = createTapeLayer(p, 0, 0), q = poke('awl', 2.2, 31);
    p.layers = [low, high];
    p.pokes = { v: 1, list: [q] };
    for (const [a, b] of [['masking', 'masking'], ['duct', 'washi'], ['washi', 'electrical'], ['clear', 'duct']] as [TapeKind, TapeKind][]) {
      low.tape = a; high.tape = b;
      const under: Poke = { ...q, onTape: 1 }, top: Poke = { ...q, onTape: 1 };
      low.pokes = { v: 1, list: [under] }; high.pokes = { v: 1, list: [top] };
      const f = tapeShape(p, high, top).form, g = tapeShape(p, low, under).form, name = `${b} on ${a}`;
      expect([f.on, g.on], name).toEqual([1, 0]);
      let own = 0;
      for (let t = 0; t < 6.2; t += 0.2) for (let r = g.rimAt(t)[1] + 0.02; r < f.reach - 0.01; r += 0.1) {
        const x = r * Math.cos(t), y = r * Math.sin(t), d = f.dent(x, y) - g.dent(x, y);
        // (never lower than the strip it lies on, and higher by its own small creases only)
        expect(d, name).toBeGreaterThanOrEqual(-1e-6);
        expect(d, name).toBeLessThan(0.2);
        own = Math.max(own, d);
      }
      expect(own, name).toBeGreaterThan(0.005);
      // as it was: the shape over the sheet below both, whatever lies between
      const old: Poke = { ...q }, alone: Poke = { ...q };
      high.pokes = { v: 1, list: [old] };
      const was = tapeShape(p, high, old).form.front.pos;
      p.layers = [high];
      expect(tapeShape(p, high, alone).form.front.pos).toEqual(was);
      p.layers = [low, high];
      // the strip under it is hidden: then it lies on the paper
      low.visible = false;
      expect(tapeShape(p, high, { ...q, onTape: 1 }).form.front.pos).toEqual(was);
      low.visible = true;
    }
  });

  it('a new hole through two strips is marked in both, and the mark is saved', () => {
    const p = createProject(), strips = [createTapeLayer(p, 0, 0), createTapeLayer(p, 0, 0)], r = 50, ring: [number, number][] = [[-r, -r], [r, -r], [r, r], [-r, r]];
    p.layers = strips;
    const { project } = pokeThrough(p, [poke('awl', 2.2, 31)], strips.map((l) => ({ id: l.id, rings: [ring], at: (x: number, y: number) => [x, y] as const })), [ring]);
    expect(project.layers.map((l) => l.pokes?.list[0].onTape)).toEqual([1, 1]);
    expect(project.pokes?.list[0]).not.toHaveProperty('onTape');
    const back = unpackProject(packProject(project, [])).project;
    expect(back.layers.map((l) => l.pokes?.list[0].onTape)).toEqual([1, 1]);
    // (older ones after "Update the card", which says so only where a strip lies on a strip)
    const old = structuredClone(project);
    for (const l of old.layers) delete l.pokes!.list[0].onTape;
    expect(olderLook(old).items.map((i) => i.id)).toContain('tapeHoles');
    expect(toNewestLook(old).layers.map((l) => l.pokes?.list[0].onTape)).toEqual([1, 1]);
    expect(olderLook({ ...old, layers: old.layers.slice(1) }).items.map((i) => i.id)).not.toContain('tapeHoles');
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

  it('a strip of paper tape on one of plastic goes down on that one, and the lower never comes through it', () => {
    const q = poke('awl', 2, 5), g = tapeForm(q, 'clear', sheet(q)), f = tapeForm(q, 'masking', g, 1), apart = (form: typeof f): number => {
      // (what is not seen in a dent of the paper alone: the lower strip spans it, as film that is pulled tight does)
      const deep = (x: number, y: number): number => 0.6 - 0.45 * Math.exp(-(((Math.hypot(x, y) - 1.6) / 0.25) ** 2));
      const before = [net('card', 0, flat), net('a', 1, () => 0.65), net('b', 1, () => 0.7)], meshes = [net('card', 0, deep, 1), net('a', 1, () => 0.65, 0.9), net('b', 1, () => 0.7, 0.9)];
      const hole = { poke: q, x: 0, y: 0, m: [1, 0, 0, 1] as [number, number, number, number], grain: { angle: 0, strength: 0 }, fibreMm: 0.4, fuzz: 1, film: false };
      // (given in the wrong order: which one lies on which is known from the scene)
      for (const _ of tapeDown([{ id: 'b', holes: [{ ...hole, tape: { kind: 'masking', form, creaseAt: form.creaseAt } }] }, { id: 'a', holes: [{ ...hole, tape: { kind: 'clear', form: g, creaseAt: g.creaseAt } }] }], before, meshes, materials, () => false));
      const at = (m: RtMesh, x: number, y: number): number => { let best = 1e9, z = 0; for (let k = 0; k < m.positions.length; k += 3) { const d = Math.hypot(m.positions[k] - x, m.positions[k + 1] - y); if (d < best) { best = d; z = m.positions[k + 2]; } } return z; };
      let least = 1;
      for (let a = 0; a < 6.2; a += 0.3) for (let r = 1.15; r < 3; r += 0.1) least = Math.min(least, at(meshes[2], r * Math.cos(a), r * Math.sin(a)) - at(meshes[1], r * Math.cos(a), r * Math.sin(a)));
      return least;
    };
    expect(apart(f)).toBeGreaterThan(0.02);
    expect(apart(tapeForm(q, 'masking', sheet(q)))).toBeLessThan(0.01); // (each by the paper alone, as before: they touch)
  });
});
