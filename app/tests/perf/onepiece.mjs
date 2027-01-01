#!/usr/bin/env node
/**
 * What the hands do all day on ONE piece, and what it costs: typing words into a lettering piece, dragging the sliders of its height and its
 * skill, the size and the colour of a photo, picking a colour, renaming, hiding and showing, turning with the handle. On a card of 40 pieces
 * and on one of 150 (the top 40 and all of src/project/__tests__/workedCard.ts, with two words of lettering and a photo of two megapixels on
 * top; the same card every time).
 *
 *   node tests/perf/onepiece.mjs --build [--pieces 40,150] [--reps 1] [--only type,skill] [--parts] [--hot] [--slow 4] [--browser <chromium>] [--json out.json]
 *   node tests/perf/onepiece.mjs --base http://127.0.0.1:5173 [the same]
 *
 * Each thing is done three times by itself and then, where a hand would, once in a row (ten keys in a second, thirty moves of a slider).
 *   longest   the longest time in which the page could do nothing else (ms), as in stops.mjs
 *   over 50   how many such stops were longer than 50 ms, and what they come to
 *   first     from the key, the press or the move to the first picture of the card that shows it (of the list, for a name); the middle of those done by themselves
 *   stands    from there to the end: when the piece is cut as it will stay
 *   in a row  the longest time without a new picture of the piece while the hand goes on
 *   behind    how late the page is behind the hand then: from a key or a move to the end of the picture that it is in (the field, the knob, the
 *             outline on the card); the middle one, and the longest
 * --parts, --hot: what the stops were made of (one more round). The drawing itself, a graphics card's work, is left out: a picture counts from
 * when the card would be drawn. --build: the program as it is used (a minute for its making); --base: a dev server, where React is slower.
 */
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { built } from './built.mjs';
import { COUNTS_FROM, madeOf, most, PROBE } from './probe.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const REPS = +opt('reps', 1), ONLY = opt('only', '') ? opt('only').toLowerCase().split(',') : null, CARDS = opt('pieces', '40,150').split(',').map(Number), PARTS = has('parts') || has('hot');
const own = has('build') ? await built() : null, BASE = String(own?.base ?? opt('base', 'http://127.0.0.1:5173')).replace(/\/$/, '');
const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), pause = (ms) => page.waitForTimeout(ms);
page.setDefaultTimeout(60000);
page.on('pageerror', (e) => console.log(`page error: ${e.message.slice(0, 300)}`));
await page.route('**/api/**', (r) => r.fulfill({ status: r.request().method() === 'GET' ? 503 : 200, contentType: 'application/json', body: '{}' }));
await page.addInitScript(PROBE);
await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
await page.goto(`${BASE}/?level=all`);
await page.waitForFunction((b) => window.__store && window.__engine && window.__projectIO && (!b || window.__stopsParts), !!own);
await page.addStyleTag({ content: '.vp-warm { display: none !important; }' });

await page.evaluate(async () => {
  window.__engine.frame = () => {};
  const { layWorkedCard, PHOTOS, seeded } = window.__stopsParts?.card ?? (await import('/src/project/__tests__/workedCard.ts'));
  const W = 1600, H = 1200, c = new OffscreenCanvas(W, H), g = c.getContext('2d'), rnd = seeded(3);
  for (let k = 0; k < 900; k++) { g.fillStyle = `hsl(${360 * rnd()} 60% ${30 + 50 * rnd()}%)`; g.fillRect(W * rnd(), H * rnd(), 220 * rnd(), 160 * rnd()); }
  const jpg = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  for (const id of PHOTOS) window.__projectIO.assets.registerAsset({ id, kind: 'source', name: id, mime: 'image/jpeg', width: W, height: H, createdAt: 0 }, jpg);
  layWorkedCard(window.__store, { mime: 'image/jpeg', width: W, height: H });
  const all = structuredClone(window.__store.getState().project);
  /** The card of so many pieces, the three that are worked on among them, on top and held by nothing. */
  window.__card = (n) => {
    const p = structuredClone(all), { widthPx: w, heightPx: h } = p.canvas, of = (id) => structuredClone(all.layers.find((l) => l.id === id)), word = of('s138'), photo = of('s141');
    Object.assign(word, { id: 'word', name: 'Lettering', text: 'Merry Christmas', transform: { ...word.transform, x: 0.5 * w, y: 0.66 * h, rotation: 0.05 } });
    Object.assign(photo, { id: 'photo', name: 'Photo', crop: { x: 100, y: 100, w: 1300, h: 950 }, transform: { ...photo.transform, x: 0.25 * w, y: 0.85 * h, rotation: 0.1, scale: 0.25 * photo.transform.scale } });
    p.id = `p_${n}`;
    p.layers = [...p.layers.filter((l) => l.id !== 's149').slice(-(n - 3)), photo, word, { ...of('s149'), id: 'heart', name: 'Heart' }];
    const ids = new Set(p.layers.map((l) => l.id));
    for (const k of Object.keys(p.groups.parent)) if (!ids.has(k) && !p.groups.list.some((q) => q.id === k)) delete p.groups.parent[k];
    p.groups.list = p.groups.list.filter((q) => Object.values(p.groups.parent).includes(q.id));
    if (!p.groups.list.length) delete p.groups;
    window.__store.getState().setProject(p, { savedName: 'One piece' });
  };
  // ---- when a picture shows something new ----
  const T = (window.__T = { id: null, name: false, input: 0, said: null, first: 0, longest: 0, row: false });
  /** What a picture of the card would show of the piece (of the list: its name). */
  const shows = () => {
    if (T.name) return document.querySelector(`.lp-tree [data-node-id="${T.id}"] .lp-name-text`)?.textContent ?? '';
    const l = window.__store.getState().project.layers.find((x) => x.id === T.id), t = l.transform;
    return [window.__engine.builder.latest(T.id)?.version, l.visible, t.x, t.y, t.rotation, t.scale, t.aspect].join();
  };
  for (const type of ['keydown', 'pointerdown', 'pointermove', 'click']) window.addEventListener(type, (e) => { if (e.isTrusted && T.id && !T.input && (type !== 'pointermove' || e.buttons)) T.input = e.timeStamp; }, true);
  // (after the picture an event is in; in a task that Chrome does not hold back while keys come)
  const late = [];
  let asked = false;
  for (const type of ['keydown', 'pointermove']) window.addEventListener(type, (e) => {
    if (!e.isTrusted || !T.row || (type === 'pointermove' && !e.buttons)) return;
    late.push(e.timeStamp);
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => void scheduler.postTask(() => { asked = false; const now = performance.now(); T.behind.push(now - late[0]); late.length = 0; }, { priority: 'user-blocking' }));
  }, true);
  const look = (at) => {
    if (T.id) {
      const now = shows();
      if (now !== T.said) {
        if (T.input && !T.first) T.first = at - T.input;
        if (T.row) T.longest = Math.max(T.longest, at - T.last);
        T.said = now;
        T.last = T.changed = at;
      }
    }
    requestAnimationFrame(() => look(performance.now()));
  };
  look(performance.now());
  window.__watch = (id, name, row) => { T.id = id; T.name = !!name; T.input = T.first = T.longest = T.changed = 0; T.row = !!row; T.behind = []; T.last = performance.now(); T.said = shows(); };
  window.__stands = () => T.first > 0 && !window.__engine.getStatus().building && performance.now() - T.changed > 120;
});
if (opt('slow', '')) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +opt('slow') });

const still = () => page.waitForFunction(() => !window.__engine.getStatus().building && !window.__projectIO.autosave.getAutosaveStats().writing, null, { polling: 50, timeout: 120000 });
const middle = (sel) => page.evaluate((sel) => { const e = document.querySelector(sel); e.scrollIntoView?.({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel);
/** A slider of the properties: takes its thumb; `at(f)`: moves it to this part of its way. */
const slider = (label, from, to) => ({
  async ready() {
    const sel = `.rp-props input[type=range][aria-label="${label}"]`;
    await page.waitForSelector(sel, { state: 'attached' });
    this.y = (await middle(sel))[1];
    await pause(80);
    Object.assign(this, await page.evaluate((sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(); return { x: r.x + 8, w: r.width - 16, y: r.y + r.height / 2, v: (e.value - e.min) / (e.max - e.min) }; }, sel));
    await page.mouse.move(this.x + this.v * this.w, this.y);
    await page.mouse.down();
  },
  one: async function (i) { await page.mouse.move(this.x + (from + ((i + 1) / 4) * (to - from)) * this.w, this.y); },
  row: async function (k) { await page.mouse.move(this.x + (to + ((k + 1) / 30) * (from - to)) * this.w, this.y); },
  rows: 30, every: 16,
  done: () => page.mouse.up(),
});
let keys = 0;
const typed = { one: () => page.keyboard.press('abcdehn'[keys++ % 7]) };
/** name; the piece; what is made ready (not counted); one of them; then a row of so many, every so many ms. */
const JOBS = [
  ['type words', 'word', { ready: async () => { await page.click('.rp-props textarea'); await page.keyboard.press('Control+End'); }, ...typed, row: typed.one, rows: 10, every: 100 }],
  ['letter height', 'word', slider('Letter height', 0.12, 0.3)],
  ['skill of the letters', 'word', slider('Skill', 0.3, 0.7)],
  ['skill of a photo', 'photo', slider('Skill', 0.3, 0.7)],
  ['size of a photo', 'photo', slider('Size', 0.1, 0.25)],
  ['colour of a photo', 'photo', slider('Colour', 0.3, 0.9)],
  // (the picker closes at a pick)
  ['pick a colour', 'heart', { ready: () => middle('button[aria-label="Shape colour"]'), before: async () => { await page.click('button[aria-label="Shape colour"]'); await pause(350); }, one: (i) => page.click(`.pk-color-grid .pk-color-cell >> nth=${i}`) }],
  ['rename', 'word', { name: true, before: async () => { await page.dblclick('.lp-tree [data-node-id="word"] .lp-name-text'); await page.keyboard.type(`Name ${keys++}`); await pause(150); }, one: () => page.keyboard.press('Enter') }],
  ['hide and show', 'word', { one: () => page.click('.lp-tree [data-node-id="word"] .lp-cell-eye button') }],
  ['turn with the handle', 'photo', {
    async ready() { const q = (sel) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel); const [a, b] = [await q('.vp-rot-pin'), await q('.vp-frame')]; Object.assign(this, { c: b, r: Math.hypot(a[0] - b[0], a[1] - b[1]), a: Math.atan2(a[1] - b[1], a[0] - b[0]) }); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(a[0] + 4, a[1]); },
    to(t) { return page.mouse.move(this.c[0] + this.r * Math.cos(this.a + t), this.c[1] + this.r * Math.sin(this.a + t)); },
    one(i) { return this.to(0.15 * (i + 1)); },
    row(k) { return this.to(0.6 + 0.03 * k); },
    rows: 30, every: 16, done: () => page.mouse.up(),
  }],
].filter(([n]) => !ONLY || ONLY.some((o) => n.includes(o)));

const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1], out = [];
for (const n of CARDS) {
  await page.evaluate((n) => window.__card(n), n);
  await pause(6000);
  await still();
  const seen = Object.fromEntries(JOBS.map(([k]) => [k, []])), made = {};
  for (let r = 1; r <= REPS + (PARTS ? 1 : 0); r++)
    for (const [name, id, job] of JOBS) {
      const look = r > REPS, steps = await page.evaluate((id) => { const s = window.__store.getState(); document.activeElement?.blur?.(); s.select([id]); return s.past.length; }, id);
      await pause(500);
      await job.ready?.();
      await pause(250);
      await still();
      const first = [], stands = [];
      let gap = 0, behind = 0, most_ = 0;
      if (look) await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'toplevel', 'disabled-by-default-v8.cpu_profiler', 'v8', 'blink.user_timing'] });
      const stops = [];
      const count = async (act) => { await page.evaluate(() => window.__S.start()); await act(); stops.push(...(await page.evaluate(() => window.__S.stop().stops)).map(([, ms]) => ms)); };
      for (let i = 0; i < 3; i++) {
        await job.before?.();
        await page.evaluate(([id, name]) => window.__watch(id, name), [id, job.name]);
        await count(async () => { await job.one(i); await page.waitForFunction(() => window.__stands(), null, { polling: 20, timeout: 15000 }).catch(() => { throw new Error(`${name}: nothing new was shown`); }); });
        const t = await page.evaluate(() => [window.__T.first, window.__T.changed - window.__T.input]);
        first.push(t[0]);
        stands.push(t[1]);
      }
      if (job.rows) {
        await page.evaluate(([id, name]) => window.__watch(id, name, true), [id, job.name]);
        await count(async () => {
          for (let k = 0; k < job.rows; k++) { const t = Date.now(); await job.row(k); await pause(Math.max(0, job.every - (Date.now() - t))); }
          [gap, behind, most_] = await page.evaluate(() => { const b = window.__T.behind.sort((a, b) => a - b); return [Math.max(window.__T.longest, performance.now() - window.__T.last), b[b.length >> 1] ?? 0, b.at(-1) ?? 0]; });
          await job.done?.();
          await pause(300);
          await still();
        });
      } else await job.done?.();
      if (look) made[name] = madeOf(await browser.stopTracing());
      else seen[name].push({ longest: Math.max(0, ...stops), count: stops.filter((ms) => ms > 50).length, long: stops.reduce((a, ms) => a + (ms > 50 ? ms : 0), 0), sum: stops.reduce((a, ms) => a + (ms >= COUNTS_FROM ? ms : 0), 0), first: mid(first), stands: mid(stands), gap, behind, most: most_ });
      await page.evaluate(() => void (window.__T.id = null));
      await page.keyboard.press('Escape');
      await page.evaluate((steps) => { const s = window.__store; while (s.getState().past.length > steps) s.getState().undo(); }, steps);
      await pause(200);
      await still();
    }
  console.log(`\n${n} pieces${REPS > 1 ? `, the middle of ${REPS} rounds` : ''}, ms`);
  console.log(`${'what'.padEnd(26)}${['longest', 'over 50', 'sum', 'first', 'stands', 'in a row', 'behind'].map((h) => h.padStart(11)).join('')}`);
  for (const [name] of JOBS) {
    const t = Object.fromEntries(['longest', 'count', 'long', 'sum', 'first', 'stands', 'gap', 'behind', 'most'].map((k) => [k, Math.round(mid(seen[name].map((c) => c[k])))]));
    out.push({ pieces: n, name, ...t });
    console.log(name.padEnd(26) + [t.longest, t.count ? `${t.count}: ${t.long}` : '-', t.sum, t.first, t.stands, t.gap || '-', t.behind ? `${t.behind} ${t.most}` : '-'].map((v) => String(v).padStart(11)).join(''));
    if (!made[name]) continue;
    for (const [k, ms] of most(made[name].parts, 9)) console.log(`${''.padEnd(26)}${String(Math.round(made[name].one.parts.get(k) ?? 0)).padStart(11)}${''.padStart(11)}${String(Math.round(ms)).padStart(11)}   ${k}`);
    if (has('hot')) for (const [k, ms] of most(made[name].hot, 60)) console.log(`${''.padEnd(26)}${String(Math.round(made[name].one.hot.get(k) ?? 0)).padStart(11)}${''.padStart(11)}${String(Math.round(ms)).padStart(11)}      ${k}`);
  }
}
if (opt('json', '')) writeFileSync(opt('json'), JSON.stringify(out, null, 1));
await browser.close();
await own?.end();
process.exit(0);
