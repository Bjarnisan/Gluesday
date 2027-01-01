#!/usr/bin/env node
/**
 * The properties come a picture after a hand in them, or once it rests (ui/panels/panelPick.ts). Nothing of that may be seen on the card: every
 * slider of a lettering piece, a photo and a shape pulled fast, and words typed fast, with the page's thread at a quarter of its speed, so that
 * the panel is behind all the time. Then: the panel says what the card says; what the field and the knob show never jumps back; and with
 * --against (another dev server, with the program as it was) both cards are the same, field by field.
 *
 *   node tests/ui/panelfollows.mjs --base http://127.0.0.1:5173 [--against http://127.0.0.1:5174] [--browser <chromium>]
 */
import { chromium } from 'playwright-core';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(opt('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), AGAINST = opt('against', '').replace(/\/$/, '');
let failed = 0;
const check = (what, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${!ok && more ? ` (${typeof more === 'string' ? more : JSON.stringify(more).slice(0, 700)})` : ''}`); };
const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });

/** Everything done on one server; what each card was afterwards. */
async function play(base, here) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), pause = (ms) => page.waitForTimeout(ms), out = {};
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => check(`no error on the page (${base})`, false, e.message.slice(0, 300)));
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '' }));
  await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
  await page.goto(`${base}/?level=all`);
  await page.waitForFunction(() => window.__store && window.__engine && window.__projectIO);
  await page.addStyleTag({ content: '.vp-warm { display: none !important; }' });
  await page.evaluate(async () => {
    window.__engine.frame = () => {};
    const c = new OffscreenCanvas(400, 300), g = c.getContext('2d'), F = await import('/src/model/factory.ts'), R = await import('/src/util/random.ts');
    for (let i = 0; i < 40; i++) { g.fillStyle = `hsl(${9 * i} 60% 55%)`; g.fillRect((i % 8) * 50, (i >> 3) * 60, 50, 60); }
    const png = await c.convertToBlob();
    window.__card = () => {
      R.setSeededRandom(5);
      const p = F.createProject({ name: 'Hand' }), W = p.canvas.widthPx, H = p.canvas.heightPx;
      p.id = 'p_hand'; p.createdAt = p.updatedAt = 1.7e12;
      p.assets.photo = { id: 'photo', kind: 'source', name: 'photo', mime: 'image/png', createdAt: 0, width: 400, height: 300 };
      window.__projectIO.assets.registerAsset(p.assets.photo, png);
      const word = F.createTextLayer(p, 'Merry'), heart = F.createShapeLayer(p, 'heart', '#b3202a'), photo = F.createImageLayer(p, { sourceAssetId: 'photo', maskAssetId: null, crop: { x: 20, y: 20, w: 300, h: 220 }, fitFraction: 0.3 });
      for (const [l, id, y] of [[photo, 'photo1', 0.75], [heart, 'heart', 0.5], [word, 'word', 0.25]]) { l.id = id; l.seed = 77; l.transform = { ...l.transform, x: W / 2, y: y * H }; p.layers.push(l); }
      window.__store.getState().setProject(p, { savedName: 'Hand' });
    };
    /** The card without what only tells when. */
    window.__told = () => JSON.stringify(window.__store.getState().project, (k, v) => (/^(updatedAt|createdAt|at|t0|laidAt|gluedAt|when|time)$/.test(k) ? undefined : v));
    // what the field or the knob under the hand shows, at every picture
    window.__look = (sel) => { const e = document.querySelector(sel), seen = (window.__seen = []); let on = true; window.__unlook = () => (on = false); const f = () => { if (!on) return; if (e.isConnected) seen.push(e.value); requestAnimationFrame(f); }; f(); };
  });
  const still = () => page.waitForFunction(() => !window.__engine.getStatus().building, null, { polling: 50 }), lay = async (id) => { await page.evaluate((id) => { window.__card(); document.activeElement?.blur?.(); window.__store.getState().select([id]); }, id); await still(); await pause(400); };
  await lay('word');
  await pause(33000);
  const cdp = await page.context().newCDPSession(page), slow = (rate) => cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const card = () => page.evaluate(() => window.__told());

  // ---- typing ----
  for (const [what, keys] of [['words', [...' Christmas to you']], ['lines', [...'Ho', 'Enter', ...'ho', 'Enter', ...'ho!']], ['taken away', ['Backspace', 'Backspace', 'x', 'Backspace', 'ArrowLeft', 'y', 'Delete', 'z']]]) {
    await lay('word');
    await page.click('.rp-props textarea');
    await page.keyboard.press('Control+End');
    await pause(500);
    await slow(4);
    await page.evaluate(() => window.__look('.rp-props textarea'));
    for (const k of keys) await page.keyboard.press(k === ' ' ? 'Space' : k);
    // (what the field says right away, before the panel has followed)
    const field = await page.evaluate(() => document.querySelector('.rp-props textarea').value), text = await page.evaluate(() => window.__store.getState().project.layers.find((l) => l.id === 'word').text);
    await pause(1500);
    await slow(1);
    await still();
    await pause(500);
    const end = await page.evaluate(() => { window.__unlook(); return [document.querySelector('.rp-props textarea').value, document.querySelectorAll('.pp-letters .pp-letter-chip').length, window.__seen]; });
    out[`typed: ${what}`] = await card();
    if (!here) continue;
    check(`typed: ${what}: the field has every key at once, and the card too`, field === text && end[0] === text, { field, text, end: end[0] });
    check(`typed: ${what}: the panel has followed (a colour for each letter)`, end[1] === [...text].filter((c) => c.trim()).length, end[1]);
    if (what === 'words') check('typed: words: the field never went back', end[2].every((v, i, l) => !i || v.startsWith(l[i - 1])), end[2]);
  }

  // ---- every slider ----
  for (const id of ['word', 'photo1', 'heart']) {
    await lay(id);
    const names = await page.evaluate(() => { for (const b of document.querySelectorAll('.rp-props .is-collapsed .pk-panel-head button, .rp-props [aria-expanded="false"]')) if (!b.closest('[role=combobox]') && !/colour|color/i.test(b.getAttribute('aria-label') ?? '')) b.click(); return new Promise((ok) => setTimeout(() => ok([...document.querySelectorAll('.rp-props input[type=range]')].filter((e) => !e.disabled && e.offsetParent).map((e) => e.getAttribute('aria-label'))), 600)); });
    for (const name of [...new Set(names)]) {
      await lay(id);
      const sel = `.rp-props input[type=range][aria-label="${name.replace(/"/g, '\\"')}"]`;
      if (!(await page.$(sel))) continue;
      await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), sel);
      await pause(150);
      const b = await page.evaluate((sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(); return { x: r.x + 8, w: r.width - 16, y: r.y + r.height / 2, v: (e.value - e.min) / (e.max - e.min) }; }, sel);
      await slow(4);
      await page.mouse.move(b.x + b.v * b.w, b.y);
      await page.mouse.down();
      for (let i = 1; i <= 14; i++) await page.mouse.move(b.x + b.w * (0.15 + (0.6 * i) / 14), b.y);
      const [knob] = await page.evaluate((sel) => [document.querySelector(sel).value], sel);
      await page.mouse.up();
      await pause(900);
      await slow(1);
      await still();
      await pause(300);
      const after = await page.evaluate((sel) => document.querySelector(sel)?.value ?? null, sel);
      out[`${id}: ${name}`] = await card();
      if (here) check(`${id}: ${name}: the knob stands where the hand left it`, after === null || after === knob, { knob, after });
      await page.mouse.move(700, 300);
    }
  }
  await page.close();
  return out;
}

const is = await play(BASE, true);
if (AGAINST) {
  const was = await play(AGAINST, false);
  check('the same things were done on both', JSON.stringify(Object.keys(is)) === JSON.stringify(Object.keys(was)), [Object.keys(is).length, Object.keys(was).length]);
  for (const k of Object.keys(is)) {
    // (the mark of glue under a piece made larger has the outline of the cut that was ready at that moment: chance, also from one run to the next
    // of the same program)
    const plain = (c = '') => (/: Size$/.test(k) ? c.replace(/"outline":\[\[.*?\]\]\]/g, '') : c), a = plain(is[k]), b = plain(was[k]), i = [...a].findIndex((c, n) => c !== b[n]);
    check(`${k}: the card is the one it was`, a === b, `${a.slice(Math.max(0, i - 120), i + 60)}  WAS  ${b.slice(Math.max(0, i - 120), i + 60)}`);
  }
}
console.log(failed ? `\n${failed} failed` : '\nall well');
await browser.close();
process.exit(failed ? 1 : 0);
