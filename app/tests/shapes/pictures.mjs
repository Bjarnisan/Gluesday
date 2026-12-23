/**
 * Pictures of cards with a shape, to look at.
 *   node tests/shapes/pictures.mjs --base http://localhost:5478 --out <dir> [--only name,name] [--scale 0.5] [--screen] [--mode standard,three,raytrace]
 * --screen: also what the viewport shows (the card on the desk).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, has, log, waitRenderIdle, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', '')), scale = Number(flag('scale', 0.5));
const only = flag('only')?.split(','), screen = has('screen'), modes = String(flag('mode', 'standard')).split(',');
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });

const KINDS = ['rounded', 'circle', 'heart', 'star', 'tree', 'bauble', 'house', 'tag', 'stamp', 'oval'];
const SKILLS = { daycare: 0, kindergarten: 0.25, weekend: 0.5, master: 0.75, godlike: 1 }; // model/skill.ts SKILL_LADDER
const v = 1, WEEK = SKILLS.weekend;
const states = [
  ...KINDS.map((kind) => ({ name: `shape-${kind}`, shape: { v, kind }, edge: 'scissors', skill: WEEK, table: true })),
  ...KINDS.map((kind) => ({ name: `bare-${kind}`, shape: { v, kind }, edge: 'scissors', skill: WEEK, table: false })),
  ...Object.entries(SKILLS).map(([n, skill]) => ({ name: `heart-${n}`, shape: { v, kind: 'heart' }, edge: 'scissors', skill, table: true })),
  ...Object.entries(SKILLS).map(([n, skill]) => ({ name: `stamp-${n}`, shape: { v, kind: 'stamp' }, edge: 'scissors', skill, table: true })),
  ...['torn', 'pinking', 'burned', 'knife', 'laser', 'deckle'].map((edge) => ({ name: `heart-${edge}`, shape: { v, kind: 'heart' }, edge, skill: WEEK, table: true })),
  { name: 'heart-torn-bare', shape: { v, kind: 'heart' }, edge: 'torn', skill: WEEK, table: false },
  { name: 'out-table', edge: 'scissors', skill: WEEK, table: true, out: true },
  { name: 'out-bare', edge: 'scissors', skill: WEEK, table: false, out: true },
  { name: 'out-cut', edge: 'scissors', skill: WEEK, table: true, out: false, moved: true },
  { name: 'out-heart', shape: { v, kind: 'heart' }, edge: 'scissors', skill: WEEK, table: true, out: true },
  { name: 'out-heart-bare', shape: { v, kind: 'heart' }, edge: 'scissors', skill: WEEK, table: false, out: true },
  ...['heart', 'stamp', 'tag'].flatMap((kind) => ['crease', 'singe', 'match', 'glitter', 'cocoa'].map((does) => ({ name: `${does}-${kind}`, shape: { v, kind }, edge: 'scissors', skill: WEEK, table: false, does }))),
  { name: 'crease-heart-table', shape: { v, kind: 'heart' }, edge: 'scissors', skill: WEEK, table: true, does: 'crease' },
  ...['crease', 'singe', 'match', 'cocoa'].map((does) => ({ name: `${does}-daycare`, shape: { v, kind: 'heart' }, edge: 'scissors', skill: 0, table: true, does })),
  { name: 'singe-heart-table', shape: { v, kind: 'heart' }, edge: 'scissors', skill: WEEK, table: true, does: 'singe' },
  { name: 'match-heart-table', shape: { v, kind: 'heart' }, edge: 'scissors', skill: WEEK, table: true, does: 'match' },
  // (a card that opens: its inside lies under what burnt away)
  { name: 'singe-fold-heart', shape: { v, kind: 'heart' }, edge: 'scissors', skill: WEEK, table: true, does: 'singe', fold: true },
  { name: 'match-fold-heart', shape: { v, kind: 'heart' }, edge: 'scissors', skill: WEEK, table: true, does: 'match', fold: true },
  { name: 'singe-fold-rect', edge: 'scissors', skill: WEEK, table: true, does: 'singe', fold: true },
  { name: 'singe-rect-table', edge: 'scissors', skill: 0, table: true, does: 'singe' },
  { name: 'match-rect', edge: 'scissors', skill: WEEK, table: false, does: 'match' },
  { name: 'match-rect-table', edge: 'scissors', skill: WEEK, table: true, does: 'match' },
  // (a line of glue over the card, both holes and the tree: gone over the holes, there on the tree)
  { name: 'glue-rect-table', edge: 'scissors', skill: WEEK, table: true, does: 'glue' },
  { name: 'glue-heart-table', shape: { v, kind: 'heart' }, edge: 'scissors', skill: WEEK, table: true, does: 'glue' },
  { name: 'singe-out', edge: 'scissors', skill: WEEK, table: false, out: true, does: 'singe' },
].filter((s) => !only || only.some((o) => s.name === o || (o.endsWith('*') && s.name.startsWith(o.slice(0, -1)))));

/** Runs in the page: what can be done to a card after it was made. */
async function happen(what) {
  const st = window.__store, e = window.__engine;
  let p = st.getState().project;
  const { widthPx: W, heightPx: H, dpi } = p.canvas, mm = dpi / 25.4;
  if (what === 'singe') return (await import('/src/burn/actions.ts')).burnTheEdges();
  if (what === 'glue') {
    const { createGlueLayer } = await import('/src/model/factory.ts');
    p = { ...p, layers: [...p.layers, { ...createGlueLayer(p), glue: 'pva', strokes: [{ points: Array.from({ length: 60 }, (_, i) => [(i / 59) * W, H * 0.53]), widthMm: 6 }] }] };
  }
  if (what === 'match' || what === 'glue') {
    const { emptyGrid, encodeBurn } = await import('/src/model/burn.ts');
    const cell = 12, g = emptyGrid(0, 0, cell, Math.ceil(W / cell), Math.ceil(H / cell));
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      const d = Math.min(Math.hypot(x - g.w * 0.2, y - g.h * 0.55), Math.hypot(x - g.w * 0.6, y - g.h * 0.5)) / g.w;
      g.scorch[y * g.w + x] = 255 * Math.max(0, 1 - d * 4);
      g.gone[y * g.w + x] = d < 0.1 ? 255 : 0;
    }
    return st.setState({ project: { ...p, burn: encodeBurn(g) } });
  }
  if (what === 'cocoa') {
    // a puddle that ran over the edge, dark at its rim
    const { emptySpill, encodeSpill } = await import('/src/model/spill.ts');
    const cell = 12, g = emptySpill(0, 0, cell, Math.ceil(W / cell), Math.ceil(H / cell)), n = g.w * g.h;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      const d = Math.hypot(x - g.w * 0.2, y - g.h * 0.42) / g.w / (1 + 0.12 * Math.sin(5 * Math.atan2(y - g.h * 0.42, x - g.w * 0.2))), i = y * g.w + x;
      if (d < 0.36) { g.bytes[i] = 70; g.bytes[2 * n + i] = 200; }
      if (Math.abs(d - 0.355) < 0.012) g.bytes[n + i] = 170;
    }
    return st.setState({ project: { ...p, spill: encodeSpill(g) } });
  }
  if (what === 'glitter') {
    const { createGlueLayer } = await import('/src/model/factory.ts');
    const line = (y) => Array.from({ length: 60 }, (_, i) => [(i / 59) * W, y + 40 * Math.sin(i / 4)]);
    const glue = { ...createGlueLayer(p), glue: 'pva', strokes: [{ points: line(H * 0.45), widthMm: 6 }, { points: line(H * 0.6), widthMm: 6 }] };
    st.setState({ project: { ...p, layers: [...p.layers, glue] } });
    await e.whenIdle();
    return void (await (await import('/src/glitter/actions.ts')).pourGlitter({ path: null }));
  }
  const { creaseMeta } = await import('/src/crumple/apply.ts');
  if (!window.__sheet) {
    const { storyOf } = await import('/src/crumple/story.ts');
    const { encodeSheet } = await import('/src/crumple/format.ts');
    const { CREASE_MIME } = await import('/src/crumple/record.ts');
    const { startBake, creaseMap } = await import('/src/crumple/maps.ts');
    const w = W / mm, h = H / mm, it = storyOf({ w, h, seed: 5, solid: () => 0, sight: () => 0 }, () => {}, { sheet() {}, pressed() {}, marks() {} }, () => true);
    let r = it.next();
    while (!r.done) r = it.next();
    const { sheet, ...end } = r.value;
    await startBake('cr_test', new Blob([encodeSheet({ w, h, mat: sheet.mat, tris: sheet.tris, bend: sheet.bend, ...end, core: { w: 1, h: 1, data: new Uint8Array(1) } })], { type: CREASE_MIME }));
    for (let i = 0; i < 600 && !creaseMap('cr_test'); i++) await new Promise((ok) => setTimeout(ok, 100));
    window.__sheet = true;
  }
  st.setState({ project: { ...p, assets: { ...p.assets, cr_test: creaseMeta('cr_test', 1) }, crease: { v: 1, sheets: ['cr_test'], relief: 1, at: Object.fromEntries(p.layers.map((l) => [l.id, { ...l.transform }])) } } });
}

await withDemo({ width: 1100, height: 900, dpr: 1 }, async ({ page, errors }) => {
  await page.evaluate(() => { window.__first = window.__store.getState().project; });
  for (const s of states) {
    await page.evaluate(async (s) => {
      const first = structuredClone(window.__first), p = s.fold ? (await import('/src/model/pages.ts')).foldCard(first, 'side') : first, { widthPx: W, heightPx: H } = p.canvas;
      p.background = { ...p.background, edge: s.edge };
      if (s.shape) p.background.shape = s.shape;
      if (s.out) p.background.overEdge = 'out';
      p.pieceDefaults = { ...p.pieceDefaults, skill: s.skill };
      p.finish = { ...p.finish, showSurface: s.table };
      if (s.out !== undefined) {
        // the first pieces go to the edges
        const at = [[0.02, 0.2, -0.2], [0.97, 0.35, 0.15], [0.3, 0.99, 0.1], [0.75, 0.02, -0.1]];
        p.layers.filter((l) => ['image', 'shape', 'text'].includes(l.kind)).slice(0, at.length).forEach((l, i) => { l.transform = { ...l.transform, x: at[i][0] * W, y: at[i][1] * H, rotation: at[i][2] }; });
      }
      window.__store.setState({ project: p });
    }, s);
    await waitRenderIdle(page);
    if (s.does) {
      await page.evaluate(happen, s.does);
      await waitRenderIdle(page);
    }
    for (const mode of modes) {
      const url = await page.evaluate(async ([scale, mode, many]) => {
        if (many) await window.__engine.setRenderMode(mode);
        const b = await window.__engine.exportPng(scale, mode === 'raytrace' ? 'preview' : 'final'), u = new Uint8Array(await b.arrayBuffer());
        let t = '';
        for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
        return btoa(t);
      }, [scale, mode, modes.length > 1 || mode !== 'standard']);
      writeFileSync(join(out, `${s.name}${mode === 'standard' ? '' : `-${mode}`}.png`), Buffer.from(url, 'base64'));
    }
    if (screen) {
      await waitRenderIdle(page);
      await page.screenshot({ path: join(out, `${s.name}-screen.png`) });
    }
    log(s.name);
  }
  const mine = errors.filter((e) => !e.includes('502'));
  if (mine.length) log('page errors:\n' + mine.slice(0, 8).join('\n'));
});
