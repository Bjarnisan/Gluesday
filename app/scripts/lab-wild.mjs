#!/usr/bin/env node
/**
 * Records the wild lab films (src/lab) as WebM with stills, into docs/experiments/wild-3.
 *   node scripts/lab-wild.mjs [--films kintsugi,sprout,posted] [--bitrate 850000 (else each film's own)] [--seconds 3]
 *                             [--still 5.5] [--out dir] [--browser path | --channel msedge] [--software]
 * --still t only writes one JPEG per film at t seconds. --software lights the films with SwiftShader (no graphics card).
 */
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const has = (k) => process.argv.includes(`--${k}`);
const films = arg('films', 'kintsugi,sprout,posted').split(',');
const out = resolve(arg('out', resolve(here, '../../docs/experiments/wild-3')));
const bitrate = arg('bitrate') ? Number(arg('bitrate')) : null;
const seconds = arg('seconds') ? Number(arg('seconds')) : undefined;
const stillAt = arg('still') !== undefined ? Number(arg('still')) : null;
mkdirSync(out, { recursive: true });

const server = await createServer({ root: resolve(here, '..'), configFile: resolve(here, '../vite.config.ts'), server: { port: 5199, strictPort: false }, logLevel: 'warn' });
await server.listen();
const base = server.resolvedUrls.local[0];
const args = ['--ignore-gpu-blocklist', ...(has('software') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
const browser = await chromium.launch({ args, ...(arg('browser') ? { executablePath: arg('browser') } : {}), ...(arg('channel') ? { channel: arg('channel') } : {}) });
let bad = 0;
try {
  for (const name of films) {
    const page = await browser.newPage();
    page.setDefaultTimeout(0);
    page.on('console', (m) => console.log(`  [${m.type()}] ${m.text()}`));
    page.on('pageerror', (e) => console.log(`  [pageerror] ${e.message}`));
    await page.goto(`${base}labwild.html?film=${name}`);
    await page.waitForFunction(() => window.__lab, null, { timeout: 60000 });
    if (stillAt !== null) {
      const jpeg = await page.evaluate(([n, t]) => window.__lab.still(n, t), [name, stillAt]);
      const f = resolve(out, `${name}-at-${stillAt}.jpg`);
      writeFileSync(f, Buffer.from(jpeg, 'base64'));
      console.log(`${name}: ${f}`);
    } else {
      const t0 = Date.now();
      const r = await page.evaluate(([n, b, s]) => window.__lab.record(n, b ?? undefined, s ?? undefined), [name, bitrate, seconds ?? null]);
      const webm = Buffer.from(r.webm, 'base64');
      writeFileSync(resolve(out, `${name}.webm`), webm);
      r.stills.forEach((s, i) => writeFileSync(resolve(out, `${name}-${i + 1}.jpg`), Buffer.from(s.jpeg, 'base64')));
      const mb = webm.length / 1048576;
      if (mb >= 2) bad++;
      console.log(`${name}: ${r.frames} frames, ${(r.frames / 30).toFixed(1)} s, ${mb.toFixed(2)} MB${mb >= 2 ? ' (TOO BIG)' : ''}, ${r.msPerFrame.toFixed(0)} ms a frame, ${((Date.now() - t0) / 1000).toFixed(0)} s in all, ${r.stills.length} stills`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = bad ? 1 : 0;
