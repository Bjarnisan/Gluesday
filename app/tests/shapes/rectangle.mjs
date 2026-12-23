#!/usr/bin/env node
/**
 * Is a rectangular card still drawn exactly as before (CUT-190)? Exports one card in many states: with and without the table, with
 * every tool along its edge, crumpled, burnt, with a filter. Run it once on the code before a change and once after:
 *
 *   node tests/shapes/rectangle.mjs --base http://localhost:5173 --save <folder>
 *   node tests/shapes/rectangle.mjs --base http://localhost:5173 --against <folder>
 *
 * Compares the pixels, not the files. Exit code 1 when one of them differs by more than the graphics driver does by itself
 * (one step of 255 on a few pixels, see settleGpu in tests/zoom/lib.mjs).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, log, withDemo } from '../zoom/lib.mjs';
import { decodePng } from '../zoom/img.mjs';

const SAVE = flag('save'), AGAINST = flag('against'), SCALE = Number(flag('scale', 0.5));
if (!SAVE && !AGAINST) throw new Error('--save <folder> or --against <folder>');
if (SAVE) mkdirSync(String(SAVE), { recursive: true });

const EDGES = ['clean', 'scissors', 'knife', 'torn', 'burned', 'pinking', 'deckle', 'laser'];
const STATES = [
  { name: 'no-table', edge: 'scissors', table: false },
  ...EDGES.map((edge) => ({ name: `table-${edge}`, edge, table: true })),
  { name: 'crumpled-table', edge: 'scissors', table: true, crease: true },
  { name: 'crumpled-torn', edge: 'torn', table: true, crease: true },
  { name: 'burnt-table', edge: 'scissors', table: true, burn: true },
  { name: 'burnt-no-table', edge: 'clean', table: false, burn: true },
];

async function pageSide({ state, scale }) {
  const st = window.__store, e = window.__engine;
  const start = (window.__start ??= st.getState().project);
  let p = { ...start, background: { ...start.background, edge: state.edge, surface: 'wood' }, finish: { ...start.finish, showSurface: state.table } };
  if (state.crease) {
    // a sheet that was really crumpled (the simulation without its film), once per run
    const { creaseMeta } = await import('/src/crumple/apply.ts');
    if (!window.__sheet) {
      const { storyOf } = await import('/src/crumple/story.ts');
      const { encodeSheet } = await import('/src/crumple/format.ts');
      const { CREASE_MIME } = await import('/src/crumple/record.ts');
      const { startBake, creaseMap } = await import('/src/crumple/maps.ts');
      const mm = p.canvas.dpi / 25.4, w = p.canvas.widthPx / mm, h = p.canvas.heightPx / mm;
      const it = storyOf({ w, h, seed: 5, solid: () => 0, sight: () => 0 }, () => {}, { sheet() {}, pressed() {}, marks() {} }, () => true);
      let r = it.next();
      while (!r.done) r = it.next();
      const { sheet, ...end } = r.value;
      const bytes = encodeSheet({ w, h, mat: sheet.mat, tris: sheet.tris, bend: sheet.bend, ...end, core: { w: 1, h: 1, data: new Uint8Array(1) } });
      await startBake('cr_test', new Blob([bytes], { type: CREASE_MIME }));
      for (let i = 0; i < 600 && !creaseMap('cr_test'); i++) await new Promise((r) => setTimeout(r, 100));
      window.__sheet = true;
    }
    p = { ...p, assets: { ...p.assets, cr_test: creaseMeta('cr_test', 1) }, crease: { v: 1, sheets: ['cr_test'], relief: 1, at: Object.fromEntries(p.layers.map((l) => [l.id, { ...l.transform }])) } };
  }
  if (state.burn) {
    const { encodeBurn, emptyGrid } = await import('/src/model/burn.ts');
    const cell = 12, g = emptyGrid(0, 0, cell, Math.ceil(p.canvas.widthPx / cell), Math.ceil(p.canvas.heightPx / cell));
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      const d = Math.hypot(x - g.w * 0.98, y - g.h * 0.3) / g.w;
      g.scorch[y * g.w + x] = 255 * Math.max(0, 1 - d * 4);
      g.gone[y * g.w + x] = d < 0.1 ? 255 : 0;
    }
    p = { ...p, burn: encodeBurn(g) };
  }
  st.setState({ project: p });
  await new Promise((r) => setTimeout(r, 300));
  await e.whenWarm();
  await e.whenIdle();
  await e.exportPng(scale);
  const b = new Uint8Array(await (await e.exportPng(scale)).arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}

let bad = 0;
await withDemo({ width: 1200, height: 800, dpr: 1, settle: true }, async (h) => {
  for (const state of STATES) {
    let png;
    try {
      png = Buffer.from(await h.page.evaluate(pageSide, { state, scale: SCALE }), 'base64');
    } catch (err) {
      log(`${state.name}: could not be made (${String(err.message).split('\n')[0]})`);
      bad++;
      continue;
    }
    if (SAVE) {
      writeFileSync(join(String(SAVE), `${state.name}.png`), png);
      log(`${state.name}: saved`);
      continue;
    }
    const file = join(String(AGAINST), `${state.name}.png`);
    if (!existsSync(file)) { log(`${state.name}: nothing to compare with`); bad++; continue; }
    const a = decodePng(readFileSync(file)), b = decodePng(png);
    let n = 0, most = 0;
    if (a.w !== b.w || a.h !== b.h) { n = -1; most = 255; }
    else for (let i = 0; i < a.data.length; i += 1) { const d = Math.abs(a.data[i] - b.data[i]); if (d) { n++; if (d > most) most = d; } }
    const ok = most <= 1 && n < a.data.length * 0.001;
    if (!ok) { bad++; if (flag('out')) { mkdirSync(String(flag('out')), { recursive: true }); writeFileSync(join(String(flag('out')), `${state.name}-new.png`), png); } }
    log(`${ok ? 'PASS' : 'FAIL'} ${state.name}: ${n} values differ, by at most ${most}`);
  }
  if (h.errors.length) log('page errors:\n' + h.errors.slice(0, 8).join('\n'));
});
process.exit(bad ? 1 : 0);
