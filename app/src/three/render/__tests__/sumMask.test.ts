import { describe, expect, it } from 'vitest';
import type { Mesh3D, Scene3D } from '../../scene3d';
import { changedAhead, changedBoxes, changedParts, seenOf, shadowOf, sumFor, type Box } from '../sumMask';

const inside = (q: [number, number][], [x, y]: [number, number]) => {
  // (counter-clockwise: left of every edge, to a hair)
  for (let i = 0; i < q.length; i++) {
    const [ax, ay] = q[i], [bx, by] = q[(i + 1) % q.length];
    if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < -1e-9) return false;
  }
  return true;
};

const rand = (k: number) => (Math.sin(k * 12.9898) * 43758.5453) % 1;

describe('where a changed box shades the card', () => {
  const box: Box = [10, 20, 1, 30, 26, 6];
  it('every point of the box, lit from a far light, falls inside its shadow', () => {
    for (const spot of [[0.3, -0.2, 0.93], [-0.99, 0.05, 0.05], [0, 0, 1]] as [number, number, number][]) {
      const q = shadowOf(box, 0, spot, 0)!;
      for (let k = 1; k < 200; k++) {
        const p = [10 + 20 * Math.abs(rand(k)), 20 + 6 * Math.abs(rand(k + 300)), 1 + 5 * Math.abs(rand(k + 600))];
        const t = p[2] / spot[2];
        expect(inside(q, [p[0] - spot[0] * t, p[1] - spot[1] * t])).toBe(true);
      }
    }
  });
  it('and from a lamp above it; a lamp lower than the box has no bound', () => {
    const lamp: [number, number, number, number] = [60, -40, 80, 1];
    const q = shadowOf(box, 0, lamp, 0)!;
    for (let k = 1; k < 200; k++) {
      const p = [10 + 20 * Math.abs(rand(k)), 20 + 6 * Math.abs(rand(k + 300)), 1 + 5 * Math.abs(rand(k + 600))];
      const s = lamp[2] / (lamp[2] - p[2]);
      expect(inside(q, [lamp[0] + (p[0] - lamp[0]) * s, lamp[1] + (p[1] - lamp[1]) * s])).toBe(true);
    }
    expect(shadowOf(box, 0, [0, 0, 4, 1], 0)).toBeNull();
  });
});

describe('the part of a mesh that changed', () => {
  // two triangles side by side: (0,0) (1,0) (0,1) and (1,0) (5,0) (1,1)
  const mesh = (dz = 0): Mesh3D => ({
    position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, dz, 1, 1, 0]),
    normal: new Float32Array(15),
    uv: new Float32Array(10),
    index: new Uint32Array([0, 1, 2, 1, 3, 4]),
  }) as unknown as Mesh3D;
  it('is only the triangles of a vertex that moved', () => {
    const parts = changedParts(mesh(), mesh(2));
    expect(parts.length).toBe(2);
    for (const b of parts) expect(b[0]).toBe(1);
    expect(parts[1][5]).toBe(2);
  });
  it('looked for ahead, mesh by mesh, it is the same, and is found again only between the same two', () => {
    const a = mesh(), b = mesh(2), c = mesh(3), scene = (m: Mesh3D, meshVersion: string): Scene3D => ({ sheets: [{ id: 's', mesh: m, meshVersion }, { id: 'still', mesh: a, meshVersion: 'x' }], solids: [] }) as unknown as Scene3D;
    expect([...changedAhead(scene(a, '1'), scene(b, '2'))]).toHaveLength(1);
    const found = changedParts(a, b);
    expect(changedParts(a, b)).toBe(found);
    expect(found).toEqual(changedParts(mesh(), mesh(2)));
    expect(changedParts(c, b)).toEqual(changedParts(mesh(3), mesh(2)));
    expect(changedParts(a, b)).toEqual(found);
  });
  it('what a sum keeps of its card tells the same, and holds none of its pieces', () => {
    const scene = (k: number, ink: string): Scene3D =>
      ({
        widthMm: 100, heightMm: 80, lights: [], ambientSh: [1], solids: [], camera: {}, rig: {},
        sheets: [{ id: 's', mesh: mesh(k), meshVersion: `${k}`, materialVersion: 'm', castsShadow: true, piece: { version: 'p' }, material: {} }, { id: 't', mesh: mesh(k), meshVersion: '1', materialVersion: `${k}`, castsShadow: true, piece: {} }],
        inks: [{ id: 'i', sheet: 's', above: 1, opacity: 1, toUv: [1], piece: { version: ink, fields: {} } }],
      }) as unknown as Scene3D;
    for (const [a, b] of [[scene(2, 'v'), scene(2, 'v')], [scene(2, 'v'), scene(3, 'v')], [scene(2, 'v'), scene(3, 'w')]]) {
      const kept = seenOf(a);
      expect(changedBoxes(kept, b)).toEqual(changedBoxes(a, b));
      for (const _ of changedAhead(kept, b));
      expect(changedBoxes(kept, b)).toEqual(changedBoxes(a, b));
      for (const s of kept.sheets) expect(Object.keys(s)).not.toContain('piece');
      expect(kept.inks[0].piece).toEqual({ version: 'v' });
    }
  });
  it('the same mesh made again is no change at all', () => expect(changedParts(mesh(), mesh())).toEqual([]));
  it('other triangles: all of both', () => {
    const b = mesh();
    b.index = new Uint32Array([0, 1, 2, 1, 4, 3]);
    expect(changedParts(mesh(), b).map((x) => x[0])).toEqual([0, 0]);
  });
});

describe('which sum a picture goes on with', () => {
  const sums = [
    { key: 'k', w: 4, h: 4, masked: true },
    { key: 'h', w: 4, h: 4, held: true },
  ];
  it('the screen goes on with its own sum, kept in part or not', () => expect(sumFor(sums, 'k', 4, 4, false, false).s).toBe(sums[0]));
  it('a file never takes a sum kept in part, though it has the very key: it starts again', () => {
    const p = sumFor(sums, 'k', 4, 4, false, true);
    expect(p.s).toBeUndefined();
    expect(p.was).toBe(sums[0]);
  });
  it('a sum summed whole is taken by a file', () => expect(sumFor([{ key: 'k', w: 4, h: 4, masked: false }], 'k', 4, 4, false, true).s).toBeDefined());
  it('the hand has its own sums', () => {
    expect(sumFor(sums, 'h', 4, 4, false, false).s).toBeUndefined();
    expect(sumFor(sums, 'h', 4, 4, true, false).s).toBe(sums[1]);
  });
});
