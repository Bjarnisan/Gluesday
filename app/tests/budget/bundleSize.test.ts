/**
 * Bundle ceiling: the main chunk (the `main` entry of index.html, assets/main-*.js) may be at most 350 KB gzip.
 *
 * The test builds the app the way `npm run build` does (vite.config.ts, production mode) into a temporary folder
 * (app/dist is never touched), gzips the main entry chunk at level 9 (as tests/budget/bundle.mjs does; 1 KB = 1024
 * bytes) and fails when it is over the limit. The sizes are printed either way. Source maps are left out of this
 * build: they do not change the chunk and are never downloaded by the app.
 *
 * The ceiling was set 23 Dec from the backlog ("main chunk 311 KB gzip today; suggest 350 KB", a 21 Dec number). On
 * 23 Dec the main chunk was about 1,170 KB gzip, so this test fails until the main chunk is split or shrunk.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const MAIN_GZIP_LIMIT_KB = 350;

interface OutChunk {
  type: 'chunk' | 'asset';
  fileName: string;
  isEntry?: boolean;
  name?: string;
  code?: string;
}

describe('bundle ceiling', () => {
  it(`main chunk is at most ${MAIN_GZIP_LIMIT_KB} KB gzip`, async () => {
    const { build } = await import('vite');
    const outDir = mkdtempSync(join(tmpdir(), 'gluesday-size-'));
    // vitest runs with NODE_ENV=test, which would make vite bundle React's development build: build as `npm run build`
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const t0 = performance.now();
      const res = await build({
        root: APP,
        configFile: join(APP, 'vite.config.ts'),
        mode: 'production',
        logLevel: 'silent',
        build: { outDir, emptyOutDir: true, sourcemap: false },
      });
      const buildMs = performance.now() - t0;
      const outputs = (Array.isArray(res) ? res : [res]).flatMap((r) => (r as { output?: OutChunk[] }).output ?? []);
      const mains = outputs.filter((o) => o.type === 'chunk' && o.isEntry && o.name === 'main');
      expect(mains.length, 'one main entry chunk').toBe(1);
      const main = mains[0];
      const raw = Buffer.byteLength(main.code!, 'utf8');
      const gz = gzipSync(Buffer.from(main.code!, 'utf8'), { level: 9 }).length;
      const kb = (b: number) => (b / 1024).toFixed(1);
      const line =
        `[bundle] ${main.fileName}: ${kb(raw)} KB raw, ${kb(gz)} KB gzip; limit ${MAIN_GZIP_LIMIT_KB} KB gzip: ` +
        `${gz <= MAIN_GZIP_LIMIT_KB * 1024 ? 'ok' : `OVER by ${kb(gz - MAIN_GZIP_LIMIT_KB * 1024)} KB`} (build ${(buildMs / 1000).toFixed(1)} s)`;
      // straight to stderr, past vitest's console capture, so the size shows when the test passes too
      process.stderr.write(line + '\n');
      expect(gz, line).toBeLessThanOrEqual(MAIN_GZIP_LIMIT_KB * 1024);
    } finally {
      if (env === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = env;
      rmSync(outDir, { recursive: true, force: true });
    }
  }, 300000);
});
