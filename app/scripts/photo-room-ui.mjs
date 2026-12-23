#!/usr/bin/env node
/**
 * "A room around it" in the photo window, by the words on the screen: turned on, the small pictures are taken again and look different; turned
 * off, they are the ones from before; the choice is kept when the window is opened the next time.
 *   node scripts/photo-room-ui.mjs --out <folder> [--base http://localhost:5473]
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const out = arg('out', null);
if (!out) throw new Error('--out <folder> is needed');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(150000);
  page.on('pageerror', (e) => { console.log(`[pageerror] ${e.message}`); failed++; });
  await page.addInitScript(() => performance.setResourceTimingBufferSize(20000));
  await page.goto(`${arg('base', 'http://localhost:5473')}/?demo=1`);
  await page.waitForFunction(() => window.__engine?.getProject()?.layers.length > 0);
  await page.evaluate(() => window.__engine.whenIdle());
  const open = async () => {
    await page.keyboard.press('Control+e');
    await page.getByRole('button', { name: /Send to someone/ }).click();
    await page.getByRole('button', { name: /take a photo/i }).click();
    await page.getByRole('dialog', { name: 'Take a photo' }).waitFor();
  };
  // (the small pictures as the window has them, once all are there: every 97th byte. The dev server gives a changed file another address: the one the page has)
  const job = () => page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('/raytrace/photo/job.ts')).pop();
    const { previews } = (await import(url)).usePhoto.getState();
    return Object.entries(previews).map(([k, p]) => [k, Array.from(p.data).filter((_, i) => i % 97 === 0)]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  });
  const pictures = async () => {
    for (let i = 0; i < 300; i++) {
      const all = await job();
      if (all.length > 3) return all;
      await page.waitForTimeout(1000);
    }
    throw new Error('the small pictures did not come');
  };
  // (how far two sets are apart, levels of 255 on average. Not byte for byte: on a busy computer a small picture may come out a hair different the next time, with or without a room)
  const apart = (a, b) => Math.max(...a.map(([k, p], i) => (k === b[i][0] ? p.reduce((s, v, j) => s + Math.abs(v - b[i][1][j]), 0) / p.length : 255)));
  await open();
  const row = page.getByRole('checkbox', { name: 'A room around it' });
  const words = page.getByText('A room around it', { exact: true });
  check(!(await row.isChecked()), 'off unless asked for');
  const before = await pictures();
  await words.click();
  const room = await pictures();
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(out, 'room-on.png') });
  await words.click();
  const on = apart(before, room), off = apart(before, await pictures());
  check(on > 1, `on: the small pictures are other ones (${on.toFixed(2)} levels)`);
  check(off < on / 8, `off again: the pictures from before (${off.toFixed(3)} levels)`);
  await words.click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForFunction(() => window.__engine?.getProject()?.layers.length > 0);
  await page.evaluate(() => window.__engine.whenIdle());
  await open();
  check(await row.isChecked(), 'the choice is kept');
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
