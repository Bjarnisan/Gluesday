import { beforeEach, describe, expect, it } from 'vitest';
import type { GlueStroke } from '../../../model/types';
import { hotDecodeD } from '../../hotGlueCodec';
import { buildHotLayerMap, type HotMap } from '../../strokes';
import { clearHotSim } from '../cache';
import { isTip, solveStrokeQuick, strokeJob } from '../stroke';

const PPM = 10;
const LEVELS = [0, 0.25, 0.5, 0.75, 1];
// a line, a crossing and a bend, as on the comparison card
const STROKES: GlueStroke[] = [
  { points: [[460, 100], [1000, 100]], widthMm: 4 },
  { points: [[100, 300], [450, 300]], widthMm: 4 }, { points: [[280, 200], [280, 400]], widthMm: 4 },
  { points: [[560, 240], [740, 240], [740, 380], [1000, 380]], widthMm: 5 },
  { points: [[100, 100]], widthMm: 4 },
];

const COARSE: GlueStroke[] = STROKES.map((s) => ({ ...s, points: s.points.map(([x, y]): [number, number] => [x / 5, y / 5]) }));

/** Distance (mm, + inside) from the map's outline of the glue, at a point in source px; between the cells. */
function outline(m: HotMap, x: number, y: number): number {
  const u = (x - m.x0) / m.cell - 0.5, v = (y - m.y0) / m.cell - 0.5;
  const i = Math.min(m.w - 2, Math.max(0, Math.floor(u))), j = Math.min(m.h - 2, Math.max(0, Math.floor(v))), a = Math.min(1, Math.max(0, u - i)), b = Math.min(1, Math.max(0, v - j));
  const at = (p: number, q: number): number => hotDecodeD(m.data[(q * m.w + p) * 4 + 1] / 255);
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

describe('hot glue from the glue gun study: threads and tips', () => {
  beforeEach(() => clearHotSim());

  it('every thread begins at the outline of a bead (within 0.3 mm), at all five levels, 20 seeds each', () => {
    let threads = 0, worst = 0;
    const byLevel: number[] = [];
    for (const skill of LEVELS) {
      let n = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const m = buildHotLayerMap(STROKES, PPM, seed, skill, undefined, { sim: 'wait' })!;
        expect(m.sim, `skill ${skill} seed ${seed}`).toBeDefined();
        for (const h of m.hairs) {
          const d = Math.abs(outline(m, h.pts[0][0], h.pts[0][1]));
          worst = Math.max(worst, d);
          expect(d, `skill ${skill} seed ${seed}: a thread starts ${d.toFixed(2)} mm from the outline`).toBeLessThan(0.3);
          // ... of glue that is DRAWN: within 0.7 mm of its start the glue is at least 0.2 mm thick (not a film on bare paper)
          let thick = 0;
          for (let j = 0; j < m.h; j++)
            for (let i = 0; i < m.w; i++) {
              const x = m.x0 + (i + 0.5) * m.cell, y = m.y0 + (j + 0.5) * m.cell;
              if (Math.hypot(x - h.pts[0][0], y - h.pts[0][1]) <= 0.7 * PPM) thick = Math.max(thick, (m.data[(j * m.w + i) * 4 + 2] / 255) * 2.4);
            }
          expect(thick, `skill ${skill} seed ${seed}: a thread starts where no glue is seen (${thick.toFixed(2)} mm)`).toBeGreaterThan(0.18);
          n++;
        }
        // and they are today's threads: as many, as long. (They are drawn in mm, whatever the resolution: today's picture, which is not looked at, is a coarse one)
        const today = buildHotLayerMap(COARSE, PPM / 5, seed, skill)!;
        expect(m.hairs.length).toBe(today.hairs.length);
        m.hairs.forEach((h, k) => expect(h.pts.length).toBe(today.hairs[k].pts.length));
      }
      byLevel.push(n);
      threads += n;
    }
    // (the owner's long threads are there at all, most at Daycare)
    expect(threads).toBeGreaterThan(20);
    expect(byLevel[0]).toBeGreaterThan(byLevel[4]);
    expect(worst).toBeLessThan(0.3);
  }, 600_000);

  it('a pulled tip is left more often the less skill, never at God-like, and stands out of the dot it was pulled from', () => {
    const tips = LEVELS.map((skill) => {
      let n = 0;
      for (let seed = 1; seed <= 40; seed++) n += solveStrokeQuick(strokeJob([[0, 0]], 4, skill, seed).job).strands.filter(isTip).length;
      return n;
    });
    expect(tips[4]).toBe(0);
    expect(tips[0]).toBeGreaterThan(tips[2]);
    expect(tips[2]).toBeGreaterThan(tips[4]);
    expect(tips[0]).toBeGreaterThan(8);
    // the tip is in the heights: beyond the round dot there is glue along it
    let seen = 0;
    for (let seed = 1; seed <= 40 && seen < 5; seed++) {
      const s = solveStrokeQuick(strokeJob([[0, 0]], 4, 0, seed).job), tip = s.strands.find(isTip);
      if (!tip) continue;
      seen++;
      // the glue is drawn out to a point there: its rim lies further from the dab's middle that way than the other way
      const o = tip.pts[0], e = tip.pts[tip.pts.length - 1], l = Math.hypot(e[0] - o[0], e[1] - o[1]), ux = (e[0] - o[0]) / l, uy = (e[1] - o[1]) / l;
      const rim = (sx: number, sy: number): number => {
        for (let d = 0; d < 8; d += 0.05) { const i = Math.floor((o[0] + sx * d) / s.cell), j = Math.floor((o[1] + sy * d) / s.cell); if (!(s.height[j * s.w + i] > 0.09)) return d; }
        return 8;
      };
      expect(rim(ux, uy)).toBeGreaterThan(rim(-ux, -uy) + 0.2);
    }
    expect(seen).toBe(5);
  }, 120_000);
});
