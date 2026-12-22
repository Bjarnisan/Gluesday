#!/usr/bin/env node
/**
 * EXPERIMENT (puppet): makes the film in headless Edge and measures it.
 *   node scripts/puppet.mjs <out dir> [--base http://localhost:5237] [--animal dog|cat] [--daycare] [--name puppet]
 *                           [--only 0,40,46] [--stills 46,150] [--width 1280] [--check x,y,w,h]
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const dir = args[0];
mkdirSync(dir, { recursive: true });
const name = opt('name', 'puppet');
const animal = opt('animal', 'dog');
const list = (s) => (s ? s.split(',').map(Number) : undefined);

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.goto(`${opt('base', 'http://localhost:5237')}/puppet.html`, { timeout: 180000 });
  await page.waitForFunction(() => typeof window.makePuppet === 'function', null, { timeout: 180000 });
  const only = list(opt('only'));
  const r = await page.evaluate((o) => window.makePuppet(o), { animal, daycare: args.includes('--daycare'), only, stills: only ?? list(opt('stills')), width: Number(opt('width', '1280')) });
  for (const [f, url] of Object.entries(r.stills)) writeFileSync(join(dir, `${name}-f${f}.png`), Buffer.from(url.split(',')[1], 'base64'));
  console.log(JSON.stringify(r.report));
  if (!only) {
    writeFileSync(join(dir, `${name}.webm`), Buffer.from(r.webm, 'base64'));
    writeFileSync(join(dir, `${name}.wav`), Buffer.from(r.wav, 'base64'));
    console.log(`webm ${((r.webm.length * 0.75) / 1e6).toFixed(2)} MB`);
    const box = list(opt('check'));
    if (box) console.log(JSON.stringify(await page.evaluate(([b, a, m]) => window.checkPuppet(b, a, m), [r.webm, animal, box]), null, 1));
  }
} finally {
  await browser.close();
}

