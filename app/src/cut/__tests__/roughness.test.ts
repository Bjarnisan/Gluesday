import { describe, expect, it, vi } from 'vitest';
import { cutPiece } from '..';
import { roughFactor } from '../scale';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';
import { hasSelfIntersections, area } from '../../geometry/polygon';
import type { CutToolId } from '../../model/types';

// One drawn outline is cut many times here, by other hands: how far each spot lies from it is the same for all of them.
vi.mock('../../geometry/edt', async (orig) => {
  const real = await orig<typeof import('../../geometry/edt')>(), { keptAnswers } = await import('../../util/__tests__/keptAnswers');
  return { ...real, sdfFromCoverage: keptAnswers(real.sdfFromCoverage, 6) };
});

/** Spread of the outer outline's radius around the subject's centre (mm): how ragged the hand left the edge. */
function ragged(tool: CutToolId, skill: number, rough: number, seed = 1): number {
  const r = 30 * MM;
  const W = Math.ceil(2 * (r + 25 * MM));
  const mask = maskFromRings([circleRing(W / 2, W / 2, r)], W, W);
  const cut = cutPiece(source(mask, lookFor(tool, skill, { roughness: rough, seed, marginMm: 2 })), MM);
  const outer = cut.rings.reduce((m, q) => (area(q) > area(m) ? q : m));
  const rad = outer.map((p) => Math.hypot(p[0] - W / 2, p[1] - W / 2) / MM);
  const mean = rad.reduce((a, b) => a + b, 0) / rad.length;
  return Math.sqrt(rad.reduce((a, b) => a + (b - mean) ** 2, 0) / rad.length);
}

describe('roughFactor (the Roughness slider mapping)', () => {
  it('is the old 0.6 + 0.8 r up to the middle of the slider, so presets and the default keep their shapes', () => {
    for (const r of [0, 0.02, 0.05, 0.12, 0.2, 0.3, 0.5]) expect(roughFactor(r)).toBeCloseTo(0.6 + 0.8 * r, 12);
    expect(roughFactor(0)).toBe(0.6);
  });

  it('is much wider at the top: the old 1.4 became 3.0, a factor of 5 across the slider instead of 2.3', () => {
    expect(roughFactor(1)).toBeCloseTo(3.0, 12);
    expect(roughFactor(1) / roughFactor(0)).toBeCloseTo(5, 12);
    expect(roughFactor(0.75)).toBeCloseTo(2.0, 12);
  });

  it('rises strictly, is continuous at the middle, and handles any input', () => {
    let prev = roughFactor(0);
    for (let r = 0.005; r <= 1.0001; r += 0.005) {
      const v = roughFactor(r);
      expect(v).toBeGreaterThan(prev);
      expect(v - prev).toBeLessThan(0.021);
      prev = v;
    }
    expect(roughFactor(-1)).toBe(0.6);
    expect(roughFactor(7)).toBe(3);
    expect(roughFactor(NaN)).toBe(0.6);
  });
});

describe('the Roughness slider changes the edge at every skill level (not God-like)', () => {
  const stops = [0, 0.25, 0.5, 0.75];
  for (const tool of ['scissors', 'knife'] as const)
    it(`${tool}: the top of the slider is clearly more ragged than the middle and the bottom, at each of four levels`, () => {
      for (const s of stops) {
        const avg = (q: number) => ([1, 2, 3].map((sd) => ragged(tool, s, q, sd)).reduce((a, b) => a + b, 0) / 3);
        const lo = avg(0), mid = avg(0.5), hi = avg(1);
        console.log(`roughness spread (mm) ${tool}@${s}: 0 -> ${lo.toFixed(3)}, 0.5 -> ${mid.toFixed(3)}, 1 -> ${hi.toFixed(3)}`);
        expect(hi, `${tool}@${s} hi vs mid`).toBeGreaterThan(mid * 1.15);
        expect(mid, `${tool}@${s} mid vs lo`).toBeGreaterThan(lo * 1.02);
      }
    }, 120000);

  it('God-like stays clean: the outline is the same at 0 and at 1', () => {
    for (const tool of ['scissors', 'knife'] as const) {
      const a = ragged(tool, 1, 0), b = ragged(tool, 1, 1);
      expect(Math.abs(a - b)).toBeLessThan(a * 0.05 + 0.002);
    }
  }, 60000);

  it('the widest setting still gives valid outlines (no self-crossing, finite)', () => {
    for (const tool of ['scissors', 'knife', 'burned', 'folded', 'pinking', 'deckle', 'torn'] as const)
      for (const s of [0, 0.5, 0.75]) {
        const r = 30 * MM, W = Math.ceil(2 * (r + 25 * MM));
        const mask = maskFromRings([circleRing(W / 2, W / 2, r)], W, W);
        const cut = cutPiece(source(mask, lookFor(tool, s, { roughness: 1, marginMm: 2 })), MM);
        expect(cut.rings.length, `${tool}@${s}`).toBeGreaterThan(0);
        for (const q of cut.rings) {
          expect(q.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).toBe(true);
          expect(hasSelfIntersections(q), `${tool}@${s} self-intersection`).toBe(false);
        }
      }
  }, 120000);
});