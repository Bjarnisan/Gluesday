/** A maker who owns a ruler (model/skillTasks.ts kitFor) cuts long straight sides along it; curves and short sides stay freehand. */
import { describe, expect, it } from 'vitest';
import { cutPiece, lastCutDebug, setCutDebug } from '..';
import { devSeries } from '../metrics';
import { RULER_KEEP, RULER_MIN_MM } from '../knife';
import { analyze } from '../path';
import { ruledStretches } from '../strokes';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';
import type { Vec2 } from '../../model/types';

const rect = (w: number, h: number, at = 20): Vec2[] => [
  [at * MM, at * MM],
  [(at + w) * MM, at * MM],
  [(at + w) * MM, (at + h) * MM],
  [at * MM, (at + h) * MM],
];
const free = (ring: Vec2[]) => ruledStretches(analyze(ring, 0.25 * MM), RULER_MIN_MM * MM, RULER_KEEP, MM);

describe('where the ruler lies', () => {
  it('on the long sides of a rectangle, not on the short ones', () => {
    const info = analyze(rect(80, 20), 0.25 * MM);
    const f = free(rect(80, 20))!;
    for (let k = 0; k < info.n; k++) {
      const [x, y] = info.pts[k];
      const mid = Math.abs(x / MM - 60) < 30, side = Math.abs(y / MM - 30) < 5;
      if (mid) expect(f[k]).toBeCloseTo(RULER_KEEP, 6);
      if (side) expect(f[k]).toBeCloseTo(1, 6);
    }
  });

  it('on a side whose outline has small raster steps as well', () => {
    const steps: Vec2[] = [];
    for (let i = 0; i <= 10; i++) steps.push([(20 + 8 * i) * MM, (20 + 0.02 * i) * MM], [(20 + 8 * i + 0.1) * MM, (20 + 0.02 * i + 0.08) * MM]);
    const ring: Vec2[] = [...steps, [101 * MM, 60 * MM], [20 * MM, 60 * MM]];
    const info = analyze(ring, 0.25 * MM);
    const f = free(ring)!;
    for (let k = 0; k < info.n; k++) if (info.pts[k][1] / MM < 21 && Math.abs(info.pts[k][0] / MM - 60) < 30) expect(f[k]).toBeCloseTo(RULER_KEEP, 6);
  });

  it('nowhere on a round, a gently bowed or a small piece', () => {
    expect(free(circleRing(60 * MM, 60 * MM, 50 * MM, 720))).toBeNull();
    expect(free(rect(25, 25))).toBeNull();
    // two arcs of 120 mm radius meeting in two points
    const arc = (dir: 1 | -1): Vec2[] => Array.from({ length: 81 }, (_, i) => {
      const a = ((i - 40) / 40) * 0.4;
      return [(70 + dir * 120 * Math.sin(a)) * MM, (70 + dir * 120 * (Math.cos(a) - Math.cos(0.4))) * MM];
    });
    expect(free([...arc(1), ...arc(-1).slice(1, -1)])).toBeNull();
  });
});

describe('a knife cut', () => {
  /** RMS deviation (mm) of the long sides of a 90 x 60 mm rectangle. */
  const dev = (ladder: number): number => {
    let sum = 0, n = 0;
    for (const seed of [1, 2, 3, 4]) {
      const ring = rect(90, 60);
      const S = Math.round(130 * MM);
      setCutDebug(true);
      const cut = cutPiece(source(maskFromRings([ring], S, S), lookFor('knife', ladder, { seed }), {}), MM);
      const region = (lastCutDebug.region ?? []) as Vec2[][];
      setCutDebug(false);
      for (const s of devSeries(cut, { rings: region }, MM, { events: [], outerOnly: true }))
        for (let i = 0; i < s.s.n; i++) {
          const x = s.s.x[i] / MM - S / MM / 2;
          if (Math.abs(x) > 30) continue;
          sum += s.dev[i] ** 2;
          n++;
        }
    }
    return Math.sqrt(sum / n);
  };

  it('is straighter at every level, clearly so once there is a ruler', () => {
    const [d, k, w, m, g] = [0, 0.25, 0.5, 0.75, 1].map(dev);
    expect(d).toBeGreaterThan(k);
    expect(k).toBeGreaterThan(4 * w);
    expect(w).toBeGreaterThanOrEqual(m);
    expect(m).toBeGreaterThanOrEqual(g);
    expect(w).toBeLessThan(0.08);
  });
});
