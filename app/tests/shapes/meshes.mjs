#!/usr/bin/env node
/**
 * Is a rectangular card still built from exactly the same meshes in 3D and in a photo (CUT-190)? Takes a fingerprint of every mesh of one
 * card in many states. Run it once on the code before a change and once after:
 *
 *   node tests/shapes/meshes.mjs --base http://localhost:5173 --save <file.json>
 *   node tests/shapes/meshes.mjs --base http://localhost:5173 --against <file.json>
 *
 * Exit code 1 when a single number of a mesh, or a key, is another.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { flag, log, withDemo } from '../zoom/lib.mjs';

const SAVE = flag('save'), AGAINST = flag('against');
if (!SAVE && !AGAINST) throw new Error('--save <file> or --against <file>');

const STATES = ['plain', 'daycare', 'godlike', 'over-the-edge', 'glue', 'peeled', 'burnt', 'window'];

async function pageSide(state) {
  const st = window.__store, e = window.__engine;
  const start = (window.__start ??= st.getState().project);
  const p = structuredClone(start), { widthPx: W, heightPx: H } = p.canvas;
  const { createGlueLayer, createShapeLayer } = await import('/src/model/factory.ts');
  if (state === 'daycare') p.pieceDefaults = { ...p.pieceDefaults, skill: 0 };
  if (state === 'godlike') p.pieceDefaults = { ...p.pieceDefaults, skill: 1 };
  if (state === 'over-the-edge') p.layers.forEach((l, i) => Object.assign(l.transform, { x: [0.02, 0.97, 0.3, 0.75][i % 4] * W, y: [0.2, 0.35, 0.99, 0.02][i % 4] * H }));
  if (state === 'glue') {
    const line = (y) => Array.from({ length: 60 }, (_, i) => [(i / 59) * W, y + 40 * Math.sin(i / 4)]);
    for (const [k, glue] of ['pva', 'hot-glue'].entries()) p.layers.push({ ...createGlueLayer(p), id: `glue-${k}`, seed: 7 + k, glue, strokes: [{ points: line(H * (0.45 + 0.15 * k)), widthMm: 4 }] });
  }
  if (state === 'peeled') p.peels = [{ x: 60, y: 60, w: 40, h: 30, rotation: 0.2, seed: 3, strength: 0.7, kind: 'fibre-tear', glue: 'glue-stick', layerId: 'gone', skill: 0.5 }];
  if (state === 'burnt') {
    const { encodeBurn, emptyGrid } = await import('/src/model/burn.ts');
    const cell = 12, g = emptyGrid(0, 0, cell, Math.ceil(W / cell), Math.ceil(H / cell));
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      const d = Math.hypot(x - g.w * 0.98, y - g.h * 0.3) / g.w;
      g.scorch[y * g.w + x] = 255 * Math.max(0, 1 - d * 4);
      g.gone[y * g.w + x] = d < 0.1 ? 255 : 0;
    }
    p.burn = encodeBurn(g);
  }
  if (state === 'window') {
    const l = createShapeLayer?.(p, 'star') ?? null;
    if (l) p.layers.push({ ...l, id: 'window-1', seed: 11, window: { v: 1, tissue: '#d04040' }, transform: { ...l.transform, x: W * 0.4, y: H * 0.25, rotation: 0.2, scale: 1 } });
  }
  // (new layers come with random seeds)
  const still = (o) => { for (const k of Object.keys(o)) if (k === 'seed') o[k] = 11; else if (o[k] && typeof o[k] === 'object') still(o[k]); };
  if (state === 'glue' || state === 'window') p.layers.slice(start.layers.length).forEach(still);
  st.setState({ project: p });
  // (the key of hot glue has a counter of this run in it, and the scene's has that key: there only the numbers count)
  const runs = state === 'glue';
  await new Promise((r) => setTimeout(r, 300));
  await e.whenWarm();
  await e.whenIdle();
  const { SceneBuilder } = await import('/src/three/scene3d/build.ts');
  const { LIFE } = await import('/src/raytrace/shape/life.ts');
  const print = (a) => {
    const b = new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2);
    let h = 2166136261;
    for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619) >>> 0;
    return `${a.length}:${h}`;
  };
  const out = {};
  for (const [how, opts] of [['live', {}], ['photo', { photo: LIFE }]]) {
    const s = new SceneBuilder().build(e.renderInput(p), opts);
    out[how] = {
      scene: [runs ? '' : s.version, s.widthMm, s.heightMm, s.topMm, s.table].join('|'),
      sheets: Object.fromEntries(s.sheets.map((q) => [q.id, [q.meshVersion, q.materialVersion, print(q.mesh.position), print(q.mesh.normal), print(q.mesh.index), print(q.mesh.edgeMm)].join('|')])),
      solids: Object.fromEntries(s.solids.map((q) => [q.id, [runs ? '' : q.meshVersion, print(q.mesh.position), print(q.mesh.index)].join('|')])),
    };
  }
  return out;
}

let bad = 0;
const all = {};
await withDemo({ width: 1200, height: 800, dpr: 1 }, async (h) => {
  for (const s of STATES) {
    all[s] = await h.page.evaluate(pageSide, s);
    log(`${s}: ${['live', 'photo'].map((k) => `${k} ${Object.keys(all[s][k].sheets).length} sheets, ${Object.keys(all[s][k].solids).length} solids`).join('; ')}`);
  }
  if (h.errors.length) log('page errors:\n' + h.errors.slice(0, 5).join('\n'));
});
if (SAVE) writeFileSync(String(SAVE), JSON.stringify(all, null, 1));
else {
  const old = JSON.parse(readFileSync(String(AGAINST), 'utf8'));
  for (const s of STATES) for (const how of ['live', 'photo']) {
    const a = old[s]?.[how], b = all[s][how], off = [];
    if (!a) { log(`FAIL ${s} ${how}: nothing to compare with`); bad++; continue; }
    if (a.scene !== b.scene) off.push(`scene ${a.scene} -> ${b.scene}`);
    for (const k of ['sheets', 'solids']) for (const id of new Set([...Object.keys(a[k]), ...Object.keys(b[k])])) if (a[k][id] !== b[k][id]) off.push(`${id}: ${a[k][id]} -> ${b[k][id]}`);
    if (off.length) bad++;
    log(`${off.length ? 'FAIL' : 'PASS'} ${s} ${how}${off.length ? `: ${off.length} differ\n  ${off.slice(0, 4).join('\n  ')}` : ''}`);
  }
}
process.exit(bad ? 1 : 0);
