import { describe, expect, it } from 'vitest';
import { card, geoFor, piece, put, boxOf } from '../../../mech/__tests__/helpers';
import { asLeft, openDoors, type OpenDoor } from '../../../mech/left';
import type { Project } from '../../../model/types';
import type { V3 } from '../../../ui/pages/card3d/book';
import type { RtMesh } from '../../scene';
import { cuts, placeOf, sliced } from '../doors';

/** A card with a door over a piece, and a star on the door. */
function withDoor(): { p: Project; id: string } {
  let p = card();
  p = { ...p, layers: [piece(p, 'secret', 70, 80, 24, 20)] };
  p = put(p, 'flap', { pick: [p.layers[0].id], boxOf: (id) => boxOf(p, id) });
  const door = p.layers.find((l) => l.moves?.part === 'door')!, k = p.canvas.dpi / 25.4;
  p = { ...p, layers: [...p.layers, piece(p, 'star', door.transform.x / k, door.transform.y / k, 8, 8)] };
  return { p, id: door.moves!.id };
}

describe('a door that was left open', () => {
  const { p, id } = withDoor(), name = (i: string) => p.layers.find((l) => l.id === i)?.name;

  it('takes what is glued on it along, and leaves what is behind it on the card', () => {
    const { project, doors } = asLeft(p, geoFor(p), { [id]: 0.6 });
    expect(doors).toEqual({ [id]: 0.6 });
    const [door] = openDoors(project, geoFor(project), doors), names = [...door.ids].map(name);
    expect(names).toContain('star');
    expect(names).not.toContain('secret');
  });
  it('shut, or never touched: nothing stands open', () => {
    const { project, doors } = asLeft(p, geoFor(p), {});
    expect(project).toBe(p);
    expect(openDoors(project, geoFor(project), doors)).toEqual([]);
  });
  it('taken off to work behind it: it hangs there again, wide open', () => {
    const off = { ...p, layers: p.layers.map((l) => (l.moves?.part === 'door' ? { ...l, visible: false, moves: { ...l.moves, off: true as const } } : l)) };
    const { project, doors } = asLeft(off, geoFor(off), {});
    expect(doors[id]).toBe(1);
    expect(project.layers.find((l) => l.moves?.part === 'door')?.visible).toBe(true);
  });
  it('a wheel stays turned and a figure pulled up', () => {
    const w = put(card(), 'wheel'), disc = w.layers.find((l) => l.moves?.part === 'disc')!, turned = asLeft(w, geoFor(w), { [disc.moves!.id]: 0.25 }).project.layers.find((l) => l.id === disc.id)!;
    expect(turned.transform.rotation - disc.transform.rotation).toBeCloseTo(Math.PI / 2, 3);
    const u = put(card(), 'pullup'), strip = u.layers.find((l) => l.moves?.part === 'slider')!, up = asLeft(u, geoFor(u), { [strip.moves!.id]: 1 }).project.layers.find((l) => l.id === strip.id)!;
    expect(up.transform.y).toBeLessThan(strip.transform.y - 50);
  });
});

describe('the bend at its hinge', () => {
  const at = (open: number): OpenDoor => ({ id: 'd', ids: new Set(), at: [50, 40], way: [1, 0], len: 30, wid: 20, slope: () => open });
  const go = (d: OpenDoor, x: number, y: number, z: number): { p: V3; n: V3 } => { const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0]; placeOf(d, () => 0.3, 0.5)(x, y, z, 0, 0, 1, p, n); return { p, n }; };

  it('leaves the glued strip where it is and stands the rest up, as long as it was', () => {
    expect(go(at(Math.PI / 2), 48, 40, 0.5).p).toEqual([48, 40, 0.5]);
    const { p, n } = go(at(Math.PI / 2), 80, 45, 0.3);
    expect(p[0]).toBeGreaterThan(49.5);
    expect(p[0]).toBeLessThan(51);
    expect(p[1]).toBeCloseTo(45, 6);
    expect(p[2]).toBeGreaterThan(29);
    expect(p[2]).toBeLessThan(30.4);
    expect(n[0]).toBeCloseTo(-1, 3);
  });
  it('turned right over it lies beside its hinge with its face down', () => {
    const { p, n } = go(at(Math.PI - 0.01), 80, 40, 0.3);
    // (what goes round the crease, half a turn of 0.5 mm, is missing from its length)
    expect(p[0]).toBeCloseTo(50 - (30 - 0.5 * Math.PI), 1);
    expect(n[2]).toBeCloseTo(-1, 3);
  });
  it('does not go through itself on the inside of the crease', () => {
    const d = at(2), place = placeOf(d, () => 0, 0.62), n: V3 = [0, 0, 0], p: V3 = [0, 0, 0], q: V3 = [0, 0, 0];
    for (let s = 0.05; s < 3; s += 0.05) {
      place(50 + s, 40, 0.5, 0, 0, 1, p, n);
      place(50 + s + 0.05, 40, 0.5, 0, 0, 1, q, n);
      // (n x across: the way on along the paper)
      expect((q[0] - p[0]) * n[2] - (q[2] - p[2]) * n[0]).toBeGreaterThan(0);
    }
  });
  it('is cut into strips there, without a gap or a lost bit of paper', () => {
    const d = at(1.8), m: RtMesh = { positions: Float32Array.from([45, 30, 0.3, 80, 30, 0.3, 80, 50, 0.3, 45, 50, 0.3]), normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), uvs: Float32Array.from([0, 0, 1, 0, 1, 1, 0, 1]), indices: Uint32Array.from([0, 1, 2, 0, 2, 3]), material: 1 };
    const s = sliced(m, (x) => x - 50, cuts(d, 0.5)), P = s.positions, edges = new Map<string, number>();
    let area = 0;
    for (let i = 0; i < s.indices.length; i += 3) {
      const [a, b, c] = s.indices.subarray(i, i + 3);
      const one = ((P[3 * b] - P[3 * a]) * (P[3 * c + 1] - P[3 * a + 1]) - (P[3 * b + 1] - P[3 * a + 1]) * (P[3 * c] - P[3 * a])) / 2;
      expect(one).toBeGreaterThan(0);
      area += one;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) { const e = u < v ? `${u},${v}` : `${v},${u}`; edges.set(e, (edges.get(e) ?? 0) + 1); }
    }
    expect(area).toBeCloseTo(700, 2);
    expect(Math.max(...edges.values())).toBe(2);
    // (edges with one side only are on the outline)
    for (const [e, n] of edges) if (n === 1) {
      const [u, v] = e.split(',').map(Number), same = (k: number, at: number) => Math.abs(P[3 * u + k] - at) < 1e-3 && Math.abs(P[3 * v + k] - at) < 1e-3;
      expect(same(0, 45) || same(0, 80) || same(1, 30) || same(1, 50)).toBe(true);
    }
    for (let i = 0; i < P.length / 3; i++) expect(s.uvs![2 * i]).toBeCloseTo((P[3 * i] - 45) / 35, 4);
  });
});
