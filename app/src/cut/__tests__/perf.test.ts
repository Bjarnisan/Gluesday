/**
 * Performance probe (opt-in: set CUT_PERF=1; CUT_PERF_OUT=<file> also writes the report).
 *   $env:CUT_PERF=1; npx vitest run src/cut/__tests__/perf.test.ts
 */
import { describe, expect, it } from 'vitest';
import { cutPiece, lastCutTimings } from '..';
import { lastRasterTimings, rasterizePiece } from '../../build/rasterize';
import { lookFor, MM, TOOLS, treeSource } from './fixtures';

const round = (o: Record<string, number>) => JSON.stringify(o, (_k, v) => (typeof v === 'number' ? Math.round(v) : v));
// no @types/node in this project
const env: Record<string, string | undefined> = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

describe('performance', () => {
  it.skipIf(!env.CUT_PERF)('cuts + rasterizes a ~2000 px piece', async () => {
    // 170 mm tree at 300 dpi = 2008 px subject
    const results: string[] = [];
    for (const tool of TOOLS) {
      const src = treeSource(170, lookFor(tool, 0.5));
      cutPiece(treeSource(30, lookFor(tool, 0.5)), MM); // warm-up
      const t0 = performance.now();
      const cut = cutPiece(src, MM);
      const t1 = performance.now();
      const p = rasterizePiece(src, cut, MM);
      const t2 = performance.now();
      results.push(`${tool}: cut ${(t1 - t0).toFixed(0)} ${round(lastCutTimings)} raster ${(t2 - t1).toFixed(0)} ${round(lastRasterTimings)} ${p.width}x${p.height}`);
      expect(cut.rings.length).toBeGreaterThan(0);
    }
    if (env.CUT_PERF_OUT) {
      const fsName = 'node:fs';
      const fs = await import(/* @vite-ignore */ fsName);
      fs.writeFileSync(env.CUT_PERF_OUT, results.join('\n'));
    }
    console.log(results.join('\n'));
  }, 120000);
});
