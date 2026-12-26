/** The top of the Roughness slider is felt by burnt and bladed edges too (cut/roughLine.ts). */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { lumpMm } from '../roughLine';
import { area, hasSelfIntersections, resample } from '../../geometry/polygon';
import type { CutToolId } from '../../model/types';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

const r = 30 * MM, W = Math.ceil(2 * (r + 25 * MM));
const mask = maskFromRings([circleRing(W / 2, W / 2, r)], W, W);

/** How much the edge of a disc goes in and out (mm), and whether it is still whole. */
function ragged(tool: CutToolId, skill: number, roughness: number, hand: boolean): number {
  let sum = 0;
  for (const seed of [1, 2, 3, 4]) {
    const cut = cutPiece(source(mask, lookFor(tool, skill, { roughness, seed, marginMm: 2, v: 2, tagsFall: true, ...(hand ? { handCut: true as const } : {}) })), MM);
    const outer = cut.rings.reduce((m, q) => (area(q) > area(m) ? q : m));
    expect(hasSelfIntersections(outer)).toBe(false);
    // (the teeth of a pattern blade are taken out: the middle radius of each 1/36 of the way round)
    const bins: number[][] = Array.from({ length: 36 }, () => []);
    for (const p of resample(outer, 0.3 * MM, true)) bins[Math.min(35, Math.floor(((Math.atan2(p[1] - W / 2, p[0] - W / 2) / Math.PI + 1) / 2) * 36))].push(Math.hypot(p[0] - W / 2, p[1] - W / 2) / MM);
    const rad = bins.filter((b) => b.length).map((b) => b.reduce((a, v) => a + v, 0) / b.length), mean = rad.reduce((a, b) => a + b, 0) / rad.length;
    sum += Math.sqrt(rad.reduce((a, b) => a + (b - mean) ** 2, 0) / rad.length) / 4;
  }
  return sum;
}

describe('the top of the Roughness slider', () => {
  it.each(['burned', 'deckle', 'pinking', 'knife', 'folded'] as const)('%s: wider than before at the right end, the same up to the usual setting', (tool) => {
    for (const skill of [0.5, 0.75]) {
      const before = ragged(tool, skill, 1, false), now = ragged(tool, skill, 1, true), usual = ragged(tool, skill, 0.2, true);
      console.log(`${tool}@${skill}: usual ${usual.toFixed(3)}, top before ${before.toFixed(3)}, top now ${now.toFixed(3)}`);
      expect(now).toBeGreaterThan(before);
      expect(now).toBeGreaterThan(usual * 1.4);
    }
  }, 240000);

  it('adds nothing up to the usual roughness, and nothing for a perfect hand', () => {
    for (const q of [0, 0.1, 0.2]) expect(lumpMm(q, 0)).toBe(0);
    expect(lumpMm(1, 1)).toBe(0);
    expect(lumpMm(1, 0)).toBeGreaterThan(lumpMm(1, 0.5));
    expect(lumpMm(0.6, 0.5)).toBeGreaterThan(0);
  });
});
