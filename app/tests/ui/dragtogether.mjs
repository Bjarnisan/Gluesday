#!/usr/bin/env node
/**
 * In a drag the outline round a piece and the piece itself are in the same place in every picture (src/state/shownView.ts shownProject): the
 * place the outline is drawn at is read when the browser is about to paint, and compared with the place of the piece in the picture that was
 * drawn last. Moving and turning, with a real mouse. The graphics chip is made to look busy, one picture every 150 ms: a quick one
 * has every picture in time and shows nothing of this.
 *
 *   node tests/ui/dragtogether.mjs --base http://127.0.0.1:5277
 *
 * --base is a test build or the dev server. No graphics card needed. PASS or FAIL per check; exit code 1 on any FAIL.
 */
import { chromium } from 'playwright-core';

const i = process.argv.indexOf('--base'), BASE = (i > 0 ? process.argv[i + 1] : 'http://127.0.0.1:5173').replace(/\/$/, '');
let fails = 0;
const check = (name, ok, more = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${more}`); };

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage(), errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
await page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.building && !s.warming; }, null, { timeout: 120000 });
const S = (fn, a) => page.evaluate(fn, a);
await S(() => {
  const T = (window.__t = { on: false, seen: [], at: null }), E = window.__engine, tell = E.drawing;
  let last = 0;
  E.chipBehind = () => { const now = performance.now(); if (now - last < 150) return true; last = now; return false; };
  // (where it is on the screen: the sheet it is drawn on may have been moved along, Overlay.tsx Carried)
  window.__line = () => { const e = document.querySelector('.vp-sel path'), r = document.querySelector('.viewport').getBoundingClientRect(), m = e?.getScreenCTM(); return m && { a: m.a, b: m.b, e: m.e - r.x, f: m.f - r.y }; };
  const place = (p) => { const l = p.layers.find((q) => q.id === T.id), t = l?.transform; return t && [t.x, t.y, t.rotation]; };
  E.drawing = (v, p) => { T.at = place(p ?? E.getProject()); tell(v, p); };
  // (after every animation frame callback of this frame, and what React does with them, just before it is painted)
  new ResizeObserver(() => {
    if (!T.on || !T.at) return;
    const m = window.__line(), u = window.__store.getState().ui, now = place(window.__store.getState().project);
    if (m) T.seen.push([Math.hypot(m.e - (T.at[0] * u.zoom + u.panX), m.f - (T.at[1] * u.zoom + u.panY)), Math.hypot(now[0] - T.at[0], now[1] - T.at[1]) * u.zoom, Math.abs(Math.atan2(m.b, m.a) - T.at[2])]);
  }).observe(document.querySelector('#__t') ?? Object.assign(document.body.appendChild(document.createElement('div')), { id: '__t', style: 'position:fixed;left:0;top:0;height:1px;width:1px;opacity:0' }));
  const tick = () => { requestAnimationFrame(tick); const d = document.querySelector('#__t'); d.style.width = d.style.width === '1px' ? '2px' : '1px'; };
  requestAnimationFrame(tick);
});
const star = await S(() => { const s = window.__store.getState(), l = s.project.layers.find((q) => q.kind === 'shape' && q.shape === 'star'), r = window.__engine.canvas.getBoundingClientRect(); window.__t.id = l.id; s.select([l.id]); return [r.x + s.ui.panX + l.transform.x * s.ui.zoom, r.y + s.ui.panY + l.transform.y * s.ui.zoom]; });
await page.waitForTimeout(600);
const drag = async (name, from, to, turned = false) => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await S(() => { window.__t.seen.length = 0; window.__t.on = true; });
  for (let k = 1; k <= 40; k++) { await page.mouse.move(from[0] + ((to[0] - from[0]) * k) / 40, from[1] + ((to[1] - from[1]) * k) / 40); await page.waitForTimeout(12); }
  const seen = await S(() => { window.__t.on = false; return window.__t.seen; });
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const off = Math.max(0, ...seen.map((s) => (turned ? 0 : s[0]))), turn = Math.max(0, ...seen.map((s) => s[2]));
  check(`${name}: the outline is where the piece is in all of ${seen.length} pictures`, seen.length > 5 && off < 0.6 && (!turned || turn < 0.01) && (turned || Math.max(...seen.map((s) => s[1])) > 2), `most apart ${off.toFixed(1)} px${turned ? `, ${((turn * 180) / Math.PI).toFixed(1)} degrees` : ''} (the pointer was up to ${Math.max(0, ...seen.map((s) => s[1])).toFixed(0)} px ahead)`);
};
await drag('moved', star, [star[0] - 160, star[1] + 60]);
const pin = await S(() => { const e = document.querySelector('[data-handle=rotate]') ?? document.querySelector('.vp-pin'); const r = e?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; });
if (pin) await drag('turned', pin, [pin[0] + 60, pin[1] + 50], true);
const rest = await S(() => { const s = window.__store.getState(), l = s.project.layers.find((q) => q.id === window.__t.id), m = window.__line(); return Math.hypot(m.e - (l.transform.x * s.ui.zoom + s.ui.panX), m.f - (l.transform.y * s.ui.zoom + s.ui.panY)); });
check('let go: the outline ends where the piece was put', rest < 0.6, `${rest.toFixed(2)} px`);
check('no errors on the page', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
