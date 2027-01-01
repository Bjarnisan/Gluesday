#!/usr/bin/env node
/**
 * How long the page stands still in the work that goes on by itself or at one press: autosave, saving, opening, undo and redo, copy and
 * paste, a page of a folded card copied to another, the card that is given back after a crash. The card is src/project/__tests__/workedCard.ts (150 pieces, ten photos, a burnt and a
 * crumpled piece, 100 steps to undo; the same card every time).
 *
 *   node tests/perf/stops.mjs --base http://127.0.0.1:5173 [--reps 5] [--only save,open] [--parts] [--hot] [--draw] [--slow 4] [--browser <chromium>] [--json out.json]
 *   node tests/perf/stops.mjs --build [the same]
 *
 *   longest   the longest time in which the page could do nothing else (ms): a key or the pointer had to wait that long
 *   sum       all such times together, from 16 ms up (shorter than one picture on the screen, nobody sees it)
 *   over 50   how many of them were longer than 50 ms, and what they come to
 *   task      the longest single piece of work, where one is longer than 50 ms. The browser lets a real key in between two pieces of work, but
 *             not this script's timer: after a press it paints first, so a press and the painting after it count as one stop in "longest"
 *   picture   the longest time without a new picture on the screen (work in steps lets keys in, but the browser may put off painting for it)
 *   whole     from the press until the work was done, the pauses in it too
 * Each is the middle of --reps rounds. --parts: what the stops were made of (one more round, with the profiler running, so its numbers are
 * higher; first for the longest stop, then for all of them); --hot: the functions behind that too. --draw: the card is drawn as well (else the drawing, a graphics card's work, is left out, and
 * the small picture of a saved card is a fixed one). --slow 4: the page's thread runs at a quarter of its speed. No helper is needed: saved
 * cards stay in the page.
 * --base: a dev server, where React takes four to ten times as long as in the program itself. --build: the program as it is used, built into a
 * folder of its own that goes when the script ends, with the handles this script needs; no server needed.
 *
 * A stop is found with a timer that wants to run every 4 ms, with the urgency of a key press: when it comes late, the page stood still that
 * long. (A plain timer waits behind work that goes on after a pause, and would count many short steps as one long stop.)
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { built } from './built.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const REPS = +opt('reps', 5), ONLY = opt('only', '') ? opt('only').split(',') : null, OUT = opt('json', ''), DRAW = has('draw'), PARTS = has('parts') || has('hot');
const NAME = 'Worked on', COUNTS_FROM = 16, LONG = 50;

const own = has('build') ? await built() : null, BASE = String(own?.base ?? opt('base', 'http://127.0.0.1:5173')).replace(/\/$/, '');

/** In the page, before anything else: the timer that finds the stops, and the regular autosave put in our hands. */
const PROBE = () => {
  const S = (window.__S = { on: false, stops: [], from: 0 });
  let last = 0, shown = 0;
  const soon = () => void scheduler.postTask(beat, { priority: 'user-blocking', delay: 4 });
  const beat = () => {
    if (!S.on) return;
    const t = performance.now(), late = t - last - 4;
    if (late > 4) S.stops.push([last, late]);
    last = t;
    soon();
  };
  const paints = () => { if (!S.on) return; S.picture = Math.max(S.picture, performance.now() - shown); shown = performance.now(); requestAnimationFrame(paints); };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (S.from && e.startTime >= S.from - 5) S.task = Math.max(S.task, e.duration); }).observe({ type: 'longtask' });
  S.start = () => { S.task = 0; performance.mark('stops-from'); S.on = true; S.stops = []; S.picture = 0; S.from = last = shown = performance.now(); soon(); requestAnimationFrame(paints); };
  S.stop = () => { const t = performance.now(), late = t - last - 4; if (late > 4) S.stops.push([last, late]); S.on = false; performance.mark('stops-to'); return { stops: S.stops, picture: Math.max(S.picture, t - shown), whole: t - S.from }; };
  // (the autosave of every 20 seconds would come in the middle of something else: it runs when this script calls it)
  const own = window.setInterval;
  window.setInterval = function (fn, ms, ...rest) { if (ms === 20000) { window.__regular = fn; return 0; } return own.call(window, fn, ms, ...rest); };
};

const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: [...(DRAW ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--no-proxy-server', '--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.setDefaultTimeout(600000);
page.on('pageerror', (e) => console.log(`page error: ${e.message.slice(0, 300)}`));
await page.route('**/api/**', (r) => r.fulfill({ status: r.request().method() === 'GET' ? 503 : 200, contentType: 'application/json', body: '{}' }));
/**
 * The helper's saved cards, kept in the page: a card that goes out through the browser's tools stops the page for seconds, which no helper
 * does. The copy that a sent file costs is made here too.
 */
const HELPER = (name) => {
  const own = window.fetch.bind(window), later = (r) => new Promise((ok) => setTimeout(() => ok(r), 30)), json = (o) => later(new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  window.__saved = null;
  window.fetch = (url, init) => {
    const path = new URL(String(url?.url ?? url), location.href).pathname;
    if (path === '/api/projects') return json(window.__saved ? [{ name, updatedAt: 1.7e12, size: window.__saved.size }] : []);
    if (!path.startsWith('/api/projects/')) return own(url, init);
    if (init?.method === 'PUT') { window.__saved = new Blob([init.body]); return json({}); }
    return later(window.__saved ? new Response(window.__saved, { status: 200 }) : new Response('{}', { status: 404 }));
  };
};
await page.addInitScript(HELPER, NAME);
await page.addInitScript(PROBE);
await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
await page.goto(`${BASE}/?level=all`);
await page.waitForFunction(() => window.__store && window.__engine && window.__projectIO && window.__regular);
// (what covers the card while its programs are made takes the clicks)
await page.addStyleTag({ content: '.vp-warm { display: none !important; }' });
const undrawn = () => page.evaluate(async () => {
  window.__engine.frame = () => {};
  const c = new OffscreenCanvas(280, 400), g = c.getContext('2d');
  g.fillStyle = '#c33';
  g.fillRect(0, 0, 200, 300);
  const png = await c.convertToBlob({ type: 'image/png' });
  window.__engine.exportPng = async () => png;
});
if (!DRAW) await undrawn();
await page.evaluate(async () => {
  // ten photos of 12 megapixels, as a phone makes them (some 3 MB each): the same ones every time
  const { layWorkedCard, PHOTOS, seeded } = (window.__stopsParts?.card ?? await import('/src/project/__tests__/workedCard.ts'));
  const W = 4000, H = 3000, noise = new OffscreenCanvas(W / 5, H / 5), n = noise.getContext('2d'), photo = new OffscreenCanvas(W, H), p = photo.getContext('2d');
  window.__photos = [];
  for (const [i, id] of PHOTOS.entries()) {
    const rnd = seeded(100 + i), d = n.createImageData(W / 5, H / 5);
    for (let k = 0; k < d.data.length; k += 4) { const v = 90 + rnd() * 120; d.data[k] = v; d.data[k + 1] = v * 0.8 + 20 * i; d.data[k + 2] = v * 0.6; d.data[k + 3] = 255; }
    n.putImageData(d, 0, 0);
    p.imageSmoothingEnabled = false;
    p.drawImage(noise, 0, 0, W, H);
    window.__photos.push([id, await photo.convertToBlob({ type: 'image/jpeg', quality: 0.9 })]);
  }
  /** The card as it stands after its hundred steps, saved or not yet, the same at the beginning of every round. */
  window.__lay = async (savedName) => {
    const A = window.__projectIO.assets;
    A.clearAssets();
    for (const [id, blob] of window.__photos) A.registerAsset({ id, kind: 'source', name: id, mime: 'image/jpeg', width: W, height: H, createdAt: 0 }, blob);
    layWorkedCard(window.__store, { mime: 'image/jpeg', width: W, height: H }, savedName);
  };
  // (a piece that no tape holds: that one would not move)
  window.__edit = () => window.__store.getState().updateProject((d) => { d.layers.find((l) => l.id === 's149').transform.x += 5; }, { label: 'Move' });
});
// (its programs are being made, and half a minute after it stands the page makes its panes ready by itself: ui/panels/RightPanel.tsx)
await page.waitForTimeout(ONLY ? 20000 : 34000);
if (opt('slow', '')) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +opt('slow') });
const photos = await page.evaluate(() => window.__photos.reduce((n, [, b]) => n + b.size, 0));

const pause = (ms) => page.waitForTimeout(ms);
/** Nothing being cut, written or about to be written. */
const still = async () => {
  await page.waitForFunction(() => { const s = window.__projectIO.autosave.getAutosaveStats(); return !s.pending && !s.writing && !window.__engine.getStatus().building && !window.__store.getState().ui.busy; }, null, { polling: 100, timeout: 120000 }).catch(() => console.log('still busy'));
  await pause(500);
};
const frame = () => page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0))));
/** Until another autosave was written than the one there was when `known` was asked. */
let last = 0;
const known = async () => { last = await page.evaluate(() => window.__projectIO.autosave.getAutosaveStats().last?.at ?? 0); };
const written = async (act) => {
  if (act) await act();
  await page.waitForFunction((was) => { const s = window.__projectIO.autosave.getAutosaveStats(); return (s.last?.at ?? 0) > was && !s.writing; }, last, { polling: 50, timeout: 60000 });
};
const pick = (n) => page.evaluate((n) => { const s = window.__store.getState(), l = s.project.layers; s.select(n ? l.slice(-n).map((x) => x.id) : []); document.activeElement?.blur?.(); }, n);
const lay = async (savedName = NAME) => { await page.evaluate((n) => window.__lay(n), savedName); };
const edit = () => page.evaluate(() => window.__edit());

/** name, what is made ready (not counted), what is counted. */
const JOBS = [
  ['autosave after a change', async () => { await known(); await edit(); await pause(1200); }, () => written()],
  ['regular autosave, a change', async () => { await known(); await edit(); await pause(800); }, () => written(() => page.evaluate(() => void window.__regular()))],
  ['regular autosave, nothing new', null, async () => { await page.evaluate(() => void window.__regular()); await pause(300); }],
  ['Ctrl+S', async () => { await edit(); }, async () => {
    await page.keyboard.press('Control+s');
    await page.waitForFunction(() => !window.__store.getState().dirty && !window.__store.getState().ui.busy, null, { polling: 50 });
    await page.waitForFunction(() => { const s = window.__projectIO.autosave.getAutosaveStats(); return !s.writing; }, null, { polling: 50 });
    await pause(200);
  }],
  ['open the saved card', null, async () => {
    await page.evaluate((n) => window.__projectIO.io.loadProjectFromBackend(n, { skipConfirm: true }), NAME);
    await pause(400);
  }],
  ['first autosave after opening', async () => {
    // (none of its photos in the browser's storage yet)
    await page.evaluate(() => window.__projectIO.idb.writeBatch({ deleteBlobs: window.__photos.map(([id]) => id) }));
    await known();
    await edit();
    await pause(1200);
  }, () => written()],
  ['undo, ten steps', async () => { await pick(0); }, async () => { for (let i = 0; i < 10; i++) { await page.keyboard.press('Control+z'); await frame(); await pause(60); } }],
  ['redo, ten steps', null, async () => { for (let i = 0; i < 10; i++) { await page.keyboard.press('Control+y'); await frame(); await pause(60); } }],
  ['copy 20 pieces', () => pick(20), async () => { await page.keyboard.press('Control+c'); await frame(); await pause(200); }],
  ['paste 20 pieces', null, async () => { await page.keyboard.press('Control+v'); await frame(); await pause(300); }],
  ['copy a page', async () => {
    await lay();
    await page.evaluate(async () => { (window.__stopsParts?.pages ?? await import('/src/ui/pages/pageOps.ts')).fold('side'); });
    await pick(1000);
  }, async () => { await page.evaluate(async () => void (window.__stopsParts?.pages ?? await import('/src/ui/pages/pageOps.ts')).sendSelection('inside-right', true)); await frame(); await pause(300); }],
  ['turn to that page', null, async () => { await page.evaluate(async () => (window.__stopsParts?.pages ?? await import('/src/ui/pages/pageOps.ts')).showPage('inside-right')); await frame(); await pause(300); }],
];
/** The last job: the card that a window left unsaved when it was killed is given back at the next start. It needs a new page each time. */
const BACK = ['restore after a crash', null, async () => { await page.evaluate(() => window.__projectIO.autosave.restoreRecoveryNow('recovery')); await pause(400); }];
const run = ONLY ? JOBS.filter(([n]) => ONLY.some((o) => n.toLowerCase().includes(o.toLowerCase()))) : JOBS;
// (some need what another does first: a saved card, a copy)
for (const [name, first] of [['first autosave after opening', 'open the saved card'], ['open the saved card', 'Ctrl+S'], ['redo, ten steps', 'undo, ten steps'], ['paste 20 pieces', 'copy 20 pieces'], ['turn to that page', 'copy a page']]) {
  const at = run.findIndex(([n]) => n === name);
  if (at >= 0 && !run.some(([n]) => n === first)) run.splice(at, 0, JOBS.find(([n]) => n === first));
}

/**
 * What a stop is made of: the innermost of these functions that was at work. The rest is told by its folder.
 * (path of the file, name of the function; the first that fits)
 */
const MADE_OF = [
  [/fflate/, null, 'packing and unpacking (zip)'],
  [/project\/idb|project\/autosave/, /writeTimed|writeOnHide|put/, 'handing the card to the browser’s storage (a copy of all of it)'],
  [/project\/history\/(diff|format|trim)|project\/history\/(file|record)/, /encode|side|step|diff|trim|assemble|plan|fnv|djb|hash|utf8|needs/i, 'undo steps worked out and written'],
  [/project\/history/, null, 'undo steps read'],
  [/project\/zip/, /normalize|sanitize|read|merge|kindDefaults/i, 'the card checked as it is read'],
  [/project\/zip/, null, 'the card written as text, its file put together and looked over'],
  [/assets\/cleanImage/, null, 'photos looked over for camera notes'],
  [/crumple|burn/, null, 'burnt and crumpled'],
  [/react-dom|react\/|scheduler|jsx/, null, 'the panels (React)'],
  [/src\/ui/, null, 'the panels (React)'],
  [/immer/, null, 'the change itself (immer)'],
  [/src\/state|zustand/, null, 'the store'],
  [/src\/desk/, null, 'the desk round the card'],
  [/src\/fonts/, null, 'letters drawn, to be cut'],
  [/src\/(engine|build|render|three|cut|glue|craftbox|geometry)/, null, 'the engine: what must be cut anew'],
];
/** The browser's own work (drawing excepted), by the names it gives it. */
const OWN = [[/^(UpdateLayoutTree|Layout|PrePaint|Paint|Layerize|UpdateLayer|UpdateLayerTree|Commit|IntersectionObserverController::computeIntersections|HitTest)$/, 'the browser: laying out and painting the panels'], [/GC/, 'memory cleared up']];
/** From a trace of the browser: every task of the page's thread that was a stop, and the functions that ran in it. */
function madeOf(trace) {
  const events = JSON.parse(trace.toString()).traceEvents, main = events.find((e) => e.name === 'thread_name' && e.args.name === 'CrRendererMain' && events.some((o) => o.pid === e.pid && o.tid === e.tid && o.name === 'FunctionCall'));
  const when = (name) => events.find((e) => e.name === name)?.ts ?? 0;
  const here = events.filter((e) => e.pid === main?.pid && e.tid === main?.tid && e.ph === 'X'), tasks = here.filter((e) => /RunTask$/.test(e.name) && e.dur >= COUNTS_FROM * 1000 && e.ts > when('stops-from') && e.ts < when('stops-to')), native = OWN.map(([name, label]) => [here.filter((e) => name.test(e.name)), label]);
  const by = new Map(), up = new Map(), parts = new Map(), hot = new Map(), one = { parts: new Map(), hot: new Map() }, worst = tasks.reduce((a, e) => (e.dur > (a?.dur ?? 0) ? e : a), null), put = (m, k, ms) => m.set(k, (m.get(k) ?? 0) + ms), within = (list, t) => list.find((e) => t >= e.ts && t < e.ts + e.dur);
  // (the workers have profiles of their own)
  const mine = events.find((e) => e.name === 'Profile' && e.pid === main?.pid && e.tid === main?.tid);
  let t = mine?.args.data.startTime ?? 0;
  for (const e of events.filter((e) => e.name === 'ProfileChunk' && e.pid === mine?.pid && e.id === mine?.id)) {
    const { cpuProfile, timeDeltas = [] } = e.args.data;
    for (const n of cpuProfile?.nodes ?? []) { by.set(n.id, n); if (n.parent) up.set(n.id, n.parent); }
    (cpuProfile?.samples ?? []).forEach((id, i) => {
      const was = t;
      t += timeDeltas[i];
      const task = within(tasks, t);
      if (!task) return;
      const ms = Math.min(t - was, t - task.ts) / 1000, own = by.get(id).callFrame, had = new Set();
      let part = own.functionName === '(garbage collector)' ? 'memory cleared up' : (native.find(([list]) => within(list, t))?.[1] ?? null);
      for (let n = id; n !== undefined; n = up.get(n)) {
        const f = by.get(n).callFrame, url = (f.url ?? '').replace(/\?.*/, '');
        if (!part && url) part = MADE_OF.find(([u, name]) => u.test(url) && (!name || name.test(f.functionName)))?.[2] ?? null;
        const k = `${f.functionName || '(anonymous)'} ${url.replace(/^.*\/(src|node_modules)\//, '')}:${(f.lineNumber ?? 0) + 1}`;
        if (!had.has(k) && !/^\((root|program|idle)/.test(k)) { had.add(k); put(hot, k, ms); if (task === worst) put(one.hot, k, ms); }
      }
      put(parts, part ?? 'the browser itself, and the rest', ms);
      if (task === worst) put(one.parts, part ?? 'the browser itself, and the rest', ms);
    });
  }
  // (and the browser's own steps, each with what it called)
  for (const e of here) if (/^(UpdateLayoutTree|Layout|PrePaint|Paint|Layerize|UpdateLayer|Commit|HitTest)$/.test(e.name) && within(tasks, e.ts)) { put(hot, `browser: ${e.name}`, e.dur / 1000); if (within([worst], e.ts)) put(one.hot, `browser: ${e.name}`, e.dur / 1000); }
  return { parts, hot, one };
}
const most = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).filter(([, ms]) => ms >= 1);

const back = !ONLY || ONLY.some((o) => BACK[0].includes(o.toLowerCase()));
const seen = Object.fromEntries([...run, BACK].map(([n]) => [n, []])), made = {};
/** Does a job and keeps what it cost. The first round warms up; in the last (--parts) it is looked at. */
async function count([name, , act], r) {
  const look = r > REPS;
  if (look) await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'toplevel', 'disabled-by-default-v8.cpu_profiler', 'v8', 'blink.user_timing'] });
  await page.evaluate(() => window.__S.start());
  await act().catch((e) => { throw new Error(`${name}: ${e.message}`); });
  // (the browser tells of a long task a little later)
  const { stops, picture, whole, task } = await page.evaluate(async () => { const r = window.__S.stop(); await new Promise((ok) => setTimeout(ok, 60)); return { ...r, task: window.__S.task }; });
  if (look) made[name] = madeOf(await browser.stopTracing());
  else if (r) seen[name].push({ longest: Math.max(0, ...stops.map(([, ms]) => ms)), sum: stops.reduce((n, [, ms]) => n + (ms >= COUNTS_FROM ? ms : 0), 0), count: stops.filter(([, ms]) => ms > LONG).length, long: stops.reduce((n, [, ms]) => n + (ms > LONG ? ms : 0), 0), picture, whole, task });
}
for (let r = 0; r <= REPS + (PARTS ? 1 : 0) && run.length; r++) {
  await lay();
  await still();
  for (const job of run) {
    const [name, ready] = job;
    if (!/autosave/.test(name) || !ready || /^first/.test(name)) await still();
    if (ready) await ready();
    if (!/autosave/.test(name)) await pause(300);
    await count(job, r);
  }
}
const saved = await page.evaluate(() => window.__saved?.size ?? 0);
if (back) {
  await lay();
  await still();
  for (let r = 0; r <= REPS + (PARTS ? 1 : 0); r++) {
    // (the window that was is gone, its card not saved: the page that comes after it offers it)
    await page.reload();
    await page.waitForFunction(() => window.__store && window.__engine && window.__projectIO && window.__regular);
    if (!DRAW) await undrawn();
    await page.waitForFunction(async () => !!(await window.__projectIO.autosave.getRecoveryInfo()), null, { polling: 300, timeout: 30000 });
    await pause(8000);
    await count(BACK, r);
    await still();
  }
}
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
const table = (back ? [...run, BACK] : run).map(([name]) => ({ name, ...Object.fromEntries(['longest', 'sum', 'count', 'long', 'task', 'picture', 'whole'].map((k) => [k, Math.round(mid(seen[name].map((c) => c[k])))])), ...(made[name] ? { parts: most(made[name].parts, 9).map(([k, ms]) => [k, Math.round(made[name].one.parts.get(k) ?? 0), Math.round(ms)]) } : {}) }));
console.log(`\nten photos of ${(photos / 1e6).toFixed(0)} MB together${saved ? `, the saved card ${(saved / 1e6).toFixed(1)} MB` : ''}; the middle of ${REPS} rounds, ms\n`);
console.log(`${'what'.padEnd(32)}${['longest', 'sum', 'over 50', 'task', 'picture', 'whole'].map((h) => h.padStart(12)).join('')}`);
for (const t of table) {
  console.log(t.name.padEnd(32) + [t.longest, t.sum, t.count ? `${t.count}: ${t.long}` : '-', t.task || '-', t.picture, t.whole].map((v) => String(v).padStart(12)).join(''));
  for (const [k, one, ms] of t.parts ?? []) console.log(`${''.padEnd(32)}${String(one).padStart(12)}${String(ms).padStart(12)}   ${k}`);
  if (has('hot')) for (const [k, ms] of most(made[t.name].hot, 60)) console.log(`${''.padEnd(32)}${String(Math.round(made[t.name].one.hot.get(k) ?? 0)).padStart(12)}${String(Math.round(ms)).padStart(12)}      ${k}`);
}
if (OUT) writeFileSync(OUT, JSON.stringify(table, null, 1));
await browser.close();
await own?.end();
process.exit(0);
