#!/usr/bin/env node
/**
 * Nothing black beside a card with nothing around it. Glue reads what lies under it and writes it back as solid; one row of dots past
 * the card's right or lower side, where there is nothing, was let in and came out black, beside every glued piece that sticks out.
 * Exports such cards at many sizes, looks at the screen at the same sizes, and counts dark solid dots (nothing on these cards is dark).
 *
 *   node tests/shapes/besideGlue.mjs --base http://localhost:5173 [--edges clean,torn] [--save <folder>] [--against <folder>]
 *
 * --save / --against: also keeps the exports of cards where no piece reaches the edge, or compares with them, dot by dot.
 * Exit code 1 on a dark dot or a difference.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from '../zoom/img.mjs';
import { flag, log, setView, withDemo } from '../zoom/lib.mjs';

const EDGES = String(flag('edges', 'clean,scissors,deckle,torn')).split(','), SCALES = String(flag('scales', '0.33,0.5069,0.55,0.61,0.75,1')).split(',').map(Number);
const SAVE = flag('save'), AGAINST = flag('against');
if (SAVE) mkdirSync(String(SAVE), { recursive: true });
let bad = 0;

/** One card with a star at (x, y), shares of the card, exported at every scale: how many dots are dark and solid, and a sum of all bytes. */
const pageSide = async ({ edge, shape, x, y, scales }) => {
  const F = await import('/src/model/factory.ts'), st = window.__store, e = window.__engine, p = F.startStickingOut(F.createProject({ name: 'T' }));
  Object.assign(p, { id: 'p_beside', finish: { ...p.finish, showSurface: false } });
  Object.assign(p.background, { color: '#b3202c', edge, ...(shape ? { shape: { v: 1, kind: shape } } : {}) });
  const l = F.createShapeLayer(p, 'star', '#2a6fb0');
  Object.assign(l, { id: 'l_star', seed: 100 });
  // (a new piece is laid down with a small turn of its own: without it every run has the same card)
  Object.assign(l.transform, { x: x * p.canvas.widthPx, y: y * p.canvas.heightPx, rotation: 0 });
  p.layers = [l];
  st.getState().setProject(p, { resetHistory: true });
  await new Promise((r) => setTimeout(r, 200));
  await e.whenWarm();
  await e.whenIdle();
  const out = [];
  for (const s of scales) {
    const img = await createImageBitmap(await e.exportPng(s, 'final', st.getState().project)), g = new OffscreenCanvas(img.width, img.height).getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let dark = 0, at = null;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 100 && d[i] + d[i + 1] + d[i + 2] < 30) { dark++; at ??= [(i / 4) % img.width, Math.floor(i / 4 / img.width)]; }
    const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', d))].map((v) => v.toString(16).padStart(2, '0')).join('');
    out.push({ s, dark, at, sum });
  }
  return out;
};
/** Dark dots on the screen where the star leaves the card: the card's right side is at SX, the star's middle at SY. */
const SX = 500, SY = 400;
const onScreen = async (page) => {
  const { data, w, h } = decodePng(await page.screenshot({ clip: { x: SX - 6, y: SY - 220, width: 12, height: 440 } }));
  let n = 0;
  for (let i = 0; i < w * h; i++) if (data[4 * i] + data[4 * i + 1] + data[4 * i + 2] < 30) n++;
  return n;
};

await withDemo({ width: 1200, height: 800, dpr: 1 }, async (h) => {
  for (const edge of EDGES) for (const [name, shape, x, y] of [['side', null, 1, 0.5], ['corner', null, 1, 1], ['heart', 'heart', 0.95, 0.35]]) {
    if (shape && edge === 'clean') continue;
    const r = await h.page.evaluate(pageSide, { edge, shape, x, y, scales: SCALES }), dark = r.filter((q) => q.dark);
    bad += dark.length;
    log(`${dark.length ? 'FAIL' : 'PASS'} ${edge} ${name}: ${r.map((q) => `${q.s}: ${q.dark}`).join('  ')}${dark.length ? ` (first at ${dark[0].at})` : ''}`);
    if (name !== 'side') continue;
    const seen = [];
    for (const zoom of SCALES) {
      const at = await h.page.evaluate(() => { const { widthPx: W, heightPx: H } = window.__store.getState().project.canvas; return [W, H / 2]; });
      await setView(h.page, zoom, ...at, SX + 0.3, SY); // (the side of the card runs through a dot)
      seen.push([zoom, await onScreen(h.page)]);
    }
    const wrong = seen.filter(([, n]) => n);
    bad += wrong.length;
    log(`${wrong.length ? 'FAIL' : 'PASS'} ${edge} on the screen: ${seen.map(([z, n]) => `${z}: ${n}`).join('  ')}`);
  }
  if (SAVE || AGAINST) for (const edge of EDGES) for (const [name, shape, x, y] of [['inside', null, 0.5, 0.5], ['heart-inside', 'heart', 0.5, 0.45]]) {
    const sums = (await h.page.evaluate(pageSide, { edge, shape, x, y, scales: SCALES })).map((q) => q.sum).join('\n'), file = `${edge}-${name}.txt`;
    if (SAVE) writeFileSync(join(String(SAVE), file), sums);
    if (!AGAINST) continue;
    const old = join(String(AGAINST), file), same = existsSync(old) && readFileSync(old, 'utf8') === sums;
    if (!same) bad++;
    log(`${same ? 'PASS' : 'FAIL'} ${edge} ${name}: the same dots as before at ${SCALES.length} sizes`);
  }
});
log(bad ? `${bad} FAIL` : 'all PASS');
process.exitCode = bad ? 1 : 0;
