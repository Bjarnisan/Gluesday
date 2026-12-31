import { describe, expect, it } from 'vitest';
import type { Scene3D } from '../../../three/scene3d/types';
import { createProject } from '../../../model/factory';
import { foldCard, PAGE_IDS } from '../../../model/pages';
import { olderLook, toNewestLook } from '../../../project/newestLook';
import { packProject, unpackProject } from '../../../project/zip';
import { dustOn, dustSeed, dustStrength } from '../dust';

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
    expect(p.dustedAs).toBe(2);
    expect(dustStrength(p)).toBeCloseTo(Math.min(2, (p.finish.handling ?? 0) / 0.25));
    expect(dustStrength({ ...p, dustedAs: undefined })).toBe(0);
    expect(dustStrength({ ...p, finish: { ...p.finish, handling: 0 } })).toBe(0);
    expect(dustOn(scene(), 0, 7)).toEqual([]);
  });
  it('every page of a folded card has its own, the front the one it had; a card saved before keeps one for all until it is updated', () => {
    const p = foldCard(createProject(), 'side'), marks = (q: typeof p, seed: number) => PAGE_IDS.map((page) => JSON.stringify(dustOn(scene(), 2, dustSeed(q, seed, page))));
    const old = unpackProject(packProject({ ...p, dustedAs: 1 }, [])).project;
    expect(old.dustedAs).toBe(1);
    expect(unpackProject(packProject(p, [])).project.dustedAs).toBe(2);
    let shared = 0;
    for (let seed = 0; seed < 100; seed++) {
      const own = marks(p, seed), was = marks(old, seed), one = JSON.stringify(dustOn(scene(), 2, seed));
      expect(was).toEqual([one, one, one, one]);
      expect(own[0]).toBe(one);
      const full = own.filter((m) => m !== '[]');
      if (new Set(full).size < full.length) shared++;
    }
    expect(shared).toBe(0);
    expect(olderLook(old).items.map((i) => i.id)).toEqual(['pageDust']);
    expect(toNewestLook(old).dustedAs).toBe(2);
    // (a card of one page looks the same: nothing to say. Folded now, its pages are new)
    const flat = { ...createProject(), dustedAs: 1 as const };
    expect(olderLook(flat).items).toEqual([]);
    expect(foldCard(flat, 'top').dustedAs).toBe(2);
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
