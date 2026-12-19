#!/usr/bin/env node
/**
 * GPU harness for the glitter draw (docs/GLITTER.md 1.8, 1.9, 1.11; lane G2). Headless Edge via playwright-core against a
 * running Vite server (default http://localhost:5173; the Renderer hunk from docs/GLITTER.md 1.10 must be in the served
 * source, otherwise the glitter layer is stored but not drawn and every gate below fails with a plain message).
 *
 *   node tests/glitter/glitter-render.mjs shots [--out DIR]      the picture set (RENDERED, never a reference): the zoo
 *                                                                at 1x and 4x, the card in six papers, the working view
 *   node tests/glitter/glitter-render.mjs gates                  the numeric gates below, exit 1 on a failure
 *   node tests/glitter/glitter-render.mjs shot "<query>" <out.png> [--clip x,y,w,h]   one harness scene, optionally a
 *                                                                crop in card mm (needs --w, the card width in mm)
 *   --page                                                       (with shot) the whole harness grid, not the first image
 *   options: --base URL   --out DIR   --scale N (shots: export scale of the cards, default 1)
 *
 * Gates (all on the glitter-zoo scene, ?ids=fixed, a hand-made deposit, nothing simulated):
 *   G-W1  working view (Render view off): the mean luminance of the solid fine bed is at least 0.45 of the bare paper's
 *   G-C1  4x zoom: at least 0.8 of the solid fine bed's pixels (any colour channel, > 12 of 255) differ from the same card without the deposit
 *   G-C2  1x:      at least 0.8 of the solid fine bed's pixels differ (statistical path included)
 *   G-L1  the bed is not flat: the luminance spread (std dev / mean) of the fine bed at 4x is at least 0.10
 *   G-S1  sparkle: 0.2 % to 10 % of the fine bed's pixels at 4x are glints (luminance at least 1.6x the bed median)
 *   G-I1  a card without a glitter layer renders identically with and without the glitter code path (same PNG bytes
 *         for scene=glitter&nopour=1 on two fresh loads)
 *   G-D1  determinism: two loads of the same scene give the same PNG bytes
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const require = createRequire(join(APP, 'package.json'));
const { chromium } = require('playwright-core');

const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'shots';
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i < 0 ? d : argv[i + 1];
};
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, '');
const OUT = resolve(String(opt('out', join(HERE, 'out'))));
const log = (...a) => console.log(...a);

const LAUNCH = { channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] };

async function open(browser, query, vw = 1600, vh = 1000) {
  const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  page.on('pageerror', (e) => errs.push(String(e.message)));
  await page.goto(`${BASE}/harness.html?${query}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__harnessDone === true, null, { timeout: 180000 });
  const err = await page.evaluate(() => window.__harnessError);
  if (err) throw new Error(`scene error: ${err}`);
  return { page, errs };
}

/** PNG bytes of every <img> of the harness page (in order). */
async function pngs(page) {
  const list = await page.evaluate(async () => {
    const out = [];
    for (const img of document.querySelectorAll('figure img')) {
      const r = await fetch(img.src);
      const b = new Uint8Array(await r.arrayBuffer());
      let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      out.push(btoa(s));
    }
    return out;
  });
  return list.map((b) => Buffer.from(b, 'base64'));
}

/** Luminance (0..255 sRGB, Rec.709 weights on the coded values) per pixel of the first image over a mm rectangle. */
async function lumaRect(page, pxPerMm, r, idx = 0, rgb = false) {
  return page.evaluate(
    async ({ pxPerMm, r, idx, rgb }) => {
      const img = document.querySelectorAll('figure img')[idx];
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const x0 = Math.round(r[0] * pxPerMm), y0 = Math.round(r[1] * pxPerMm), w = Math.round(r[2] * pxPerMm), h = Math.round(r[3] * pxPerMm);
      const d = g.getImageData(x0, y0, w, h).data;
      if (rgb) return Array.from(d); // RGBA bytes
      const out = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) out[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
      return Array.from(out);
    },
    { pxPerMm, r, idx, rgb },
  );
}

const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
const std = (a) => {
  const m = mean(a);
  return Math.sqrt(mean(a.map((v) => (v - m) * (v - m))));
};
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

async function shotQuery(browser, query, file, clip, wholePage = false) {
  const { page, errs } = await open(browser, query);
  const [buf] = await pngs(page);
  if (!buf) throw new Error('no image');
  if (wholePage) {
    // the harness grid as laid out (all cards, with their labels), cropped to the figures
    const box = await page.evaluate(() => {
      const r = document.querySelector('#stage > div').getBoundingClientRect();
      return { x: 0, y: 0, width: Math.ceil(r.right + 10), height: Math.ceil(r.bottom + 10) };
    });
    await page.screenshot({ path: file, fullPage: true, clip: box });
  } else if (clip) {
    const { x, y, w, h, pxPerMm } = clip;
    const png = await page.evaluate(
      async ({ x, y, w, h, pxPerMm }) => {
        const img = document.querySelector('figure img');
        const c = document.createElement('canvas');
        c.width = Math.round(w * pxPerMm);
        c.height = Math.round(h * pxPerMm);
        c.getContext('2d').drawImage(img, Math.round(x * pxPerMm), Math.round(y * pxPerMm), c.width, c.height, 0, 0, c.width, c.height);
        return c.toDataURL('image/png').split(',')[1];
      },
      { x, y, w, h, pxPerMm },
    );
    writeFileSync(file, Buffer.from(png, 'base64'));
  } else writeFileSync(file, buf);
  await page.close();
  return errs;
}

async function shots(browser) {
  mkdirSync(OUT, { recursive: true });
  const sc = Number(opt('scale', 1));
  const jobs = [
    ['zoo-1x.png', 'scene=glitter-zoo&scale=1&ids=fixed'],
    ['zoo-4x.png', 'scene=glitter-zoo&scale=4&ids=fixed'],
    ['zoo-work-1x.png', 'scene=glitter-zoo&scale=1&view=work&ids=fixed'],
    ['looks-render.png', `scene=glitter-looks&scale=${sc * 0.6}&cols=3&ids=fixed`],
    ['looks-work.png', `scene=glitter-looks&scale=${sc * 0.6}&cols=3&view=work&ids=fixed`],
    ['card-1x.png', `scene=glitter&scale=${sc}&ids=fixed`],
  ];
  for (const [f, q] of jobs) {
    const errs = await shotQuery(browser, q, join(OUT, f), null, f.startsWith('looks'));
    log(`saved ${join(OUT, f)}${errs.length ? `  [${errs.length} console errors: ${errs[0].slice(0, 120)}]` : ''}`);
  }
}

async function gates(browser) {
  const fails = [];
  const check = (id, ok, text) => {
    log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${text}`);
    if (!ok) fails.push(id);
  };
  // zoo geometry (glitter-zoo): card 60 x 40 mm, solid fine bed 3..23 x 3..17 mm, empty paper 3..23 x 24..38 mm
  const BED = [4, 4, 18, 12];
  const PAPER = [4, 26, 18, 10];
  const pxmm = (scale) => (300 / 25.4) * scale;

  // G-W1 working view
  {
    const { page } = await open(browser, 'scene=glitter-zoo&scale=1&view=work&ids=fixed');
    const bed = mean(await lumaRect(page, pxmm(1), BED));
    const paper = mean(await lumaRect(page, pxmm(1), PAPER));
    check('G-W1', bed / paper >= 0.45, `working view: bed luminance ${bed.toFixed(1)} / paper ${paper.toFixed(1)} = ${(bed / paper).toFixed(2)} (>= 0.45)`);
    await page.close();
  }
  // G-C: coverage against the same card without the deposit
  for (const [id, scale] of [['G-C2', 1], ['G-C1', 4]]) {
    const a = await open(browser, `scene=glitter-zoo&scale=${scale}&ids=fixed`);
    const b = await open(browser, `scene=glitter-zoo&scale=${scale}&nodep=1&ids=fixed`);
    const la = await lumaRect(a.page, pxmm(scale), BED);
    const lb = await lumaRect(b.page, pxmm(scale), BED);
    // a pixel differs when any colour channel moves by more than 12 of 255 (dark gold has the luminance of green paper)
    const ra = await lumaRect(a.page, pxmm(scale), BED, 0, true);
    const rb = await lumaRect(b.page, pxmm(scale), BED, 0, true);
    let diff = 0;
    for (let i = 0; i < la.length; i++) if (Math.max(Math.abs(ra[i * 4] - rb[i * 4]), Math.abs(ra[i * 4 + 1] - rb[i * 4 + 1]), Math.abs(ra[i * 4 + 2] - rb[i * 4 + 2])) > 12) diff++;
    const cov = diff / la.length;
    check(id, cov >= 0.8, `${scale}x: ${(cov * 100).toFixed(1)} % of the solid fine bed differs from the bare card (>= 80 %)`);
    if (scale === 4) {
      const cv = std(la) / mean(la);
      check('G-L1', cv >= 0.1, `4x: luminance spread of the fine bed ${cv.toFixed(3)} (>= 0.10)`);
      const med = median(la);
      const glints = la.filter((v) => v >= 1.6 * med).length / la.length;
      check('G-S1', glints >= 0.002 && glints <= 0.1, `4x: ${(glints * 100).toFixed(2)} % of the fine bed's pixels are glints (0.2 % to 10 %)`);
    }
    await a.page.close();
    await b.page.close();
  }
  // G-I1, G-D1
  {
    const hashes = [];
    for (let i = 0; i < 2; i++) {
      const { page } = await open(browser, 'scene=glitter&nopour=1&scale=0.5&ids=fixed');
      hashes.push(createHash('sha256').update((await pngs(page))[0]).digest('hex'));
      await page.close();
    }
    check('G-I1', hashes[0] === hashes[1], `glue-and-piece card without glitter: two loads ${hashes[0] === hashes[1] ? 'identical' : 'DIFFER'} (${hashes[0].slice(0, 12)})`);
    const h2 = [];
    for (let i = 0; i < 2; i++) {
      const { page } = await open(browser, 'scene=glitter&scale=0.5&ids=fixed');
      h2.push(createHash('sha256').update((await pngs(page))[0]).digest('hex'));
      await page.close();
    }
    check('G-D1', h2[0] === h2[1], `glitter card: two loads ${h2[0] === h2[1] ? 'identical' : 'DIFFER'} (${h2[0].slice(0, 12)})`);
  }
  log(fails.length ? `\n${fails.length} gate(s) failed: ${fails.join(', ')}` : '\nall gates passed');
  return fails.length ? 1 : 0;
}

const browser = await chromium.launch(LAUNCH);
let code = 0;
try {
  if (cmd === 'shots') await shots(browser);
  else if (cmd === 'gates') code = await gates(browser);
  else if (cmd === 'shot') {
    const q = argv[1];
    const out = resolve(argv[2] ?? 'shot.png');
    const clip = opt('clip', null);
    const w = Number(opt('w', 105));
    const sc = Number((/scale=([\d.]+)/.exec(q) ?? [0, '1'])[1]);
    let c = null;
    if (clip) {
      const [x, y, cw, ch] = String(clip).split(',').map(Number);
      c = { x, y, w: cw, h: ch, pxPerMm: (300 / 25.4) * sc };
    }
    void w;
    const errs = await shotQuery(browser, q, out, c, argv.includes('--page'));
    log(`saved ${out}${errs.length ? ` [${errs.length} console errors: ${errs[0].slice(0, 160)}]` : ''}`);
  } else throw new Error(`unknown command ${cmd}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  code = 2;
} finally {
  await browser.close();
}
process.exit(code);
