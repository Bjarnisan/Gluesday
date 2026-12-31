#!/usr/bin/env node
/**
 * How long a piece takes in a piece worker, as the app makes it: a letter, a star, a photo's outline and a torn piece, by a Daycare, a Weekend
 * crafter and a God-like hand.
 *
 *   node tests/samecut/inworker.mjs --against main [--workers 12] [--top] [--browser <chrome or edge>]        in `app`
 *
 * Fresh workers, one after another, the code of now and of that commit taking turns; each worker gets the twelve pieces three times, in orders
 * by chance that are the same for both. The first time is what opening a card costs, the later ones what editing costs. (Pieces of one kind in a
 * row, or a worker that lives long, tell something else: which loops the browser compiles is partly luck, and moves other functions by 10 %.)
 * --top: the ten dearest functions of each piece, in ms, with the code of now.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { APP, bundle, treeOf } from './trees.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const TOP = process.argv.includes('--top'), exe = arg('browser'), old = TOP ? null : treeOf(arg('against', 'main'));
const now = await bundle(APP, 'tests/samecut/worker.ts', 'worker-now.js', 'browser');
const codes = TOP ? [now] : [await bundle(old.app, 'tests/samecut/worker.ts', `worker-${old.sha}.js`, 'browser'), now];

const P = await import(pathToFileURL(await bundle(APP, 'tests/samecut/pieces.ts', 'pieces-now.mjs')).href), pieces = [];
for (const k of [0, 0.5, 1]) for (const [name, src] of [['letter', (await P.textSrc('R', 'snip-block', 18, 41, 'scissors', k))[0]], ['star', (await P.shapeSrc('star', 42, 480, 'scissors', k))[0]], ['photo', P.photoSource(43, 60, 'scissors', k)], ['torn', (await P.shapeSrc('rect', 44, 480, 'torn', k))[0]]]) {
  const { mask, ...rest } = src;
  pieces.push({ name: `${name} ${k}`, src: { ...rest, fill: { kind: 'color', color: '#806040' } }, mask: { width: mask.width, height: mask.height, text: Buffer.from(mask.data).toString('base64') } });
}

const browser = await chromium.launch({ headless: true, ...(exe ? { executablePath: exe } : { channel: 'msedge' }) }), page = await browser.newPage();
await page.route('http://pieces.test/**', (r) => {
  const u = new URL(r.request().url()).pathname, w = /^\/(\d+)\.js$/.exec(u);
  return r.fulfill(w ? { contentType: 'text/javascript', body: readFileSync(codes[w[1]], 'utf8') } : u === '/pieces' ? { contentType: 'application/json', body: JSON.stringify(pieces) } : { contentType: 'text/html', body: '<!doctype html>' });
});
await page.goto('http://pieces.test/');
await page.evaluate(async () => {
  const S = await (await fetch('/pieces')).json(), ppm = 300 / 25.4;
  for (const p of S) p.src.mask = { width: p.mask.width, height: p.mask.height, data: Uint8Array.from(atob(p.mask.text), (c) => c.charCodeAt(0)) };
  window.fresh = async (i) => { const w = new Worker(`/${i}.js`, { type: 'module' }); await new Promise((ok) => (w.onmessage = ok)); return w; };
  window.make = (w, k) => new Promise((ok, no) => {
    w.onmessage = (e) => (e.data.type === 'error' ? no(new Error(JSON.stringify(e.data))) : ok(e.data.ms));
    w.postMessage({ type: 'build', id: 1, src: S[k].src, pxPerMm: ppm, last: { worn: 0.3, pxPerMm: ppm, shade: { pxPerMm: ppm, buildScale: 1 } } });
  });
});

if (TOP) {
  const RUNS = 12;
  await page.evaluate(async (n) => { window.w = await window.fresh(0); for (let r = 0; r < 3; r++) for (let k = 0; k < n; k++) await window.make(window.w, k); }, pieces.length);
  for (let k = 0; k < pieces.length; k++) {
    await browser.startTracing(page, { categories: ['disabled-by-default-v8.cpu_profiler'] });
    await page.evaluate(async ([k, n]) => { for (let i = 0; i < n; i++) await window.make(window.w, k); }, [k, RUNS]);
    const threads = new Map(), self = new Map();
    for (const e of JSON.parse(await browser.stopTracing()).traceEvents) if (e.name === 'Profile' || e.name === 'ProfileChunk') { const id = e.pid + ':' + e.id; threads.set(id, [...(threads.get(id) ?? []), e.args.data]); }
    for (const parts of threads.values()) {
      const nodes = new Map(parts.flatMap((p) => p?.cpuProfile?.nodes ?? []).map((n) => [n.id, n.callFrame.functionName])), at = parts.flatMap((p) => p?.cpuProfile?.samples ?? []), dt = parts.flatMap((p) => p?.timeDeltas ?? []);
      if ([...nodes.values()].includes('cutPiece')) at.forEach((id, i) => { const f = nodes.get(id) || '(no name)'; if (!/^\((idle|program|root)\)$/.test(f)) self.set(f, (self.get(f) ?? 0) + dt[i] / 1000 / RUNS); });
    }
    const all = [...self.values()].reduce((a, b) => a + b, 0);
    console.log(`${pieces[k].name}: ${all.toFixed(0)} ms\n  ${[...self].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([f, t]) => `${f} ${t.toFixed(1)}`).join(', ')}`);
  }
} else {
  const res = await page.evaluate(async ([n, codes, N]) => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, out = Array.from({ length: n }, () => Array.from({ length: codes }, () => [[], []]));
    for (let t = 0; t < N; t++) {
      const orders = [0, 1, 2].map(() => { const o = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; });
      for (let q = 0; q < codes; q++) {
        const c = (q + t) % codes, w = await window.fresh(c);
        for (let r = 0; r < 3; r++) for (const k of orders[r]) out[k][c][r ? 1 : 0].push(await window.make(w, k));
        w.terminate();
      }
    }
    return out;
  }, [pieces.length, codes.length, Number(arg('workers', 12))]);
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length, sum = [0, 0, 0, 0], row = (name, v) => console.log(`${name.padEnd(11)}${v.map((x) => x.toFixed(0).padStart(7)).join('')}`);
  console.log(`mean ms       first time     later\n${' '.repeat(11)}${[old.sha.slice(0, 6), 'now', old.sha.slice(0, 6), 'now'].map((s) => s.padStart(7)).join('')}`);
  pieces.forEach((p, k) => { const v = [res[k][0][0], res[k][1][0], res[k][0][1], res[k][1][1]].map(mean); v.forEach((x, i) => (sum[i] += x)); row(p.name, v); });
  row('all', sum);
}
await browser.close();
