#!/usr/bin/env node
/**
 * What the first start of a new browser is made of, up to the card on screen and the first click that works.
 *
 *   node tests/perf/firstparts.mjs --base http://127.0.0.1:8766 --why <dist dir> [--card empty,demo,question] [--reps 5] [--draw] [--again] [--cpu 1] [--functions 20] [--folders 20] [--clock]
 *                                  [--soft: without a graphics card] [--exe <a Chromium in place of Edge>] [--helper: the address is the helper's own] [--json out.json]
 *
 * --base: a build with source maps (`vite build --mode testbuild`), --why its folder. A browser profile of its own for every start. demo: the sample card, as
 * unsaved work whose Restore is pressed at once. question: nothing chosen before, as in a browser that has never been here; "All the tools" is pressed as
 * soon as the question stands there (`app` is the question then, and `pressed` the press). Without --draw nothing is drawn on the card, for in software that is most of the time (and a graphics
 * card's own work is another matter: tests/perf/firststart.mjs); making the drawing programs is asked for, but where the browser makes them at their
 * first drawing (software) they are not made either. The helper is not there unless --helper is given: its calls are answered 503 at once.
 *
 * --again: the second start of a profile instead, the browser ended in between: then nothing waits for the page's first painting, and what begins too
 * early gets in the way of the frame.
 *
 * --clock: only the moments, without the recording that the rest is made of (it costs 20 to 50 ms itself): the middle and, in brackets, the slowest start.
 * --folders: which folders of the program are read before the frame: KB, ms to read them (of a file, by the share of the folder in it) and ms to run them once.
 * The last is only told apart in a build that is not packed (`--minify false`): packed, a file is one long line.
 *
 * Moments, ms from the opening of the address (middle of --reps):
 *   files     the last of the program's own files is there         run     the first line of the program runs
 *   app       its frame (menus, tools, panels) is on the page      paint   something is painted
 *   card      the first picture of the card is handed over         click   a press on the first menu, made as soon as the frame is there, has opened it
 * and what the page's thread did until `app` and from there until `card`: ms by kind of work. idle: it had nothing to do (it waited for files, workers, timers).
 */
import { chromium } from 'playwright-core';
import { strFromU8, unzipSync } from 'fflate';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { decodeMappings } from '../../scripts/symbolicate.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8766')).replace(/\/$/, ''), WHY = opt('why', ''), EXE = opt('exe', ''), REPS = +opt('reps', 5), CARDS = opt('card', 'empty,demo').split(','), CPU = +opt('cpu', 1), FUNCS = +opt('functions', 0), FOLDERS = +opt('folders', 0), CLOCK = has('clock');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), median = (v) => { const s = v.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };

const KINDS = [
  ['React and the panels', (f) => /react-dom|scheduler|\/ui\//.test(f.file)],
  ['letters', (f) => /src\/fonts\/|@fontsource/.test(f.file)],
  ['setting up the drawing', (f) => /src\/(render|engine|gpu|glue|three|sheet)\//.test(f.file)],
  ['making pieces (our part)', (f) => /src\/(build|cut|geometry|holes|craftbox|glitter)\//.test(f.file)],
  ['the store and the card', (f) => /src\/(state|model|project)\/|immer|zustand/.test(f.file)],
];
const TRACE = { UpdateLayoutTree: 'style and layout', Layout: 'style and layout', PrePaint: 'painting', Paint: 'painting', Layerize: 'painting', Commit: 'painting', MinorGC: 'collecting memory', MajorGC: 'collecting memory', 'V8.GCFinalizeMC': 'collecting memory', 'v8.compileModule': 'reading the program', 'v8.compile': 'reading the program', 'V8.CompileCode': 'reading the program', ParseHTML: 'the page itself', ParseAuthorStyleSheet: 'reading the style sheets' };

function sample() {
  const z = unzipSync(new Uint8Array(readFileSync(new URL('../../src/project/__tests__/samples/1.0.0-demo.gluesday', import.meta.url))));
  const { format: _f, version: _v, ...project } = JSON.parse(strFromU8(z['project.json']));
  const pictures = Object.entries(z).filter(([k]) => /^assets\/a_/.test(k)).map(([k, b]) => ({ id: path.basename(k).replace(/\.\w+$/, ''), type: k.endsWith('.jpg') ? 'image/jpeg' : 'image/png', b64: Buffer.from(b).toString('base64') }));
  return { project, pictures };
}
const SEED = async ({ project, pictures, ask }) => {
  if (!ask) localStorage.setItem('gluesday.startView', 'full');
  if (!project) return;
  const db = await new Promise((yes, no) => { const r = indexedDB.open('cut-paste-christmas', 1); r.onupgradeneeded = () => { r.result.createObjectStore('records'); r.result.createObjectStore('blobs'); }; r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  for (const p of pictures) if (project.assets[p.id]) tx.objectStore('blobs').put({ meta: project.assets[p.id], blob: new Blob([Uint8Array.from(atob(p.b64), (c) => c.charCodeAt(0))], { type: p.type }) }, p.id);
  tx.objectStore('records').put({ v: 1, project, savedName: null, savedAt: Date.now() - 5000, clean: false, assetIds: pictures.map((p) => p.id), session: 's-parts0' }, 'autosave:s-parts0');
  await new Promise((yes, no) => { tx.oncomplete = yes; tx.onerror = () => no(tx.error); });
  db.close();
};
const PROBE = ({ draw, restore, ask }) => {
  const P = (window.__parts = { m: {} }), mark = (k, t = performance.now()) => { P.m[k] ??= t; }, g = WebGL2RenderingContext.prototype;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === 'first-contentful-paint' && mark('paint', e.startTime))).observe({ type: 'paint', buffered: true });
  const bind = g.bindFramebuffer, on = new WeakMap();
  g.bindFramebuffer = function (t, f) { if (t !== this.READ_FRAMEBUFFER) on.set(this, !f); return bind.call(this, t, f); };
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'blitFramebuffer']) {
    const was = g[k];
    g[k] = function (...a) {
      const c = this.canvas?.className === 'viewport-canvas';
      if (c && (on.get(this) ?? true) && P.wants?.()) mark('card');
      if (draw || !c || k === 'blitFramebuffer') return was.apply(this, a);
    };
  }
  P.wants = () => (ask ? P.pressed && !window.__engine?.getStatus().warming : !restore) || (window.__store?.getState().project.layers.length > 0 && !window.__engine?.getStatus().warming);
  const look = () => {
    const app = document.querySelector(ask ? '.q-ask .q-start' : '.app:not([data-shell]) .toolbar');
    if (ask && app && !P.pressed) (P.pressed = true), mark('pressed'), [...document.querySelectorAll('.q-ask .q-start:not(.q-last)')].at(-1).click();
    if (app) mark('app');
    const b = restore && [...document.querySelectorAll('.pp-restore:not(.pp-alive) button')].find((x) => /restore/i.test(x.textContent));
    if (b && !P.pressed) (P.pressed = true), mark('pressed'), b.click();
    const menu = document.querySelector('.app:not([data-shell]) .pk-topmenu-btn'); // (not the frame kept from the last start)
    if (menu && !P.menu && !restore) { P.menu = true; const t = performance.now(); mark('press', t); for (const e of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) menu.dispatchEvent(new (e.startsWith('p') ? PointerEvent : MouseEvent)(e, { bubbles: true, cancelable: true, button: 0 })); requestAnimationFrame(function f() { if (document.querySelector('.pk-dropdown')) mark('click'); else requestAnimationFrame(f); }); }
    if (!P.m.card || !P.m.app) requestAnimationFrame(look);
  };
  document.addEventListener('DOMContentLoaded', look);
};

const maps = new Map();
function place(c) {
  if (!/^http/.test(c.url)) return { file: '', fn: c.functionName || '(browser)' };
  const f = path.basename(new URL(c.url).pathname);
  if (!maps.has(f)) { const p = path.join(WHY, 'assets', `${f}.map`); if (!WHY || !existsSync(p)) maps.set(f, null); else { const m = JSON.parse(readFileSync(p, 'utf8')); maps.set(f, { lines: decodeMappings(m.mappings), sources: m.sources, names: m.names }); } }
  const m = maps.get(f), seg = m?.lines[c.lineNumber];
  if (!seg) return { file: f, fn: c.functionName };
  let i = 0; for (let k = 0; k < seg.length && seg[k] <= c.columnNumber; k += 5) i = k;
  return { file: (m.sources[seg[i + 1]] ?? '?').replace(/^.*?(?=(src|node_modules)\/)/, ''), fn: m.names[seg[i + 4]] ?? (c.functionName || '(top)'), line: seg[i + 2] + 1 };
}

const folder = (file) => (/node_modules/.test(file) ? file.replace(/^.*node_modules\/((@[^/]+\/)?[^/]+).*$/, '$1') : /^src\//.test(file) ? file.split('/').slice(0, 2).join('/').replace(/\/[^/]*\.\w+$/, '') : '(other)');
const shares = new Map();
/** How many characters of a built file come from which folder. */
function shareOf(f) {
  if (shares.has(f)) return shares.get(f);
  const by = new Map(), js = path.join(WHY, 'assets', f);
  place({ url: `http://x/${f}`, lineNumber: 0, columnNumber: 0 });
  const m = maps.get(f);
  if (m && existsSync(js)) readFileSync(js, 'utf8').split('\n').forEach((text, i) => {
    const seg = m.lines[i] ?? [];
    for (let k = 0; k < seg.length; k += 5) { const d = folder((m.sources[seg[k + 1]] ?? '?').replace(/^.*?(?=(src|node_modules)\/)/, '')); by.set(d, (by.get(d) ?? 0) + (k + 5 < seg.length ? seg[k + 5] : text.length) - seg[k]); }
  });
  shares.set(f, by);
  return by;
}

async function start(kind) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gluesday-parts-')), card = kind === 'empty' ? {} : kind === 'question' ? { ask: true } : sample();
  const args = has('soft') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] : ['--ignore-gpu-blocklist', '--no-proxy-server'];
  const launch = () => chromium.launchPersistentContext(dir, { ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, viewport: { width: 1440, height: 900 }, args });
  try {
    // (the card to restore, and the choice of the full view, are laid down by a page that loads nothing of the program)
    let c = await launch(), p = c.pages()[0] ?? (await c.newPage());
    await p.goto(`${BASE}/api/projects`); await p.evaluate(SEED, card); await c.close();
    if (has('again')) {
      c = await launch(); p = c.pages()[0] ?? (await c.newPage());
      await p.goto(`${BASE}/`); await p.waitForFunction(() => document.querySelector('.app .toolbar, .q-ask'), null, { timeout: 60000 });
      // (until the frame for the next start is kept, however long the card takes to draw: without it that start has nothing to paint before the real page)
      if (kind !== 'question') await p.waitForFunction(() => localStorage.getItem('gluesday.frame'), null, { timeout: 60000, polling: 200 }).catch(() => console.log('NO FRAME KEPT: the next start paints only with the real page'));
      await sleep(6000); await p.goto('about:blank').catch(() => {}); await sleep(1000); await c.close();
    }
    c = await launch(); p = c.pages()[0] ?? (await c.newPage()); p.setDefaultTimeout(120000);
    if (!has('helper')) await p.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    p.on('pageerror', (e) => console.log('PAGE ERROR', e.message.slice(0, 200)));
    await p.addInitScript(PROBE, { draw: has('draw'), restore: kind === 'demo', ask: kind === 'question' });
    const cdp = await c.newCDPSession(p), events = [];
    if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    cdp.on('Tracing.dataCollected', (d) => events.push(...d.value));
    await sleep(500);
    if (!CLOCK) await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'v8', 'v8.gc', 'disabled-by-default-v8.compile', 'toplevel', 'blink.user_timing'], recordMode: 'recordContinuously', traceBufferSizeInKb: 200000 } });
    if (!CLOCK) await cdp.send('Profiler.enable'), await cdp.send('Profiler.setSamplingInterval', { interval: 250 }), await cdp.send('Profiler.start');
    await p.goto(BASE, { waitUntil: 'commit' });
    await p.waitForFunction((r) => { const P = window.__parts; return P?.m.card && P.m.app && (r || P.m.click); }, kind === 'demo', { polling: 50 });
    const r = await p.evaluate(() => { performance.mark('parts-zero'); return { m: window.__parts.m, now: performance.getEntriesByName('parts-zero')[0].startTime, files: performance.getEntriesByType('resource').filter((e) => /\/assets\/[^?]*\.(js|css)$/.test(e.name) && !/orker/.test(e.name)).map((e) => ({ end: e.responseEnd, size: e.decodedBodySize, at: e.startTime, name: e.name.split('/').pop() })), html: performance.getEntriesByType('navigation')[0].responseEnd }; });
    if (CLOCK) { await c.close(); const { card, app, paint, pressed, click } = r.m, files = r.files.filter((f) => f.at < app); return { m: { app, paint, pressed, card, click }, size: files.reduce((n, f) => n + f.size, 0), count: files.length, parts: { app: {}, card: {} }, self: new Map(), folders: new Map() }; }
    const { profile } = await cdp.send('Profiler.stop'), done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok));
    await cdp.send('Tracing.end'); await done; await c.close();
    return digest(r, profile, events);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}

function digest(r, profile, events) {
  const zero = events.find((e) => e.name === 'parts-zero'), at = (ts) => (ts - zero.ts) / 1000 + r.now, own = (e) => e.pid === zero.pid && e.tid === zero.tid;
  const spans = events.filter((e) => own(e) && e.ph === 'X' && TRACE[e.name]).map((e) => ({ t: at(e.ts), d: e.dur / 1000, kind: TRACE[e.name] })).sort((a, b) => a.t - b.t);
  const runs = events.filter((e) => own(e) && e.ph === 'X' && /^(v8\.evaluateModule|EvaluateScript)$/.test(e.name)).map((e) => ({ t: at(e.ts), d: e.dur / 1000 })), tasks = events.filter((e) => own(e) && e.ph === 'X' && /RunTask$/.test(e.name)).map((e) => ({ t: at(e.ts), d: e.dur / 1000 })).sort((a, b) => a.t - b.t);
  const nodes = new Map(profile.nodes.map((n) => [n.id, { ...n, ...place(n.callFrame) }]));
  for (const n of nodes.values()) for (const k of n.children ?? []) nodes.get(k).up = n;
  const { app, card } = r.m, parts = { app: {}, card: {} }, self = new Map(), files = r.files.filter((f) => f.at < app), run = Math.min(...runs.filter((e) => e.d > 1).map((e) => e.t));
  const inside = (list, t) => list.findLast((e) => t >= e.t && t < e.t + e.d);
  const folders = new Map(), add = (d, i, n) => { const e = folders.get(d) ?? [0, 0, 0]; e[i] += n; folders.set(d, e); };
  if (FOLDERS) {
    const names = new Set(files.map((f) => f.name));
    for (const f of names) for (const [d, n] of shareOf(f)) add(d, 0, n / 1024);
    for (const e of events) {
      const f = own(e) && e.ph === 'X' && e.name === 'v8.compileModule' && path.basename(String(e.args?.fileName ?? '').split('?')[0]), by = f && names.has(f) ? shareOf(f) : null, all = by ? [...by.values()].reduce((a, b) => a + b, 0) : 0;
      if (all) for (const [d, n] of by) add(d, 1, (e.dur / 1000) * (n / all));
    }
    for (const n of nodes.values()) for (const tick of n.positionTicks ?? []) {
      let top = n; while (top.up?.file) top = top.up;
      const first = n === top ? place({ ...n.callFrame, lineNumber: tick.line - 1, columnNumber: 1e9 }) : null;
      let low = n; while (low.up && low.up !== top) low = low.up;
      if (top.fn === '(top)' && !/react-dom/.test(low.file)) add(folder(first?.file ?? low.file), 2, tick.ticks * 0.25);
    }
  }
  let t = profile.startTime;
  profile.samples.forEach((id, i) => {
    t += profile.timeDeltas[i];
    const when = at(t), ms = (profile.timeDeltas[i + 1] ?? 0) / 1000;
    if (when < 0 || when >= Math.max(app, card)) return;
    const n = nodes.get(id), b = inside(spans, when), part = when < app ? parts.app : parts.card;
    let kind = b?.kind;
    if (!kind) {
      if (n.fn === '(idle)' || (!inside(tasks, when) && n.fn === '(program)')) kind = 'idle';
      else if (n.fn === '(garbage collector)') kind = 'collecting memory';
      else {
        let bottom = null; for (let x = n; x; x = x.up) if (x.file) bottom = x;
        const first = inside(runs, when) && bottom && !/ui\/App|react-dom/.test(bottom.file) ? 'running the files once' : null;
        if (first) kind = first;
        else { for (let x = n; x && !kind; x = x.up) kind = KINDS.find(([, is]) => is(x))?.[0]; kind ??= n.file ? 'other code of ours' : 'the browser itself'; }
      }
    }
    part[kind] = (part[kind] ?? 0) + ms;
    const name = `${n.fn} ${n.file}${n.line ? `:${n.line}` : ''}`; self.set(name, (self.get(name) ?? 0) + (kind === 'idle' ? 0 : ms));
  });
  return { m: { html: r.html, files: Math.max(...files.map((f) => f.end)), run, app, paint: r.m.paint, pressed: r.m.pressed, card, click: r.m.click }, size: files.reduce((n, f) => n + f.size, 0), count: files.length, parts, self, folders };
}

const all = {};
console.log(`${BASE}${has('soft') ? ', without a graphics card' : ''}${has('draw') ? '' : ', nothing drawn'}${CPU > 1 ? `, processor ${CPU} x slower` : ''}, ${has('again') ? 'the second start of a' : 'a new'} browser profile each, middle of ${REPS}`);
for (const kind of CARDS) {
  const rows = []; for (let i = 0; i < REPS; i++) rows.push(await start(kind));
  const m = Object.fromEntries(Object.keys(rows[0].m).map((k) => [k, median(rows.map((r) => r.m[k]))]));
  console.log(`\n${kind} card: ${Object.entries(m).filter(([, v]) => v !== null).map(([k, v]) => `${k} ${Math.round(v)}${CLOCK ? ` (${Math.round(Math.max(...rows.map((r) => r.m[k] ?? 0)))})` : ''}`).join('   ')}   (${rows[0].count} files, ${Math.round(rows[0].size / 1024)} KB read before the frame; card ${rows.map((r) => Math.round(r.m.card)).join(', ')})`);
  const kinds = [...new Set(rows.flatMap((r) => [...Object.keys(r.parts.app), ...Object.keys(r.parts.card)]))], mid = (part, k) => median(rows.map((r) => r.parts[part][k] ?? 0));
  const sum = (k) => mid('app', k) + mid('card', k), total = m.card;
  if (!CLOCK) console.log(`${'until'.padEnd(28)}${'app'.padStart(8)}${'card'.padStart(8)}${'share'.padStart(8)}`);
  for (const k of kinds.sort((a, b) => sum(b) - sum(a))) if (sum(k) >= 1) console.log(`${k.padEnd(28)}${String(Math.round(mid('app', k))).padStart(8)}${String(Math.round(mid('card', k))).padStart(8)}${`${Math.round((100 * sum(k)) / total)} %`.padStart(8)}`);
  if (FUNCS) { const s = new Map(); for (const r of rows) for (const [k, v] of r.self) s.set(k, (s.get(k) ?? 0) + v / rows.length); for (const [k, v] of [...s].sort((a, b) => b[1] - a[1]).slice(0, FUNCS)) console.log(`   ${v.toFixed(1).padStart(6)} ${k}`); }
  if (FOLDERS) {
    const mid3 = (d) => [0, 1, 2].map((i) => median(rows.map((r) => r.folders.get(d)?.[i] ?? 0))), list = [...new Set(rows.flatMap((r) => [...r.folders.keys()]))].map((d) => [d, mid3(d)]);
    console.log(`${'folder'.padEnd(28)}${'KB'.padStart(8)}${'read ms'.padStart(9)}${'run ms'.padStart(8)}`);
    for (const [d, v] of [...list.sort((a, b) => b[1][1] + b[1][2] - a[1][1] - a[1][2]).slice(0, FOLDERS), ['all', list.reduce((a, [, v]) => a.map((x, i) => x + v[i]), [0, 0, 0])]]) console.log(`${d.padEnd(28)}${v[0].toFixed(0).padStart(8)}${v[1].toFixed(1).padStart(9)}${v[2].toFixed(1).padStart(8)}`);
  }
  all[kind] = { m, parts: Object.fromEntries(kinds.map((k) => [k, [mid('app', k), mid('card', k)]])) };
}
if (opt('json')) writeFileSync(opt('json'), JSON.stringify(all, null, 1));
