#!/usr/bin/env node
/**
 * What the page itself does (React, the store, the lists; not the drawing) on a card of 150 pieces, for a pick, a drag, an undo, a setting:
 *   draws    components drawn anew (counted in React's own tree at every commit), and how many of them are rows of the Layers list
 *   subs     subscriptions of the card's store and of the small ones that ran
 *   edit ms  the change itself (the store's recipe, the marks a moved piece leaves); store ms the time all subscriptions took (the engine's
 *            and the autosave's among them); react ms the time the components took to draw
 *
 *   node tests/perf/pagework.mjs --base http://127.0.0.1:5173 [--reps 5] [--names] [--hot] [--only drag] [--most 30] [--browser <chromium>] [--json out.json]
 *
 * Needs the dev server (React counts its times only there; the card is src/ui/panels/__tests__/crowdedCard.ts). No graphics card needed: once the
 * card stands, nothing is drawn any more, so that the drawing does not come between. Times are the middle of --reps rounds. --names: the
 * components that were drawn anew most; --hot: the functions the thread spent its time in (CDP profile, one round).
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const BASE = String(opt('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), REPS = +opt('reps', 5), ONLY = opt('only', '') ? opt('only').split(',') : null, OUT = opt('json', '');

/** In the page, before anything else: counts every commit of React and every run of a store's subscriptions. */
const PROBE = () => {
  const C = (window.__C = { on: false });
  C.reset = () => Object.assign(C, { on: true, draws: 0, rows: 0, names: {}, subs: 0, editMs: 0, storeMs: 0, reactMs: 0, commits: 0 });
  C.reset();
  C.on = false;
  const nameOf = (f) => { const t = f.type?.type ?? f.type?.render ?? f.type; return t?.displayName || t?.name || '?'; };
  // (14, a memo with a rule of its own, stands above the component it wraps: only that one is counted)
  const COMPONENTS = new Set([0, 1, 11, 15]);
  const drew = (f) => {
    if (!COMPONENTS.has(f.tag)) return;
    const n = nameOf(f);
    C.draws++;
    if (n === 'LayerRow' || n === 'GroupRow') C.rows++;
    C.names[n] = (C.names[n] ?? 0) + 1;
  };
  const made = (f) => { for (; f; f = f.sibling) { drew(f); made(f.child); } };
  const changed = (f, was) => {
    if (f.flags & 1) drew(f);
    if (f.child === was.child) return;
    for (let c = f.child; c; c = c.sibling) {
      if (c.alternate) { if (c !== was.child) changed(c, c.alternate); }
      else { drew(c); made(c.child); }
    }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers: new Map(), supportsFiber: true, inject: () => 1, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    onCommitFiberRoot(_id, root) {
      if (!C.on) return;
      C.commits++;
      C.reactMs += root.current.actualDuration ?? 0;
      if (root.current.alternate) changed(root.current, root.current.alternate);
    },
  };
  // (a zustand store tells its listeners with Set.forEach: the one place every subscription goes through)
  const own = Set.prototype.forEach;
  Set.prototype.forEach = function (fn, self) {
    if (!C.on || !this.size || !/^\(?listener\)? => listener\(state/.test(Function.prototype.toString.call(fn))) return own.call(this, fn, self);
    C.subs += this.size;
    const t = performance.now(), out = own.call(this, fn, self);
    C.storeMs += performance.now() - t;
    return out;
  };
};

const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
page.setDefaultTimeout(600000);
page.on('pageerror', (e) => console.log(`page error: ${e.message.slice(0, 300)}`));
await page.route('**/api/**', (r) => r.fulfill({ status: r.request().method() === 'GET' ? 503 : 200, contentType: 'application/json', body: '{}' }));
await page.addInitScript(PROBE);
await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
await page.goto(`${BASE}/?level=all`);
await page.waitForFunction(() => window.__store && window.__engine);
await page.evaluate(async () => {
  // (from here on nothing is drawn or built: only the page is looked at)
  window.__engine.frame = () => {};
  const { crowdedCard } = await import('/src/ui/panels/__tests__/crowdedCard.ts');
  window.__store.getState().setProject(crowdedCard(), { savedName: 'Crowded' });
  // (the edits themselves, without what they tell)
  const C = window.__C, wrapped = {};
  for (const k of ['updateProject', 'undo', 'redo', 'select']) {
    const own = window.__store.getState()[k];
    wrapped[k] = (...a) => { const t = performance.now(), told = C.storeMs; try { return own(...a); } finally { C.editMs += performance.now() - t - (C.storeMs - told); } };
  }
  window.__store.setState(wrapped);
});
await page.waitForSelector('.lp-row[data-node-id="s149"]', { state: 'attached' });

const pause = (ms = 350) => page.waitForTimeout(ms);
// every pane on the right once, and the half minute after which the page makes them ready by itself (ui/panels/RightPanel.tsx)
for (const t of ['style', 'scene', 'assets', 'references', 'history', 'layers']) { await page.evaluate((t) => window.__store.getState().setUi({ rightTab: t }), t); await pause(800); }
await pause(32000);
/** Until no piece is being cut any more. */
const still = () => page.waitForFunction(() => { const s = window.__engine.getStatus(); return !s.building; }, null, { polling: 100, timeout: 60000 }).catch(() => console.log('still cutting'));
const rowClick = (id) => page.evaluate((id) => document.querySelector(`.lp-row[data-node-id="${id}"]`).click(), id);
const key = (k) => page.keyboard.press(k);
const at = (id) => page.evaluate((id) => {
  const { ui, project } = window.__store.getState(), t = project.layers.find((l) => l.id === id).transform, r = document.querySelector('.vp-wrap, .viewport, [data-testid="viewport"]')?.getBoundingClientRect() ?? window.__engine.canvas.getBoundingClientRect();
  return [r.left + ui.panX + t.x * ui.zoom, r.top + ui.panY + t.y * ui.zoom];
}, id);
let from = null;
const slider = async (label, tab) => {
  await page.evaluate((t) => window.__store.getState().setUi({ rightTab: t }), tab);
  await pause(600);
  return page.locator(`input[type="range"][aria-label="${label}"]:visible, label:has-text("${label}") input[type="range"]:visible`).first();
};

/** name, what is made ready (not counted), what is counted. */
const JOBS = [
  ['one picked', async () => { await page.evaluate(() => { window.__store.getState().select([]); document.querySelector('.lp-tree').scrollTop = 0; }); await page.waitForSelector('.lp-row[data-node-id="s149"]'); }, () => rowClick('s149')],
  ['another picked', () => rowClick('s149'), () => rowClick('s148')],
  ['drag, 60 steps', async () => {
    await page.evaluate(() => window.__store.getState().select(['s149']));
    await pause();
    from = await at('s149');
    await page.mouse.move(from[0], from[1]);
    await page.mouse.down();
    await pause();
  }, async () => {
    for (let i = 1; i <= 60; i++) { await page.mouse.move(from[0] + i * 1.5, from[1] - i); await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => ok()))); }
  }],
  ['let go', null, () => page.mouse.up()],
  ['undo', null, () => page.evaluate(() => window.__store.getState().undo())],
  ['redo', null, () => page.evaluate(() => window.__store.getState().redo())],
  ['slider, 10 steps', async () => {
    await page.evaluate(() => { window.__store.getState().undo(); window.__store.getState().select(['s149']); });
    await pause();
    await (await slider('Skill', 'layers')).focus();
    await pause();
  }, async () => { for (let i = 0; i < 10; i++) { await key('ArrowRight'); await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => ok()))); } }],
  ['ten keys in a word', async () => { await page.evaluate(() => window.__store.getState().select(['s138'])); await pause(600); await page.click('.rp-props textarea'); await key('Control+End'); await key('e'); await pause(1200); }, async () => { for (let i = 0; i < 10; i++) { await key('abcdehn'[i % 7]); await pause(100); } }],
  // (its row is whole only in and near sight: ui/panels/listWindow.ts)
  ['group folded', async () => { await page.evaluate(() => document.querySelector('.lp-tree [data-node-id="g1"]').scrollIntoView({ block: 'center' })); await page.waitForSelector('.lp-row[data-node-id="g1"] .lp-cell-caret button'); }, () => page.evaluate(() => document.querySelector('.lp-row[data-node-id="g1"] .lp-cell-caret button').click())],
  ['group unfolded', null, () => page.evaluate(() => document.querySelector('.lp-row[data-node-id="g1"] .lp-cell-caret button').click())],
  ['skill of the card', async () => { await page.evaluate(() => window.__store.getState().select([])); await slider('Skill', 'style'); }, () => page.evaluate(async () => (await import('/src/state/pieceDefaults.ts')).setPieceDefault('skill', window.__store.getState().project.pieceDefaults?.skill === 0.8 ? 0.3 : 0.8))],
  ['the same, list seen', async () => { await page.evaluate(() => window.__store.getState().setUi({ rightTab: 'layers' })); await pause(600); }, () => page.evaluate(async () => (await import('/src/state/pieceDefaults.ts')).setPieceDefault('skill', window.__store.getState().project.pieceDefaults?.skill === 0.8 ? 0.3 : 0.8))],
];
// (--only: these alone; what is dragged is let go too)
if (ONLY) { const some = JOBS.filter(([n]) => ONLY.some((o) => n.includes(o)) || (n === 'let go' && ONLY.some((o) => 'drag, 60 steps'.includes(o)))); JOBS.length = 0; JOBS.push(...some); }
const cdp = has('hot') ? await page.context().newCDPSession(page) : null;
if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 }); }
const seen = Object.fromEntries(JOBS.map(([n]) => [n, []]));
for (let r = 0; r <= (cdp ? 1 : REPS); r++) {
  for (const [name, ready, act] of JOBS) {
    if (ready) await ready();
    if (!name.startsWith('drag') && name !== 'let go') await still();
    await pause();
    const hot = cdp && r === 1;
    if (hot) await cdp.send('Profiler.start');
    await page.evaluate(() => window.__C.reset());
    await act();
    await pause(500);
    const c = await page.evaluate(() => { window.__C.on = false; const { draws, rows, names, subs, editMs, storeMs, reactMs, commits } = window.__C; return { draws, rows, names, subs, editMs, storeMs, reactMs, commits }; });
    if (r) seen[name].push(c); // (the first round warms up)
    if (hot) {
      // (own time, and with all it called; React's and the browser's own functions are left out of the second)
      const { profile } = await cdp.send('Profiler.stop'), self = new Map(), total = new Map(), told = new Map(), by = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map();
      for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
      const label = (id) => { const f = by.get(id).callFrame; return `${f.functionName || '(anonymous)'} ${f.url.replace(/^.*\/(src|node_modules)\//, '').replace(/\?.*/, '')}:${f.lineNumber + 1}`; };
      const put = (m, k, ms) => m.set(k, (m.get(k) ?? 0) + ms);
      profile.samples.forEach((id, i) => {
        const ms = profile.timeDeltas[i] / 1000, had = new Set();
        put(self, label(id), ms);
        for (let n = id; n !== undefined; n = up.get(n)) {
          const k = label(n);
          if (k.startsWith('Set.forEach')) for (const f of had) if (/\.tsx?:/.test(f)) put(told, f, ms);
          if (!had.has(k)) { had.add(k); if (/\.tsx?:/.test(k)) put(total, k, ms); }
        }
      });
      const most = (m) => [...m].filter(([k]) => !/^\((idle|program|garbage|root)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, +opt("most", 30)).map(([k, ms]) => `  ${ms.toFixed(1).padStart(7)} ms  ${k}`).join('\n');
      console.log(`\n${name}: own time\n${most(self)}\n${name}: with what it called\n${most(total)}\n${name}: in the subscriptions, with what they called\n${most(told)}`);
    }
  }
}
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
const table = JOBS.map(([name]) => ({ name, ...Object.fromEntries(['draws', 'rows', 'subs', 'commits', 'editMs', 'storeMs', 'reactMs'].map((k) => [k, +mid(seen[name].map((c) => c[k])).toFixed(1)])), names: seen[name].at(-1).names }));
console.log(`\n${'what'.padEnd(22)}${['draws', 'rows', 'subs', 'commits', 'edit ms', 'store ms', 'react ms'].map((h) => h.padStart(10)).join('')}`);
for (const t of table) {
  console.log(t.name.padEnd(22) + [t.draws, t.rows, t.subs, t.commits, t.editMs, t.storeMs, t.reactMs].map((v) => String(v).padStart(10)).join(''));
  if (has('names')) console.log('    ' + Object.entries(t.names).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n, c]) => `${n} ${c}`).join(', '));
}
if (OUT) writeFileSync(OUT, JSON.stringify(table, null, 1));
await browser.close();
