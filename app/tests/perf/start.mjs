#!/usr/bin/env node
/**
 * How long the program takes to start: the BUILT program, served by the helper (never the dev server, which has other files).
 *
 *   node tests/perf/start.mjs --base http://127.0.0.1:8795 [--card empty,ordinary,crowded,wrinkled,wrinkled-bare,flat,flat-knife] [--starts cold,second] [--cpu 1]
 *                             [--reps 3] [--json out.json] [--film <dir>] [--why <dist dir>] [--name words]
 *                             [--soft: without a graphics card] [--exe <a Chromium in place of Edge>]
 *   node tests/perf/start.mjs --helper [--tree <repo>] [--python <exe>] [--reps 3]     what happens before the page: start.ps1's steps
 *
 * All times are ms from the moment the address is opened:
 *   html      the page itself has come
 *   paint     anything at all is on screen
 *   frame     the program's own frame (menus, tools, panels) stands there: the kept one of the last start, or the real one
 *   kept      the kept one (public/frame.js), if it was shown at all
 *   app       the real one, which takes presses
 *   live      the card's drawing is on screen, whole, as it will stay (`card` is the same)
 *   answers   a click made the moment the card is seen has picked a piece (empty card: has taken the tool)
 *   drag      a drag right after that has moved the picture (empty card: has cut a shape)
 *   stop      the longest stretch in which the page does not answer, and `stops` all of 50 ms and more
 * An unsaved card is opened the way it is by hand: the "Unsaved work found!" note comes, and its Restore is pressed at once
 * (`note` = when it can be pressed). Nobody is that quick, so the real wait is shorter than these numbers.
 *
 * cold: a new browser profile (no kept shaders, no kept code). second: the same profile, browser closed in between, after two
 * starts. --cpu slows the page's own thread (Emulation.setCPUThrottlingRate), not the workers and not the graphics card.
 * --why names the functions and files that held the page (needs the source maps of the build that is served).
 * --film keeps a picture of every change on screen, with its time in the name.
 */
import { chromium } from 'playwright-core';
import { strFromU8, unzipSync } from 'fflate';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeMappings } from '../../scripts/symbolicate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const opt = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:8765')).replace(/\/$/, '');
const CPU = +opt('cpu', 1);
const REPS = +opt('reps', 3);
const CARDS = opt('card', 'empty,ordinary,crowded').split(',');
const STARTS = opt('starts', 'cold,second').split(',');
const OUT = opt('json', '');
const FILM = opt('film', '');
const WHY = opt('why', '');
const NAME = opt('name', '');
const EXE = opt('exe', '');
const SIZE = { width: 1440, height: 900 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (v) => { const s = v.filter((x) => typeof x === 'number').sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };

// ------------------------------------------------------------------------------------------------ the cards

/** The demo card as it was saved by version 1.0.0, or with 24 more pieces and two more texts (as in actions.mjs). */
function cardRecord(kind) {
  const z = unzipSync(new Uint8Array(readFileSync(path.join(HERE, '../../src/project/__tests__/samples/1.0.0-demo.gluesday'))));
  const { format: _f, version: _v, ...project } = JSON.parse(strFromU8(z['project.json']));
  if (kind === 'crowded') {
    const { widthPx: W, heightPx: H } = project.canvas;
    const like = project.layers.filter((l) => l.kind === 'shape'), words = project.layers.filter((l) => l.kind === 'text');
    const add = (from, id, x, y, scale, rotation) => project.layers.push({ ...structuredClone(from), id, seed: (from.seed + 977 * project.layers.length) >>> 0, transform: { ...from.transform, x, y, scale, rotation } });
    for (let i = 0; i < 24; i++) add(like[i % like.length], `crowd_s${i}`, W * (0.12 + 0.15 * (i % 6)), H * (0.1 + 0.19 * Math.floor(i / 6)), 0.35, (i % 7) * 0.13);
    for (let i = 0; i < 2; i++) add(words[i % words.length], `crowd_t${i}`, W / 2, H * (0.3 + 0.4 * i), 0.8, 0);
    project.name = 'Crowded card';
  }
  // (a slightly wrinkled sheet as in Kindergarten, with a star and a photo cut with scissors: nothing on it needs
  // the whole piece program. bare: only its glue, no piece. flat: the same pieces on a flat sheet, flat-knife: cut
  // with a craft knife there)
  if (/^wrinkled|^flat/.test(kind)) {
    project.layers = project.layers.filter((l) => (kind === 'wrinkled-bare' ? l.kind === 'glue' : l.name === 'Gold star' || l.id === 'l3')).map((l) => ({ ...l, look: { ...l.look, cut: { ...l.look?.cut, tool: kind === 'flat-knife' ? 'knife' : 'scissors' }, glue: { ...l.look?.glue, type: 'none' } } }));
    project.finish.showSurface = false;
    project.background = { ...project.background, color: '#2f6d3f', paper: { ...project.background.paper, type: 'construction', tint: '#2f6d3f', wrinkle: /^flat/.test(kind) ? 0 : 0.1 } };
    project.foldedAs = 2;
    project.name = 'Wrinkled card';
  }
  const pictures = Object.entries(z).filter(([k]) => /^assets\/a_/.test(k)).map(([k, b]) => ({ id: path.basename(k).replace(/\.\w+$/, ''), type: k.endsWith('.jpg') ? 'image/jpeg' : 'image/png', b64: Buffer.from(b).toString('base64') }));
  return { project, pictures };
}

/** Leaves the card as a closed window would have left it: unsaved, in the browser's own store. */
const SEED = async ({ project, pictures }) => {
  localStorage.setItem('gluesday.startView', 'full');
  const db = await new Promise((yes, no) => {
    const r = indexedDB.open('cut-paste-christmas', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('records'); r.result.createObjectStore('blobs'); };
    r.onsuccess = () => yes(r.result);
    r.onerror = () => no(r.error);
  });
  const blobs = [];
  for (const p of pictures) {
    const bytes = Uint8Array.from(atob(p.b64), (c) => c.charCodeAt(0));
    blobs.push([p.id, { meta: project.assets[p.id], blob: new Blob([bytes], { type: p.type }) }]);
  }
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  // (whatever the start before left, but not a picture the program keeps of the card)
  tx.objectStore('records').clear();
  for (const [id, b] of blobs) if (b.meta) tx.objectStore('blobs').put(b, id);
  if (project.layers.length) tx.objectStore('records').put({ v: 1, project, savedName: null, savedAt: Date.now() - 5000, clean: false, assetIds: blobs.map(([id]) => id), session: 's-perf00' }, 'autosave:s-perf00');
  await new Promise((yes, no) => { tx.oncomplete = yes; tx.onerror = () => no(tx.error); });
  db.close();
};

// ------------------------------------------------------------------------------------------------ in the page

const PROBE = ({ restore }) => {
  const P = (window.__start = { m: {}, stops: [], pics: [], drawn: 0, busy: 0, log: [] });
  const now = () => performance.now();
  const mark = (k, t = now()) => { if (P.m[k] === undefined) P.m[k] = Math.round(t); };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => P.stops.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === 'first-contentful-paint' && mark('paint', e.startTime))).observe({ type: 'paint', buffered: true });
  const info = console.info;
  console.info = (...a) => { if (String(a[0]).startsWith('[renderer]')) { mark('shaders'); P.log.push(a.map(String).join(' ')); } return info.apply(console, a); };
  // what stands on the page, looked at once a frame and after it is painted
  const seen = (k, on) => { if (on && P.m[k] === undefined) { const c = new MessageChannel(); c.port1.onmessage = () => mark(k); requestAnimationFrame(() => c.port2.postMessage(0)); } };
  const look = () => {
    seen('frame', document.querySelector('.app .toolbar, [data-shell]'));
    seen('app', document.querySelector('.app:not([data-shell]) .toolbar'));
    seen('kept', document.querySelector('[data-shell]'));
    const note = document.querySelector('.pp-restore:not(.pp-alive)');
    seen('note', note);
    if (restore && note && !P.pressed) {
      const b = [...note.querySelectorAll('button')].find((x) => /restore/i.test(x.textContent));
      if (b) { P.pressed = true; mark('pressed'); b.click(); }
    }
    if (P.m.pressed !== undefined || !restore) seen('gone', !document.querySelector('.vp-warm'));
    requestAnimationFrame(look);
  };
  document.addEventListener('DOMContentLoaded', look);
  // the card's drawing: a small copy whenever something was drawn to the screen
  const g = WebGL2RenderingContext.prototype, bind = g.bindFramebuffer, screenOf = new WeakMap();
  g.bindFramebuffer = function (t, f) { if (t !== this.READ_FRAMEBUFFER) screenOf.set(this, !f); return bind.call(this, t, f); };
  const off = new OffscreenCanvas(240, 200).getContext('2d', { willReadFrequently: true });
  let asked = false;
  const copy = (c) => {
    asked = false;
    if (P.quiet) return;
    P.busy++;
    const t0 = now();
    createImageBitmap(c, { resizeWidth: 240, resizeHeight: 200, resizeQuality: 'medium' }).then((b) => {
      const t = now();
      off.drawImage(b, 0, 0); b.close();
      P.pics.push({ t0, t, d: off.getImageData(0, 0, 240, 200).data });
      P.last = now(); P.busy--;
    }, () => P.busy--);
  };
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'blitFramebuffer']) {
    const was = g[k];
    g[k] = function (...a) {
      const r = was.apply(this, a);
      if ((screenOf.get(this) ?? true) && this.canvas?.className === 'viewport-canvas' && !asked) { asked = true; P.drawn = now(); mark('drew'); const c = this.canvas; queueMicrotask(() => copy(c)); }
      return r;
    };
  }
  /** How far two small pictures are apart: the worst 8 x 8 patch, in steps of 255. */
  P.apart = (a, b) => {
    let worst = 0;
    for (let y = 0; y < 200; y += 8) for (let x = 0; x < 240; x += 8) {
      let s = 0;
      for (let j = y; j < y + 8; j++) for (let i = x; i < x + 8; i++) { const k = (j * 240 + i) * 4; s += Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]); }
      worst = Math.max(worst, s / 192);
    }
    return worst;
  };
  P.settled = (quiet) => P.m.drew !== undefined && P.busy === 0 && now() - Math.max(P.last ?? 0, P.drawn) > quiet && !document.querySelector('.vp-warm:not(.is-leaving)');
  P.verdict = () => {
    const end = P.pics.at(-1)?.d;
    if (!end) return {};
    const d = P.pics.map((p) => P.apart(p.d, end));
    let i = d.length - 1; while (i > 0 && d[i - 1] < 10) i--;
    let j = d.length - 1; while (j > 0 && d[j - 1] < 1.5) j--;
    return { live: Math.round(P.pics[i].t), still: Math.round(P.pics[j].t), pics: d.length };
  };
};

// ------------------------------------------------------------------------------------------------ why it stops

/** The heaviest functions within the stops, by file and by function, from a processor profile and the build's source maps. */
function whyOf(profile, stops, t0) {
  const maps = new Map();
  const mapOf = (url) => {
    const f = path.basename(new URL(url).pathname);
    if (!maps.has(f)) {
      const p = path.join(WHY, 'assets', `${f}.map`);
      if (!existsSync(p)) maps.set(f, null);
      else { const m = JSON.parse(readFileSync(p, 'utf8')); maps.set(f, { lines: decodeMappings(m.mappings), sources: m.sources, names: m.names }); }
    }
    return maps.get(f);
  };
  const place = (n) => {
    const c = n.callFrame;
    if (!c.url.startsWith('http')) return { file: `(${c.functionName || 'browser'})`, fn: c.functionName || '(browser)' };
    const m = mapOf(c.url), seg = m?.lines[c.lineNumber];
    if (!seg) return { file: path.basename(c.url), fn: c.functionName };
    let at = 0; for (let i = 0; i < seg.length && seg[i] <= c.columnNumber; i += 5) at = i;
    const src = m.sources[seg[at + 1]]?.replace(/^(\.\.\/)+/, '').replace(/^.*node_modules\//, '') ?? '?';
    return { file: src, fn: `${m.names[seg[at + 4]] ?? (c.functionName || '(top)')} ${src}:${seg[at + 2] + 1}` };
  };
  const nodes = new Map(profile.nodes.map((n) => [n.id, { ...n, ...place(n) }]));
  for (const n of nodes.values()) for (const k of n.children ?? []) nodes.get(k).up = n;
  let t = profile.startTime / 1000;
  const rows = stops.map(([s, d]) => ({ s, d, self: new Map(), whole: new Map(), files: new Map() }));
  profile.samples.forEach((id, i) => {
    t += profile.timeDeltas[i] / 1000;
    const ms = (profile.timeDeltas[i + 1] ?? 0) / 1000, at = t - t0, row = rows.find((r) => at >= r.s && at < r.s + r.d);
    if (!row) return;
    const n = nodes.get(id), add = (m, k) => m.set(k, (m.get(k) ?? 0) + ms);
    add(row.self, n.fn);
    const fns = new Set(), files = new Set();
    for (let x = n; x; x = x.up) { fns.add(x.fn); files.add(x.file); }
    fns.forEach((f) => add(row.whole, f)); files.forEach((f) => add(row.files, f));
  });
  const top = (m, n) => [...m].filter(([k, v]) => v >= 3 && !/^\((root|program|idle)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${Math.round(v)} ${k}`);
  return rows.filter((r) => r.d >= 50).map((r) => ({ at: r.s, ms: r.d, whole: top(r.whole, 22), self: top(r.self, 8) }));
}

// ------------------------------------------------------------------------------------------------ one start

async function launch(dir) {
  const args = has('soft') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server'] : ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'];
  return chromium.launchPersistentContext(dir, { ...(EXE ? { executablePath: EXE } : { channel: 'msedge' }), headless: true, viewport: SIZE, args });
}

/** What the browser holds of our drawing programs on disk, KB: from the cache's own index (its files grow by megabytes, whatever is in them). */
function onDisk(dir) {
  try { return Math.round(Number(readFileSync(path.join(dir, 'Default/GPUCache/index')).readBigInt64LE(48)) / 1024); } catch { return 0; }
}

async function seed(dir, card) {
  const ctx = await launch(dir);
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(`${BASE}/api/projects`);
  await page.evaluate(SEED, card);
  await ctx.close();
}

async function start(dir, kind, card, measure, film) {
  const diskBefore = onDisk(dir);
  const ctx = await launch(dir);
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.setDefaultTimeout(180000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  const cdp = await ctx.newCDPSession(page);
  const shots = [];
  if (film) {
    cdp.on('Page.screencastFrame', (f) => { shots.push([f.metadata.timestamp * 1000, f.data]); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: SIZE.width, maxHeight: SIZE.height, everyNthFrame: 1 });
  }
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await page.addInitScript(PROBE, { restore: kind !== 'empty' });
  await sleep(700);
  if (WHY && measure) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
  await page.goto(BASE, { waitUntil: 'commit' });
  await page.waitForFunction((restore) => { const P = window.__start; return P && (!restore || P.pressed) && P.settled(1200); }, kind !== 'empty', { polling: 100 });
  const r = await page.evaluate(() => {
    const P = window.__start, nav = performance.getEntriesByType('navigation')[0];
    const js = performance.getEntriesByType('resource').filter((e) => /\/assets\/.*\.js/.test(e.name));
    return { ...P.m, ...P.verdict(), html: Math.round(nav.responseEnd), js: Math.round(Math.max(...js.filter((e) => /main-|start-|program-/.test(e.name)).map((e) => e.responseEnd))), stops: P.stops, log: P.log, origin: performance.timeOrigin, files: performance.getEntriesByType('resource').length };
  });
  r.card = r.live;
  let why = null;
  if (WHY && measure) {
    const { profile } = await cdp.send('Profiler.stop');
    // (the profile's clock and the page's: the page says what its zero is on the monotonic clock)
    const { metrics } = await cdp.send('Performance.enable').then(() => cdp.send('Performance.getMetrics'));
    const zero = metrics.find((m) => m.name === 'NavigationStart').value * 1000;
    why = whyOf(profile, r.stops.filter((s) => s[1] >= 50), zero);
  }
  if (measure) Object.assign(r, await tries(page, kind, card));
  r.stop = Math.max(0, ...r.stops.map((s) => s[1]));
  r.errors = errors;
  if (film) {
    mkdirSync(film, { recursive: true });
    shots.forEach(([t, d], i) => writeFileSync(path.join(film, `${String(i).padStart(3, '0')}-${String(Math.round(t - r.origin)).padStart(5, '0')}.jpg`), Buffer.from(d, 'base64')));
  } else await sleep(measure ? 300 : 3500);
  // (a window that is closed by hand says goodbye; one that is torn away would be a crash)
  await page.goto('about:blank').catch(() => {});
  await sleep(200);
  await ctx.close();
  return { ...r, why, disk: [diskBefore, onDisk(dir)] };
}

/** The first things a hand does. Times from the press. */
async function tries(page, kind, card) {
  const box = await page.locator('.viewport').boundingBox();
  const { widthPx: W, heightPx: H } = card.project.canvas, M = 44;
  const z = Math.min((box.width - 2 * M) / W, (box.height - 2 * M) / H);
  const at = (x, y) => [box.x + (box.width - W * z) / 2 + x * z, box.y + (box.height - H * z) / 2 + y * z];
  const until = (fn, arg) => page.waitForFunction(fn, arg, { polling: 'raf', timeout: 20000 }).then(() => page.evaluate(() => performance.now()), () => null);
  const begin = () => page.evaluate(() => { const P = window.__start; P.was = P.pics.at(-1).d; P.n = P.pics.length; return performance.now(); });
  const moved = () => { const P = window.__start; return P.pics.slice(P.n).some((p) => P.apart(p.d, P.was) > 6); };
  if (kind === 'empty') {
    const t0 = await begin();
    await page.keyboard.press('s');
    const t1 = await until(() => document.querySelector('.viewport.tool-shape'));
    const [x, y] = at(W * 0.5, H * 0.5);
    await page.mouse.move(x - 80, y - 80);
    const t2 = await begin();
    await page.mouse.down(); await page.mouse.move(x, y); await page.mouse.move(x + 80, y + 80); await page.mouse.up();
    const t3 = await until(moved);
    return { answers: t1 && Math.round(t1 - t0), drag: t3 && Math.round(t3 - t2) };
  }
  const star = card.project.layers.find((l) => l.name === 'Gold star')?.transform;
  if (!star) return {};
  const [x, y] = at(star.x, star.y);
  await page.mouse.move(x, y);
  const t0 = await begin();
  await page.mouse.down(); await page.mouse.up();
  const t1 = await until(() => document.querySelector('circle.vp-rot-pin'));
  const t2 = await begin();
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + 10 * i, y + 5 * i);
  const t3 = await until(moved);
  await page.mouse.up();
  return { answers: t1 && Math.round(t1 - t0), drag: t3 && Math.round(t3 - t2) };
}

// ------------------------------------------------------------------------------------------------ before the page

/** start.ps1's steps, one by one, without starting or stopping anything of the owner's: its own port, its own log folder. */
function helper() {
  const tree = path.resolve(opt('tree', path.join(HERE, '../../..')));
  const python = opt('python', path.join(tree, 'backend/.venv/Scripts/python.exe'));
  const out = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'start-steps.ps1'), '-Tree', tree, '-Python', python, '-Reps', String(REPS), '-Dist', opt('dist', '')], { encoding: 'utf8', maxBuffer: 1e8 });
  console.log(out);
}

// ------------------------------------------------------------------------------------------------ all of them

if (has('helper')) helper();
else {
  const COLS = ['html', 'js', 'paint', 'frame', 'app', 'note', 'pressed', 'shaders', 'kept', 'card', 'live', 'still', 'answers', 'drag', 'stop'];
  const results = {};
  console.log(`${NAME ? `${NAME}: ` : ''}${BASE}, processor x${CPU}, middle of ${REPS}, ms`);
  console.log(`${'start'.padEnd(18)}${COLS.map((c) => c.padStart(8)).join('')}`);
  for (const kind of CARDS) {
    const card = kind === 'empty' ? { project: { layers: [], assets: {}, canvas: { widthPx: 1500, heightPx: 2100 } }, pictures: [] } : cardRecord(kind);
    for (const how of STARTS) {
      const rows = [];
      let dir = null;
      const fresh = async () => { dir = mkdtempSync(path.join(tmpdir(), 'gluesday-start-')); await seed(dir, card); };
      try {
        if (how === 'second') {
          await fresh();
          for (let i = 0; i < 2; i++) { await start(dir, kind, card, false); await seed(dir, card); }
        }
        for (let i = 0; i < REPS; i++) {
          if (how === 'cold') await fresh();
          rows.push(await start(dir, kind, card, true, FILM && i === 0 ? path.join(FILM, `${kind}-${how}`) : ''));
          if (how === 'cold') rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
          else if (i < REPS - 1) await seed(dir, card);
        }
      } finally {
        if (dir) try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* the browser still lets go of it */ }
      }
      const mid = Object.fromEntries(COLS.map((c) => [c, median(rows.map((r) => r[c]))]));
      results[`${kind} ${how}`] = { mid, rows: rows.map(({ log, ...r }) => ({ ...r, log })) };
      console.log(`${`${kind} ${how}`.padEnd(18)}${COLS.map((c) => String(mid[c] ?? '-').padStart(8)).join('')}`);
      const r = rows.at(-1);
      console.log(`    stops: ${r.stops.filter((s) => s[1] >= 50).map(([s, d]) => `${d} at ${s}`).join(', ') || 'none'}`);
      console.log(`    drawing programs on disk: ${r.disk[0]} KB before, ${r.disk[1]} KB after (the browser is ended between starts)`);
      if (has('shaders')) r.log.forEach((l) => console.log(`    ${l}`));
      if (r.errors.length) console.log(`    page errors: ${r.errors.join(' | ')}`);
      for (const w of r.why ?? []) console.log(`    ${w.ms} ms at ${w.at}\n      in: ${w.whole.join('\n          ')}\n      self: ${w.self.join('\n          ')}`);
      if (OUT) writeFileSync(OUT, JSON.stringify({ name: NAME, base: BASE, cpu: CPU, results }, null, 1));
    }
  }
}
