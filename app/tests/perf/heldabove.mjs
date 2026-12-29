#!/usr/bin/env node
/**
 * The held-piece trial (render/heldAbove.ts): the piece is picked and the pictures are made while the hand rests, then one drag with
 * ?heldabove=1, and at three moments of it the picture as the trial draws it beside the exact one of the very same moment (the trial
 * switched off for one picture, drawn whole). At the end the last picture of the drag and the finished one after letting go.
 *
 *   node tests/perf/heldabove.mjs --base http://127.0.0.1:8768 --card packed.gluesday --out <dir> [--zoom 1] [--piece low|middle|top]
 *        [--see-through] (thin see-through sheets laid over too, for pictures)  [--no-shots] (times only)  [--finish] (page ms is then the
        chip's own time for the picture: a 1-pixel read before and after)  [--parts] (the page's time of each laid frame by method,
        and its GL work)
 *
 * Needs a test build (window.__engine). Moments: the first picture laid over (the change-over), and after 40 and 60 moves. Writes
 * <dir>/m<k>-trial.png and m<k>-exact.png (the view), and moments.json: where the pointer was, the pictures laid and the strips made so far.
 * Only the demo or the packed card: no picture of a card of one's own leaves the computer.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const flag = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
// (--far k: a drag k times as long, over the card's edge)
const FAR = +flag('far', '1');
const BASE = flag('base', 'http://127.0.0.1:8768'), CARD = flag('card', 'packed.gluesday') /* or demo: the card the app opens with */, OUT = flag('out', 'heldabove-out');
const ZOOM = +flag('zoom', '1'), PIECE = flag('piece', 'low');
// (--want hot|bump|thin|glare: a piece with hot glue, a craft thing or a see-through sheet over it, or of glossy paper; --piece picks among
// those. --no-handles: the pick's frame and outlines are not in the pictures)
const WANT = flag('want', ''), INDEX = flag('index', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server', '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
const moments = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1130 }, deviceScaleFactor: 1.5 })).newPage();
  page.setDefaultTimeout(300000);
  if (process.argv.includes('--no-piece')) await page.addInitScript(() => { window.__heldNoPiece = true; });
  if (process.argv.includes('--finish')) await page.addInitScript(() => { window.__finish = true; });
  if (process.argv.includes('--see-through')) await page.addInitScript(() => { window.__heldSeeThrough = true; });
  await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
  await page.goto(`${BASE}/?demo=1&ids=fixed&level=all&heldabove=1`);
  await page.waitForFunction(() => window.__engine && window.__store?.getState().project.layers.length >= 7);
  const rest = async (ms) => {
    await page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.warming && !s.building && !s.finishing && !window.__engine.renderer.kit.pendingCount; }, null, { polling: 100 });
    await sleep(ms);
  };
  await rest(1500);
  if (CARD !== 'demo') await page.evaluate((b64) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'card.gluesday'));
    window.__was = window.__store.getState().project.id; window.__n0 = window.__store.getState().project.layers.length;
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, readFileSync(CARD).toString('base64'));
  if (CARD !== 'demo') await page.waitForFunction(() => { const p = window.__store.getState().project; return p.id !== window.__was || p.layers.length !== window.__n0; });
  // (on the demo card tape holds every piece, and a stuck piece may not be moved: here it may, and leaves no mark)
  else await page.evaluate(() => window.__store.setState((s) => ({ project: { ...s.project, editMode: 'dry-fit' } })));
  await rest(6000);
  // a piece low in the stack, in the middle or on top, at a place where it is the top-most layer
  if (process.argv.includes('--no-handles')) await page.addStyleTag({ content: '.vp-handles, .vp-sel, .vp-group-tag, .vp-guides, .vp-hud, .vp-cost { display: none !important; }' });
  const pt = await page.evaluate(({ piece, zoom, want, index }) => {
    const st = window.__store.getState(), p = st.project, ls = p.layers, W = p.canvas.widthPx, H = p.canvas.heightPx, at = new Map();
    for (let y = 0.03; y < 1; y += 0.02) for (let x = 0.03; x < 1; x += 0.02) { const id = window.__engine.hitTest(x * W, y * H); if (id) at.set(id, [...(at.get(id) ?? []), [x * W, y * H]]); }
    // (the middle one of the places where it is on top: away from its edges and the handles there)
    for (const [id, ps] of at) at.set(id, ps[ps.length >> 1]);
    // (each layer's box on the card as the renderer has it, glue and craft things too, Renderer.heldNow; by id, as the input may leave layers out)
    // (--index i: that layer of the card, as another run picked it: a build without seeThroughOf draws the very same piece)
    const r0 = window.__engine.renderer, RL = window.__engine.renderInput(p, false, false, true).layers, see = r0.constructor.seeThroughOf;
    const HB = r0.heldNow({ ...window.__engine.renderInput(p, false, false, true) }, r0.viewRegion ?? { scale: 1 }).boxes;
    const boxOf = (rl, j) => HB[j];
    const B = RL.map(boxOf), idx = new Map(RL.map((rl, j) => [rl.layer.id, j]));
    const over = (i, test) => { const k = idx.get(ls[i].id), b = B[k]; return k != null && RL.some((rl, j) => { const o = B[j]; return j > k && o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1] && test(rl); }); };
    const wants = {
      hot: (i) => over(i, (rl) => rl.layer.kind === 'glue' && rl.layer.glue === 'hot-glue'),
      bump: (i) => over(i, (rl) => rl.layer.kind === 'craft' || (rl.elevationMm ?? 0) >= 0.5 || rl.layer.look?.glue?.type === 'foam-pads'),
      thin: (i) => over(i, (rl) => see(rl)),
      none: () => false,
      glare: (i) => !!RL[idx.get(ls[i].id)]?.built?.pieces.some((q) => (q.paper?.gloss ?? 0) >= 0.3) && !over(i, (rl) => see(rl)),
    };
    const ok = ls.map((l, i) => ({ id: l.id, i, kind: l.kind })).filter((l) => (index !== '' ? l.i === +index : (l.kind === 'image' || l.kind === 'shape') && (!want || wants[want](l.i))) && at.has(l.id));
    if (!ok.length) {
      const n = Object.fromEntries(Object.keys(wants).map((k) => [k, ls.filter((l, i) => (l.kind === 'image' || l.kind === 'shape') && wants[k](i)).length]));
      throw new Error(`no piece with ${want} that is on top somewhere: pieces with each ${JSON.stringify(n)}, layers in the input ${RL.length} of ${ls.length}`);
    }
    const m = ok[Math.round(({ low: 0.1, middle: 0.5, top: 1 }[piece] ?? +piece) * (ok.length - 1))], c = at.get(m.id), r = window.__engine.canvas.getBoundingClientRect();
    st.setUi({ zoom, panX: r.width / 2 - c[0] * zoom, panY: r.height / 2 - c[1] * zoom, tool: 'select' });
    const u = window.__store.getState().ui;
    return { i: m.i, kind: m.kind, x: r.x + u.panX + c[0] * u.zoom, y: r.y + u.panY + c[1] * u.zoom };
  }, { piece: PIECE, zoom: ZOOM, want: WANT, index: INDEX });
  await page.mouse.move(pt.x + 200, pt.y + 40);
  await rest(1500);
  // (--grab: a quick grab and pull, the way people drag: pressed on the piece and moved at once, not picked first; every picture of the
  // first 0.5 s, its page and chip ms, and the time between pictures; works on a build without the trial too)
  if (process.argv.includes('--grab')) {
    await page.mouse.move(pt.x, pt.y);
    await rest(1000);
    await page.evaluate(() => {
      const r = window.__engine.renderer, gl = r.kit.gl, T = (window.__G = []), was = r.renderView;
      r.renderView = function (...a) {
        const h = this.heldAbove, moved = h?.moved ?? 0, t0 = performance.now(), out = was.apply(this, a), t1 = performance.now();
        const e = { t0, t1, page: t1 - t0, how: (h?.moved ?? 0) > moved ? 'moved' : 'other', chip: null };
        T.push(e);
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED ? ((e.chip = performance.now() - t1), gl.deleteSync(sync)) : setTimeout(poll, 1));
        poll();
        return out;
      };
    });
    const down = await page.evaluate(() => performance.now());
    await page.mouse.down();
    for (let s = 1; s <= 60; s++) {
      await page.mouse.move(pt.x + 3 * s, pt.y + 2 * s);
      await sleep(16);
    }
    await sleep(300);
    const G = await page.evaluate((d) => window.__G.filter((e) => e.t0 >= d && e.t0 < d + 500), down);
    await page.mouse.up();
    const med = (xs) => { const v = xs.filter((x) => x != null).sort((p, q) => p - q); return v.length ? +v[v.length >> 1].toFixed(1) : null; };
    const max = (xs) => { const v = xs.filter((x) => x != null); return v.length ? +Math.max(...v).toFixed(1) : null; };
    const gaps = G.slice(1).map((e, i) => e.t1 - G[i].t1), first = G[0] ? +(G[0].t1 - down).toFixed(1) : null;
    console.log('grab', JSON.stringify({ pictures: G.length, moved: G.filter((e) => e.how === 'moved').length, firstMs: first, pageMed: med(G.map((e) => e.page)), pageMax: max(G.map((e) => e.page)), chipMed: med(G.map((e) => e.chip)), chipMax: max(G.map((e) => e.chip)), gapMed: med(gaps), gapMax: max(gaps) }));
    await browser.close();
    process.exit(0);
  }
  // picked (a click), and the pictures made while the hand rests
  await page.mouse.move(pt.x, pt.y);
  const pickedAt = await page.evaluate(() => performance.now());
  await page.mouse.down();
  await page.mouse.up();
  const ready = await page.waitForFunction(() => { const r = window.__engine.renderer, h = r.heldAbove; return h && (h.c && h.rows >= h.c.height ? { at: performance.now(), stripMs: r.heldStripMs.map((x) => +x.toFixed(1)), waits: r.heldWaits, bytes: h.bytes() } : h.why === 'see-through sheet above' || h.why === 'nothing above' ? { why: h.why, stopAt: h.stopAt } : null); }, null, { polling: 20, timeout: 20000 }).then((h) => h.jsonValue(), () => null);
  const ahead = ready && { readyMs: ready.at ? Math.round(ready.at - pickedAt) : null, ...ready, at: undefined };
  // what lies over the piece (kinds; hot glue told apart), for the pictures of letting go
  const over = await page.evaluate((i) => {
    const H = window.__engine.renderer.viewFrame?.held, b = H?.boxes[i];
    if (!b) return null;
    const kinds = {};
    H.layers.forEach((rl, j) => {
      const o = H.boxes[j];
      if (j <= i || o[0] >= b[2] || o[2] <= b[0] || o[1] >= b[3] || o[3] <= b[1]) return;
      const k = rl.layer.kind === 'glue' ? `glue ${rl.layer.glue}` : rl.layer.kind;
      kinds[k] = (kinds[k] ?? 0) + 1;
    });
    return kinds;
  }, pt.i);
  console.log('ahead', JSON.stringify(ahead), 'over', JSON.stringify(over));
  await sleep(300);
  // every picture of the drag: page ms, how (laid over, a strip made, or the exact way), and when the chip had done it (a fence)
  // (--metrics: the page's own time per move from the browser's counters, nothing else running in it: no timing of the pictures)
  const METRICS = process.argv.includes('--metrics');
  if (!METRICS) await page.evaluate(() => {
    const r = window.__engine.renderer, gl = r.kit.gl, T = (window.__T = []), was = r.renderView;
    window.__whyNot = {};
    // (--finish: the chip's own time for a picture, a 1-pixel read before and after it; it holds the page up, so only for that)
    const px = new Uint8Array(4), finish = () => { const rf = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rf); };
    r.renderView = function (...a) {
      if (window.__finish) finish();
      const h = this.heldAbove, strips = h?.strips ?? 0, moved = h?.moved ?? 0, t0 = performance.now(), out = was.apply(this, a);
      if (window.__finish) finish();
      const t1 = performance.now();
      if (window.__whyNot) (window.__whyNot[this.heldMoveNot] = (window.__whyNot[this.heldMoveNot] ?? 0) + 1), (this.heldMoveNot = '');
      const e = { t0, t1, page: t1 - t0, how: (h?.moved ?? 0) > moved ? 'moved' : h?.use ? 'laid' : (h?.strips ?? 0) > strips ? 'strip' : h?.why === 'peek' ? 'peek' : 'exact', chip: null };
      T.push(e);
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED ? ((e.chip = performance.now() - t1), gl.deleteSync(sync)) : setTimeout(poll, 1));
      poll();
      return out;
    };
  });
  // (--parts: the page's time of each frame of the drag by method, its own time without what it calls; and the GL work of each picture)
  if (process.argv.includes('--parts')) await page.evaluate(() => {
    const e = window.__engine, r = e.renderer, P = (window.__P = { frames: [], cur: null, stack: [] });
    const wrapAll = (o, tag) => {
      const names = new Set();
      for (let p = Object.getPrototypeOf(o); p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const k of Object.getOwnPropertyNames(p)) if (k !== 'constructor' && typeof Object.getOwnPropertyDescriptor(p, k)?.value === 'function') names.add(k);
      for (const k of names) {
        const was = o[k];
        o[k] = function (...a) {
          const top = tag === 'engine' && k === 'frame';
          if (top) P.cur = { parts: {}, t0: performance.now(), gl: {}, moved: r.heldAbove?.moved ?? 0 };
          const f = P.cur;
          if (!f) return was.apply(this, a);
          const n = { t0: performance.now(), kids: 0 };
          P.stack.push(n);
          try { return was.apply(this, a); } finally {
            P.stack.pop();
            const dt = performance.now() - n.t0, up = P.stack.at(-1);
            if (up) up.kids += dt;
            const key = `${tag}.${k}`;
            f.parts[key] = (f.parts[key] ?? 0) + dt - n.kids;
            if (top) { f.ms = dt; f.how = (r.heldAbove?.moved ?? 0) > f.moved ? 'moved' : r.heldAbove?.use ? 'laid' : 'other'; P.frames.push(f); P.cur = null; }
          }
        };
      }
    };
    wrapAll(e, 'engine');
    wrapAll(r, 'renderer');
    const G = WebGL2RenderingContext.prototype;
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'useProgram', 'bindFramebuffer', 'blitFramebuffer', 'texImage2D', 'texSubImage2D', 'generateMipmap', 'clear']) {
      const was = G[k];
      G[k] = function (...a) { const f = P.cur; if (f) f.gl[k] = (f.gl[k] ?? 0) + 1; return was.apply(this, a); };
    }
  });
  // (--trace: the page's main thread during the drag, by kind of task: pointer events, frames, timers; per move)
  const trace = process.argv.includes('--trace') ? await page.context().newCDPSession(page) : null, traced = [];
  if (trace) {
    trace.on('Tracing.dataCollected', (e) => traced.push(...e.value));
    const done = new Promise((r) => trace.once('Tracing.tracingComplete', r));
    trace.done = done;
    await trace.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
  }
  // (--profile: where the page's time goes during the drag, by function: its own time, and with what it calls; per move)
  const prof = process.argv.includes('--profile') ? await page.context().newCDPSession(page) : null;
  if (prof) {
    await prof.send('Profiler.enable');
    await prof.send('Profiler.setSamplingInterval', { interval: 100 });
    await prof.send('Profiler.start');
  }
  const cdp = METRICS ? await page.context().newCDPSession(page) : null;
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  if (cdp) await cdp.send('Performance.enable', { timeDomain: 'timeTicks' });
  const m0 = cdp && (await sleep(300), await metrics());
  const pressedAt = await page.evaluate(() => performance.now());
  await page.mouse.down();
  const box = await page.locator('[data-testid=viewport]').boundingBox();
  const state = () => page.evaluate(() => { const h = window.__engine.renderer.heldAbove; if (!h) return null; const l = h.stopAt >= 0 ? window.__store.getState().project.layers[h.stopAt] : null; const run = h.run, H = window.__engine.renderer.viewFrame?.held; return { missed: h.missed.slice(-6), laid: h.laid, strips: h.strips, why: h.why, bytes: h.bytes(), stopAt: h.stopAt, stopKind: l?.kind, run, boxes: H && run && h.stopAt >= 0 ? { piece: H.boxes.slice(run.lo, run.hi + 1).map((b) => b.map(Math.round)), stop: H.boxes[h.stopAt].map(Math.round) } : null }; });
  const shots = !process.argv.includes('--no-shots');
  const both = async (k, s) => {
    if (!shots) return;
    await sleep(250);
    const was = await state();
    await page.screenshot({ path: join(OUT, `m${k}-trial.png`), clip: box });
    await page.evaluate(() => { window.__heldAbovePeek = true; window.__engine.renderer.exactAgain(); window.__engine.requestRender(); });
    await sleep(600);
    await page.screenshot({ path: join(OUT, `m${k}-exact.png`), clip: box });
    await page.evaluate(() => { window.__heldAbovePeek = false; });
    moments.push({ k, moves: s, pointer: { x: pt.x + 2 * FAR * s - box.x, y: pt.y + 1.2 * FAR * s - box.y }, ...was });
  };
  let first = false;
  for (let s = 1; s <= 60; s++) {
    await page.mouse.move(pt.x + 2 * FAR * s, pt.y + 1.2 * FAR * s);
    await sleep(16);
    if (!METRICS && !first && ((await state())?.laid ?? 0) > 0) (first = true), await both(1, s);
    if (s === 40) await both(2, s);
    if (s === 60) await both(3, s);
  }
  if (cdp) {
    const m1 = await metrics(), per = (k) => +(((m1[k] - m0[k]) * 1000) / 60).toFixed(2);
    console.log('metrics', JSON.stringify({ taskMs: per('TaskDuration'), scriptMs: per('ScriptDuration'), layoutMs: per('LayoutDuration'), styleMs: per('RecalcStyleDuration') }));
    if (process.argv.includes('--all-metrics')) console.log('all', JSON.stringify(Object.fromEntries(Object.keys(m1).map((k) => [k, +((m1[k] - m0[k]) / 60).toFixed(4)]).filter(([, v]) => v))));
  }
  if (prof) {
    const { profile } = await prof.send('Profiler.stop');
    const nodes = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map();
    for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
    const dt = profile.timeDeltas, self = new Map(), total = new Map();
    const name = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
    profile.samples.forEach((id, i) => {
      const ms = (dt[i + 1] ?? dt[i]) / 1000, n = nodes.get(id), k = name(n);
      if (n.callFrame.functionName === '(idle)') return;
      self.set(k, (self.get(k) ?? 0) + ms);
      const seen = new Set();
      for (let at = id; at != null; at = up.get(at)) { const kk = name(nodes.get(at)); if (!seen.has(kk)) seen.add(kk), total.set(kk, (total.get(kk) ?? 0) + ms); }
    });
    const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / 60).toFixed(2)} ${k}`);
    console.log('profile self', JSON.stringify(top(self, 25), null, 0));
    console.log('profile total', JSON.stringify(top(total, +flag('top', '40')), null, 0));
    console.log('profile app', JSON.stringify(top(new Map([...total].filter(([k]) => !/layerOps-|\(root\)|\(anon\)/.test(k))), 60), null, 0));
  }
  if (trace) {
    await trace.send('Tracing.end');
    await trace.done;
    // the renderer's main thread: each task, named by what ran in it
    const main = traced.find((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain' && traced.some((t) => t.pid === e.pid && t.name === 'EventDispatch'));
    const on = traced.filter((e) => main && e.pid === main.pid && e.tid === main.tid && e.ph === 'X');
    const tasks = on.filter((e) => e.name === 'RunTask'), by = {};
    for (const t of tasks) {
      const inner = on.filter((e) => e !== t && e.ts >= t.ts && e.ts + (e.dur ?? 0) <= t.ts + t.dur);
      const ev = inner.find((e) => e.name === 'EventDispatch');
      const kind = ev ? `event ${ev.args?.data?.type}` : inner.some((e) => e.name === 'FireAnimationFrame') ? 'frame' : inner.some((e) => e.name === 'TimerFire') ? 'timer' : inner.some((e) => e.name === 'FunctionCall') ? 'script' : 'other';
      by[kind] = (by[kind] ?? 0) + t.dur / 1000;
    }
    const per = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, +(v / 60).toFixed(2)]).sort((a, b) => b[1] - a[1]));
    console.log('trace', JSON.stringify({ perMoveMs: per, totalPerMove: +(Object.values(by).reduce((a, b) => a + b, 0) / 60).toFixed(2) }));
  }
  // the last picture of the drag, and the finished one: from letting go until the exact picture is through
  await sleep(250);
  if (shots) await page.screenshot({ path: join(OUT, 'last.png'), clip: box });
  // (--why-late: who asked for each picture after letting go, the top of the stack of Engine.requestRender)
  if (process.argv.includes('--why-late')) await page.evaluate(() => {
    const e = window.__engine, was = e.requestRender, R = (window.__R = []);
    e.requestRender = function (...a) { R.push([performance.now(), new Error().stack.split('\n').slice(2, 6).map((l) => l.trim().replace(/^at /, '').replace(/\(.*\/([^/]+)\)$/, '$1')).join(' < ')]); return was.apply(this, a); };
  });
  const upAt = await page.evaluate(() => performance.now());
  await page.mouse.up();
  await rest(1500);
  if (shots) await page.screenshot({ path: join(OUT, 'done.png'), clip: box });
  // (the pictures drawn for the exact references between the moments are left out: 'both' draws them with the trial off)
  if (process.argv.includes('--why-late')) console.log('asked', JSON.stringify((await page.evaluate(() => window.__R)).map(([t, w]) => `${Math.round(t - upAt)} ${w}`).filter((x, i, a) => a.indexOf(x) === i).slice(0, 40)));
  const T = await page.evaluate(() => window.__T ?? []), missed = await page.evaluate(() => window.__engine.renderer.heldAbove?.missed ?? []);
  const med = (xs) => (xs.length ? +xs.sort((a, b) => a - b)[xs.length >> 1].toFixed(1) : null), max = (xs) => (xs.length ? +Math.max(...xs).toFixed(1) : null);
  const of = (how) => { const xs = T.filter((e) => e.how === how); return { n: xs.length, pageMed: med(xs.map((e) => e.page)), pageMax: max(xs.map((e) => e.page)), chipMed: med(xs.filter((e) => e.chip != null).map((e) => e.chip)), chipMax: max(xs.filter((e) => e.chip != null).map((e) => e.chip)) }; };
  const firstLaid = T.find((e) => e.how === 'laid' || e.how === 'moved');
  const after = T.filter((e) => e.t0 > upAt && e.how !== 'laid' && e.how !== 'moved'), done = after.at(-1);
  const timing = { exact: of('exact'), strip: of('strip'), laid: of('laid'), moved: of('moved'), firstLaidMs: firstLaid ? Math.round(firstLaid.t0 - pressedAt) : null, letGo: { pictures: after.length, doneMs: done?.chip != null ? Math.round(done.t1 + done.chip - upAt) : null, exactMs: ((x) => (x?.chip != null ? Math.round(x.t1 + x.chip - upAt) : null))(after.filter((e) => e.how !== 'strip').at(-1)), each: after.map((e) => `${Math.round(e.t0 - upAt)} ${e.how} ${e.page.toFixed(1)}/${e.chip?.toFixed(1)}`) }, ahead, missed, over, whyNot: await page.evaluate(() => window.__whyNot) };
  if (process.argv.includes('--parts')) {
    const parts = await page.evaluate(() => {
      const how = ['moved', 'laid', 'other'].find((h) => window.__P.frames.some((f) => f.how === h)) ?? 'laid', fs = window.__P.frames.filter((f) => f.how === how), med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? +s[s.length >> 1].toFixed(2) : null; };
      const keys = [...new Set(fs.flatMap((f) => Object.keys(f.parts)))], glk = [...new Set(fs.flatMap((f) => Object.keys(f.gl)))];
      const by = Object.fromEntries(keys.map((k) => [k, med(fs.map((f) => f.parts[k] ?? 0))]).filter(([, v]) => v >= 0.05).sort((a, b) => b[1] - a[1]));
      return { how, frames: fs.length, frameMs: med(fs.map((f) => f.ms)), by, gl: Object.fromEntries(glk.map((k) => [k, med(fs.map((f) => f.gl[k] ?? 0))])) };
    });
    console.log('parts', JSON.stringify(parts));
    timing.parts = parts;
  }
  console.log(JSON.stringify(timing));
  writeFileSync(join(OUT, 'moments.json'), JSON.stringify({ card: CARD.split(/[\\/]/).pop(), zoom: ZOOM, piece: { ...pt, kind: pt.kind }, end: { x: pt.x + 2 * FAR * 60 - box.x, y: pt.y + 1.2 * FAR * 60 - box.y }, dpr: 1.5, moments, timing }, null, 1));
  console.log(JSON.stringify(moments));
} finally {
  await browser.close();
}
