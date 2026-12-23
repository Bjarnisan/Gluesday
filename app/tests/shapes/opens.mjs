#!/usr/bin/env node
/**
 * Is a rectangular card that opens still exactly what it was (CUT-190, CUT-195)? Pictures of its four pages and of the open card, both
 * folded prints, and a fingerprint of all its meshes, in 3D paper and in a photo, shut, open and standing. Run it once on the code
 * before a change and once after:
 *
 *   node tests/shapes/opens.mjs --base http://localhost:5173 --save <folder>
 *   node tests/shapes/opens.mjs --base http://localhost:5173 --against <folder>
 *
 * Pictures may differ by what the graphics driver does by itself (see rectangle.mjs), everything else not at all. Exit code 1 if it does.
 * (The front of the crumpled card differs from itself from run to run: some 280 values by up to 3. Compare the old code with itself first.)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, log, withDemo } from '../zoom/lib.mjs';
import { decodePng } from '../zoom/img.mjs';

const SAVE = flag('save'), AGAINST = flag('against'), only = flag('only')?.split(',');
if (!SAVE && !AGAINST) throw new Error('--save <folder> or --against <folder>');
if (SAVE) mkdirSync(String(SAVE), { recursive: true });

const STATES = [
  { name: 'side', fold: 'side' },
  { name: 'top', fold: 'top' },
  { name: 'side-torn', fold: 'side', edge: 'torn', color: '#b3202c' },
  { name: 'top-scissors', fold: 'top', edge: 'scissors', skill: 0, color: '#1d6b3a' },
  { name: 'side-crumpled', fold: 'side', edge: 'scissors', crease: true },
].filter((s) => !only || only.includes(s.name));

async function pageSide(state) {
  const st = window.__store, e = window.__engine, start = (window.__start ??= st.getState().project);
  const { foldCard, PAGE_IDS, pageProject, switchPage } = await import('/src/model/pages.ts');
  let p = structuredClone(start);
  if (state.edge) p.background.edge = state.edge;
  if (state.color) p.background.color = state.color;
  if (state.skill !== undefined) p.pieceDefaults = { ...p.pieceDefaults, skill: state.skill };
  p = foldCard(p, state.fold);
  // a piece or two on each of the other pages
  const some = (n, m) => start.layers.slice(n, m).map((l) => ({ ...structuredClone(l), id: `${l.id}-${n}` }));
  p.opening.parked = { 'inside-left': { face: { color: '#f3e7c9', imageAssetId: null }, layers: some(0, 2) }, 'inside-right': { face: { color: '#ffffff', imageAssetId: null }, layers: some(2, 5) }, back: { face: { color: p.background.color, imageAssetId: null }, layers: some(1, 2) } };
  if (state.crease) {
    const { creaseMeta } = await import('/src/crumple/apply.ts'), { storyOf } = await import('/src/crumple/story.ts'), { encodeSheet } = await import('/src/crumple/format.ts');
    const { CREASE_MIME } = await import('/src/crumple/record.ts'), { startBake, creaseMap } = await import('/src/crumple/maps.ts');
    const mm = p.canvas.dpi / 25.4, w = p.canvas.widthPx / mm, h = p.canvas.heightPx / mm;
    const it = storyOf({ w, h, seed: 5, solid: () => 0, sight: () => 0 }, () => {}, { sheet() {}, pressed() {}, marks() {} }, () => true);
    let r = it.next();
    while (!r.done) r = it.next();
    const { sheet, ...end } = r.value;
    await startBake('cr_test', new Blob([encodeSheet({ w, h, mat: sheet.mat, tris: sheet.tris, bend: sheet.bend, ...end, core: { w: 1, h: 1, data: new Uint8Array(1) } })], { type: CREASE_MIME }));
    for (let i = 0; i < 600 && !creaseMap('cr_test'); i++) await new Promise((r) => setTimeout(r, 100));
    p = { ...p, assets: { ...p.assets, cr_test: creaseMeta('cr_test', 1) }, crease: { v: 1, sheets: ['cr_test'], relief: 1, at: Object.fromEntries(p.layers.map((l) => [l.id, { ...l.transform }])) } };
  }
  st.setState({ project: p });
  await new Promise((r) => setTimeout(r, 300));
  await e.whenWarm();
  await e.whenIdle();
  const b64 = async (b) => { const u = b instanceof Uint8Array ? b : new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const hash = (b) => { let h = 2166136261; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619) >>> 0; return `${b.length}:${h}`; };
  const print = (a) => hash(new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2)), floats = (...v) => print(Float32Array.from(v.flat(3)));

  // the pictures
  const pictures = {};
  await e.exportPng(0.5);
  pictures.front = await b64(await e.exportPng(0.5));
  st.setState({ project: switchPage(p, 'inside-left') });
  await new Promise((r) => setTimeout(r, 300));
  await e.whenIdle();
  pictures.inside = await b64(await e.exportPng(0.5));
  const { renderPages } = await import('/src/ui/pages/savePages.ts');
  for (const [name, png] of Object.entries(await renderPages(p))) pictures[name.replace('.png', '')] = await b64(png);
  // the prints
  const { defaultOptions, planExport } = await import('/src/export/choices.ts'), { makeFile } = await import('/src/export/run.ts'), files = {};
  for (const choice of ['home', 'shop']) files[choice] = hash(new Uint8Array(await (await makeFile(planExport(p, choice, { ...defaultOptions(choice, p), make: 'folded', format: 'pdf' }), 'card')).blob.arrayBuffer()));

  // the meshes: on screen...
  const list = await e.renderInputs(PAGE_IDS.map((page) => pageProject(p, page))), inputs = Object.fromEntries(PAGE_IDS.map((page, i) => [page, list[i]]));
  const { SceneBuilder } = await import('/src/three/scene3d/index.ts'), { bookFrom, nominalTarget, opened, reachOf } = await import('/src/ui/pages/card3d/folded.ts');
  const { edgeIn, poseBook, faceMid } = await import('/src/ui/pages/card3d/book.ts'), { panelSheet } = await import('/src/sheet/card.ts');
  const builder = new SceneBuilder(), scenes = Object.fromEntries(PAGE_IDS.map((page) => [page, builder.build(inputs[page], { flat: true })]));
  const book = bookFrom(Object.fromEntries(PAGE_IDS.map((page) => [page, inputs[page].project])), state.fold, scenes, panelSheet(inputs.front.project)), reach = reachOf(p, book), meshes = {};
  for (const pose of ['closed', 'open', 'standing']) {
    const at = { theta: opened(reach, nominalTarget(pose, state.fold)), lag: 0, stand: pose === 'standing' ? 1 : 0, flip: 0 }, { scene, min, max, edge } = poseBook(book, at, pose);
    meshes[`screen ${pose}`] = [...scene.sheets, ...scene.solids].map((s) => [s.id, print(s.mesh.position), print(s.mesh.normal), print(s.mesh.index), s.mesh.edgeMm ? print(s.mesh.edgeMm) : ''].join('|')).concat(floats(min, max, edge, edgeIn(book, at), faceMid(book), scene.camera.target));
  }
  // ...and in a photo
  const { foldedCard, foldLine, stand } = await import('/src/raytrace/shape/standing.ts'), work = foldedCard(p, inputs, undefined);
  let step = work.next();
  while (!step.done) step = work.next();
  const card = step.value;
  meshes.photo = PAGE_IDS.flatMap((page) => [...card.scenes[page].sheets, ...card.scenes[page].solids].map((s) => [page, s.id, print(s.mesh.position), print(s.mesh.normal), print(s.mesh.index)].join('|')));
  for (const page of ['front', 'back']) { const l = foldLine(p, card, page); meshes.photo.push(l ? [page, print(l.mesh.positions), hash(l.tex.data)].join('|') : `${page} none`); }
  for (const pose of ['closed', 'open', 'standing']) {
    const s = stand(p, card, { pose, fold: state.fold }, -2.5), v = [];
    for (const page of PAGE_IDS) for (const [x, y] of [[5, 5], [60, 80], [110, 160]]) { const a = [0, 0, 0], n = [0, 0, 0]; s.place[page](x, y, 0.5, 0, 0, 1, a, n); v.push(a, n); }
    meshes[`photo ${pose}`] = [floats(s.w, s.h, s.top, s.points, s.face, s.seen, s.yaw ?? 0), floats(v)];
  }
  return { pictures, exact: { files, ...meshes } };
}

let bad = 0;
await withDemo({ width: 1200, height: 800, dpr: 1, settle: true }, async (h) => {
  for (const state of STATES) {
    const got = await h.page.evaluate(pageSide, state), json = join(String(SAVE || AGAINST), `${state.name}.json`), at = (k) => join(String(SAVE || AGAINST), `${state.name}-${k}.png`);
    if (SAVE) {
      writeFileSync(json, JSON.stringify(got.exact, null, 1));
      for (const [k, png] of Object.entries(got.pictures)) writeFileSync(at(k), Buffer.from(png, 'base64'));
      log(`${state.name}: saved, ${Object.keys(got.pictures).length} pictures, ${got.exact.photo.length} meshes in the photo`);
      continue;
    }
    const old = JSON.parse(readFileSync(json, 'utf8')), off = [];
    for (const k of Object.keys(old)) if (JSON.stringify(old[k]) !== JSON.stringify(got.exact[k])) off.push(`${k}: ${Array.isArray(old[k]) ? old[k].map((v, i) => (v === got.exact[k][i] ? null : `${v} -> ${got.exact[k][i]}`)).filter(Boolean).slice(0, 3).join('; ') : `${JSON.stringify(old[k])} -> ${JSON.stringify(got.exact[k])}`}`);
    for (const [k, png] of Object.entries(got.pictures)) {
      const a = decodePng(readFileSync(at(k))), b = decodePng(Buffer.from(png, 'base64'));
      let n = 0, most = 0;
      if (a.w !== b.w || a.h !== b.h) { n = -1; most = 255; } else for (let i = 0; i < a.data.length; i++) { const d = Math.abs(a.data[i] - b.data[i]); if (d) { n++; most = Math.max(most, d); } }
      if (most > 1 || n > a.data.length * 0.001) {
        off.push(`picture ${k}: ${n} values, by up to ${most}`);
        if (flag('out')) { mkdirSync(String(flag('out')), { recursive: true }); writeFileSync(join(String(flag('out')), `${state.name}-${k}-new.png`), Buffer.from(png, 'base64')); }
      }
    }
    if (off.length) bad++;
    log(`${off.length ? 'FAIL' : 'PASS'} ${state.name}: ${Object.keys(got.pictures).length} pictures, ${Object.keys(old).length} groups of numbers${off.length ? `\n  ${off.join('\n  ')}` : ''}`);
  }
  if (h.errors.length) log('page errors:\n' + [...new Set(h.errors.map((x) => x.replace(/^[\d.]+s /, '')))].slice(0, 5).join('\n'));
});
process.exit(bad ? 1 : 0);
