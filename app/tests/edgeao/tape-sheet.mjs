#!/usr/bin/env node
/**
 * Contact sheet of the tape edge shadow (docs/EDGE_FIBRES.md section 9): RENDERED crops across the right long edge of each tape
 * kind (rows) on kraft, printer and cardboard cards (columns) at export scale 1, 4 and 8 (one png per scale), ring on, plus a
 * "ring off" strip for the masking tape. Look at it beside the REAL tape photos of references/07-tapes-fasteners.
 *   node tests/edgeao/tape-sheet.mjs [--out <dir>]
 */
import { join } from 'node:path';
import { exportCrop, openTape, outDir, tapeGeometry, withDemo, setEdge } from './lib.mjs';
import { savePng, sheet } from '../zoom/img.mjs';

const out = outDir('edgeao-tape-sheet');
const PAPERS = [['kraft', 'kraft', '#a98558'], ['printer', 'printer', '#f1f0ea'], ['cardboard', 'cardboard', '#b58b5a']];
const KINDS = ['clear', 'washi', 'masking', 'electrical', 'duct'];
const WIN = { 1: [20, 12], 4: [8, 5], 8: [4, 2.6] };
const tiles = { 1: [], 4: [], 8: [] };
const off = { 1: [], 4: [], 8: [] };
for (const [paper, cardPaper, bg] of PAPERS) {
  await withDemo({ width: 1600, height: 1000, dpr: 1, setup: (h) => openTape(h.page, { cardPaper, bg }) }, async (h) => {
    const { page } = h;
    const g = await tapeGeometry(page);
    const k = g.dpi / 25.4, fr = g.frameRect;
    for (const phase of ['on', 'off']) {
      if (phase === 'off') await setEdge(page, 0);
      for (const S of [1, 4, 8]) {
        for (const kind of KINDS) {
          const s = g.pieces.find((p) => p.key === kind);
          const [wm, hm] = WIN[S];
          const cx = s.cx + s.w / 2, cy = s.cy;
          const c = await exportCrop(page, { S, x0: Math.round(((cx - wm * 0.4) * k - fr[0]) * S), y0: Math.round(((cy - hm / 2) * k - fr[1]) * S), w: Math.round(wm * k * S), h: Math.round(hm * k * S) });
          if (c.error) throw new Error(c.error);
          (phase === 'on' ? tiles : off)[S].push({ kind, paper, img: c.img });
        }
      }
    }
  });
}
for (const S of [1, 4, 8]) {
  // rows = kinds, columns = kraft, printer, cardboard
  const order = [];
  for (const kind of KINDS) for (const [paper] of PAPERS) order.push(tiles[S].find((t) => t.kind === kind && t.paper === paper).img);
  const cw = order[0].w, ch = order[0].h;
  savePng(join(out, `sheet-S${S}.png`), sheet(order, 3, cw, ch, 6));
  const o2 = [];
  for (const kind of ['masking', 'duct']) for (const [paper] of PAPERS) o2.push(off[S].find((t) => t.kind === kind && t.paper === paper).img);
  savePng(join(out, `sheet-S${S}-off-masking-duct.png`), sheet(o2, 3, cw, ch, 6));
}
console.log('wrote', out);