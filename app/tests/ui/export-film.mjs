#!/usr/bin/env node
/**
 * "A film of making it" inside the real Export dialog (headless Edge): by mouse in a small window and by keyboard only.
 *
 *   node tests/ui/export-film.mjs --out <dir> [--base http://localhost:5173] [--browser <msedge|chrome|path>]
 *
 * Run it from app/. Needs the Vite dev server. Exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k, d = null) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};
const BASE = String(flag('base') || 'http://localhost:5173').replace(/\/$/, '');
const OUT = String(flag('out') || '');
if (!OUT) throw new Error('--out <dir> is needed');
mkdirSync(OUT, { recursive: true });
const BROWSER = String(flag('browser') || 'msedge');

let failures = 0;
const check = (name, cond, detail) => {
  if (cond) console.log(`  PASS ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name}${detail === undefined ? '' : `\n       ${JSON.stringify(detail).slice(0, 500)}`}`);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  ...(/[\\/]/.test(BROWSER) ? { executablePath: BROWSER } : { channel: BROWSER }),
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--enable-unsafe-swiftshader'],
});
try {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 640 }, acceptDownloads: true });
  await ctx.routeWebSocket(new RegExp(`:${new URL(BASE).port}`), () => {});
  await ctx.route(/\/api\/(segment|matting|generate)(\/|\?|$)/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"blocked"}' }));
  await ctx.route(/\/api\/projects(\/|\?|$)/, (r) => (r.request().method() === 'GET' ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(240000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION|favicon|\/api\/|boolean attribute/.test(m.text())) errors.push(m.text().slice(0, 300));
  });
  await page.goto(`${BASE}/?demo=1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => !!window.__store && !!window.__projectIO?.engine, null, { timeout: 180000 });
  await page.evaluate(() => window.__projectIO.engine.whenIdle());
  // a few real steps in the undo list, so that the film has something to tell
  await page.evaluate(() => {
    const st = window.__store.getState();
    const ids = st.project.layers.map((l) => l.id);
    for (const id of ids.slice(0, 2)) window.__store.getState().updateProject((d) => void (d.layers.find((l) => l.id === id).transform.x += 40), { label: 'Move' });
  });

  const dialog = page.locator('.pk-dialog[aria-label="Save or send"]');
  const focused = () =>
    page.evaluate(() => {
      const e = document.activeElement;
      return { inside: !!e?.closest('.pk-dialog'), name: (e?.getAttribute('aria-label') || e?.textContent || e?.tagName || '').trim().slice(0, 60), tag: e?.tagName, ring: e ? getComputedStyle(e).outlineStyle !== 'none' || getComputedStyle(e).boxShadow !== 'none' || e.tagName === 'INPUT' : false };
    });
  /** Tab until the focused control's name matches; false when it never does. */
  const tabTo = async (re) => {
    for (let i = 0; i < 40; i++) {
      const f = await focused();
      if (!f.inside) return false;
      if (re.test(f.name)) return true;
      await page.keyboard.press('Tab');
    }
    return false;
  };
  const fits = () =>
    page.evaluate(() => {
      const d = document.querySelector('.pk-dialog');
      const b = d.querySelector('.pk-dialog-body');
      const foot = d.querySelector('.pk-dialog-foot').getBoundingClientRect();
      return { sideways: b.scrollWidth - b.clientWidth, scrolls: b.scrollHeight - b.clientHeight, footBottom: Math.round(foot.bottom), vh: innerHeight };
    });

  // ---- keyboard only, small window
  await page.keyboard.press('Control+e');
  await dialog.waitFor();
  await sleep(700);
  check('the first choice has the focus when the dialog opens', /^Send to someone/.test((await focused()).name), await focused());
  await page.screenshot({ path: join(OUT, 'film-1-first-step-small.png') });
  let f = await fits();
  check('small window, first step: no sideways scroll, buttons on screen', f.sideways <= 0 && f.footBottom <= f.vh, f);
  await page.keyboard.press('Enter');
  await dialog.locator('.pk-exp-file img').waitFor();
  check('keyboard: Tab reaches "A picture"', await tabTo(/^A picture$/), await focused());
  await page.keyboard.press('ArrowRight');
  await dialog.locator('.film-send').waitFor();
  check('keyboard: the arrow key picks "A film of making it"', (await dialog.getByRole('radio', { name: 'A film of making it' }).getAttribute('aria-checked')) === 'true');
  check('on the film page there is no picture Export button and no picture setting', (await dialog.getByRole('button', { name: /^Export (PNG|JPEG|PDF)/ }).count()) === 0 && (await dialog.getByRole('textbox').count()) === 0 && (await dialog.locator('.lv-more').count()) === 0);
  await sleep(500);
  await page.screenshot({ path: join(OUT, 'film-2-film-page-small.png') });
  f = await fits();
  check('small window, film page: no sideways scroll, footer on screen', f.sideways <= 0 && f.footBottom <= f.vh, f);
  check('keyboard: Tab reaches "Show my mistakes"', await tabTo(/mistakes|^INPUT$/i), await focused());
  check('keyboard: Tab reaches the list of steps', await tabTo(/^What is in the film/), await focused());
  await page.keyboard.press('Enter');
  check('keyboard: Enter opens the list', await dialog.locator('.film-steps').evaluate((e) => e.open));
  check('keyboard: Tab reaches "Make the film"', await tabTo(/^Make the film$/), await focused());
  await page.screenshot({ path: join(OUT, 'film-3-list-open-small.png') });
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'Cancel the film' }).waitFor();
  check('while the film is made there is a progress bar and a Cancel button', (await dialog.locator('progress').count()) === 1);
  // cancel by keyboard
  check('keyboard: Tab reaches "Cancel the film"', await tabTo(/^Cancel the film$/), await focused());
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'Make the film' }).waitFor();
  check('cancelling leaves no film and no error', (await dialog.locator('video').count()) === 0 && (await dialog.locator('.pk-dlg-error').count()) === 0);
  check('after cancelling, the focus is still inside the dialog', (await focused()).inside, await focused());
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });

  // ---- make it, at a usual window size
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('Control+e');
  await dialog.waitFor();
  await dialog.getByRole('button', { name: /^Send to someone/ }).click();
  await dialog.getByRole('radio', { name: 'A film of making it' }).click();
  const t0 = Date.now();
  await dialog.getByRole('button', { name: 'Make the film' }).click();
  await dialog.locator('video').waitFor({ timeout: 480000 });
  console.log(`       the film took ${Math.round((Date.now() - t0) / 1000)} s`);
  await sleep(2500);
  await dialog.locator('.film-result').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(OUT, 'film-4-made.png') });
  const video = await dialog.locator('video').evaluate((v) => ({ w: v.videoWidth, h: v.videoHeight, s: v.duration }));
  check(`the preview plays: ${video.w} x ${video.h}, ${video.s?.toFixed(1)} s`, video.w > 0 && video.s > 1, video);
  const dl = page.waitForEvent('download');
  await dialog.locator('.film-result a').click();
  const got = await dl;
  const path = join(OUT, `film.${got.suggestedFilename().split('.').pop()}`);
  await got.saveAs(path);
  const bytes = readFileSync(path);
  const mp4 = bytes.toString('ascii', 4, 8) === 'ftyp';
  check(`saved ${got.suggestedFilename()} (${(bytes.length / 1e6).toFixed(1)} MB${mp4 ? ', MP4' : ''})`, bytes.length > 100000, bytes.length);
  await page.setViewportSize({ width: 900, height: 640 });
  await sleep(500);
  await page.screenshot({ path: join(OUT, 'film-5-made-small.png') });
  f = await fits();
  check('small window with the film: no sideways scroll, footer on screen', f.sideways <= 0 && f.footBottom <= f.vh, f);
  check(`no page errors (${errors.length})`, errors.length === 0, errors);
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
