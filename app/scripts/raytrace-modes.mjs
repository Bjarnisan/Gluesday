#!/usr/bin/env node
/**
 * Drives the render mode switch the way a user does and checks what the ray-traced mode promises: Standard is the same picture
 * before and after, an edit and a zoom start the tracing again, a browser without WebGPU says why.
 *   node scripts/raytrace-modes.mjs [--base http://localhost:5184] [--out <folder for screenshots>]
 */
import { chromium } from 'playwright-core';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const base = arg('base', 'http://localhost:5184'), out = arg('out', null);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${more}`); };
async function open(init) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  if (init) await page.addInitScript(init);
  page.on('pageerror', (e) => check('no page error', false, e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/502/.test(m.text())) console.log(`[error] ${m.text().slice(0, 300)}`); });
  await page.goto(`${base}/?demo=1&ids=fixed`);
  await page.waitForFunction(() => window.__engine?.getProject()?.layers.length > 5, null, { timeout: 90000 });
  await page.evaluate(() => window.__engine.whenWarm());
  await page.evaluate(() => window.__engine.whenIdle());
  return page;
}
/** Every pixel of a picture as one short text. */
const HASH = `async (img) => {
  const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
  c.drawImage(img, 0, 0);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', c.getImageData(0, 0, img.width, img.height).data))).join();
}`;
/**
 * The card on screen, exactly as it was last drawn, once nothing changes any more. Not a screenshot: the browser rounds some
 * hundred pixels of one differently from time to time, without a new drawing. And nothing is drawn for this: a fault that
 * only the first drawing has must show.
 */
const view = async (page) => {
  let last = '', same = 0;
  for (let k = 0; k < 60; k++) {
    const now = await page.evaluate(async (hash) => `${/cutting…/i.test(document.body.innerText)} ${await eval(hash)(document.querySelector('canvas'))}`, HASH);
    same = now === last && now.startsWith('false') ? same + 1 : 0;
    if (same === 3) return now;
    last = now;
    await page.waitForTimeout(500);
  }
  check('the card comes to rest', false);
  return last;
};
/** The full-size export's pixels (the view alone could hide a change that only shows at full size). */
const exported = (page) => page.evaluate(async (hash) => eval(hash)(await createImageBitmap(await window.__engine.exportPng(1))), HASH);
/** Waits for a traced picture made after now: ms until the first one, ms until it is finished. */
const traced = (page, act) => page.evaluate(async (act) => {
  const e = window.__engine, t0 = performance.now();
  const before = e.renderer.pic?.pic ? e.renderer.pic : null;
  await new Function('e', `return (${act})(e)`)(e);
  let first = 0;
  for (;;) {
    const r = e.renderer;
    if (r.infoRt && r.pic && r.pic.job !== before?.job) {
      first ||= performance.now() - t0;
      if (r.pic.samples >= 256) return { first: Math.round(first), done: Math.round(performance.now() - t0), scene: { ...r.infoRt } };
    }
    if (performance.now() - t0 > 60000) return { first: 0, done: 0, status: e.getModeStatus() };
    await new Promise((f) => setTimeout(f, 10));
  }
}, act.toString());
try {
  const page = await open();
  const std = await view(page), stdFile = await exported(page);
  let r = await Promise.all([traced(page, () => 0), (async () => {
    await page.getByRole('menuitem', { name: 'View', exact: true }).or(page.getByRole('button', { name: 'View', exact: true })).first().click();
    await page.getByRole('menuitemradio', { name: /^Ray traced/ }).click();
  })()]).then((x) => x[0]);
  check('picked in the View menu', (await page.evaluate(() => window.__engine.getRenderMode())) === 'raytrace' && r.done > 0, JSON.stringify(r));
  if (out) await page.screenshot({ path: join(out, 'modes-traced.png') });
  r = await traced(page, () => {
    const s = window.__store.getState();
    const l = s.project.layers.find((x) => x.name === 'Bauble');
    s.updateLayer(l.id, (d) => { d.transform.x -= 260; d.transform.rotation = 14; });
  });
  check('an edit starts it again', r.done > 0, JSON.stringify(r));
  if (out) await page.screenshot({ path: join(out, 'modes-edited.png') });
  // An export asked for while the view is still being traced is the finished picture all the same. Two finished exports of one
  // card differ by a step or two in about a hundred pixels (the samples are summed in batches as the time allows), so: at most
  // 2 steps, in at most 0.1 % of the pixels. The dialog's quick preview, traced with fewer samples, must fail that.
  const early = await page.evaluate(async () => {
    const s = window.__store.getState(), e = window.__engine;
    const read = async (blob) => {
      const img = await createImageBitmap(await blob), c = new OffscreenCanvas(img.width, img.height).getContext('2d');
      c.drawImage(img, 0, 0);
      return c.getImageData(0, 0, img.width, img.height).data;
    };
    const off = (a, b) => {
      let n = 0, max = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        if (d) n++;
        max = Math.max(max, d);
      }
      return { share: n / (a.length / 4), max };
    };
    s.updateLayer(s.project.layers.find((x) => x.name === 'Bauble').id, (d) => { d.transform.x += 120; });
    const soon = await read(e.exportPng(1));
    while (!(e.renderer.pic?.samples >= 256) || e.getModeStatus().pending) await new Promise((r) => setTimeout(r, 50));
    const late = await read(e.exportPng(1));
    return { soon: off(soon, late), quick: off(await read(e.exportPng(1, 'preview')), late) };
  });
  const same = (d) => d.max <= 2 && d.share <= 0.001;
  check('an export asked for too early waits for the finished picture', same(early.soon) && !same(early.quick), JSON.stringify(early));
  await page.mouse.move(700, 700);
  await page.keyboard.down('Control');
  r = await Promise.all([traced(page, () => 0), page.mouse.wheel(0, -900)]).then((x) => x[0]);
  await page.keyboard.up('Control');
  check('a zoom traces the closer look', r.done > 0, JSON.stringify({ first: r.first, done: r.done }));
  if (out) await page.screenshot({ path: join(out, 'modes-zoomed.png') });
  await page.close();

  const again = await open();
  await traced(again, (e) => e.setRenderMode('raytrace'));
  check('(the traced card is a different picture)', (await view(again)) !== std);
  check('(its export too)', (await exported(again)) !== stdFile);
  await again.evaluate(() => window.__engine.setRenderMode('standard'));
  await again.evaluate(() => window.__engine.whenWarm());
  const back = await view(again);
  check('Standard is the same picture afterwards', back === std);
  // (the comparison above cannot see a fault of the first drawing when both pictures are first drawings)
  await again.evaluate(() => { const e = window.__engine; for (const f of e.renderer.liveFrames) f.sceneKey = f.capKey = null; e.requestRender(); });
  await again.waitForTimeout(500);
  check('drawing it once more changes nothing', (await view(again)) === back);
  check('Standard exports the same picture afterwards', (await exported(again)) === stdFile);
  await again.close();

  const none = await open(() => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }));
  const no = await none.evaluate(async () => ({ answer: await window.__engine.setRenderMode('raytrace'), status: window.__engine.getModeStatus() }));
  check('without WebGPU: says why, keeps Standard', !no.answer.ok && no.status.mode === 'standard' && !!no.status.error, no.answer.reason);
} finally {
  await browser.close();
}
process.exitCode = bad ? 1 : 0;
