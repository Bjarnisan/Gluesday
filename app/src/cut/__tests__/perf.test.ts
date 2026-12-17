/**
 * Performance probe (opt-in: set CUT_PERF=1; CUT_PERF_OUT=<file> also writes the report).
 *   $env:CUT_PERF=1; npx vitest run src/cut/__tests__/perf.test.ts
 * CUT_PERF_RASTER=1 also times rasterizePiece. CUT_PERF_SKILLS=0.05,0.5,1 picks the skills.
 * Reports the fastest of 3 runs per tool / skill (timings are noisy on a shared machine).
 */
import { describe, expect, it } from 'vitest';
import { cutPiece, lastCutTimings } from '..';
import { lastRasterTimings, rasterizePiece } from '../../build/rasterize';
import { lookFor, MM, TOOLS, treeSource } from './fixtures';

const round = (o: Record<string, number>) => JSON.stringify(o, (_k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v));
// no @types/node in this project
const env: Record<string, string | undefined> = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

describe('performance', () => {
  it.skipIf(!env.CUT_PERF)('cuts + rasterizes a ~2000 px piece', async () => {
    // 170 mm tree at 300 dpi = 2008 px subject
    const results: string[] = [];
    const skills = (env.CUT_PERF_SKILLS ?? '0.05,0.5,1').split(',').map(parseFloat);
    const tools = env.CUT_PERF_TOOLS ? (env.CUT_PERF_TOOLS.split(',') as typeof TOOLS) : TOOLS;
    let total = 0;
    for (const tool of tools)
      for (const skill of skills) {
        const src = treeSource(170, lookFor(tool, skill));
        cutPiece(treeSource(30, lookFor(tool, skill)), MM); // warm-up
        let best = Infinity, bestT = '';
        let cut = cutPiece(src, MM);
        for (let rep = 0; rep < 3; rep++) {
          const t0 = performance.now();
          cut = cutPiece(src, MM);
          const ms = performance.now() - t0;
          if (ms < best) {
            best = ms;
            bestT = round(lastCutTimings);
          }
        }
        total += best;
        let line = `${tool}@${skill}: cut ${best.toFixed(0)} ms ${bestT}`;
        if (env.CUT_PERF_RASTER) {
          const t1 = performance.now();
          const p = rasterizePiece(src, cut, MM);
          line += ` raster ${(performance.now() - t1).toFixed(0)} ${round(lastRasterTimings)} ${p.width}x${p.height}`;
        }
        results.push(line);
        expect(cut.rings.length).toBeGreaterThan(0);
      }
    results.push(`total cut ${total.toFixed(0)} ms`);
    if (env.CUT_PERF_OUT) {
      const fsName = 'node:fs';
      const fs = await import(/* @vite-ignore */ fsName);
      fs.writeFileSync(env.CUT_PERF_OUT, results.join('\n'));
    }
    console.log(results.join('\n'));
  }, 600000);
});
