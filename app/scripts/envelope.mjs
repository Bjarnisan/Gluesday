#!/usr/bin/env node
/**
 * EXPERIMENT (envelope): builds the one-file post card pages, proves they ask for nothing outside themselves, and takes the
 * pictures and the film with headless Edge. No dev server.
 *
 *   node scripts/envelope.mjs <outDir> [build] [stills] [film]
 */
import { build } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? 'envelope-out');
const want = process.argv.slice(3);
mkdirSync(out, { recursive: true });

async function bundle(entry, name) {
  const r = await build({
    configFile: false, root: app, logLevel: 'warn', cacheDir: join(out, '.vite'), publicDir: false,
    build: { write: false, target: 'es2022', minify: true, lib: { entry: join(app, entry), formats: ['iife'], name } },
  });
  return (Array.isArray(r) ? r[0] : r).output[0].code;
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] });
const LEVELS = ['daycare', 'weekend', 'master'];
const file = (l) => join(out, `post-${l}.html`);

try {
  if (want.includes('build')) {
    const code = (await bundle('src/envelope/main.ts', 'Post')).replace(/<\/script/g, '<\\/script');
    for (const level of LEVELS) {
      const card = `data:image/webp;base64,${readFileSync(join(app, 'src/envelope/cards', `${level}.webp`)).toString('base64')}`;
      const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>You've got post</title>
<style>html,body{margin:0;height:100%;background:#33231a;overflow:hidden}canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}</style>
</head><body><canvas id="c" aria-label="An envelope on a table"></canvas>
<script>window.__POST={level:${JSON.stringify(level)},card:${JSON.stringify(card)}}</script>
<script>${code}</script>
</body></html>`;
      writeFileSync(file(level), html);
      console.log(`${file(level)}  ${(statSync(file(level)).size / 1024).toFixed(0)} KB (script ${(code.length / 1024).toFixed(0)} KB, card ${(card.length / 1024).toFixed(0)} KB)`);
    }
  }

  const open = async (level) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, offline: true });
    const page = await ctx.newPage();
    const requests = [];
    page.on('request', (r) => requests.push(r.url()));
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log(`[${m.type()}]`, m.text()));
    await page.goto(pathToFileURL(file(level)).href);
    await page.waitForFunction(() => window.__env, null, { timeout: 30000 });
    await page.evaluate(() => window.__env.manual());
    const outside = requests.filter((u) => !u.startsWith('data:') && u !== pathToFileURL(file(level)).href);
    console.log(`${level}: offline from file://, ${requests.length} requests, ${outside.length} outside the file ${outside.join(' ')}`);
    return page;
  };

  /** A hand in the page: moves in envelope or world mm, with time running. */
  const director = async (page, record) => {
    if (record) await page.addScriptTag({ content: await bundle('src/envelope/record.ts', 'Rec') });
    let at = [900, 560], down = false, frames = 0;
    const tick = async (n = 1) => {
      for (let i = 0; i < n; i++) {
        await page.evaluate(([rec, p, d]) => {
          window.__env.frame(1 / 30);
          if (rec) window.Rec.grab(p, d);
        }, [record, at, down]);
        frames++;
      }
    };
    const to = async (target, seconds, arc = 0) => {
      const from = at, n = Math.max(1, Math.round(seconds * 30));
      for (let i = 1; i <= n; i++) {
        const t = i / n, e = t * t * (3 - 2 * t);
        at = [from[0] + (target[0] - from[0]) * e, from[1] + (target[1] - from[1]) * e - Math.sin(t * Math.PI) * arc];
        await page.evaluate((p) => window.__env.pointer('move', p[0], p[1]), at);
        await tick();
      }
    };
    return {
      tick,
      to,
      get frames() {
        return frames;
      },
      local: (x, y) => page.evaluate(([x, y]) => window.__env.local(x, y), [x, y]),
      world: (x, y) => page.evaluate(([x, y]) => window.__env.world(x, y), [x, y]),
      down: async () => {
        down = true;
        await page.evaluate((p) => window.__env.pointer('down', p[0], p[1]), at);
        await tick();
      },
      up: async () => {
        down = false;
        await page.evaluate((p) => window.__env.pointer('up', p[0], p[1]), at);
        await tick();
      },
      state: () => page.evaluate(() => window.__env.state()),
    };
  };

  if (want.includes('stills')) {
    for (const level of LEVELS) {
      const page = await open(level);
      const d = await director(page, false);
      const shot = async (n) => {
        await page.screenshot({ path: join(out, `${level}-${n}.png`) });
      };
      await d.tick(5);
      await shot('1-arrives');
      if (level === 'master') {
        // turn it over, break the seal, open the flap
        await d.to(await d.local(20, -20), 0.3);
        await d.down();
        await d.up();
        await d.tick(30);
        await shot('2-back');
        await d.to(await d.local(0, -2), 0.3);
        await d.down();
        await d.to(await d.local(0, 16), 0.3);
        await shot('3-cracked');
        await d.to(await d.local(0, 105), 0.7);
        await d.up();
        await d.tick(20);
        await shot('4-open');
        await d.to(await d.local(0, 30), 0.3);
        await d.down();
        await d.to(await d.local(0, 110), 0.8);
        await shot('5-card');
      } else {
        await d.to(await d.local(-72, 48), 0.3);
        await d.down();
        await d.to(await d.local(5, 46), 0.9, 10);
        await shot('2-tearing');
        await d.to(await d.local(105, 52), level === 'daycare' ? 0.5 : 0.8);
        await shot('3-torn');
        await d.up();
        await d.tick(25);
        await d.to(await d.local(0, 46), 0.3);
        await d.down();
        await d.to(await d.local(0, 46 + 68), 0.6);
        await shot('4-snag');
        await d.to(await d.local(0, 46 + 92), 0.3);
        await d.tick(8);
        await shot('5-pop');
        await d.to(await d.local(2, 46 + 125), 0.5);
        await d.up();
        await d.tick(60);
        await shot('6-landed');
      }
      console.log(level, JSON.stringify(await d.state()));
      await page.context().close();
    }
  }

  if (want.includes('film')) {
    const page = await open('weekend');
    const d = await director(page, true);
    await d.tick(20);
    // a shake first
    await d.to(await d.local(25, -15), 0.45, 30);
    await d.down();
    const c = await d.local(25, -15);
    for (const [dx, t] of [[-60, 0.16], [55, 0.15], [-55, 0.15], [50, 0.15], [0, 0.18]]) await d.to([c[0] + dx, c[1] + dx * 0.12], t);
    await d.up();
    await d.tick(16);
    // the impatient tear
    await d.to(await d.local(-72, 49), 0.45, 20);
    await d.down();
    await d.tick(5);
    await d.to(await d.local(-30, 47), 0.4);
    await d.to(await d.local(60, 30), 0.22);
    await d.to(await d.local(112, 70), 0.3);
    await d.tick(12);
    await d.up();
    await d.tick(12);
    // the card
    await d.to(await d.local(0, 46), 0.45, 20);
    await d.down();
    await d.to(await d.local(-2, 46 + 66), 0.75);
    await d.tick(10);
    await d.to(await d.local(1, 46 + 118), 0.35);
    await d.tick(6);
    await d.to(await d.local(8, 46 + 130), 0.35);
    await d.up();
    await d.to([1040, 620], 0.6);
    await d.tick(45);
    console.log('film', JSON.stringify(await d.state()), d.frames, 'frames');
    const b64 = await page.evaluate(() => window.Rec.done());
    const webm = join(out, 'envelope.webm');
    writeFileSync(webm, Buffer.from(b64, 'base64'));
    console.log(`${webm}  ${(statSync(webm).size / 1e6).toFixed(2)} MB  ${(d.frames / 30).toFixed(1)} s`);
    await page.context().close();
  }
} finally {
  await browser.close();
}
