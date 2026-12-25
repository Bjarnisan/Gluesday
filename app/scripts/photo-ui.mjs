#!/usr/bin/env node
/**
 * Take a photo, as somebody does it for the first time: from Save or send and from the View menu, by the words on the buttons only.
 *   node scripts/photo-ui.mjs --out <folder> [--base http://localhost:5461] [--quality Quick]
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  page.on('console', (m) => { if (m.type() === 'error' && !/502/.test(m.text())) console.log(`[error] ${m.text().slice(0, 400)}`); });
  page.on('pageerror', (e) => { console.log(`[pageerror] ${e.message}`); failed++; });
  const shot = (n) => page.screenshot({ path: join(out, `ui-${n}.png`) });
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto(`${arg('base', 'http://localhost:5461')}/?demo=1`);
  await page.waitForFunction(() => window.__engine?.getProject()?.layers.length > 0, null, { timeout: 90000 });
  await page.evaluate(() => window.__engine.whenIdle());

  // the longest time the page did not answer, from here on
  await page.evaluate(() => { window.__gap = 0; let t = performance.now(); setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - t); t = n; }, 16); });
  const gap = async (what) => console.log(`     longest freeze ${what}: ${await page.evaluate(() => { const g = Math.round(window.__gap); window.__gap = 0; return g; })} ms`);

  // 1. from Save or send
  await page.keyboard.press('Control+e');
  if (!(await page.getByRole('dialog').isVisible().catch(() => false))) await page.getByRole('button', { name: /Save or send|Export/ }).first().click();
  await page.getByRole('button', { name: /Send to someone/ }).click();
  await page.waitForTimeout(800);
  await shot('1-send');
  await page.getByRole('button', { name: /take a photo/i }).click();
  await page.getByRole('dialog', { name: 'Take a photo' }).waitFor();
  const t0 = Date.now();
  await page.waitForFunction(() => document.querySelector('.photo-view canvas'), null, { timeout: 60000 });
  console.log(`     the card stands in the frame after ${Date.now() - t0} ms`);
  await shot('2-waiting');
  await page.waitForFunction(() => !document.querySelector('.photo-soon'), null, { timeout: 60000 });
  console.log(`     first picture after ${Date.now() - t0} ms`);
  await gap('while the card is laid out');
  await page.waitForTimeout(3000);
  await gap('while the angles are drawn');
  await shot('2-choose');
  // the camera held differently, and back
  const looks = () => page.evaluate(() => { const c = document.querySelector('.photo-view canvas'); return c ? c.toDataURL().length + ':' + c.toDataURL().slice(2000, 2400) : ''; });
  const ready = () => page.waitForFunction(() => document.querySelector('.photo-view canvas') && !document.querySelector('.photo-soon'), null, { timeout: 120000 });
  await ready();
  const first = await looks(), t2 = Date.now();
  check((await button('Back to how it was').count()) === 0, 'no way back before there is anything to go back to');
  await button('Hold the camera differently').click();
  await page.waitForFunction(() => document.querySelector('.photo-view canvas'), null, { timeout: 30000 });
  console.log(`     another shot stands in the frame after ${Date.now() - t2} ms`);
  await ready();
  console.log(`     and is lit after ${Date.now() - t2} ms`);
  const second = await looks();
  check(second !== first, '"Hold the camera differently" is another picture');
  await shot('2-another');
  await button('Back to how it was').click();
  await page.waitForTimeout(300);
  await ready();
  check((await looks()) === first, '"Back to how it was" is the very same one again');
  await gap('while shots are tried');
  await page.getByRole('radio', { name: 'Only the card' }).click();
  await page.waitForTimeout(300);
  check((await button('Hold the camera differently').count()) === 0, '"Only the card" has no other shots');
  await page.getByRole('radio', { name: 'Close up' }).click();
  await page.waitForTimeout(400);
  await shot('3-close');
  await page.getByRole('radio', { name: 'On the table' }).click();

  // 2. begin, and think better of it
  await page.getByRole('radio', { name: 'Very best' }).click();
  await button('Take the photo').click();
  await page.waitForFunction(() => document.querySelector('.photo-bar') && !document.querySelector('.photo-side')?.textContent.includes('Opening'), null, { timeout: 60000 });
  await shot('4-taking');
  await button('Cancel').click();
  await button('Take the photo').waitFor();
  check(true, 'Cancel goes back to choosing');

  // 3. begin, close the window, look again, stop and keep
  await button('Take the photo').click();
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  check((await page.getByRole('dialog').count()) === 0, 'Esc closes the window');
  await shot('5-goes-on');
  await gap('while it goes on behind');
  await page.getByRole('menuitem', { name: 'View' }).or(page.getByRole('button', { name: 'View', exact: true })).first().click();
  await shot('6-menu');
  await page.getByRole('menuitem', { name: /Take a photo/ }).click();
  await page.waitForTimeout(700);
  check(await page.locator('.photo-bar').isVisible(), 'the photo under way is there again');
  await page.waitForFunction(() => document.querySelector('.photo-view canvas'), null, { timeout: 60000 });
  await button('Stop and keep it').click();
  await button('Save photo').waitFor({ timeout: 30000 });
  check(true, 'Stop and keep it gives a photo');
  await button('Take another').click();
  await button('Take the photo').waitFor();

  // 4. a whole one
  await page.getByRole('radio', { name: arg('quality', 'Quick') }).click();
  await gap('before the photo');
  const t1 = Date.now();
  await button('Take the photo').click();
  await button('Save photo').waitFor({ timeout: 1200000 });
  console.log(`     a whole ${arg('quality', 'Quick')} photo: ${Math.round((Date.now() - t1) / 100) / 10} s`);
  await gap('while the photo is taken');
  await shot('7-done');
  const [d] = await Promise.all([page.waitForEvent('download'), button('Save photo').click()]);
  await d.saveAs(join(out, `ui-saved-${arg('quality', 'Quick').replace(' ', '-')}.jpg`));
  await page.waitForTimeout(500);
  await shot('8-saved');
  check(/\.jpg$/.test(d.suggestedFilename()), `saved as ${d.suggestedFilename()}`);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
