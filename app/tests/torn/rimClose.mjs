#!/usr/bin/env node
/**
 * The rim of a piece that tore with the card's torn edge, close up: a letter, a felt piece and a printed picture across the
 * card's left edge, 20 mm of each at Daycare, Weekend crafter and Master (Standard). Their cut sides should stay sharp; only
 * the torn side is uneven, with a narrow pale core and short single fibres.
 *   node tests/torn/rimClose.mjs --base <url> --out <dir> [--tag x] [--levels 0,0.5,0.75] [--zoom 2] [--paper construction]
 * (--paper: the letter on that paper, showing its own colour: dyed paper has no white core)
 * Writes <out>/<level>-<tag>.png: the three crops side by side, and each crop as <level>-<piece>-<tag>.png.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { flag, log, setView, waitRenderIdle, withDemo, grab, canvasInfo } from '../zoom/lib.mjs';
import { savePng } from '../zoom/img.mjs';

const paper = flag('paper'), out = String(flag('out', 'out/rim-close')), tag = String(flag('tag', 'x')), zoom = Number(flag('zoom', 2));
const levels = String(flag('levels', '0,0.5,0.75')).split(',').map(Number);
const NAMES = { 0: 'daycare', 0.25: 'kindergarten', 0.5: 'weekend', 0.75: 'master', 1: 'godlike' };
mkdirSync(out, { recursive: true });
/** Canvas px (300 dpi): where each piece is put, and the middle of its crop on the card's left edge. */
const PIECES = [
  { id: 'l6', name: 'letter', at: { x: 575, y: 430 }, crop: [40, 430] },
  { id: 'l3', name: 'felt', at: { x: 150, y: 1060 }, crop: [40, 1060] },
  { id: 'l4', name: 'print', at: { x: 40, y: 1680 }, crop: [40, 1680] },
];
const MM = 300 / 25.4;

await withDemo({ width: 1300, height: 1000, dpr: 1 }, async ({ page }) => {
  await page.evaluate(() => { window.__first = window.__store.getState().project; });
  for (const skill of levels) {
    const level = NAMES[skill] ?? String(skill);
    await page.evaluate(({ skill, PIECES, paper }) => {
      const p = structuredClone(window.__first);
      p.background = { ...p.background, edge: 'torn' };
      const keep = new Set(PIECES.map((q) => q.id));
      p.layers = p.layers.filter((l) => keep.has(l.id)).map((l) => {
        const q = PIECES.find((x) => x.id === l.id);
        const look = { ...l.look, cut: { ...l.look.cut, skill } };
        if (paper && q.name === 'letter') look.paper = { ...look.paper, type: paper, printMode: 'none' };
        return { ...l, transform: { ...l.transform, ...q.at, rotation: 0 }, look };
      });
      window.__store.setState({ project: p });
    }, { skill, PIECES, paper });
    await waitRenderIdle(page, { quietMs: 600 });
    await page.waitForTimeout(800);
    const ci = await canvasInfo(page), side = Math.round(20 * MM * zoom * ci.dpr);
    const crops = [];
    for (const q of PIECES) {
      await setView(page, zoom, q.crop[0], q.crop[1], ci.vw / 2, ci.vh / 2, { quietMs: 600 });
      await page.waitForTimeout(500);
      await waitRenderIdle(page, { quietMs: 600 });
      const img = await grab(page, Math.round(ci.cw / 2 - side / 2), Math.round(ci.ch / 2 - side / 2), side, side);
      savePng(join(out, `${level}-${q.name}-${tag}.png`), img);
      crops.push(img);
    }
    const W = side * 3 + 20, all = { w: W, h: side, data: new Uint8Array(W * side * 4).fill(255) };
    crops.forEach((img, i) => { for (let y = 0; y < side; y++) all.data.set(img.data.subarray(y * side * 4, (y + 1) * side * 4), (y * W + i * (side + 10)) * 4); });
    savePng(join(out, `${level}-${tag}.png`), all);
    log(`${level}-${tag}: letter | felt | print, 20 mm each`);
  }
});
