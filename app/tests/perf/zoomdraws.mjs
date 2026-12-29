#!/usr/bin/env node
/**
 * Where the time goes in a zoom with the wheel: every whole drawing of the card on the way, and how long the screen waits with and
 * without one.
 *
 *   node tests/perf/zoomdraws.mjs --base http://127.0.0.1:8766 --card file.gluesday [--notches 16] [--every 60] [--rounds 3]
 *                                 [--dpr 1.5] [--size 1920x1130] [--window] [--list] [--chip]
 *                                 [--hand] [--rest 1500] [--doze]
 *
 * --base is a test build (`npm run build:test`, `npm run preview:test`). Each round goes from the whole card in view --notches in, rests,
 * and as many out again. Nothing is written to the computer's cards.
 *
 * Per zoom: the drawings of the card and what they held the chip up for (its own clock where the browser gives it, else the time until
 * it said it was through); then the time between two shown pictures of the card, apart for those that had a drawing in them, those right
 * after one and all others; and our own script per picture, and why the card was drawn (counted). --list: every drawing by itself, with why. --chip: also what
 * the chip did in each of them, by program and size (and clears and copies), and how much new picture memory was made; every step is timed
 * by itself then, so take the other times from a run without it.
 * --hand: the pointer moves over the card for 0.3 s before the zoom, as a hand does that comes to it; --rest: how long nothing happened
 * before that; --doze: without the work that wakes the chip then (engine/chipAwake.ts).
 */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

const opt = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, ''), CARD = opt('card', ''), N = +opt('notches', 16), EVERY = +opt('every', 60), ROUNDS = +opt('rounds', 3);
const [width, height] = String(opt('size', '1920x1130')).split('x').map(Number);

const INSTALL = (by) => {
  const e = window.__engine, r = e.renderer, gl = r.kit.gl, ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), Z = (window.__Z = { draws: [], pics: [], on: false });
  const scene = r.drawScene, frame = e.frame, waiting = [];
  let now = null;
  if (by && ext) {
    const P = WebGL2RenderingContext.prototype, use = P.useProgram;
    let prog = null;
    P.useProgram = function (p) { prog = p; return use.call(this, p); };
    const name = () => [...r.kit.programs.values()].find((q) => q.program === prog)?.name ?? 'a program';
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'clear', 'clearBufferfv', 'blitFramebuffer', 'copyTexSubImage2D', 'copyTexImage2D', 'generateMipmap']) {
      const was = P[k];
      P[k] = function () {
        if (!now || this !== gl) return was.apply(this, arguments);
        const v = gl.getParameter(gl.VIEWPORT), c = gl.isEnabled(gl.SCISSOR_TEST) ? gl.getParameter(gl.SCISSOR_BOX) : v, q = gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        const out = was.apply(this, arguments);
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        now.steps.push({ q, k: `${k.startsWith('draw') ? name() : k} ${Math.min(v[2], c[2])}x${Math.min(v[3], c[3])}` });
        return out;
      };
    }
    const store = P.texStorage2D, image = P.texImage2D;
    P.texStorage2D = function (a, n, f, w, h) { if (now) now.made.push(w * h); return store.apply(this, arguments); };
    P.texImage2D = function (a, n, f, w, h) { if (now && arguments.length === 9 && !arguments[8]) now.made.push(w * h); return image.apply(this, arguments); };
  }
  // why the view was drawn anew: what differs between the region kept before and the one drawn (Renderer.drawView and its `keep`)
  const KEY = ['project id', 'styleId', 'canvas', 'background', 'lighting', 'finish', 'capture', 'light role', 'scanner', 'frame/surround', 'style', 'backgroundImage', 'scale', 'layers.length', 'glitterEpoch', 'hotSimGeneration', 'peels', 'burn', 'spill', 'pinches', 'underImage', 'skill', 'tasks', 'workSurface'];
  let before = null;
  // (the scale test of a glide is glideShows(kept, S, short): from S x min(short, 1 / 1.09) to S x 1.09, `short` being the share of S the
  // budget lets the landing have; the picture drawn now is for the landing, so its scale over the landing's S stands for `short`)
  const whyOf = (input) => {
    const b = before, reg = r.viewRegion;
    if (!b) return 'outside a view drawing';
    if (!b.reg || !b.vf) return 'nothing kept';
    if (r.viewFrame !== b.vf) return 'new frame (size)';
    const q = reg ? Math.min(1, reg.scale / b.St) : 1, k = b.reg.scale / b.S, lo = Math.min(q, 1 / 1.0905), at = `kept ${k.toFixed(3)} x S, budget ${q.toFixed(3)}`;
    if (b.how !== 'settle' && k < lo * (1 - 1e-9)) return `${b.how}: scale under ${q < 1 / 1.0905 ? 'the budget share' : 'the 1.09 step'} (${at})`;
    if (b.how !== 'settle' && k > 1.0905 * (1 + 1e-9)) return `${b.how}: scale over the 1.09 step (${at})`;
    if (b.how === 'settle' && reg && reg.scale !== b.reg.scale) return `settle: the exact scale at rest (${at})`;
    const now = r.viewSceneKey(input, b.reg), was = b.key;
    const d = now && was ? now.map((v, i) => (String(v) !== String(was[i]) ? i : -1)).filter((i) => i >= 0).map((i) => KEY[i] ?? `key[${i}]`) : ['?'];
    if (d.length) return `${b.how}: scene key ${d.join('+')} (${at})`;
    return `${b.how}: the kept region no longer covers the view (${at})`;
  };
  const view = r.drawView;
  if (view) r.drawView = function (input, v, want) {
    const was = before;
    before = { reg: this.viewRegion, vf: this.viewFrame, key: this.viewFrame?.sceneKey, S: v.zoom * v.dpr, St: (want.land?.zoom ?? v.zoom) * v.dpr, how: want.land ? 'glide' : want.draft ? 'draft' : 'settle' };
    try { return view.apply(this, arguments); } finally { before = was; }
  };
  r.drawScene = function (input, reg, fr) {
    if (Z.on && now && fr !== r.glowFrame) {
      now.draws.push({ scale: reg.scale ?? 0, px: reg.w * reg.h, part: !!reg.part, why: whyOf(input) });
    }
    return scene.apply(this, arguments);
  };
  const look = () => {
    while (waiting.length && gl.getSyncParameter(waiting[0].sync, gl.SYNC_STATUS) === gl.SIGNALED) { const w = waiting.shift(); gl.deleteSync(w.sync); w.pic.done = performance.now(); }
    setTimeout(look, waiting.length ? 1 : 8);
  };
  look();
  e.frame = function () {
    if (!Z.on) return frame.apply(this, arguments);
    const pic = (now = { at: performance.now(), S: 0, draws: [], steps: [], made: [], q: ext && !by ? gl.createQuery() : null });
    if (pic.q) gl.beginQuery(ext.TIME_ELAPSED_EXT, pic.q);
    try { return frame.apply(this, arguments); } finally {
      if (pic.q) gl.endQuery(ext.TIME_ELAPSED_EXT);
      pic.script = performance.now() - pic.at;
      pic.S = e.view.zoom * devicePixelRatio;
      Z.pics.push(pic);
      waiting.push({ pic, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) });
      gl.flush();
      now = null;
    }
  };
  Z.take = async () => {
    Z.on = false;
    for (const p of Z.pics) {
      const sum = new Map();
      for (const s of p.steps) {
        for (let i = 0; i < 400 && !gl.getQueryParameter(s.q, gl.QUERY_RESULT_AVAILABLE); i++) await new Promise((ok) => setTimeout(ok, 5));
        const o = sum.get(s.k) ?? [0, 0];
        o[0] += gl.getQueryParameter(s.q, gl.QUERY_RESULT) / 1e6; o[1]++;
        sum.set(s.k, o);
        gl.deleteQuery(s.q);
      }
      p.steps = [...sum].sort((a, b) => b[1][0] - a[1][0]);
    }
    return Z.pics.splice(0).map((p) => { const chip = p.q ? gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6 : 0; if (p.q) gl.deleteQuery(p.q); return { at: p.at, S: p.S, script: p.script, done: p.done ?? 0, chip: chip || p.steps.reduce((a, s) => a + s[1][0], 0), draws: p.draws, steps: p.steps, made: p.made }; });
  };
};

const sorted = (a) => [...a].sort((x, y) => x - y), at = (a, q) => (a.length ? sorted(a)[Math.min(a.length - 1, Math.floor(q * a.length))] : 0);
const show = (a) => (a.length ? `${at(a, 0.5).toFixed(0)} / ${at(a, 0.95).toFixed(0)} / ${Math.max(...a).toFixed(0)}` : '-');

const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: !has('window'), args: ['--ignore-gpu-blocklist', '--no-proxy-server', '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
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
  await page.evaluate(INSTALL, has('chip'));
  if (has('doze')) await page.evaluate(() => { window.__engine.constructor.debugFlags.mayDoze = true; });
  console.log(`chip: ${await page.evaluate(() => { const g = window.__engine.renderer.kit.gl, x = g.getExtension('WEBGL_debug_renderer_info'); return String(x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'unknown'); })}, times in ms: middle / 95 of 100 / worst`);
  const box = await page.locator('[data-testid=viewport]').boundingBox();
  await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 - 40);
  const fit = await page.evaluate(() => { const u = window.__store.getState().ui; return { zoom: u.zoom, panX: u.panX, panY: u.panY }; });
  for (let round = 1; round <= ROUNDS; round++) {
    await page.evaluate((v) => window.__store.getState().setUi(v), fit);
    for (const up of [true, false]) {
      await rest(+opt('rest', 1500));
      if (has('hand')) for (let i = 0; i < 20; i++) { await page.mouse.move(box.x + box.width / 2 - 60 + (i % 2) * 3, box.y + box.height / 2 - 40); await page.waitForTimeout(15); }
      await page.evaluate(() => { window.__Z.pics.length = 0; window.__Z.on = true; });
      for (let i = 0; i < N; i++) { await page.mouse.wheel(0, up ? -100 : 100); await page.waitForTimeout(EVERY); }
      await rest(1200);
      const pics = await page.evaluate(() => window.__Z.take()), drawn = pics.filter((p) => p.draws.length), chip = (p) => p.chip || p.done - p.at;
      // (what comes after the last move is the sharp picture at rest: apart)
      const gaps = { with: [], after: [], other: [] };
      for (let i = 1; i < pics.length; i++) { const g = pics[i].at - pics[i - 1].at; if (g < 400) gaps[pics[i].draws.length ? 'with' : pics[i - 1].draws.length ? 'after' : 'other'].push(g); }
      const span = pics.length > 1 ? pics[pics.length - 1].at - pics[0].at : 0;
      console.log(`round ${round} ${up ? 'in ' : 'out'} ${Math.abs(Math.log2(pics.at(-1).S / pics[0].S)).toFixed(1)} doublings: ${pics.length} pictures in ${(span / 1000).toFixed(1)} s, ${drawn.length} with the card drawn (${(drawn.reduce((a, p) => a + p.draws.reduce((s, d) => s + d.px, 0), 0) / 1e6).toFixed(0)} Mpx)`);
      console.log(`   chip: with a drawing ${show(drawn.map(chip))}, without ${show(pics.filter((p) => !p.draws.length).map(chip))}; script: with ${show(drawn.map((p) => p.script))}, without ${show(pics.filter((p) => !p.draws.length).map((p) => p.script))}`);
      console.log(`   between two pictures: ending in a drawing ${show(gaps.with)}, right after one ${show(gaps.after)}, all others ${show(gaps.other)}`);
      const whys = {};
      for (const p of drawn) for (const d of p.draws) { const k = d.why.replace(/ \(kept .*\)$/, ''); whys[k] = (whys[k] ?? 0) + 1; }
      console.log(`   why drawn: ${Object.entries(whys).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${n} ${k}`).join('; ')}`);
      if (has('list') || has('chip')) for (const p of drawn) { console.log(`     S ${p.S.toFixed(3)} drawn at ${p.draws.map((d) => `${d.scale.toFixed(3)}${d.part ? ' part' : ''} ${(d.px / 1e6).toFixed(1)} Mpx (${d.why})`).join(', ')}: chip ${chip(p).toFixed(0)}, script ${p.script.toFixed(0)}`);
        if (has('chip')) console.log(`         ${p.made.length} new pictures, ${(p.made.reduce((a, b) => a + b, 0) / 1e6).toFixed(1)} Mpx; ${p.steps.slice(0, 9).map(([k, [ms, n]]) => `${k} ${ms.toFixed(1)}${n > 1 ? ` (${n})` : ''}`).join(', ')}`);
      }
    }
  }
} finally { await browser.close(); }
