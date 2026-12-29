#!/usr/bin/env node
/**
 * How long a graphics card that has rested needs until it is fast again, and what wakes it: the card in view is drawn once after a rest,
 * with nothing before it, and with some work given to the chip for a while before it.
 *
 *   node tests/perf/wake.mjs --base http://127.0.0.1:8766 --card file.gluesday [--rest 3000] [--rounds 4] [--tries 0:0,2:100,2:300,6:100,6:300]
 *                            [--dpr 1.5] [--size 1920x1130] [--window]
 *
 * --tries: work per screen frame (ms of an awake chip) : how long before the drawing (ms). 0:0 is the plain rest. A third number is a rest of its own.
 * The tries come by turns.
 * Per try the chip's time for one whole drawing at S = 1, the five right after it, and what the work before it took.
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, ''), CARD = opt('card', ''), REST = +opt('rest', 3000), ROUNDS = +opt('rounds', 4);
const TRIES = String(opt('tries', '0:0,2:100,2:300,6:100,6:300')).split(',').map((s) => s.split(':').map(Number));
const [width, height] = String(opt('size', '1920x1130')).split('x').map(Number);

const INSTALL = async () => {
  const e = window.__engine, r = e.renderer, gl = r.kit.gl, ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!ext) throw new Error('no timer for the chip in this browser');
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;uniform int n;out vec4 o;void main(){float a=gl_FragCoord.x;for(int i=0;i<n;i++)a=fract(sin(a)*43758.5+gl_FragCoord.y);o=vec4(a);}'));
  gl.linkProgram(p);
  const tex = gl.createTexture(), fb = gl.createFramebuffer(), vao = gl.createVertexArray(), where = gl.getUniformLocation(p, 'n');
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 512, 512); gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const timed = async (f) => {
    const q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q); f(); gl.endQuery(ext.TIME_ELAPSED_EXT); gl.flush();
    while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) await new Promise((ok) => setTimeout(ok, 1));
    const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); return ms;
  };
  const work = (n) => {
    const v = gl.getParameter(gl.VIEWPORT), prog = gl.getParameter(gl.CURRENT_PROGRAM), was = gl.getParameter(gl.FRAMEBUFFER_BINDING), va = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    gl.useProgram(p); gl.bindVertexArray(vao); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, 512, 512); gl.uniform1i(where, n); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(prog); gl.bindVertexArray(va); gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.viewport(...v);
  };
  // the whole card, drawn anew, at S = 1
  const draw = () => { r.invalidate(); e.lastResult = r.render(window.__input, 1); };
  const own = r.render; r.render = function (i) { window.__input = i; return own.apply(this, arguments); };
  const drawView = r.renderView; if (drawView) r.renderView = function (i) { window.__input = i; return drawView.apply(this, arguments); };
  e.requestRender(); await new Promise((ok) => setTimeout(ok, 500));
  // (how much work a millisecond is, asked of an awake chip: right after a row of drawings)
  let perMs = 0;
  for (let k = 0; k < 3; k++) { for (let i = 0; i < 12; i++) await timed(draw); perMs = Math.max(perMs, 2000 / Math.max(0.02, await timed(() => work(2000)))); }
  window.__wake = async (ms, lead) => {
    const n = Math.round(ms * perMs), t0 = performance.now();
    const took = [];
    while (ms && performance.now() - t0 < lead) { const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); work(n); gl.endQuery(ext.TIME_ELAPSED_EXT); gl.flush(); took.push(q); await new Promise(requestAnimationFrame); }
    const first = await timed(draw);
    const next = []; for (let i = 0; i < 5; i++) next.push(await timed(draw));
    const did = took.map((q) => { const v = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); return v; });
    e.requestRender();
    return [first, next, did];
  };
};

const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: !process.argv.includes('--window'), args: ['--ignore-gpu-blocklist', '--no-proxy-server', '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
try {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: +opt('dpr', 1.5) })).newPage();
  page.setDefaultTimeout(240000);
  page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)));
  await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
  await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
  const rest = async (ms) => { await page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.warming && !s.building && !s.finishing; }); await page.waitForTimeout(ms); };
  await rest(1500);
  if (CARD) {
    await page.evaluate((b64) => { const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'card.gluesday')); window.__was = window.__store.getState().project.id; window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, readFileSync(CARD).toString('base64'));
    await page.waitForFunction(() => window.__store.getState().project.id !== window.__was);
    await rest(6000);
  }
  await page.evaluate(INSTALL);
  const got = TRIES.map(() => []);
  for (let k = 0; k < ROUNDS; k++) for (const [i, [ms, lead, own]] of TRIES.entries()) { await page.waitForTimeout(own ?? REST); got[i].push(await page.evaluate(([a, b]) => window.__wake(a, b), [ms, lead])); }
  for (const [i, [ms, lead, own]] of TRIES.entries()) console.log(`${ms ? `${ms} ms of work a frame for ${lead} ms before` : `straight after ${own ?? REST} ms of rest`}: first ${got[i].map((x) => x[0].toFixed(0)).join(' ')}\n     the five after it: ${got[i].map((x) => x[1].map((v) => v.toFixed(0)).join(' ')).join(' | ')}${ms ? `\n     the work took: ${got[i][0][2].map((v) => v.toFixed(0)).join(' ')}` : ''}`);
} finally { await browser.close(); }
