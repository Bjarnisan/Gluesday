#!/usr/bin/env node
/**
 * The view's glare made at rest while the card is at fit (Renderer.glowAhead): the first zoom past 1 then makes none, and the picture
 * made ahead is the very one made on demand (every value of the texture).
 *
 *   node tests/zoom/glareahead.mjs --base http://127.0.0.1:5173 [--card some.gluesday]
 *
 * Needs a test build or the dev server (window.__engine). The demo card when no card is given; it must have a glare.
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

const flag = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = flag('base', 'http://127.0.0.1:5173'), CARD = flag('card', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, what) => (console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`), ok || failed++);

const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.5 })).newPage();
  page.setDefaultTimeout(300000);
  page.on('framenavigated', (f) => f === page.mainFrame() && console.log('page:', f.url()));
  await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
  await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
  const still = () => page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.warming && !s.building && !s.finishing && !window.__engine.renderer.kit.pendingCount; }, null, { polling: 100 });
  await still();
  if (CARD) {
    await page.evaluate((b64) => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'card.gluesday'));
      window.__was = window.__store.getState().project.id;
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, readFileSync(CARD).toString('base64'));
    await page.waitForFunction(() => window.__store.getState().project.id !== window.__was);
    await still();
  }
  // the pointer away from the card (it opens at fit); then the rest (600 ms) and a little more
  await page.mouse.move(5, 5);
  await page.evaluate(() => {
    const r = window.__engine.renderer;
    window.__made = 0;
    window.__base = r.glowAheadMade;
    const was = r.glowPrepass;
    r.glowPrepass = function (...a) { window.__made++; return was.apply(this, a); };
  });
  // (after the start's own programs and 4 s of a still hand: that may take some seconds)
  // (30 s in which no program is compiling: it waits for those, and on a busy computer one can take half a minute by itself)
  await page.waitForFunction(() => {
    const r = window.__engine.renderer, now = performance.now();
    if (r.kit.pendingCount || window.__calm === undefined) window.__calm = now;
    return r.glowAheadMade > window.__base || now - window.__calm > 30000;
  }, null, { timeout: 240000, polling: 200 }).catch(() => undefined);
  const ahead = await page.evaluate(() => window.__engine.renderer.glowAheadMade - window.__base);
  check(ahead >= 1, `made ahead at rest at fit (${ahead})`);
  check((await page.evaluate(() => window.__made)) === ahead, 'and only then');
  // the glare as it is, kept in the page (its own read type: half floats or floats)
  const read = (as) => page.evaluate((as) => {
    const r = window.__engine.renderer, gl = r.kit.gl, t = r.glowKept;
    if (!r.viewGlowCache || !t) return null;
    t.bind();
    const type = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE), fmt = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT);
    const out = type === gl.FLOAT ? new Float32Array(t.width * t.height * 4) : new Uint16Array(t.width * t.height * 4);
    gl.readPixels(0, 0, t.width, t.height, fmt, type, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    window[as] = { w: t.width, h: t.height, v: out, tex: r.viewGlowCache.tex === t.textures[0] };
    let nz = 0;
    for (const v of out) if (v) nz++;
    let sum = 0;
    for (const v of out) sum += v;
    return { w: t.width, h: t.height, nz, sum, layers: window.__store.getState().project.layers.length, tex: window[as].tex, err: gl.getError() };
  }, as);
  const A = await read('__A');
  // the first zoom past 1: no glare made for it
  await page.evaluate(() => {
    window.__made = 0;
    const st = window.__store.getState(), r = window.__engine.canvas.getBoundingClientRect(), W = st.project.canvas.widthPx, H = st.project.canvas.heightPx, zoom = 1.4 / devicePixelRatio;
    st.setUi({ zoom, panX: r.width / 2 - (W / 2) * zoom, panY: r.height / 2 - (H / 2) * zoom });
  });
  await sleep(1500);
  await still();
  check((await page.evaluate(() => window.__engine.renderer.lastResult?.mode)) === 'view', 'the view frame is drawn');
  check((await page.evaluate(() => window.__made)) === 0, 'the first zoom past 1 made no glare');
  // made again on demand: the same picture to the value
  await page.evaluate(() => {
    window.__engine.renderer.viewGlowCache = null;
    window.__engine.renderer.viewFrame.capKey = null;
    window.__engine.requestRender();
  });
  await sleep(1500);
  await still();
  check((await page.evaluate(() => window.__made)) === 1, 'made on demand once the cache is gone');
  const B = await read('__B');
  check(!!A && !!B && A.w === B.w && A.h === B.h && A.nz > 0 && A.tex && !A.err && !B.err, `both there: ${JSON.stringify(A)} ${JSON.stringify(B)}`);
  const diff = await page.evaluate(() => { let n = 0; const a = window.__A.v, b = window.__B.v; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; });
  check(diff === 0, `ahead and on demand the same to the value (${diff} values differ)`);
} finally {
  await browser.close();
}
console.log(failed ? `${failed} FAILED` : 'all PASS');
process.exit(failed ? 1 : 0);
