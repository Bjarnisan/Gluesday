/** A hand does not cut a square corner (cut/offSquare.ts): by skill, on new pieces only. */
import { describe, expect, it, vi } from 'vitest';
import { cutPiece } from '..';
import { offSquareRing } from '../offSquare';
import { resample, type Ring } from '../../geometry/polygon';
import type { CutToolId, Vec2 } from '../../model/types';
import { circleRing, lookFor, maskFromRings, MM, source, starRing } from './fixtures';

// One drawn outline is cut many times here, by other hands: how far each spot lies from it is the same for all of them.
vi.mock('../../geometry/edt', async (orig) => {
  const real = await orig<typeof import('../../geometry/edt')>(), { keptAnswers } = await import('../../util/__tests__/keptAnswers');
  return { ...real, sdfFromCoverage: keptAnswers(real.sdfFromCoverage, 6) };
});

const W = Math.round(100 * MM), C = W / 2;
const rectangle: Vec2[] = [[15 * MM, 20 * MM], [85 * MM, 20 * MM], [85 * MM, 80 * MM], [15 * MM, 80 * MM]];

/** How far (degrees) each corner of a cut rectangle is from square: straight lines fitted to the middle 60 % of the four sides. */
function off(ring: Ring): number[] {
  const x0 = 15 * MM, x1 = 85 * MM, y0 = 20 * MM, y1 = 80 * MM;
  const pts = resample(ring, 0.5 * MM, true);
  const fit = (along: 0 | 1, near: number, from: number, to: number) => {
    const s = pts.filter((p) => p[along] > from + 0.2 * (to - from) && p[along] < to - 0.2 * (to - from) && Math.abs(p[1 - along] - near) < 8 * MM);
    const mx = s.reduce((a, p) => a + p[along], 0) / s.length, my = s.reduce((a, p) => a + p[1 - along], 0) / s.length;
    return (Math.atan(s.reduce((a, p) => a + (p[along] - mx) * (p[1 - along] - my), 0) / s.reduce((a, p) => a + (p[along] - mx) ** 2, 0)) * 180) / Math.PI;
  };
  // (a side along x leans by dy/dx, one along y by dx/dy: a square corner has them equal and opposite)
  const top = fit(0, y0, x0, x1), bottom = fit(0, y1, x0, x1), left = fit(1, x0, y0, y1), right = fit(1, x1, y0, y1);
  return [top + left, top + right, bottom + right, bottom + left].map(Math.abs);
}

/** The mean corner error over several pieces. */
function mean(tool: CutToolId, skill: number, hand: boolean): number {
  const all: number[] = [];
  for (let seed = 1; seed <= 8; seed++) {
    const look = lookFor(tool, skill, { seed, marginMm: 1, roughness: 0.12, v: 2, tagsFall: true, ...(hand ? { handCut: true as const } : {}) });
    const cut = cutPiece(source(maskFromRings([rectangle], W, W), look), MM);
    all.push(...off(cut.rings[0]));
  }
  return all.reduce((a, b) => a + b, 0) / all.length;
}

describe('a square corner', () => {
  it.each(['knife', 'scissors'] as const)('%s: clearly off at Daycare, a degree or two at Weekend crafter, hardly at Master', (tool) => {
    const now = [0, 0.25, 0.5, 0.75].map((s) => mean(tool, s, true)), before = [0, 0.25, 0.5, 0.75].map((s) => mean(tool, s, false));
    console.log(`off square (deg) ${tool}: before ${before.map((v) => v.toFixed(2))}, by hand ${now.map((v) => v.toFixed(2))}`);
    expect(now[0]).toBeGreaterThan(3.5);
    expect(now[1]).toBeGreaterThan(2);
    expect(now[2]).toBeGreaterThan(0.9);
    expect(now[2]).toBeLessThan(2.6);
    expect(now[3]).toBeLessThan(0.8);
  }, 240000);

  it('God-like turns nothing', () => {
    const ring = resample(rectangle, 0.5 * MM, true);
    expect(offSquareRing(ring, MM, 1, 1, 3)).toBe(ring);
  });

  it('curves and sharp points are left as they are', () => {
    for (const shape of [circleRing(C, C, 30 * MM), circleRing(C, C, 4 * MM), starRing(C, C, 34 * MM, 15 * MM)]) {
      const ring = resample(shape, 0.5 * MM, true);
      expect(offSquareRing(ring, MM, 1, 0, 3)).toEqual(ring);
    }
  });

  it('keeps every point, the same every time, and no side moves far', () => {
    const ring = resample(rectangle, 0.5 * MM, true), a = offSquareRing(ring, MM, 1, 0, 3);
    expect(a).toHaveLength(ring.length);
    expect(offSquareRing(ring, MM, 1, 0, 3)).toEqual(a);
    const most = Math.max(...a.map((p, i) => Math.hypot(p[0] - ring[i][0], p[1] - ring[i][1]) / MM));
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThan(5);
  });
});
