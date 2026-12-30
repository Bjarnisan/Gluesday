import { describe, expect, it } from 'vitest';
import type { Scene3D } from '../../../three/scene3d/types';
import { createProject } from '../../../model/factory';
import { dustOn, dustStrength } from '../dust';

/** A rectangle of two triangles at (x, y) card mm, y downwards in the tracer. */
const sheet = (id: string, kind: string, x: number, y: number, w: number, h: number, z: number) => ({
  id, kind, material: { faceColor: [0.03, 0.04, 0.06], coreColor: [0.7, 0.7, 0.7] },
  mesh: {
    position: Float32Array.from([x, -y, z, x + w, -y, z, x + w, -y - h, z, x, -y - h, z]), uv: Float32Array.from([0, 0, 1, 0, 1, 1, 0, 1]),
    index: Uint32Array.from([0, 1, 2, 0, 2, 3]), groups: [{ start: 0, count: 6 }],
  },
});
const scene = (x = 20, y = 30): Scene3D => ({ sheets: [sheet('card', 'card', 0, 0, 100, 140, 0), sheet('a', 'paper', x, y, 40, 30, 0.3)] }) as unknown as Scene3D;
/** Cards of many seeds, at much dust. */
const all = Array.from({ length: 300 }, (_, seed) => ({ seed, marks: dustOn(scene(), 2, seed) }));

describe('dust on a photographed card (RND-223)', () => {
  it('is only on a card with the mark, and goes by its handling marks', () => {
    const p = createProject();
    expect(p.dustedAs).toBe(1);
    expect(dustStrength(p)).toBeCloseTo(Math.min(2, (p.finish.handling ?? 0) / 0.25));
    expect(dustStrength({ ...p, dustedAs: undefined })).toBe(0);
    expect(dustStrength({ ...p, finish: { ...p.finish, handling: 0 } })).toBe(0);
    expect(dustOn(scene(), 0, 7)).toEqual([]);
  });
  it('is little, and many cards have nothing', () => {
    const counts = Array.from({ length: 300 }, (_, seed) => dustOn(scene(), 1, seed).length);
    expect(counts.filter((n) => n === 0).length).toBeGreaterThan(100);
    expect(Math.max(...counts)).toBeLessThanOrEqual(6);
  });
  it('less is a part of more: the same marks in the same places', () => {
    let more = 0;
    for (const { seed, marks } of all) {
      const less = dustOn(scene(), 1, seed);
      for (const m of less) expect(marks).toContainEqual(m);
      more += marks.length - less.length;
    }
    expect(more).toBeGreaterThan(0);
  });
  it('goes along with a piece that is moved', () => {
    let moved = 0;
    for (const { seed, marks } of all) {
      const there = dustOn(scene(30, 70), 2, seed);
      // (the card's own dust stays where it is: it is there without the piece too)
      const cards = dustOn({ sheets: scene().sheets.slice(0, 1) } as Scene3D, 2, seed);
      for (const m of marks) {
        const x = m.mesh.positions[0], y = m.mesh.positions[1];
        if (cards.some((c) => Math.abs(c.mesh.positions[0] - x) < 1e-3 && Math.abs(c.mesh.positions[1] - y) < 1e-3)) continue;
        moved++;
        expect(there.some((o) => Math.abs(o.mesh.positions[0] - x - 10) < 1e-3 && Math.abs(o.mesh.positions[1] - y - 40) < 1e-3)).toBe(true);
      }
    }
    expect(moved).toBeGreaterThan(0);
  });
});
