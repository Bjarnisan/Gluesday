import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GlueStroke } from '../../../model/types';
import { GlueField } from '../../field';
import { HOT_HEIGHT_MM, hotDecodeD } from '../../hotGlueCodec';
import { applyHotSim } from '../apply';
import { buildHotLayerMap, type HotMap } from '../../strokes';
import { clearHotSim, hasSlow, laySlow, layWorkers, photoShape, quickShape } from '../cache';
import { jobKey, solveStrokeQuick, strokeJob } from '../stroke';

const PPM = 10;
const line = (w = 4, len = 60): GlueStroke => ({ points: [[100, 200], [100 + len * PPM, 200]], widthMm: w });
const dot: GlueStroke = { points: [[300, 300]], widthMm: 4 };

/** Width of the glue (mm) across a horizontal bead at x (mm from the map's corner), and its thickness there. */
function across(m: HotMap, xMm: number): { width: number; top: number } {
  const i = Math.round((xMm * PPM - m.x0) / m.cell), mmPerCell = m.cell / PPM;
  let n = 0, top = 0;
  for (let j = 0; j < m.h; j++) {
    const k = (j * m.w + i) * 4;
    if (hotDecodeD(m.data[k + 1] / 255) > 0) n++;
    top = Math.max(top, (m.data[k + 2] / 255) * HOT_HEIGHT_MM);
  }
  return { width: n * mmPerCell, top };
}

describe('hot glue from the glue gun study, in the program\'s map', () => {
  beforeEach(() => clearHotSim());

  it('leaves today\'s glue as it is when the new look is not asked for, and where a piece presses or lies under', () => {
    const a = buildHotLayerMap([line()], PPM, 7, 0.5)!, b = buildHotLayerMap([line()], PPM, 7, 0.5)!;
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    expect(a.sim).toBeUndefined();
    const piece = { rings: [[[150, 150], [400, 150], [400, 250], [150, 250]] as [number, number][]], mm: 0.3, pressing: 0.5 };
    const press = { above: [piece], below: [] } as unknown as NonNullable<Parameters<typeof buildHotLayerMap>[4]>;
    const p0 = buildHotLayerMap([line()], PPM, 7, 0.5, press)!, p1 = buildHotLayerMap([line()], PPM, 7, 0.5, press, { sim: 'wait' })!;
    expect(Array.from(p1.data)).toEqual(Array.from(p0.data));
    expect(p1.sim).toBeUndefined();
  });

  it('gives a bead of about the drawn width, the same bytes every time, and keeps today\'s threads', () => {
    const today = buildHotLayerMap([line()], PPM, 7, 0.5)!;
    const a = buildHotLayerMap([line()], PPM, 7, 0.5, undefined, { sim: 'wait' })!, b = buildHotLayerMap([line()], PPM, 7, 0.5, undefined, { sim: 'wait' })!;
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    expect(Array.from(a.data)).not.toEqual(Array.from(today.data));
    expect(a.sim!.parts.length).toBe(1);
    // (today's threads, each moved as it is to hang on the new glue: threads.test.ts)
    expect(a.hairs.map((h) => [h.widthMm, h.pts.length])).toEqual(today.hairs.map((h) => [h.widthMm, h.pts.length]));
    const mid = across(a, 40);
    expect(mid.width).toBeGreaterThan(2.6);
    expect(mid.width).toBeLessThan(6.5);
    expect(mid.top).toBeGreaterThan(0.6);
    const wide = across(buildHotLayerMap([line(7)], PPM, 7, 0.5, undefined, { sim: 'wait' })!, 40);
    expect(wide.width).toBeGreaterThan(mid.width + 1.5);
  }, 60_000);

  it('lays the glue more evenly the better the hand (God-like: an even bead)', () => {
    const spread = (skill: number): number => {
      let worst = 0;
      for (let seed = 1; seed <= 3; seed++) {
        const m = buildHotLayerMap([line(4, 80)], PPM, seed, skill, undefined, { sim: 'wait' })!;
        const w: number[] = [];
        for (let x = 30; x <= 70; x += 2) w.push(across(m, x).width);
        const mean = w.reduce((s, v) => s + v, 0) / w.length;
        worst += Math.sqrt(w.reduce((s, v) => s + (v - mean) ** 2, 0) / w.length);
      }
      return worst / 3;
    };
    const god = spread(1), weekend = spread(0.5), daycare = spread(0);
    expect(god).toBeLessThan(0.25);
    expect(daycare).toBeGreaterThan(weekend);
    expect(weekend).toBeGreaterThanOrEqual(god);
  }, 120_000);

  it('runs out to nothing at its rim: no step', () => {
    // (the study's glue alone: today's droplets and thread blobs, which the map keeps beside it, have their own rim)
    const f = new GlueField({ width: 900, height: 400, pxPerMm: PPM, cellMm: 0.22 });
    f.setNoShape();
    for (const [s, x] of [[line(), 5], [dot, 60]] as [GlueStroke, number][]) {
      const { job } = strokeJob(s.points.map(([px, py]) => [px / PPM, py / PPM] as [number, number]), s.widthMm, 0.5, 7), shape = solveStrokeQuick(job);
      expect(applyHotSim(f, [{ shape, x: x + shape.x0 + 12, y: 20 + shape.y0 }], null)).not.toBeNull();
      let rim = 0, top = 0;
      for (let k = 0; k < f.w * f.h; k++) {
        const d = hotDecodeD(f.surf[k]), h = f.height[k] * HOT_HEIGHT_MM;
        if (d < 0.08 && h > rim) rim = h;
        if (h > top) top = h;
      }
      expect(rim).toBeLessThan(0.08);
      expect(top).toBeGreaterThan(1);
    }
    const m = buildHotLayerMap([line(), dot], PPM, 7, 0.5, undefined, { sim: 'wait' })!;
    let inside = 0;
    for (let k = 0; k < m.w * m.h; k++) inside = Math.max(inside, (m.data[k * 4 + 2] / 255) * HOT_HEIGHT_MM);
    expect(inside).toBeGreaterThan(1);
    expect(inside).toBeLessThanOrEqual(HOT_HEIGHT_MM);
  });

  it('shows today\'s glue while a shape is still being worked out, and the same stroke elsewhere is the same job', () => {
    const a = strokeJob([[10, 10], [50, 10]], 4, 0.5, 3), b = strokeJob([[110, 70], [150, 70]], 4, 0.5, 3);
    expect(jobKey(a.job)).toBe(jobKey(b.job));
    expect(jobKey(a.job)).not.toBe(jobKey(strokeJob([[10, 10], [50, 10]], 4, 0.25, 3).job));
    expect(jobKey(a.job)).not.toBe(jobKey(a.job, 'slow'));
    // (no workers under test: a live shape is worked out on the spot, so nothing is pending here)
    const m = buildHotLayerMap([line()], PPM, 7, 0.5, undefined, { sim: 'live' })!;
    expect(m.pending).toBeUndefined();
    expect(quickShape(a.job)).toBe(quickShape(a.job));
    const s = solveStrokeQuick(a.job);
    expect(Array.from(s.height)).toEqual(Array.from(quickShape(a.job)!.height));
  });

  it('lays a card slowly for the photo, keeps what is laid, and falls back to the quick shape when stopped', async () => {
    expect([layWorkers(16), layWorkers(6), layWorkers(4), layWorkers(2)]).toEqual([4, 4, 2, 1]);
    const { job } = strokeJob([[10, 10]], 3, 1, 5), { job: other } = strokeJob([[10, 10]], 3.5, 1, 5);
    const stop = new AbortController();
    stop.abort();
    const halted = await laySlow([other], { signal: stop.signal });
    expect(halted.stopped).toBe(true);
    expect(hasSlow(other)).toBe(false);
    expect(photoShape(other).by).toBe('quick');
    const said: string[] = [];
    const r = await laySlow([job, job], { progress: (p) => said.push(p.text) });
    expect(r).toEqual({ slow: 1, quick: 0, stopped: false });
    expect(said).toEqual(['Laying the glue, 1 of 1']);
    expect(photoShape(job).by).toBe('slow');
    expect((await laySlow([job])).slow).toBe(0); // laid before: nothing to do
  }, 120_000);

  it('never writes a file with today\'s glue in it because the shape was still on its way on the screen', async () => {
    vi.resetModules();
    vi.stubGlobal('Worker', class { postMessage(): void {} terminate(): void {} }); // (a worker that has not answered yet)
    try {
      const cache = await import('../cache'), { buildHotLayerMap: build } = await import('../../strokes');
      const screen = build([line()], PPM, 7, 0.5, undefined, { sim: 'live' })!, madeAt = cache.hotSimGeneration();
      expect(screen.pending).toBeTruthy();
      expect(cache.hotMapStale(madeAt)).toBe(false); // the screen keeps it until the shape comes
      cache.hotSimSync(true);
      expect(cache.hotMapStale(madeAt)).toBe(true); // a file does not
      expect(cache.hotMapStale(undefined)).toBe(false); // and does not make a finished one again
      const file = build([line()], PPM, 7, 0.5, undefined, { sim: 'live' })!;
      cache.hotSimSync(false);
      expect(file.pending).toBeFalsy();
      expect(Array.from(file.data)).not.toEqual(Array.from(screen.data));
      expect(Array.from(file.data)).toEqual(Array.from(buildHotLayerMap([line()], PPM, 7, 0.5, undefined, { sim: 'wait' })!.data));
    } finally { vi.unstubAllGlobals(); }
  }, 60_000);
});
