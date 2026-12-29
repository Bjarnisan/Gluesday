#!/usr/bin/env node
/**
 * The stop at the first moves of a drag: how long the screen stands still in the first moments after the press, and what the browser's
 * graphics process does then (its own trace). The rest of a drag is behind.mjs's and frames.mjs's business.
 *
 *   node tests/perf/firstmoves.mjs --base http://127.0.0.1:8766 --card file.gluesday [--piece <layer id>] [--starts 2] [--drags 5]
 *                                  [--rest 8] [--slow 60] [--cpu 4] [--dpr 1.5] [--profile <folder, kept>] [--window] [--notrace]
 *                                  [--selected] [--zoom 1] [--css "..."] [--chip] [--long] [--json out.json] [--keep trace.json]
 *
 * --base is a test build (`npm run build:test`, `npm run preview:test`). All starts use one browser profile, new unless --profile names
 * one: the first start of a new profile has nothing kept, the later ones are what a person sees every day. Every drag begins after
 * --rest s of rest, with the piece not selected. --slow: that many ms of extra work for the graphics chip with every picture; --cpu: the
 * page's processor so many times slower. --selected: the piece is picked before the rest. --zoom: 1 is 100 %, the
 * piece in the middle; else the card as it opens, whole. --css: rules to try out on the page around the
 * card (what is it that costs?). --chip: the graphics chip's own time for each of the first pictures, by program and size of what it draws
 * into (a question round every drawing makes them dearer: compare the parts, not the sum). --long: also what was painted anew, and everything the graphics process did. The trace itself makes the
 * times somewhat longer: for before and after use --notrace. Nothing is written to the computer's cards; only the piece changes its place.
 *
 * Per drag, in ms: still = the longest time between two screen frames from the press until 0.6 s after the first move; first = from the
 * first move until the chip is through with the first picture that knows of it; script = our longest task meanwhile; page paint = what
 * the browser's painting of the page around the card took on the thread that shows the frames, at the press and at the first moves
 * (longest task and all together); shaders = what the browser compiled for that painting (only in a new profile).
 */
import { chromium } from 'playwright-core';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import path from 'node:path';

const opt = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, ''), CARD = opt('card', ''), PIECE = opt('piece', ''), OUT = opt('json', ''), KEEP = opt('keep', '');
const STARTS = +opt('starts', 2), DRAGS = +opt('drags', 5), REST = +opt('rest', 8), SLOW = +opt('slow', 0), CPU = +opt('cpu', 1), OWN = opt('profile', '');
const dir = OWN || mkdtempSync(path.join(tmpdir(), 'gluesday-first-')), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const busy = () => cpus().reduce((m, { times: t }) => [m[0] + t.user + t.sys + t.irq, m[1] + t.user + t.sys + t.irq + t.idle], [0, 0]);

const INSTALL = ({ slow, chip }) => {
  const e = window.__engine, gl = e.renderer.kit.gl, F = (window.__F = { on: false, raf: [], pics: [], gl: [], long: [], page: [], input: 0 });
  let work = () => {};
  if (slow) {
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('webgl2'), sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x; }, p = g.createProgram();
    g.attachShader(p, sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0.,1.);}'));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;out vec4 o;uniform int n;void main(){float a=gl_FragCoord.x;for(int i=0;i<n;i++)a=fract(sin(a*1.7+float(i))*43.7);o=vec4(a);}'));
    g.linkProgram(p);
    g.useProgram(p);
    const n = g.getUniformLocation(p, 'n'), px = new Uint8Array(4), draw = (k) => { g.uniform1i(n, k); g.drawArrays(g.TRIANGLES, 0, 3); }, read = () => g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    const time = (k) => { draw(k); read(); const t = performance.now(); for (let i = 0; i < 4; i++) draw(k); read(); return (performance.now() - t) / 4; };
    time(10);
    let k = 200;
    for (let i = 0; i < 12; i++) { const ms = time(k); if (Math.abs(ms - slow) < 0.08 * slow) break; k = Math.max(10, Math.min(200000, Math.round((k * slow) / Math.max(1, ms)))); }
    F.slowMs = Math.round(time(k));
    work = () => (draw(k), g.flush());
  }
  window.addEventListener('pointermove', () => (F.input ||= F.on ? performance.now() : 0), { capture: true, passive: true });
  // what our drawing makes and asks (only what costs something: things made, and questions that wait)
  const P = WebGL2RenderingContext.prototype;
  for (const k of ['texImage2D', 'texStorage2D', 'generateMipmap', 'createFramebuffer', 'linkProgram', 'readPixels', 'getProgramParameter', 'getShaderParameter', 'checkFramebufferStatus', 'getError', 'clientWaitSync', 'getBufferSubData', 'getParameter', 'bufferData', 'deleteTexture']) {
    const was = P[k];
    P[k] = function (...a) {
      const t = performance.now(), r = was.apply(this, a);
      if (F.on) F.gl.push([Math.round(t), +(performance.now() - t).toFixed(1), k, k === 'texImage2D' ? (a.length > 6 ? `${a[3]}x${a[4]}${a[8] ? ' filled' : ''}` : 'picture') : k === 'texStorage2D' ? `${a[3]}x${a[4]}` : k === 'readPixels' ? `${a[2]}x${a[3]}` : '']);
      return r;
    };
  }
  // the first time a program draws in this page (the driver may still have work with it then)
  const drawn = new WeakSet(), use = P.useProgram;
  let now = null, pic = null;
  const tq = chip ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null, asked = (F.asked = []);
  P.useProgram = function (p) { now = p; return use.call(this, p); };
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const was = P[k];
    P[k] = function (...a) {
      if (now && !drawn.has(now)) {
        drawn.add(now);
        if (F.on) F.gl.push([Math.round(performance.now()), 0, 'first draw with', [...e.renderer.kit.programs.values()].find((q) => q.program === now)?.name ?? 'a program']);
      }
      if (!tq || !F.on || this !== gl || !pic || F.pics.length > 4) return was.apply(this, a);
      const q = gl.createQuery(), v = gl.getParameter(gl.VIEWPORT), c = gl.isEnabled(gl.SCISSOR_TEST) ? gl.getParameter(gl.SCISSOR_BOX) : v;
      gl.beginQuery(tq.TIME_ELAPSED_EXT, q);
      was.apply(this, a);
      gl.endQuery(tq.TIME_ELAPSED_EXT);
      asked.push({ q, n: F.pics.length, k: `${[...e.renderer.kit.programs.values()].find((p) => p.program === now)?.name ?? 'a program'} ${Math.min(v[2], c[2])}x${Math.min(v[3], c[3])}` });
    };
  }
  F.chip = async () => {
    const out = [];
    for (const h of asked.splice(0)) {
      for (let i = 0; i < 200 && !gl.getQueryParameter(h.q, gl.QUERY_RESULT_AVAILABLE); i++) await new Promise((ok) => setTimeout(ok, 5));
      const o = (out[h.n] ??= {}), p = (o[h.k] ??= [0, 0]);
      p[0] += gl.getQueryParameter(h.q, gl.QUERY_RESULT) / 1e6;
      p[1]++;
      gl.deleteQuery(h.q);
    }
    return out.map((o) => { const L = Object.entries(o ?? {}).sort((x, y) => y[1][0] - x[1][0]); return `${L.reduce((m, x) => m + x[1][0], 0).toFixed(1)} ms: ${L.slice(0, 9).map(([k, v]) => `${k} ${v[0].toFixed(1)}${v[1] > 1 ? ` (${v[1]} times)` : ''}`).join(', ')}`; });
  };
  const waiting = [];
  const look = () => {
    while (waiting.length && gl.getSyncParameter(waiting[0].sync, gl.SYNC_STATUS) === gl.SIGNALED) { const w = waiting.shift(); gl.deleteSync(w.sync); w.pic.done = performance.now(); }
    setTimeout(look, waiting.length ? 1 : 8);
  };
  look();
  const f0 = e.frame;
  e.frame = function () {
    pic = { input: F.input, from: performance.now() };
    work();
    const out = f0.apply(this, arguments);
    pic.ms = performance.now() - pic.from;
    if (F.on) { F.pics.push(pic); waiting.push({ pic, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) }); gl.flush(); }
    pic = null;
    return out;
  };
  let last = performance.now();
  const tick = () => { const t = performance.now(); if (F.on) F.raf.push([last, t]); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  new PerformanceObserver((l) => l.getEntries().forEach((x) => F.on && F.long.push([Math.round(x.startTime), Math.round(x.duration)]))).observe({ type: 'longtask' });
  // what of the page around the card becomes another thing
  const nameOf = (n) => (n.nodeType === 1 ? `${n.tagName.toLowerCase()}.${String(n.getAttribute('class') || '').slice(0, 50)}` : `text "${String(n.data).slice(0, 20)}"`), told = new Set();
  new MutationObserver((l) => {
    if (!F.on) return;
    for (const m of l) {
      const w = m.type === 'childList' ? [...m.addedNodes].map((n) => `+ ${nameOf(n)}`).concat([...m.removedNodes].map((n) => `- ${nameOf(n)}`)).join(', ') : m.type === 'attributes' ? `${m.attributeName} of ${nameOf(m.target)}: ${String(m.target.getAttribute(m.attributeName)).slice(0, 70)}` : `text in ${nameOf(m.target.parentNode ?? m.target)}`;
      const k = w.replace(/-?[\d.]+/g, '0');
      if (!told.has(k)) told.add(k), F.page.push([Math.round(performance.now()), w]);
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  F.start = () => { told.clear(); Object.assign(F, { raf: [], pics: [], gl: [], long: [], page: [], input: 0, on: true }); performance.mark('gluesday-press'); return performance.now(); };
  F.stop = (press) => {
    F.on = false;
    const until = F.input + 600, at = (t) => Math.round(t - press), gap = F.raf.filter(([a, b]) => b > press && a < until).sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0] ?? [press, press];
    const p = F.pics.find((q) => q.input);
    const r = e.renderer;
    return { still: Math.round(gap[1] - gap[0]), stillAt: at(gap[0]), move: at(F.input), first: p?.done ? Math.round(p.done - F.input) : null, script: Math.max(0, ...F.long.filter(([t]) => t < until).map((x) => x[1])), pictureScript: Math.round(Math.max(0, ...F.pics.filter((q) => q.from < until).map((q) => q.ms))), gl: F.gl.filter(([t]) => t < until).map(([t, ...x]) => [at(t), ...x]), page: F.page.filter(([t]) => t < until).map(([t, w]) => [at(t), w]), memoryMB: r.gpuAccounting ? Math.round(r.gpuAccounting().steadyBytes / 1e6) : null };
  };
};

/** What each thread of the graphics process did for 20 ms and more between the press and 0.8 s after it. */
function read(events) {
  const mark = events.find((e) => e.name === 'gluesday-press');
  if (!mark) return ['no mark in the trace'];
  const th = new Map(events.filter((e) => e.name === 'thread_name').map((e) => [`${e.pid} ${e.tid}`, e.args?.name])), pn = new Map(events.filter((e) => e.name === 'process_name').map((e) => [e.pid, e.args?.name]));
  const X = events.filter((e) => e.ph === 'X' && /GPU/i.test(pn.get(e.pid) ?? '') && e.ts + e.dur > mark.ts && e.ts < mark.ts + 800000), out = [];
  for (const tid of new Set(X.map((e) => `${e.pid} ${e.tid}`))) {
    const L = X.filter((e) => `${e.pid} ${e.tid}` === tid).sort((a, b) => a.ts - b.ts || b.dur - a.dur);
    let end = 0;
    for (const e of L) {
      if (e.ts < end) continue;
      end = e.ts + e.dur;
      if (e.dur < 20000) continue;
      const sum = {};
      for (const x of L) if (x !== e && x.ts >= e.ts && x.ts + x.dur <= end) { const a = x.args ?? {}, k = [x.name, a.name ?? a.command ?? a.label ?? a.src_func ?? ''].filter(Boolean).join(':'); (sum[k] ??= [0, 0])[0] += x.dur; sum[k][1]++; }
      out.push([Math.round((e.ts - mark.ts) / 1000), Math.round(e.dur / 1000), th.get(tid) ?? tid, e.args?.src_func ?? e.name, Object.entries(sum).sort((a, b) => b[1][0] - a[1][0]).slice(0, 9).map(([k, v]) => `${k} ${(v[0] / 1000).toFixed(0)}/${v[1]}`).join(', ')]);
    }
  }
  return out.sort((a, b) => b[1] - a[1]).slice(0, 8);
}

/** The painting of the page around the card: at the press, and from the first move on for 0.4 s. */
function paint(events, move) {
  const mark = events.find((e) => e.name === 'gluesday-press');
  if (!mark) return null;
  const th = new Map(events.filter((e) => e.name === 'thread_name').map((e) => [`${e.pid} ${e.tid}`, e.args?.name])), at = (e) => (e.ts - mark.ts) / 1000;
  const part = (a, b) => {
    const L = events.filter((e) => e.ph === 'X' && e.name === 'RendererRasterWorker' && th.get(`${e.pid} ${e.tid}`) === 'CrGpuMain' && at(e) >= a && at(e) < b).map((e) => e.dur / 1000);
    return { longest: Math.round(Math.max(0, ...L)), all: Math.round(L.reduce((m, v) => m + v, 0)) };
  };
  const painted = {};
  for (const e of events) if (e.name === 'Paint' && e.args?.data && at(e) > 0 && at(e) < move + 400) { const c = e.args.data.clip ?? [], k = `${at(e) < move ? 'press' : 'move'} ${e.args.data.nodeName ?? ''} layer ${e.args.data.layerId} ${Math.round((c[2] ?? 0) - (c[0] ?? 0))}x${Math.round((c[5] ?? 0) - (c[1] ?? 0))}`; painted[k] = (painted[k] ?? 0) + 1; }
  const tiles = {};
  for (const e of events) if (e.name === 'RasterTask' && at(e) > 0 && at(e) < move + 400) { const k = `${at(e) < move ? 'press' : 'move'} layer ${e.args?.tileData?.layerId}`; tiles[k] = (tiles[k] ?? 0) + 1; }
  const made = events.filter((e) => e.ph === 'X' && /^CreatePipelineAsyncEvent/.test(e.name) && at(e) > -20 && at(e) < move + 400 && e.dur > 5000).map((e) => [Math.round(e.dur / 1000), e.name.replace(/^CreatePipelineAsyncEvent::InitializeImpl:RP\(.*?\)\.?\w*\)? ?\+? ?/, '').slice(0, 110)]).sort((a, b) => b[0] - a[0]);
  return { press: part(0, move), move: part(move, move + 400), painted, tiles, made };
}

const rows = [];
try {
  for (let s = 1; s <= STARTS; s++) {
    const c = await chromium.launchPersistentContext(dir, { channel: 'msedge', headless: !has('window'), viewport: { width: 1440, height: 900 }, deviceScaleFactor: +opt('dpr', 1), args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
    const page = c.pages()[0] ?? (await c.newPage());
    page.setDefaultTimeout(300000);
    page.on('pageerror', (err) => console.log(`page error: ${err.message.slice(0, 300)}`));
    await page.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{}' })));
    await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
    await page.waitForFunction(() => window.__engine && window.__store && window.__store.getState().project.layers.length >= 7);
    // (every program there too: a question about one is another stop, see glkit.ts)
    const rest = async (ms) => {
      await page.waitForFunction(() => { const q = window.__engine.getStatus(); return !q.warming && !q.building && !q.finishing && !window.__engine.renderer.kit.pendingCount; }, null, { polling: 100 });
      await sleep(ms);
    };
    await rest(1500);
    if (CARD) {
      await page.evaluate((b64) => {
        const dt = new DataTransfer();
        dt.items.add(new File([Uint8Array.from(atob(b64), (q) => q.charCodeAt(0))], 'card.gluesday'));
        window.__was = window.__store.getState().project.id;
        window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      }, readFileSync(CARD).toString('base64'));
      await page.waitForFunction(() => window.__store.getState().project.id !== window.__was);
      await rest(6000);
      await rest(1000);
    }
    await page.evaluate(INSTALL, { slow: SLOW, chip: has('chip') });
    if (opt('css', '')) await page.addStyleTag({ content: opt('css', '') });
    if (CPU > 1) await (await c.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
    for (let d = 1; d <= DRAGS; d++) {
      await page.evaluate(() => window.__store.getState().select([]));
      const p = await page.evaluate(({ want, zoom }) => {
        const st = window.__store.getState(), ls = st.project.layers, r = window.__engine.canvas.getBoundingClientRect(), l = ls.find((x) => x.id === want || x.name === want) ?? [...ls].reverse().find((x) => x.kind === 'image') ?? [...ls].reverse().find((x) => x.kind === 'shape');
        if (zoom) st.setUi({ zoom, panX: r.width / 2 - l.transform.x * zoom, panY: r.height / 2 - l.transform.y * zoom });
        st.setUi({ tool: 'select' });
        const u = window.__store.getState().ui;
        return { id: l.id, kind: l.kind, x: r.x + u.panX + l.transform.x * u.zoom, y: r.y + u.panY + l.transform.y * u.zoom };
      }, { want: PIECE, zoom: +opt('zoom', 0) });
      if (has('selected')) await page.evaluate((id) => window.__store.getState().select([id]), p.id);
      await page.mouse.move(p.x + 260, p.y + 40);
      await rest(REST * 1000);
      const events = [], cdp = has('notrace') ? null : await c.browser().newBrowserCDPSession();
      if (cdp) {
        cdp.on('Tracing.dataCollected', (q) => events.push(...q.value));
        await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['gpu', 'gpu.angle', 'gpu.dawn', 'disabled-by-default-gpu.dawn', 'disabled-by-default-gpu.service', 'disabled-by-default-gpu.graphite.dawn', 'skia.gpu', 'disabled-by-default-skia.gpu', 'disabled-by-default-skia.shaders', 'viz', 'cc', 'toplevel', 'blink.user_timing', 'devtools.timeline'], recordMode: 'recordContinuously', traceBufferSizeInKb: 200000 } });
        await sleep(400);
      }
      const b0 = busy();
      await page.mouse.move(p.x, p.y);
      await sleep(350);
      const press = await page.evaluate(() => window.__F.start());
      await page.mouse.down();
      await sleep(80);
      for (let i = 1; i <= 45; i++) { await page.mouse.move(p.x + 2.4 * i, p.y + 1.3 * i); await sleep(12); }
      await sleep(250);
      const r = await page.evaluate((q) => window.__F.stop(q), press);
      const b1 = busy();
      if (cdp) {
        const done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok));
        await cdp.send('Tracing.end');
        await done;
        r.graphics = read(events);
        r.paint = paint(events, r.move);
        if (KEEP) writeFileSync(KEEP.replace(/(\.json)?$/, `-${s}-${d}.json`), JSON.stringify({ traceEvents: events }));
        await cdp.detach();
      }
      await page.mouse.up();
      await sleep(300);
      await page.evaluate(() => window.__store.getState().undo());
      r.load = Math.round((100 * (b1[0] - b0[0])) / (b1[1] - b0[1]));
      rows.push({ start: s, drag: d, ...r });
      console.log(`start ${s}, drag ${d} (${p.kind}): still ${r.still} at ${r.stillAt} (first move at ${r.move}), first picture ${r.first}, script ${r.script}${r.paint ? `, page paint at the press ${r.paint.press.longest} (${r.paint.press.all}), at the moves ${r.paint.move.longest} (${r.paint.move.all}), shaders ${r.paint.made.length ? r.paint.made.map((m) => m[0]).join('+') : 'none'}` : ''}, load ${r.load} %, ${r.memoryMB} MB${SLOW ? `, chip slowed ${await page.evaluate(() => window.__F.slowMs)} ms` : ''}`);
      if (has('chip')) for (const [i, w] of (await page.evaluate(() => window.__F.chip())).entries()) console.log(`    the chip, picture ${i + 1}: ${w}`);
      if (r.paint?.made.length) console.log(`    shaders the browser made: ${r.paint.made.map((m) => m.join(' ms ')).join('; ')}`);
      if (has('long')) {
        if (r.paint) console.log(`    painted anew: ${JSON.stringify(r.paint.painted)}\n    tiles: ${JSON.stringify(r.paint.tiles)}`);
        for (const g of r.graphics ?? []) console.log(`    graphics process: ${g[1]} ms at ${g[0]}, ${g[2]}: ${g[3]} { ${g[4]} }`.slice(0, 700));
        const by = {};
        for (const [t, ms, k, w] of r.gl) { const o = (by[`${k}${/^first draw|x/.test(`${k}${w}`) && w ? ` ${w}` : ''}`] ??= [t, 0, 0]); o[1]++; o[2] += ms; }
        console.log(`    our WebGL: ${Object.entries(by).filter(([k, o]) => o[2] >= 1 || /^(tex|first|link|read|create)/.test(k)).map(([k, o]) => `${k} x${o[1]} from ${o[0]}${o[2] >= 1 ? ` (${o[2].toFixed(0)} ms)` : ''}`).join('; ').slice(0, 1200)}`);
        console.log(`    the page: ${r.page.map(([t, w]) => `${t} ${w}`).join('; ').slice(0, 1400)}`);
      }
    }
    await page.goto('about:blank');
    await sleep(1500);
    await c.close();
    await sleep(2500);
  }
} finally {
  if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1));
  if (!OWN) try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch { /* Edge still holds it */ }
}
