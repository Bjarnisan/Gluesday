#!/usr/bin/env node
/**
 * Where the time of a drag and an undo goes, frame by frame: what the engine drew (the whole picture or a part of it, and why
 * whole), how long the page's thread and the graphics card took, and what the drawing did without (the renderer's lacks).
 * It only watches: nothing on the card is changed but the drag and the undo, and nothing is written to the computer's cards.
 *
 *   node tests/perf/frames.mjs --base http://127.0.0.1:8766 [--busy file.gluesday] [--zooms fit,1,2] [--ten] [--visible]
 *                              [--gpu frame|steps] [--json out.json]
 *
 * --base is a test build (`npm run build:test`, `npm run preview:test`). Without --busy the card is the demo card.
 * --zooms: the drag and the undo at each, centred on the piece; `fit` is the card as it opens. --ten adds ten undos after ten
 * small changes. --visible draws in a window on the screen (a headless page may draw differently on some graphics chips).
 * --gpu times the graphics card per engine frame, or per step (scene, capture, present, glide), with EXT_disjoint_timer_query.
 *
 * Per drag (40 moves of 16 ms, then let go):
 *   firstPictureMs  from the first move until the first engine frame after it is done
 *   p95, worst      the times between screen frames while dragging, ms; over50: how many were over 50 ms
 *   afterReleaseMs  from letting go until the last engine frame is done
 *   whole, patch    pictures drawn whole and in part; why: why whole, counted ("nothing kept from the picture before",
 *                   "base changed ..." with the field of the scene key that differs in baseDiff, ...)
 *   lacks           what a frame did without, with the caller: such a frame keeps no picture for the next one to draw on
 *   dragged         what the drag really moved ("the piece", or what lay over it); pressedOnTop: a place was found where a
 *                   click takes the piece itself
 * It reaches into the renderer's own methods (sceneOnScreen, patches, patchScene, heldNow, lack); an older build without one of
 * them gives less, not an error. The scene key's names (KEY) follow Renderer.sceneKey: keep them in step with it.
 */
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const opt = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, '');
const BUSY = opt('busy', '');
const ZOOMS = String(opt('zooms', 'fit,1')).split(',');
const GPU = opt('gpu', '');
const OUT = opt('json', '');

/** In the page: counts and times what the engine does per frame, and why a picture was drawn whole. */
const INSTALL = (MODE) => {
  const I = (window.__I = { on: false, frames: [], raf: [], loaf: [], lacks: [], baseDiff: {}, cur: null, outside: {}, lastEnd: performance.now() });
  const e = window.__engine, r = e.renderer, gl = r.kit.gl;
  const add = (k, d) => { const o = I.cur ?? I.outside; o[k] = (o[k] || 0) + d; };
  // graphics card time
  const tq = MODE ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  I.q = [];
  let active = null;
  const qBegin = (label) => { if (!tq || active || !I.on) return null; const q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); active = q; return { q, label, frame: I.cur }; };
  const qEnd = (h) => { if (!h) return; gl.endQuery(tq.TIME_ELAPSED_EXT); active = null; I.q.push(h); };
  I.gpuCollect = async () => {
    for (let k = 0; k < 200 && I.q.some((h) => h.ns === undefined); k++) {
      for (const h of I.q) if (h.ns === undefined && gl.getQueryParameter(h.q, gl.QUERY_RESULT_AVAILABLE)) { h.ns = gl.getParameter(tq.GPU_DISJOINT_EXT) ? -1 : gl.getQueryParameter(h.q, gl.QUERY_RESULT); gl.deleteQuery(h.q); }
      await new Promise((ok) => setTimeout(ok, 20));
    }
    for (const h of I.q) if (h.ns > 0 && h.frame) h.frame['gpu ' + h.label] = (h.frame['gpu ' + h.label] || 0) + h.ns / 1e6;
    I.q = [];
  };
  const timed = (o, k, bucket, extra) => {
    const f = o?.[k];
    if (typeof f !== 'function') return;
    o[k] = function () {
      const t = performance.now(), g = MODE === 'steps' && ['scene', 'capture', 'present', 'glide'].includes(bucket) ? qBegin(bucket) : null;
      try { return f.apply(this, arguments); } finally { qEnd(g); if (I.on) { add(bucket, performance.now() - t); if (extra) extra(arguments); } }
    };
  };
  // the engine's frame: one entry each
  const fr = e.frame;
  e.frame = function () {
    const c = (I.cur = { t: performance.now() }), g = MODE === 'frame' ? qBegin('frame') : null;
    try { return fr.apply(this, arguments); } finally { qEnd(g); c.ms = performance.now() - c.t; I.lastEnd = c.t + c.ms; if (I.on) I.frames.push(c); I.cur = null; }
  };
  timed(r, 'drawScene', 'scene', (a) => { const reg = a[1]; add(reg.part ? 'patch' : 'whole', 1); add('px', reg.w * reg.h); });
  timed(r, 'present', 'present');
  timed(r, 'renderGlide', 'glide');
  timed(r.optical?.(), 'run', 'capture');
  timed(e, 'bringIn', 'bringIn');
  for (const k of ['texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'texStorage2D', 'generateMipmap', 'copyTexSubImage2D']) timed(gl, k, 'upload');
  for (const k of ['readPixels', 'clientWaitSync', 'finish', 'getBufferSubData']) timed(gl, k, 'wait');
  // what a frame did without, and from where
  const l0 = r.lack;
  if (l0) r.lack = function (what) {
    if (I.on) { const at = (new Error().stack || '').split('\n').slice(2).filter((x) => !/\.lack /.test(x)).slice(0, 1).map((x) => x.trim().replace(/^at /, '').replace(/\(.*\/([^/]+?)(-[\w-]{8})?\.js:(\d+):\d+\)/, '($1:$3)')); I.lacks.push(`${what} <- ${at}`); }
    return l0.apply(this, arguments);
  };
  // why whole: the reason, and for a changed base which field of the scene key changed (Renderer.sceneKey, in its order)
  const KEY = ['project id', 'styleId', 'canvas', 'background', 'lighting', 'finish', 'capture', 'light role', 'scanner', 'frame/surround', 'style', 'backgroundImage', 'scale', 'layers.length', 'glitterEpoch', 'hotSimGeneration', 'peels', 'burn', 'spill', 'pinches', 'underImage', 'skill', 'tasks', 'workSurface'];
  let pat = null, called = false, res = null, held = null;
  const h0 = r.heldNow;
  if (h0) r.heldNow = function () { return (held = h0.apply(this, arguments)); };
  const p0 = r.patches;
  if (p0) r.patches = function () { return (pat = p0.apply(this, arguments)); };
  const s0 = r.patchScene;
  // (of what makes the changed place too large to be drawn apart: which layers, and what share of the picture each takes)
  const tooBig = (reg, was, now, boxes) => {
    const kx = reg.w / (reg.cx1 - reg.cx0), part = (q) => Math.max(0, Math.min(reg.w, (q[2] - reg.cx0) * kx) - Math.max(0, (q[0] - reg.cx0) * kx)) * Math.max(0, Math.min(reg.h, (q[3] - reg.cy0) * kx) - Math.max(0, (q[1] - reg.cy0) * kx)) / (reg.w * reg.h);
    const same = (p, q) => p.every((v, i) => v === q[i]), who = (q) => { for (const h of [now, was]) { const i = h.boxes.findIndex((b) => same(b, q)); if (i >= 0) { const l = h.layers[i].layer; return [l.kind, l.craft ?? l.glue ?? l.shape?.type ?? ''].join(' ').trim(); } } return 'a mark or a strip'; };
    return (was.at.tileX !== reg.tileX || was.at.tileY !== reg.tileY ? 'view moved; ' : '') + boxes.map((q) => `${who(q)} ${Math.round(20 * part(q)) * 5} %`).join(' + ');
  };
  if (s0) r.patchScene = function (input, reg, f, was, now, boxes) { called = true; res = s0.apply(this, arguments); if (I.on && !res) { const d = tooBig(reg, was, now, boxes); I.tooBig[d] = (I.tooBig[d] || 0) + 1; } return res; };
  const o0 = r.sceneOnScreen;
  if (o0) r.sceneOnScreen = function (input, reg, f) {
    const was = f.held;
    pat = null, called = false, res = null, held = null;
    const out = o0.apply(this, arguments);
    if (I.on) {
      const p = input.project;
      let why;
      if (pat === false) why = 'card kind: ' + ['crease', 'burn', 'spill'].filter((k) => p[k]).concat(input.candle ? ['candle'] : []).join('+');
      else if (!was) why = 'nothing kept from the picture before';
      else if (was.at.w !== reg.w || was.at.h !== reg.h) why = 'other size (zoom step or draft)';
      else if (!called) {
        why = 'base changed or the change reaches all';
        const A = was.base, B = held?.base;
        let d;
        if (!A || !B) d = 'no held picture now';
        else if (A.length !== B.length) d = `key length ${A.length} -> ${B.length}`;
        else {
          const idx = A.map((v, i) => (v !== B[i] ? i : -1)).filter((i) => i >= 0);
          d = idx.length ? idx.map((i) => KEY[i] ?? `key[${i}]`).join('+') : 'base same: peel marks changed';
        }
        I.baseDiff[d] = (I.baseDiff[d] || 0) + 1;
      } else if (!res) why = 'change too big, moved or unsteady';
      else why = 'part';
      const o = I.cur ?? I.outside;
      o.why = o.why || {};
      o.why[why] = (o.why[why] || 0) + 1;
    }
    return out;
  };
  // screen frames, and long animation frames with the scripts in them
  let last = performance.now();
  const tick = (t) => { if (I.on) I.raf.push([last, t]); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  try {
    new PerformanceObserver((l) => { for (const x of l.getEntries()) if (I.on) I.loaf.push({ t: x.startTime, d: Math.round(x.duration), scripts: x.scripts.slice(0, 3).map((s) => `${s.sourceFunctionName || s.invoker} ${(s.sourceURL || '').split('/').pop()}:${s.sourceCharPosition} ${Math.round(s.duration)} ms`) }); }).observe({ type: 'long-animation-frame' });
  } catch { /* (not in every browser) */ }
  I.start = () => { Object.assign(I, { frames: [], raf: [], loaf: [], lacks: [], baseDiff: {}, tooBig: {}, outside: {}, on: true }); return performance.now(); };
  I.stop = () => { I.on = false; return performance.now(); };
  I.busy = () => { const s = e.getStatus(); return !!(s.warming || s.building > 0 || s.finishing || window.__store.getState().ui.busy); };
  /** Until the engine is not busy and has drawn nothing for `quiet` ms. */
  I.settle = (quiet, most) => new Promise((done) => {
    const from = performance.now();
    let since = from;
    const step = () => {
      const now = performance.now();
      if (I.busy()) since = now;
      if (now - Math.max(since, I.lastEnd) > quiet) return done(true);
      if (now - from > most) return done(false);
      setTimeout(step, 50);
    };
    step();
  });
  /** What happened between a and b (performance.now()); `from` is when the asking input came (the first move). */
  I.report = (a, b, release) => {
    const F = I.frames.filter((f) => f.t >= a), inWin = F.filter((f) => f.t <= b);
    const sum = (k) => +F.reduce((s, f) => s + (f[k] || 0), 0).toFixed(1);
    const why = {};
    for (const f of F) for (const [k, v] of Object.entries(f.why || {})) why[k] = (why[k] || 0) + v;
    const R = I.raf.filter(([, y]) => y >= a && y <= b).map(([x, y]) => y - x).sort((x, y) => x - y);
    const q = (p) => (R.length ? +R[Math.min(R.length - 1, Math.floor(p * R.length))].toFixed(1) : null);
    const done = (from) => { const G = F.filter((f) => f.t >= from); return G.length ? Math.round(Math.max(...G.map((f) => f.t + f.ms)) - from) : null; };
    const lacks = {};
    for (const l of I.lacks) lacks[l] = (lacks[l] || 0) + 1;
    const gpu = Object.fromEntries(['frame', 'scene', 'capture', 'present', 'glide'].map((k) => [k, sum('gpu ' + k)]).filter(([, v]) => v));
    return {
      firstPictureMs: F.length ? Math.round(F[0].t + F[0].ms - a) : null,
      p95: q(0.95), worst: q(1), median: q(0.5), over50: R.filter((x) => x > 50).length,
      ...(release ? { afterReleaseMs: done(release) } : { doneMs: done(a) }),
      engineFrames: F.length, framesWhileActing: inWin.length, whole: sum('whole'), patch: sum('patch'),
      shareOfCanvas: F.length ? +(sum('px') / (e.canvas.width * e.canvas.height * F.length)).toFixed(2) : null,
      why, baseDiff: I.baseDiff, tooBig: I.tooBig, lacks,
      ms: { engine: sum('ms'), scene: sum('scene'), capture: sum('capture'), present: sum('present'), glide: sum('glide'), bringIn: sum('bringIn'), upload: sum('upload'), wait: sum('wait') },
      ...(Object.keys(gpu).length ? { gpuMs: gpu } : {}),
      longFrames: I.loaf.filter((l) => l.t >= a - 50).sort((x, y) => y.d - x.d).slice(0, 3).map(({ d, scripts }) => ({ d, scripts })),
    };
  };
};

const browser = await chromium.launch({ channel: 'msedge', headless: !has('visible'), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.setDefaultTimeout(600000);
page.on('pageerror', (err) => console.log(`page error: ${err.message.slice(0, 300)}`));
// nothing is written to the computer's own cards
await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
await page.waitForFunction(() => window.__engine && window.__store && window.__store.getState().project.layers.length >= 7);
await page.evaluate(INSTALL, GPU);

const state = (fn, arg) => page.evaluate(fn, arg);
const settle = (quiet = 1500, most = 180000) => state(([q, m]) => window.__I.settle(q, m), [quiet, most]);
const wait = (ms) => page.waitForTimeout(ms);
await settle(2000);
if (BUSY) {
  const before = await state(() => window.__store.getState().project.layers.length);
  await state((b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'card.gluesday'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, readFileSync(BUSY).toString('base64'));
  await page.waitForFunction((n) => window.__store.getState().project.layers.length !== n, before);
  await settle(3000);
}

/**
 * The piece to drag: the demo's Gold star, else the top shape. Its place on the page: where a click takes that piece itself, since a
 * smear of glue or another piece may lie over its middle (a press there would drag that one instead). `onTop` false: no such place
 * was found near its middle, and the drag takes whatever lies there (`dragged` in the report says what).
 */
const piece = async () => {
  const p = await state(() => {
    const s = window.__store.getState(), u = s.ui, ls = s.project.layers, r = window.__engine.canvas.getBoundingClientRect();
    const l = ls.find((l) => l.name === 'Gold star') ?? [...ls].reverse().find((l) => l.kind === 'shape');
    s.setUi({ tool: 'select' });
    return { id: l.id, kind: l.kind, x: r.x + u.panX + l.transform.x * u.zoom, y: r.y + u.panY + l.transform.y * u.zoom };
  });
  p.onTop = false;
  for (let ring = 0; ring <= 4 && !p.onTop; ring++)
    for (let i = 0; i < Math.max(1, 8 * ring) && !p.onTop; i++) {
      const a = (2 * Math.PI * i) / Math.max(1, 8 * ring), x = p.x + 6 * ring * Math.cos(a), y = p.y + 6 * ring * Math.sin(a);
      await state(() => window.__store.getState().select([]));
      await page.mouse.click(x, y);
      if ((await state(() => window.__store.getState().selection)).join() === p.id) Object.assign(p, { x, y, onTop: true });
    }
  await state((id) => window.__store.getState().select([id]), p.id);
  return p;
};
/** Which piece a drag really moved: the one whose place changed. */
const places = () => state(() => Object.fromEntries(window.__store.getState().project.layers.map((l) => [l.id, `${l.transform.x},${l.transform.y}`])));
const dragged = (before, after, p) => {
  const moved = Object.keys(after).filter((id) => before[id] !== after[id]);
  return moved.includes(p.id) ? `the piece${moved.length > 1 ? ` and ${moved.length - 1} more` : ''}` : moved.length ? `not the piece but ${moved.length} other` : 'nothing';
};
const report = (a, b, release) => state(async ([a, b, r]) => { await window.__I.gpuCollect(); return window.__I.report(a, b, r); }, [a, b, release]);

const out = {
  layers: await state(() => window.__store.getState().project.layers.length),
  canvas: await state(() => [window.__engine.canvas.width, window.__engine.canvas.height, devicePixelRatio]),
};
const fit = await state(() => { const u = window.__store.getState().ui; return { zoom: u.zoom, panX: u.panX, panY: u.panY }; });
for (const zs of ZOOMS) {
  const z = zs === 'fit' ? fit.zoom : +zs, tag = `${zs === 'fit' ? 'fit ' : ''}${Math.round(z * 100)} %`;
  await state(() => window.__store.getState().select([]));
  await state((f) => window.__store.getState().setUi(f), fit);
  if (zs !== 'fit') {
    // the piece in the middle of the view
    const p = await piece();
    await state(([z, p]) => {
      const s = window.__store.getState(), u = s.ui, r = window.__engine.canvas.getBoundingClientRect();
      const fx = (p.x - r.x - u.panX) / u.zoom, fy = (p.y - r.y - u.panY) / u.zoom;
      s.setUi({ zoom: z, panX: r.width / 2 - fx * z, panY: r.height / 2 - fy * z });
    }, [z, p]);
  }
  await settle(2000);
  const p = await piece();
  await page.mouse.move(p.x, p.y);
  await settle(400);
  const was = await places();
  await page.mouse.down();
  await wait(120);
  const a = await state(() => window.__I.start());
  for (let i = 1; i <= 40; i++) { await page.mouse.move(p.x + (160 * i) / 40, p.y + (90 * i) / 40); await wait(16); }
  await wait(100);
  const rel = await state(() => performance.now());
  await page.mouse.up();
  await settle(1000);
  out[`drag ${tag}`] = { ...(await report(a, rel, rel)), dragged: dragged(was, await places(), p), pressedOnTop: p.onTop };
  await state(() => window.__I.stop());
  const u = await state(() => window.__I.start());
  await state(() => window.__store.getState().undo());
  await settle(1000);
  out[`undo ${tag}`] = await report(u, u + 3000);
  await state(() => window.__I.stop());
}
if (has('ten')) {
  const p = await piece();
  for (let i = 0; i < 10; i++) {
    // moves, recuts and turns, as a few minutes of work leave behind
    await state(([i, id]) => window.__store.getState().updateLayer(id, (l) => {
      if (i % 3 === 0) l.seed += 1;
      else if (i % 3 === 1) l.transform.x += 25;
      else l.transform.rotation += 0.06;
    }), [i, p.id]);
    await settle(400);
  }
  const each = [];
  for (let i = 0; i < 10; i++) {
    const a = await state(() => window.__I.start());
    await state(() => window.__store.getState().undo());
    await settle(600);
    each.push((await report(a, a + 3000)).doneMs);
    await state(() => window.__I.stop());
  }
  out['ten undos, each done ms'] = each;
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
