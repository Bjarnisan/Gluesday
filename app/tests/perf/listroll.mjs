#!/usr/bin/env node
/**
 * Rolls the list of pieces fast, by the wheel and by its bar, and looks at every picture the browser shows meanwhile: is there a row in
 * sight with nothing in it? The card is src/project/__tests__/workedCard.ts (150 pieces, six groups).
 *
 *   node tests/perf/listroll.mjs --build [--rounds 3] [--slow 4] [--keep <folder>] [--browser <chromium>]
 *   node tests/perf/listroll.mjs --base http://127.0.0.1:5173 [the same]
 *
 *   pictures   how many the browser showed while the list rolled, and how far apart (the browser's own screencast: what the compositor shows,
 *              also when the page's thread is behind; the goal is one in 16 ms, a processor that draws alone does not always get there)
 *   empty      pictures with a row in sight that has nothing in it
 *   no thumb   pictures with a row in sight that has its name but not yet its small picture and buttons (rows far from sight hold no
 *              more than name and picture: ui/panels/listWindow.ts), and the most such pictures in a row
 *   lost       pictures with a gap in the list where a row should be
 * Then each once more without the screencast, which costs time itself, and also slowly, as one who looks for a piece:
 *   apart      between two pictures of the page's own while the list rolled: the middle one, and what nine in ten stay under (ms)
 *   slips      pictures with a row in sight that is no more than its name and its small picture; slowly there is none
 *   whole      from the last roll until every row in sight is whole again (ms)
 *   work       what the page's thread did in all, from the first roll to the end (ms)
 * So that a program can tell, the parts of a row have colours of their own here: names magenta, small pictures cyan, rows white, between
 * the rows black. --keep: the first pictures of each kind are kept in that folder.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { built } from './built.mjs';
import { madeOf } from './probe.mjs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; }, has = (k) => process.argv.includes(`--${k}`);
const own = has('build') ? await built() : null, BASE = String(own?.base ?? opt('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), ROUNDS = +opt('rounds', 3), KEEP = opt('keep', '');

// (the bar is hidden in a browser without a window unless it is told not to)
const browser = await chromium.launch({ ...(opt('browser', '') ? { executablePath: opt('browser') } : { channel: 'msedge' }), headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
page.setDefaultTimeout(180000);
page.on('pageerror', (e) => console.log(`page error: ${e.message.slice(0, 300)}`));
await page.route('**/api/**', (r) => r.fulfill({ status: r.request().method() === 'GET' ? 503 : 200, contentType: 'application/json', body: '{}' }));
await page.addInitScript(() => localStorage.setItem('gluesday.startView', 'full'));
if (opt('init', '')) await page.addInitScript(opt('init'));
await page.goto(`${BASE}/?level=all`);
await page.waitForFunction((b) => window.__store && window.__engine && window.__projectIO && (!b || window.__stopsParts), has('build'));
await page.evaluate(async () => {
  window.__engine.frame = () => {};
  const { layWorkedCard } = window.__stopsParts?.card ?? await import('/src/project/__tests__/workedCard.ts');
  layWorkedCard(window.__store, { mime: 'image/jpeg', width: 40, height: 30 });
});
await page.addStyleTag({ content: `.vp-warm { display: none !important; }
  .lp-tree { background: #000 !important; } .lp-tree .lp-row, .lp-tree .lp-row * { box-shadow: none !important; border-radius: 0 !important; opacity: 1 !important; transition: none !important; }
  .lp-tree .lp-row { background: #fff !important; } .lp-tree .lp-row::before, .lp-tree .lp-row::after { display: none !important; }
  .lp-tree .lp-name-text { background: #f0f !important; color: #f0f !important; } .lp-tree .lp-far { background: linear-gradient(#fff 11px, #f0f 11px 25px, #fff 25px) !important; color: transparent !important; }
  .lp-tree .lp-thumb { background: #0ff !important; } .lp-tree .lp-thumb * { visibility: hidden !important; }` });
await page.waitForSelector('.lp-tree .lp-row[data-node-id="s149"]', { state: 'attached' });
// (half a minute after it stands the page makes its panes ready by itself: ui/panels/RightPanel.tsx)
await page.waitForTimeout(38000);
const cdp = await page.context().newCDPSession(page);
if (opt('slow', '')) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +opt('slow') });
const box = await page.evaluate(() => { const l = document.querySelector('.lp-tree'), r = l.getBoundingClientRect(); return { x: r.left, y: r.top, w: l.clientWidth, h: l.clientHeight, full: l.scrollHeight, bar: r.width - l.clientWidth }; });
if (box.bar < 4) console.log('the list has no bar to drag in this browser');

let pictures = [], on = false;
cdp.on('Page.screencastFrame', (f) => { if (on) pictures.push({ at: f.metadata.timestamp * 1000, data: f.data }); void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const top = (y) => page.evaluate((y) => { document.querySelector('.lp-tree').scrollTop = y; }, y);
const place = () => page.evaluate(() => document.querySelector('.lp-tree').scrollTop);
/** Rolls and lets go; how far it got. */
const WAYS = {
  'wheel, down and up': async () => {
    const x = box.x + box.w / 2, y = box.y + box.h / 2;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    const sent = [];
    for (const way of [1, -1]) for (let i = 0; i < 45; i++) { sent.push(cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: way * 240 })); await pause(10); }
    await Promise.all(sent);
  },
  'bar, down and up': async () => {
    const x = box.x + box.w + box.bar / 2, thumb = Math.max(17, box.h * box.h / box.full), y0 = box.y + 14 + thumb / 2 - 8, room = box.h - 20;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y: y0, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 120; i++) { await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y0 + room * (i <= 60 ? i / 60 : 2 - i / 60), button: 'left', buttons: 1 }); await pause(6); }
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: y0, button: 'left', buttons: 0, clickCount: 1 });
  },
};

/** What a picture shows of the list (worked out in a page of its own). */
const judge = await (await browser.newContext()).newPage();
const look = (shots) => judge.evaluate(async ({ shots, box }) => {
  const out = [];
  for (const data of shots) {
    const b = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob()), k = b.width / 1100, c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(b, 0, 0);
    const x0 = Math.round(box.x * k), y0 = Math.round(box.y * k), w = Math.round(box.w * k), h = Math.round(box.h * k), px = g.getImageData(x0, y0, w, h).data;
    const rows = [];
    let run = null, black = 0, lost = 0;
    for (let y = 0; y <= h; y++) {
      let n = 0, magenta = 0, cyan = 0;
      if (y < h) for (let x = 0; x < w; x++) { const q = 4 * (y * w + x), R = px[q], G = px[q + 1], B = px[q + 2]; if (R + G + B > 150) n++; if (R > 180 && G < 110 && B > 180) magenta++; else if (R < 110 && G > 180 && B > 180) cyan++; }
      const inRow = n > w * 0.6;
      if (inRow) { run ??= { from: y, magenta: 0, cyan: 0 }; run.magenta += magenta; run.cyan += cyan; black = 0; }
      else { if (run) { rows.push({ ...run, h: y - run.from }); run = null; } black++; if (black === Math.round(16 * k)) lost++; }
    }
    // (a row that is cut off at the edge of the list need not show its name)
    const whole = rows.filter((r) => r.h >= 40 * k);
    out.push({ rows: whole.length, empty: whole.filter((r) => r.magenta < 20 * k * k && r.cyan < 100 * k * k).length, bare: whole.filter((r) => r.magenta >= 20 * k * k && r.cyan < 100 * k * k).length, lost });
  }
  return out;
}, { shots, box });

console.log(`list ${Math.round(box.w)} by ${Math.round(box.h)} px, ${Math.round(box.full)} px of rows${opt('slow', '') ? `, the page's thread at a ${opt('slow')}th of its speed` : ''}\n`);
console.log(`${'rolled by'.padEnd(22)}${['pictures', 'ms apart', 'rolled px', 'empty', 'no thumb', 'in a row', 'lost'].map((h) => h.padStart(11)).join('')}`);
if (KEEP) mkdirSync(KEEP, { recursive: true });
let bad = 0;
for (const [name, roll] of Object.entries(WAYS)) {
  const all = [], gaps = [];
  let far = 0, kept = 0;
  for (let r = 0; r < ROUNDS; r++) {
    await top(0);
    await pause(700);
    pictures = [];
    on = true;
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
    let going = true;
    const watch = (async () => { while (going) { far = Math.max(far, await place()); await pause(60); } })();
    await roll();
    await pause(500);
    going = false;
    await watch;
    await cdp.send('Page.stopScreencast');
    on = false;
    for (let i = 1; i < pictures.length; i++) gaps.push(pictures[i].at - pictures[i - 1].at);
    for (let i = 0; i < pictures.length; i += 40) {
      const part = pictures.slice(i, i + 40), seen = await look(part.map((p) => p.data));
      all.push(...seen);
      if (KEEP) seen.forEach((s, j) => { if ((s.empty || s.lost || s.bare) && kept++ < 12) writeFileSync(join(KEEP, `${name.split(',')[0]}-${r}-${i + j}${s.empty ? '-empty' : s.lost ? '-lost' : '-nothumb'}.jpg`), Buffer.from(part[j].data, 'base64')); });
    }
  }
  let most = 0, now = 0;
  for (const s of all) most = Math.max(most, (now = s.bare ? now + 1 : 0));
  const n = (k) => all.filter((s) => s[k]).length, mid = [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? 0;
  bad += n('empty') + n('lost');
  console.log(name.padEnd(22) + [all.length, mid.toFixed(0), Math.round(far), n('empty'), n('bare'), most, n('lost')].map((v) => String(v).padStart(11)).join(''));
}

WAYS['wheel, slowly'] = async () => {
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  for (let i = 0; i < 14; i++) { void cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 120 }); await pause(140); }
};
WAYS['bar, slowly'] = async () => {
  const x = box.x + box.w + box.bar / 2, y = box.y + 14 + Math.max(17, (box.h * box.h) / box.full) / 2 - 8;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 40; i++) { await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y + i, button: 'left', buttons: 1 }); await pause(45); }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
};
await page.evaluate(() => {
  const l = document.querySelector('.lp-tree');
  window.__look = () => {
    const P = (window.__P = { slips: 0, n: 0, gaps: [], stop: 0, whole: 0, end: false });
    let top = l.scrollTop, t = performance.now();
    const f = () => {
      if (P.end) return;
      const now = performance.now(), by = l.scrollTop - top, r = l.getBoundingClientRect();
      let far = false;
      for (let y = r.top + 6; y < r.bottom; y += 20) if (document.elementFromPoint(r.left + 60, y)?.closest('.lp-far')) far = true;
      if (by) { P.gaps.push(now - t); P.n++; if (far) P.slips++; P.stop = now; P.whole = 0; } else if (!far && !P.whole) P.whole = now;
      [top, t] = [l.scrollTop, now];
      requestAnimationFrame(f);
    };
    f();
  };
});
console.log(`\n${'rolled by'.padEnd(22)}${['pictures', 'apart', '9 in 10', 'slips', 'whole', 'work'].map((h) => h.padStart(11)).join('')}`);
for (const [name, roll] of Object.entries(WAYS)) {
  await top(0);
  await pause(900);
  await page.evaluate(() => window.__look());
  await roll();
  await pause(700);
  const P = await page.evaluate(() => { const P = window.__P; P.end = true; P.gaps.sort((a, b) => a - b); return { n: P.n, slips: P.slips, mid: P.gaps[P.gaps.length >> 1], most: P.gaps[Math.floor(P.gaps.length * 0.9)], whole: P.whole - P.stop }; });
  await top(0);
  await pause(900);
  await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'toplevel', 'disabled-by-default-v8.cpu_profiler', 'v8', 'blink.user_timing'] });
  await page.evaluate(() => performance.mark('stops-from'));
  await roll();
  await pause(300);
  await page.evaluate(() => performance.mark('stops-to'));
  const work = [...madeOf(await browser.stopTracing(), 1).parts.values()].reduce((a, b) => a + b, 0);
  console.log(name.padEnd(22) + [P.n, P.mid.toFixed(0), P.most.toFixed(0), P.slips, P.whole.toFixed(0), work.toFixed(0)].map((v) => String(v).padStart(11)).join(''));
  if (/slowly/.test(name)) bad += P.slips;
}
await browser.close();
await own?.end();
process.exit(bad ? 1 : 0);
