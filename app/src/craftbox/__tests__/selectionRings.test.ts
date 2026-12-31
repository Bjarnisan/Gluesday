/** The line drawn round a craft thing one points at or has picked: one line outside its fur that never crosses itself. */
import { describe, expect, it } from 'vitest';
import { hasSelfIntersections, pointInRings } from '../../geometry/polygon';
import { createProject } from '../../model/factory';
import type { CraftLayer, Project, Vec2 } from '../../model/types';
import { handleForm } from '../handle';
import { craftLocalBox, craftRings, craftSelectionRings, createCraftLayer, handleLook, newHandle } from '../model';
import { pomStrips } from '../pompom';

const card = (): Project => ({ ...createProject({ styleId: 'cutglue' }), id: 'p_rings' });
const handle = (p: Project, w: number, seed: number, yMm = 90): CraftLayer => {
  const k = p.canvas.dpi / 25.4, l = createCraftLayer('yarn', 60 * k, yMm * k, { sizeMm: 6, seed, color: '#c4161c' });
  l.path = [[-w * k, 0], [w * k, 4 * k]];
  l.handle = newHandle(p, l);
  return l;
};

describe('the line round a pipe cleaner handle', () => {
  it('goes round all one sees of it, ends too, and never crosses itself, long or short', () => {
    const p = card(), k = p.canvas.dpi / 25.4;
    let crossed = 0;
    for (const w of [8, 14, 30, 45]) for (const seed of [1, 3, 9]) {
      const l = handle(p, w, seed), rings = craftSelectionRings(p, l, k);
      expect(rings.length).toBeGreaterThan(0);
      for (const r of rings) expect(hasSelfIntersections(r), `${w} mm, seed ${seed}`).toBe(false);
      for (const s of handleForm(handleLook(p, l)).strands) for (const [x, y, z] of s.at) if (z > 0) expect(pointInRings(x * k, y * k, rings), `${w} mm, seed ${seed}: ${x}, ${y}`).toBe(true);
      if (craftRings(p, l, k).some((r) => hasSelfIntersections(r as Vec2[]))) crossed++;
    }
    // (what it was: two lines beside the wire)
    expect(crossed).toBeGreaterThan(6);
  });
});

describe('the line of a handle is that of the card it stands on now', () => {
  it('is worked out anew when the card changes and the handle does not', () => {
    const p = card(), k = p.canvas.dpi / 25.4, high = p.canvas.heightPx / k, l = handle(p, 30, 3, high - 14), drawn = (q: Project, ppm = k) => ({ round: craftSelectionRings(q, l, ppm), box: craftLocalBox(q, l, ppm) });
    const first = drawn(p);
    expect(craftSelectionRings(p, l, k)).toBe(first.round); // (kept while nothing changes)
    // what a layer nobody has asked about yet gives: the truth
    const fresh = (q: Project, ppm = k) => { const own = structuredClone(l); return { round: craftSelectionRings(q, own, ppm), box: craftLocalBox(q, own, ppm) }; };
    const shorter: Project = { ...p, canvas: { ...p.canvas, heightPx: Math.round((high - 5) * k) } }, clumsy: Project = { ...p, pieceDefaults: { ...p.pieceDefaults, skill: 0 } };
    const round: Project = { ...p, background: { ...p.background, shape: { v: 1, kind: 'circle' } as Project['background']['shape'] } };
    for (const [name, q] of [['size', shorter], ['skill', clumsy], ['outline', round]] as const) {
      expect(drawn(q), name).toEqual(fresh(q));
      expect(handleLook(q, l), name).not.toEqual(handleLook(p, l));
    }
    expect(drawn(p, 2 * k)).toEqual(fresh(p, 2 * k));
    expect(drawn(p)).toEqual(first);
  });
});

describe('the line round a pom-pom', () => {
  it('runs outside its fur, all but a few long hairs, large and small', () => {
    const p = card(), k = p.canvas.dpi / 25.4;
    for (const sizeMm of [6, 20, 50]) for (const seed of [1, 5, 8]) {
      const l = createCraftLayer('pompom', 0, 0, { sizeMm, seed }), rings = craftSelectionRings(p, l, k), inOld = craftRings(p, l, k);
      const tips = pomStrips({ sizeMm, seed, slop: 0.5, tinsel: true }).map((q) => q.line.at(-1)!);
      const share = (r: Vec2[][]): number => tips.filter(([x, y]) => pointInRings(x * k, y * k, r)).length / tips.length;
      expect(share(rings), `${sizeMm} mm, seed ${seed}`).toBeGreaterThan(0.9);
      expect(share(rings)).toBeGreaterThanOrEqual(share(inOld));
      // (and close round it)
      expect(Math.max(...rings[0].map(([x, y]) => Math.hypot(x, y))) / k).toBeLessThan(0.68 * sizeMm);
    }
  });
});
