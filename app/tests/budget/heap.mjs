#!/usr/bin/env node
/**
 * What the page's memory is full of: a card with many pressed lines of hot glue, once all of it has settled, in Standard, in 3D paper and right
 * after a photo. The browser's own heap snapshot is read, and every array buffer booked to whoever holds it by the shortest way (nothing is
 * counted that somebody only thought of). Pictures (ImageBitmap, canvases) are counted by their size in dots.
 *
 *   npm run dev      then      node tests/budget/heap.mjs --base http://localhost:5173 [--lines 60] [--views standard,three,photo] [--rays] [--ways 25] [--json out.json]
 *
 * --ways: also the largest holders one by one, with the way to them. photo: what a photo leaves behind, all of it but the rays; with --rays a real
 * one, which needs WebGPU (in software it takes very long).
 */
import { chromium } from 'playwright-core';
import { existsSync, writeFileSync } from 'node:fs';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(opt('base', 'http://localhost:5173')).replace(/\/$/, ''), LINES = +opt('lines', 60), VIEWS = opt('views', 'standard,three,photo').split(','), WAYS = +opt('ways', 0), REAL = process.argv.includes('--rays'), OUT = opt('json', '');
const own = '/opt/pw-browsers/chromium', soft = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan'];
const browser = await chromium.launch(existsSync(own) ? { executablePath: own, args: soft } : { channel: 'chrome' });
// (software WebGPU will do for a count of memory: the photo itself is thrown away)
const context = await browser.newContext({ viewport: { width: 640, height: 480 } });
await context.addInitScript(() => { if (typeof GPUAdapterInfo !== 'undefined') Object.defineProperty(GPUAdapterInfo.prototype, 'isFallbackAdapter', { get: () => false }); });
const page = await context.newPage(), cdp = await page.context().newCDPSession(page);
page.on('pageerror', (e) => console.error('page:', e.message));
const t0 = Date.now(), say = (s) => console.error(`${Math.round((Date.now() - t0) / 1000)} s  ${s}`);

/** Whose it is, by the way to it: the first that fits. */
const WHOSE = [
  ['drawing: noise and paper textures', /freeThree|texels|source\.data/],
  ['glue: grids of the Standard view (HotEntry.plan)', /strokes.*\.(plan|from)\b/],
  ['glue: grids noted for the next settling (calls)', /\bcalls\b/],
  ['glue: the shapes of strokes', /\b(quick|slow)\b.*height/],
  ['glue: pressed, packed', /packed/],
  ['glue: over pieces, quick', /\b(overs|lastOver)\b/],
  ['glue: maps, kept (strokes.ts today, made)', /\b(today|made)\b.*(under|surf|height|glit|away|dome|data|steps|parts|sim)\b.*|HotMap/],
  ['glue: heights of 3D paper (fields)', /\b(shown|known|laid|fields)\b.*\b(d|z|extra|top|base|ground)\b|(shown|known).*laid/],
  ['glue: lattices of 3D paper (plans)', /plans/],
  ['glue: meshes', /solids/],
  ['heights: tops and grounds (scene3d)', /\b(top|bares|covered|support|lands)\b/],
  ['heights: meshes of sheets', /mesh/],
  ['pieces: distance fields', /fields/],
  ['pieces: prints (albedo)', /albedo|plain|soft/],
  ['pieces: glue maps', /\bglue\b/],
  ['pieces: other', /pieces|built|cut\b/],
];

function book(text) {
  const s = JSON.parse(text), M = s.snapshot.meta, F = M.node_fields, E = M.edge_fields, N = s.nodes, D = s.edges, S = s.strings, nf = F.length, ef = E.length;
  const [ty, nm, sz, ec] = ['type', 'name', 'self_size', 'edge_count'].map((k) => F.indexOf(k)), [et, en, to] = ['type', 'name_or_index', 'to_node'].map((k) => E.indexOf(k));
  const kinds = M.node_types[ty], ways = M.edge_types[et], n = N.length / nf, first = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) first[i + 1] = first[i] + N[i * nf + ec];
  const from = new Int32Array(n).fill(-1), by = new Int32Array(n).fill(-1), seen = new Uint8Array(n), q = new Uint32Array(n);
  let head = 0, tail = 1;
  seen[0] = 1;
  while (head < tail) {
    const i = q[head++];
    for (let e = first[i]; e < first[i + 1]; e++) {
      const kind = ways[D[e * ef + et]], k = D[e * ef + to] / nf;
      if (kind === 'weak' || seen[k]) continue;
      seen[k] = 1; from[k] = i; by[k] = e; q[tail++] = k;
    }
  }
  const nameOf = (e) => { const kind = ways[D[e * ef + et]], v = D[e * ef + en]; return kind === 'element' || kind === 'hidden' ? '' : S[v]; };
  const list = [], lost = { bytes: 0 };
  for (let i = 0; i < n; i++) {
    if (kinds[N[i * nf + ty]] !== 'native' || !/ArrayBufferData/.test(S[N[i * nf + nm]])) continue;
    const bytes = N[i * nf + sz];
    if (!seen[i]) { lost.bytes += bytes; continue; }
    const way = [];
    for (let k = i; k > 0; k = from[k]) { const w = nameOf(by[k]); if (w && !/^(backing_store|buffer|table|elements|properties|context|previous|map|__proto__|shared_function_info|scope_info|extension)$/.test(w) && way[0] !== w) way.unshift(w); }
    list.push({ bytes, way: way.join('.') });
  }
  return { list, lost: lost.bytes };
}

async function snapshot() {
  await cdp.send('HeapProfiler.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const parts = [], take = (e) => parts.push(e.chunk);
  cdp.on('HeapProfiler.addHeapSnapshotChunk', take);
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  cdp.off('HeapProfiler.addHeapSnapshotChunk', take);
  const { list, lost } = book(parts.join('')), table = new Map();
  for (const { bytes, way } of list) { const w = WHOSE.find(([, r]) => r.test(way))?.[0] ?? 'other'; table.set(w, (table.get(w) ?? 0) + bytes); }
  const pictures = {};
  for (const kind of ['ImageBitmap', 'ImageData', 'OffscreenCanvas', 'HTMLCanvasElement']) {
    const { result: proto } = await cdp.send('Runtime.evaluate', { expression: `${kind}.prototype` }), { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.objectId });
    const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: 'function () { return [this.length, this.reduce((n, q) => n + 4 * q.width * q.height, 0)]; }', returnByValue: true });
    pictures[kind] = result.value;
    await cdp.send('Runtime.releaseObject', { objectId: objects.objectId });
  }
  for (const [k, [n, bytes]] of Object.entries(pictures)) if (k !== 'ImageData') table.set(`pictures: ${n} ${k}`, bytes);
  const largest = new Map();
  for (const { bytes, way } of list) { const w = way.replace(/\d+/g, '#'), o = largest.get(w) ?? [0, 0]; largest.set(w, [o[0] + bytes, o[1] + 1]); }
  return { table: [...table], all: list.reduce((n, q) => n + q.bytes, 0), lost, ways: [...largest].sort((a, b) => b[1][0] - a[1][0]).slice(0, WAYS) };
}

await page.goto(`${BASE}/`, { waitUntil: 'load' });
await page.waitForTimeout(2500);
/** The card: `n` short lines in two columns, half of them over the edge of a sheet, each with a piece on it. */
const MAKE = async (n) => {
  const get = (q) => import(/* @vite-ignore */ `/src/${q}`), [{ useStore }, F, M, { engine }] = [await get('state/store.ts'), await get('model/factory.ts'), await get('model/newMarks.ts'), await get('engine/Engine.ts')];
  const p = F.createProject({ dpi: 200 }), { widthPx: W, heightPx: H } = p.canvas, layers = [];
  const piece = (id, x, y, w, h, seed) => { const l = F.createShapeLayer(p, 'rect', seed % 2 ? '#c03028' : '#2860c0'); return { ...l, id, seed, width: w * W, height: h * H, transform: { ...l.transform, x: x * W, y: y * H, scale: 1, rotation: 0.03 * (seed % 7) } }; };
  for (let i = 0; i < n; i++) {
    const x = 0.08 + 0.3 * (i % 3), y = 0.03 + (0.94 * Math.floor(i / 3)) / Math.ceil(n / 3);
    if (i % 2) layers.push(piece(`under${i}`, x + 0.05, y, 0.1, 0.022, i));
    layers.push({ ...F.createGlueLayer(p), id: `line${i}`, seed: i, glue: 'hot-glue', laid: M.glueLaid('hot-glue', 0.5), strokes: [{ widthMm: 2.5, points: [[x * W, y * H], [(x + 0.1) * W, (y + 0.004) * H], [(x + 0.18) * W, y * H]] }] });
    layers.push(piece(`on${i}`, x + 0.13, y, 0.06, 0.022, i + 100));
  }
  const project = { ...p, id: 'heap', layers };
  useStore.setState({ project });
  engine.setProject(project);
  await engine.whenIdle();
  window.__e = engine;
};
// (how long the page is held where grids are put away, a step at a time, and where they are taken out again: glue/hotSim/lean.ts)
await page.evaluate(async () => {
  const { Lean } = await import('/src/glue/hotSim/lean.ts').catch(() => ({})), t = (window.__held = { step: 0, steps: 0, all: 0, out: 0, outs: 0, allOut: 0 });
  if (!Lean) return;
  const pack = Lean.prototype.pack, out = Object.getOwnPropertyDescriptor(Lean.prototype, 'value').get;
  Lean.prototype.pack = function* () { const g = pack.call(this); for (;;) { const a = performance.now(), r = g.next(), ms = performance.now() - a; t.step = Math.max(t.step, ms); t.all += ms; t.steps++; if (r.done) return; yield; } };
  Object.defineProperty(Lean.prototype, 'value', { get() { const away = !this.whole && !this.seen?.deref(), a = performance.now(), v = out.call(this); if (away) { const ms = performance.now() - a; t.out = Math.max(t.out, ms); t.allOut += ms; t.outs++; } return v; } });
});
await page.evaluate(MAKE, LINES);
say(`the card is cut: ${LINES} lines`);
let toldAt = Date.now();
const settled = async () => {
  for (let still = 0; still < 3; ) {
    const q = await page.evaluate(async (n) => { const c = await import('/src/glue/hotSim/cache.ts'); const ids = Array.from({ length: n }, (_, i) => `line${i}`); return [c.slowShapePending(ids), ids.filter((i) => /^1(,1)*$/.test(c.hotSettleKey(i))).length, c.hotSimGeneration()]; }, LINES);
    still = q[0] || q[1] < LINES ? 0 : still + 1;
    if (Date.now() - toldAt > 20000 && (toldAt = Date.now())) say(`settled ${q[1]} of ${LINES}`);
    await page.waitForTimeout(2000);
  }
};
const rows = {};
for (const view of VIEWS) {
  if (view === 'photo') {
    const how = await page.evaluate(async (real) => {
      const get = (q) => import(/* @vite-ignore */ `/src/${q}`), { useStore } = await get('state/store.ts'), { project } = useStore.getState();
      if (real) {
        if (!navigator.gpu || !(await navigator.gpu.requestAdapter().catch(() => null))) return 'no WebGPU here';
        const { openStudio } = await get('raytrace/photo/session.ts'), { ANGLES } = await get('raytrace/photo/camera.ts'), s = await openStudio(project);
        await s.take(ANGLES[0], { width: 720, height: 540, samples: 1 });
        s.close();
        return '';
      }
      // (all of a photo up to the first ray, as RayRenderer.ts photoSheets has it, and its end)
      const { photoGlue, photoStrokes } = await get('three/scene3d/photoGlue.ts'), { SceneBuilder } = await get('three/scene3d/index.ts'), { LIFE } = await get('raytrace/shape/life.ts'), { computeLight } = await get('render/light.ts'), { laySlow } = await get('glue/hotSim/cache.ts'), G = await get('three/scene3d/glue.ts');
      const input = window.__e.renderInput(project);
      await laySlow(photoStrokes([input]));
      await photoGlue([input]);
      new SceneBuilder().build(input, { light: computeLight(project), photo: LIFE });
      G.dropPhotoGlue?.();
      return '';
    }, REAL).catch((e) => String(e).slice(0, 300));
    if (how) { say(`photo left out: ${how}`); continue; }
  } else {
    const ok = await page.evaluate(async (v) => { const r = await window.__e.setRenderMode(v); return r?.ok ?? r; }, view);
    if (ok === false) { say(`${view} cannot be shown`); continue; }
  }
  await settled();
  say(`${view}: settled`);
  rows[view] = await snapshot();
  say(`${view}: ${(rows[view].all / 1e6).toFixed(0)} MB in arrays`);
  for (const [w, [bytes, n]] of rows[view].ways) console.log(`${(bytes / 1e6).toFixed(1).padStart(8)} MB  ${String(n).padStart(5)}  ${w}`);
}
const names = [...new Set(Object.values(rows).flatMap((r) => r.table.map(([k]) => k)))], mb = (v) => (v === undefined ? '' : (v / 1e6).toFixed(1)).padStart(10);
console.log(['MB'.padEnd(52), ...Object.keys(rows).map((v) => v.padStart(10))].join(''));
for (const k of names.sort((a, b) => a.localeCompare(b))) console.log(k.padEnd(52) + Object.values(rows).map((r) => mb(new Map(r.table).get(k))).join(''));
console.log('all arrays'.padEnd(52) + Object.values(rows).map((r) => mb(r.all)).join(''));
// (the glue moved by a hair: all of it is laid out anew from what was put away)
if (VIEWS.includes('three')) {
  await page.evaluate(async () => {
    await window.__e.setRenderMode('three');
    const { useStore } = await import('/src/state/store.ts'), { project } = useStore.getState(), now = { ...project, layers: project.layers.map((l) => ({ ...l, transform: { ...l.transform, x: l.transform.x + 0.5 } })) };
    useStore.setState({ project: now });
    window.__e.setProject(now);
  });
  await page.waitForTimeout(8000);
}
const held = await page.evaluate(() => window.__held);
console.log(`grids put away: ${held.steps} steps, the longest ${held.step.toFixed(1)} ms (${(held.all / held.steps).toFixed(2)} on average); taken out ${held.outs} times, the longest ${held.out.toFixed(1)} ms (${(held.allOut / Math.max(1, held.outs)).toFixed(2)} on average)`);
if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1));
await browser.close();
