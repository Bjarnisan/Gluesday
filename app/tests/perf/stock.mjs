#!/usr/bin/env node
/**
 * How long everyday actions hold a person up, done with the real mouse and keys on a test build (docs/SPEED_ACTIONS.md).
 *
 *   node tests/perf/stock.mjs --base http://127.0.0.1:5277 [--card ordinary|crowded|threads] [--cpu 4] [--only "pick another|drag"]
 *                             [--reps 5] [--out rows.jsonl] [--shots dir] [--list]
 *
 * ms, one number per repetition:
 *   seen   from the press to the next picture on the screen, as the browser itself measures it (Event Timing; clicks and keys; "-": under 16)
 *   card   until the card's picture changes
 *   piece  until a new piece is in the card's picture
 *   panel  until the properties on the right have changed
 *   right  until nothing changes any more
 *   stop   the longest task of the page's thread (under 50 shows as 0)
 *   gap    the longest time between two pictures
 * A drag or a drawn line gives two rows: while it is moved (from the first move), and, with a +, from the release.
 *
 * ordinary: the demo card. crowded: with 26 more pieces. threads: with two strands of hot glue, the gold star on one.
 * --cpu slows the page's thread, not the workers and not the graphics card. To compare two builds, run them in turn.
 */
import { chromium } from 'playwright-core';
import { appendFileSync } from 'node:fs';

const opt = (k, d = '') => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = opt('base', 'http://127.0.0.1:5173').replace(/\/$/, ''), CPU = +opt('cpu', 1), KIND = opt('card', 'ordinary'), ONLY = opt('only').split('|').filter(Boolean), REPS = +opt('reps', 5), OUT = opt('out'), SHOTS = opt('shots');

/** In the page: what changed when, and how long the thread was held. */
const PROBE = () => {
  const P = (window.__p = { on: false, t0: 0, up: 0, arm: '', tasks: [], inputs: [], changes: [], gaps: [], last: null, lastAny: 0, pending: 0, frames: 0, seen: [], keep: new Set() });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) P.tasks.push([e.startTime, e.duration]); }).observe({ type: 'longtask' });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) P.inputs.push([e.name, e.startTime, e.duration]); }).observe({ type: 'event', durationThreshold: 16 });
  // (a message sent from a frame comes right after it; a timer would wait behind whatever the page does next)
  const painted = (fn) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); fn(performance.now()); }; c.port2.postMessage(0); });
  const note = (t, what) => { P.lastAny = Math.max(P.lastAny, t); if (P.on && P.t0 && t >= P.t0) P.changes.push([t, what]); };
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'drop'])
    window.addEventListener(type, (e) => {
      if (!P.on) return;
      const t = Math.min(e.timeStamp, performance.now());
      if (!P.t0 && P.arm === type) P.t0 = t;
      if (type === 'pointerup') P.up = t;
    }, true);
  const off = new OffscreenCanvas(480, 300).getContext('2d', { willReadFrequently: true });
  const hash = (bmp) => { off.clearRect(0, 0, 480, 300); off.drawImage(bmp, 0, 0); const d = new Uint32Array(off.getImageData(0, 0, 480, 300).data.buffer); let h = 2166136261; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619); return h; };
  P.watch = () => {
    new MutationObserver((l) => { const panel = l.some((m) => (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest?.('.rp-props')); painted((t) => note(t, panel ? 'panel' : 'page')); }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    // (each picture of the card is copied on the graphics card and only compared once the action is over: reading it back holds the page up)
    window.__engine.onFrame(() => {
      const c = window.__engine.canvas;
      if (!c) return;
      P.frames++; P.pending++;
      const during = P.on && P.t0;
      const ls = window.__store.getState().project.layers, laid = during && ls.length > P.layers && window.__engine.builder.latest(ls.at(-1).id);
      createImageBitmap(c, { resizeWidth: 480, resizeHeight: 300, resizeQuality: 'medium' }).then((bmp) => {
        const t = performance.now();
        P.pending--; note(t, 'card'); if (laid) note(t, 'piece');
        if (during && P.seen.length < 400) P.seen.push([t, bmp]); else if (P.last && !P.keep.has(P.last)) P.last.close();
        P.last = bmp; if (P.on) P.keep.add(bmp);
      }, () => P.pending--);
    });
  };
  P.start = (arm) => {
    Object.assign(P, { layers: window.__store?.getState().project.layers.length ?? 0, base: P.last, seen: [], keep: new Set([P.last]), on: true, arm, t0: 0, up: 0, changes: [], gaps: [], inputs: [] });
    let was = 0;
    const tick = (t) => { if (!P.on) return; if (P.t0 && was) P.gaps.push([was, t - was]); was = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  P.busy = () => { const s = window.__engine.getStatus(); return !!(s.warming || window.__engine.pendingMode || s.building > 0 || s.finishing || P.pending > 0 || window.__store.getState().ui.busy); };
  P.settle = (quiet, most) => new Promise((done) => {
    const from = performance.now(); let since = from;
    const tick = () => { const now = performance.now(); if (P.busy()) since = now; else if (now - Math.max(since, P.lastAny) > quiet) return done(true); if (now - from > most) return done(false); setTimeout(tick, 50); };
    tick();
  });
  P.stop = () => {
    P.on = false;
    if (P.base && P.seen.length) { const was = hash(P.base), at = P.seen.find((s) => hash(s[1]) !== was)?.[0] ?? Infinity; P.changes = P.changes.filter((c) => c[1] !== 'card' || c[0] >= at); }
    for (const s of P.seen) if (s[1] !== P.last) s[1].close();
    P.keep = new Set([P.last]);
    const press = P.inputs.find((e) => e[0] === P.arm && Math.abs(e[1] - P.t0) < 2);
    const part = (a, b) => {
      const ch = P.changes.filter((c) => c[0] >= a && c[0] <= b), first = (k) => { const c = ch.find((x) => x[1] === k); return c ? Math.round(c[0] - a) : null; };
      const over = (l) => Math.round(Math.max(0, ...l.filter((k) => k[0] + k[1] > a && k[0] < b).map((k) => k[1])));
      return { card: first('card'), piece: first('piece'), panel: first('panel'), right: ch.length ? Math.round(ch.at(-1)[0] - a) : 0, stop: over(P.tasks), gap: over(P.gaps) };
    };
    const all = { ...part(P.t0, Infinity), seen: press ? Math.round(press[2]) : null };
    return P.up && P.arm === 'pointermove' ? [part(P.t0, P.up), part(P.up, Infinity)] : [all];
  };
};

if (process.argv.includes('--list')) { console.log(Object.keys(actions()).join('\n')); process.exit(); }
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
let page, context, photo = false;
const S = (fn, arg) => page.evaluate(fn, arg), wait = (ms) => page.waitForTimeout(ms);
const settle = (quiet = 1000, most = 120000) => S(([q, m]) => window.__p.settle(q, m), [quiet, most]);

function crowd() {
  const S = window.__store, p = structuredClone(S.getState().project), W = p.canvas.widthPx, H = p.canvas.heightPx;
  const like = p.layers.filter((l) => l.kind === 'shape'), words = p.layers.filter((l) => l.kind === 'text');
  const add = (from, id, x, y, scale, rotation) => { const l = structuredClone(from); Object.assign(l, { id, seed: (l.seed + 977 * p.layers.length) >>> 0 }); l.transform = { ...l.transform, x, y, scale, rotation }; p.layers.push(l); };
  for (let i = 0; i < 24; i++) add(like[i % like.length], `crowd_s${i}`, W * (0.12 + 0.15 * (i % 6)), H * (0.1 + 0.19 * Math.floor(i / 6)), 0.35, (i % 7) * 0.13);
  for (let i = 0; i < 2; i++) add(words[i % words.length], `crowd_t${i}`, W / 2, H * (0.3 + 0.4 * i), 0.8, 0);
  S.getState().setProject(p, { resetHistory: true });
}
function threads() {
  const S = window.__store, p = structuredClone(S.getState().project), k = p.canvas.dpi / 25.4, star = p.layers.find((l) => l.name === 'Gold star'), { x, y } = star.transform;
  const strand = (id, seed, a, b) => ({ id, kind: 'glue', name: 'Hot glue', visible: true, locked: false, transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false }, elevationMm: 0, opacity: 1, look: {}, seed, handV: 2, glue: 'hot-glue', strokes: [{ widthMm: 5, points: [a, b] }] });
  p.layers.splice(p.layers.indexOf(star), 0, strand('thread_1', 7201, [x - 11 * k, y - 2 * k], [x + 11 * k, y + 3 * k]));
  p.layers.push(strand('thread_2', 7202, [p.canvas.widthPx * 0.2, p.canvas.heightPx * 0.78], [p.canvas.widthPx * 0.2 + 22 * k, p.canvas.heightPx * 0.78 + 4 * k]));
  S.getState().setProject(p, { resetHistory: true });
}
async function open(settled = true) {
  await context?.close();
  photo = false;
  context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => console.log(`page error: ${e.message.slice(0, 200)}`));
  const cdp = await context.newCDPSession(page), slow = () => (CPU > 1 ? cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU }) : null);
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.addInitScript(PROBE);
  if (!settled) await slow();
  await page.goto(`${BASE}/?demo=1&ids=fixed&level=all`);
  await page.waitForFunction(() => window.__engine && window.__store && window.__store.getState().project.layers.length >= 7, null, { polling: 20 });
  if (settled) { await S(() => window.__p.watch()); await settle(2000); }
  if (KIND === 'crowded') await S(crowd);
  else if (KIND === 'threads') await S(threads);
  if (settled) { await settle(3000); await slow(); }
}

async function timed(arm, act) {
  await S((arm) => window.__p.start(arm), arm);
  await act();
  const calm = await settle();
  if (!calm) console.log('  not at rest after two minutes');
  return S(() => window.__p.stop());
}
const click = async (xy, button = 'left') => { await page.mouse.move(...xy); await settle(500); return timed('pointerdown', async () => { await page.mouse.down({ button }); await wait(40); await page.mouse.up({ button }); }); };
async function gesture(from, points, step = 16) {
  await page.mouse.move(...from); await settle(500);
  await page.mouse.down(); await wait(120);
  return timed('pointermove', async () => { for (const p of points) { await page.mouse.move(...p); await wait(step); } await wait(100); await page.mouse.up(); });
}

/** The actions by name: each leaves the clock's rows, or false when what was asked did not happen. */
function actions() {
  const ui = (patch) => S((patch) => window.__store.getState().setUi(patch), patch), select = (ids) => S((ids) => window.__store.getState().select(ids), ids), picked = () => S(() => window.__store.getState().selection.join());
  const spot = (id) => S((id) => { const s = window.__store.getState(), u = s.ui, r = window.__engine.canvas.getBoundingClientRect(), t = s.project.layers.find((l) => l.id === id).transform; return [r.x + u.panX + t.x * u.zoom, r.y + u.panY + t.y * u.zoom]; }, id);
  const at = (fx, fy) => S(([fx, fy]) => { const s = window.__store.getState(), u = s.ui, r = window.__engine.canvas.getBoundingClientRect(), c = s.project.canvas; return [r.x + u.panX + fx * c.widthPx * u.zoom, r.y + u.panY + fy * c.heightPx * u.zoom]; }, [fx, fy]);
  const star = () => S(() => window.__store.getState().project.layers.find((l) => l.name === 'Gold star').id);
  const pick = async (id) => { await ui({ tool: 'select' }); await select(id ? [id] : []); await settle(600); };
  const line = (a, b, n = 20) => Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * (i + 1)) / n, a[1] + ((b[1] - a[1]) * (i + 1)) / n]);
  const centre = async (loc) => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const tab = async (id) => { await ui({ rightTab: id }); await settle(500); };
  const draw = async (tool, path, step) => { await pick(); await ui({ tool }); return gesture(path[0], path.slice(1), step); };
  const byMenu = async (re) => { await page.mouse.click(...(await centre(page.locator('.pk-topmenu-btn[data-menu=view]')))); await settle(600); return click(await centre(page.locator('[role^=menuitem]').filter({ hasText: re }).first())); };
  return {
    'first click, at once': async () => {
      await open(false);
      await page.waitForFunction((n) => window.__store.getState().project.layers.length >= n, KIND === 'ordinary' ? 7 : 15);
      await S(() => { window.__p.watch(); return new Promise((ok) => { const f = window.__p.frames, t = () => (window.__p.frames > f + 1 ? ok() : setTimeout(t, 10)); t(); }); });
      await page.mouse.move(...(await spot(await star())));
      return timed('pointerdown', async () => { for (let i = 0; i < 60; i++) { await page.mouse.down(); await page.mouse.up(); if (await picked()) break; await wait(100); } });
    },
    'first click, at rest': async () => { await open(); const r = await click(await spot(await star())); return !!(await picked()) && r; },
    'pick another': async (i) => {
      // (pieces that a click in their middle does pick; found once per page)
      if (!page.good) { page.good = []; for (const id of await S(() => window.__store.getState().project.layers.filter((l) => l.kind === 'shape' || l.kind === 'image' || l.kind === 'text').map((l) => l.id).reverse())) { await pick(); const p = await spot(id); if (p[0] < 330 || p[0] > 1060 || p[1] < 130 || p[1] > 850) continue; await page.mouse.click(...p); if ((await picked()) === id) page.good.push(id); if (page.good.length > 5) break; } }
      const g = page.good, b = g[(i + 1) % g.length];
      await pick(g[i % g.length]);
      const r = await click(await spot(b));
      return (await picked()) === b && r;
    },
    'pick in the list': async (i) => { await pick(await star()); const row = page.locator('.lp-row[data-node-id]:not(.is-group)').nth(1 + i); return click(await centre(row.locator('.lp-name-text').first())); },
    drag: async () => { const id = await star(); await pick(id); const p = await spot(id); return gesture(p, line(p, [p[0] + 90, p[1] + 50])); },
    'drag, not picked before': async () => { await pick(); const p = await spot(await star()); await page.mouse.move(...p); await settle(500); return timed('pointerdown', async () => { await page.mouse.down(); for (const q of line(p, [p[0] + 90, p[1] + 50])) { await page.mouse.move(...q); await wait(16); } await page.mouse.up(); }); },
    turn: async () => { await pick(await star()); const h = await centre(page.locator('circle.vp-rot-pin').first()); return gesture(h, line(h, [h[0] + 70, h[1] + 20])); },
    colour: async (i) => { await pick(await star()); await tab('layers'); const chip = page.locator('button[aria-label="Shape colour"]').first(); await chip.scrollIntoViewIfNeeded(); await chip.click(); await settle(600); return click(await centre(page.locator('.pk-color-pop .pk-color-cell:not(.is-active)').nth(3 + i))); },
    'skill of the card': async (i) => { await pick(); await tab('style'); return click(await centre(page.locator('.sp-every .pp-stops').first().locator('button').nth(i % 2 ? 0 : 4))); },
    'skill of a piece': async (i) => { await pick(await star()); await tab('layers'); return click(await centre(page.locator('.rp-props .pp-stops').filter({ hasText: /Daycare/i }).first().locator('button').nth(i % 2 ? 0 : 4))); },
    'type a word': async () => {
      await pick(await S(() => window.__store.getState().project.layers.find((x) => x.kind === 'text' && !x.written).id)); await tab('layers');
      await page.locator('.rp-props textarea').first().click(); await page.keyboard.press('Control+End'); await settle(600);
      return timed('keydown', async () => { for (const c of 'snow') { await page.keyboard.press(c); await wait(120); } });
    },
    'photo: drop': async () => {
      await pick();
      if (!photo) await S(async () => {
        const c = new OffscreenCanvas(4000, 3000), x = c.getContext('2d'); let s = 5; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
        const g = x.createLinearGradient(0, 0, 0, 3000); g.addColorStop(0, '#9fb9c9'); g.addColorStop(1, '#4d5b3c'); x.fillStyle = g; x.fillRect(0, 0, 4000, 3000);
        for (let i = 0; i < 9000; i++) { x.fillStyle = `hsla(${rnd() * 360},45%,${20 + rnd() * 60}%,.35)`; x.beginPath(); x.arc(rnd() * 4000, rnd() * 3000, 4 + rnd() * 70, 0, 7); x.fill(); }
        window.__photo = new File([await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })], 'photo.jpg', { type: 'image/jpeg' });
      });
      photo = true;
      const r = await timed('drop', () => S(() => { const dt = new DataTransfer(); dt.items.add(window.__photo); const v = document.querySelector('[data-testid=viewport]'), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 600, clientY: 400 }; v.dispatchEvent(new DragEvent('dragover', o)); v.dispatchEvent(new DragEvent('drop', o)); }));
      return (await S(() => !!document.querySelector('[data-testid=mat-canvas]'))) && r;
    },
    'photo: lay down': async () => click(await centre(page.locator('button').filter({ hasText: /Cut out the whole photo/ }).last())),
    'cut a line round': async () => { const c = await at(0.3, 0.45); return draw('lasso', Array.from({ length: 41 }, (_, i) => [c[0] + 90 * Math.cos((i / 40) * 2 * Math.PI), c[1] + 90 * Math.sin((i / 40) * 2 * Math.PI)]), 12); },
    'shape tool': async () => { await pick(); await ui({ tool: 'shape' }); return click(await at(0.6, 0.65)); },
    tape: async () => { const a = await at(0.55, 0.2); return draw('tape', [a, ...line(a, await at(0.72, 0.3), 16)]); },
    'glue line': async () => { const a = await at(0.3, 0.82); return draw('glue', [a, ...line(a, await at(0.62, 0.86), 30)]); },
    delete: async () => { await pick(await star()); return timed('keydown', () => page.keyboard.press('Delete')); },
    'undo ten': async () => {
      const id = await star(), past = () => S(() => window.__store.getState().past.length);
      await pick(id);
      for (let i = 0; i < 10; i++) { await S(([i, id]) => window.__store.getState().updateLayer(id, (l) => { if (i % 3 === 0) l.seed += 1; else if (i % 3 === 1) l.transform.x += 25; else l.transform.rotation += 0.06; }), [i, id]); await settle(300); }
      await settle();
      const n = await past(), r = await timed('keydown', async () => { for (let i = 0; i < 10; i++) { await page.keyboard.press('Control+z'); await wait(30); } });
      return n - (await past()) === 10 && r;
    },
    menu: async () => { await pick(); const r = await click(await centre(page.locator('.pk-topmenu-btn[data-menu=view]'))); await page.keyboard.press('Escape'); return r; },
    'menu, right button': async () => { const id = await star(); await pick(id); const r = await click(await spot(id), 'right'); await page.keyboard.press('Escape'); return r; },
    'panel tab': async () => { await pick(); await tab('layers'); return click(await centre(page.getByRole('tab', { name: /style/i }).first())); },
    'plain view': async () => { await pick(); await page.mouse.move(700, 450); return timed('keydown', () => page.keyboard.press('r')); },
    'back to Render': async () => timed('keydown', () => page.keyboard.press('r')),
    'to 3D paper': async () => { await pick(); return byMenu(/3D paper/i); },
    'back to Standard': async () => byMenu(/^\W*Standard/i),
  };
}
// (the first of each pair leaves what the second starts from)
const PAIRS = [['photo: drop', 'photo: lay down'], ['plain view', 'back to Render'], ['to 3D paper', 'back to Standard']], FRESH = ['first click, at once', 'first click, at rest'];

const A = actions(), names = Object.keys(A).filter((n) => !ONLY.length || ONLY.includes(n)), done = new Set();
if (names.some((n) => !FRESH.includes(n))) await open();
console.log(`${KIND}, page ${CPU}x slower`);
for (const n of names) {
  if (done.has(n)) continue;
  const group = PAIRS.find((p) => p.includes(n)) ?? [n], got = new Map();
  group.forEach((g) => done.add(g));
  for (let i = 0; i < REPS; i++) {
    const depth = FRESH.includes(n) ? 0 : (await settle(800), await S(() => window.__store.getState().past.length));
    for (const g of group) {
      try {
        const parts = await A[g](i);
        if (!parts) { console.log(`  ${g} ${i}: did not do what was asked`); continue; }
        parts.forEach((v, k) => { const name = k ? `${g} +` : g; got.set(name, [...(got.get(name) ?? []), v]); if (OUT) appendFileSync(OUT, `${JSON.stringify({ kind: KIND, cpu: CPU, name, i, ...v })}\n`); });
        if (SHOTS && i === 0) await page.screenshot({ path: `${SHOTS}/${KIND}-${g.replace(/\W+/g, '_')}.png` });
      } catch (e) { console.log(`  ${g} ${i} FAILED ${e.message.split('\n')[0].slice(0, 160)}`); }
    }
    if (!FRESH.includes(n)) { await S((n) => { while (window.__store.getState().past.length > n) window.__store.getState().undo(); }, depth); await settle(800); }
  }
  for (const [name, v] of got) console.log(`${name.padEnd(24)}${['seen', 'card', 'piece', 'panel', 'right', 'stop', 'gap'].filter((k) => v.some((x) => x[k] != null)).map((k) => `${k} ${v.map((x) => x[k] ?? '-').join('/')}`).join('  ')}`);
}
await browser.close();
