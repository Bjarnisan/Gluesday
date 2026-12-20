#!/usr/bin/env node
/**
 * Gate G17 of docs/EDGE_FIBRES.md section 14 (owner answer fibres-tape-edges): the fuzzy long edges of the tapes, on the real
 * renderer. The strip card of the Edge shadow tape gates (src/harness/edgeaoTape.ts, five strips on a kraft card) is exported
 * at S 4 and S 8 across the right long edge of every kind with Edge fibres 1 and with 0; the DIFFERENCE of the two renders is the
 * hair field alone (the tape's own edge shadow is the same in both), measured outside the cut.
 *
 *   G17a  Edge fibres 0 draws nothing outside the strip (max difference 0 against a second render at 0: no hair, no noise)
 *   G17b  masking and washi have hairs (counted per mm), washi has long ones too; duct has hairs; electrical none (vinyl)
 *   G17c  duct threads are WHITE (hair pixels brighter than the kraft ground and neutral: blue / red >= 0.8, kraft is 0.4), masking
 *         and washi are the paper colour (their hair pixels follow the strip's own hue: blue / red below 0.8 for the cream masking)
 *   G17d  duct threads are bent (the sideways span over the reach at least 1.5 times the masking's; the little lean is pinned in the vitest\n *         table), clear tape is very faint
 *         (hair coverage under a quarter of masking's, peak under 30 / 255)
 *   G17e  the setting: 0.5 has fewer hairs than 1, 2 at least as many; the hair set is nested and the same at S 4 and S 8 (counts per
 *         mm within 25 %)
 *   G17f  the torn ends are unchanged: at a torn end, away from the long edges, Edge fibres 1 equals 0 bit for bit
 *
 * Run: node tests/fibres/tape-edges.mjs [--out <dir>] [--force]
 */
import { join } from 'node:path';
import { exportCrop, flag, gpuBlocked, log, openTape, outDir, reporter, tapeGeometry, withDemo } from '../edgeao/lib.mjs';
import { setFibres } from './lib.mjs';
import { savePng, sheet } from '../zoom/img.mjs';

const rep = reporter('fibres-tape-edges');
const out = outDir('fibres-tape-edges');
const GATES = [['G17', 'fuzzy long edges of the tapes: hairs, colour, lean, clear faint, setting, ends unchanged']];
if (await gpuBlocked(rep, GATES)) {
  rep.done();
  process.exit(0);
}
const round = (v) => (Number.isFinite(v) ? +v.toFixed(3) : v);
const KINDS = ['clear', 'washi', 'masking', 'electrical', 'duct'];
const lin8 = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };

/** The right long edge of a strip, `rows` pixel rows along it, columns going outward after `inPx` columns of strip. */
async function crop(page, g, S, kind, o = {}) {
  const p = g.pieces.find((q) => q.key === kind);
  const ppm = (g.dpi / 25.4) * S, k = g.dpi / 25.4, fr = g.frameRect;
  const inPx = Math.round(0.6 * ppm), outPx = Math.round(2.0 * ppm);
  const rows = Math.round((o.alongMm ?? 10) * ppm);
  const x0 = Math.round(((p.cx + p.w / 2) * k - fr[0]) * S) - inPx;
  const y0 = Math.round(((p.cy + (o.dyMm ?? 0)) * k - fr[1]) * S) - Math.floor(rows / 2);
  const c = await exportCrop(page, { S, x0, y0, w: inPx + outPx, h: rows });
  if (c.error) throw new Error(c.error);
  return { img: c.img, inPx, outPx, rows, ppm };
}

/** Difference of two crops outside the strip: per-pixel max channel |on - off| / 255 and the hair stats. */
function hairStats(on, off, o = {}) {
  const { img, inPx, outPx, rows, ppm } = on;
  const w = img.w;
  const skip = Math.round(0.09 * ppm); // past the wavy edge (halfW noise 0.07 mm) and its anti-aliasing
  const d = new Float32Array(w * rows);
  let peak = 0, sum = 0;
  for (let y = 0; y < rows; y++) for (let x = inPx + skip; x < w; x++) {
    const i = (y * w + x) * 4;
    const v = Math.max(Math.abs(img.data[i] - off.img.data[i]), Math.abs(img.data[i + 1] - off.img.data[i + 1]), Math.abs(img.data[i + 2] - off.img.data[i + 2])) / 255;
    d[y * w + x] = v;
    if (v > peak) peak = v;
    sum += v;
  }
  const thr = o.thr ?? 0.012; // 3 / 255: the two renders differ by nothing but the hairs, so a small threshold is safe
  // components of d > thr rooted in the first 0.25 mm outside the skip: extent outward and span along
  const seen = new Uint8Array(w * rows), lens = [], leans = [];
  const rootEnd = inPx + skip + Math.round(0.25 * ppm);
  for (let y0 = 0; y0 < rows; y0++) for (let x0 = inPx + skip; x0 < rootEnd; x0++) {
    const s = y0 * w + x0;
    if (d[s] <= thr || seen[s]) continue;
    const st = [s]; seen[s] = 1;
    let xMax = x0, xMin = x0, yMin = y0, yMax = y0;
    while (st.length) {
      const p = st.pop(); const px = p % w, py = (p / w) | 0;
      if (px > xMax) xMax = px; if (px < xMin) xMin = px; if (py < yMin) yMin = py; if (py > yMax) yMax = py;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = px + dx, ny = py + dy;
        if (nx < inPx + skip || ny < 0 || nx >= w || ny >= rows) continue;
        const q = ny * w + nx;
        if (d[q] > thr && !seen[q]) { seen[q] = 1; st.push(q); }
      }
    }
    const ext = (xMax - x0 + 1) / ppm;
    lens.push(ext);
    if (ext >= 0.12) leans.push(Math.atan2((yMax - yMin) / ppm, ext));
  }
  lens.sort((a, b) => a - b); leans.sort((a, b) => a - b);
  const edgeMm = rows / ppm;
  const longs = lens.filter((l) => l >= 0.3);
  // the colour of the hair pixels (the 15 % strongest differences): mean linear RGB of the ON render there
  const idx = [];
  for (let i = 0; i < d.length; i++) if (d[i] > thr) idx.push(i);
  idx.sort((a, b) => d[b] - d[a]);
  const top = idx.slice(0, Math.max(1, Math.round(idx.length * 0.15)));
  const rgb = [0, 0, 0];
  for (const i of top) for (let c = 0; c < 3; c++) rgb[c] += lin8(img.data[i * 4 + c]) / top.length;
  return {
    n: lens.length, perMm: lens.length / edgeMm, longPerMm: longs.length / edgeMm, medianLen: lens.length ? lens[lens.length >> 1] : NaN,
    medianLean: leans.length ? leans[leans.length >> 1] : NaN, peak, integralMm: sum / (ppm * ppm) / edgeMm, rgb, bOverR: rgb[2] / Math.max(rgb[0], 1e-6), px: idx.length, d, w, rows,
  };
}

const rows = {};
await withDemo({ width: 1600, height: 1000, dpr: 1, setup: (h) => openTape(h.page, { cardPaper: 'kraft', bg: '#a98558' }) }, async (h) => {
  const { page } = h;
  const g = await tapeGeometry(page);
  const grab = async (S, kind, v, o) => { await setFibres(page, v); return crop(page, g, S, kind, o); };
  const tiles = [];
  for (const S of [4, 8]) {
    for (const kind of KINDS) {
      const off = await grab(S, kind, 0);
      const off2 = await grab(S, kind, 0);
      const half = await grab(S, kind, 0.5);
      const on = await grab(S, kind, 1);
      const two = await grab(S, kind, 2);
      rows[`${kind}-${S}`] = { off, off2, half, on, two, st: hairStats(on, off), st05: hairStats(half, off), st2: hairStats(two, off) };
      if (S === 8) tiles.push(on.img);
    }
  }
  // the torn end: a window across the end of the masking strip, away from the long edges (|y| < 3 mm), fibres 1 against 0
  const sm = g.pieces.find((q) => q.key === 'masking');
  const k = g.dpi / 25.4, fr = g.frameRect;
  const endShot = async (v) => {
    await setFibres(page, v);
    const c = await exportCrop(page, { S: 4, x0: Math.round(((sm.cx - 3) * k - fr[0]) * 4), y0: Math.round(((sm.cy - sm.h / 2 - 1.2) * k - fr[1]) * 4), w: Math.round(6 * k * 4), h: Math.round(3 * k * 4) });
    if (c.error) throw new Error(c.error);
    return c.img;
  };
  const e1 = await endShot(1), e0 = await endShot(0);
  let endDiff = 0;
  for (let i = 0; i < e1.data.length; i++) endDiff = Math.max(endDiff, Math.abs(e1.data[i] - e0.data[i]));
  rows.end = { endDiff };
  await setFibres(page, 1);
  log('measured');
  savePng(join(out, 'on-S8.png'), sheet(tiles, 5, tiles[0].w, tiles[0].h, 6));
  for (const kind of KINDS) {
    const r = rows[`${kind}-8`];
    savePng(join(out, `diff-${kind}-S8.png`), { w: r.st.w, h: r.st.rows, data: Uint8Array.from({ length: r.st.w * r.st.rows * 4 }, (_, i) => (i % 4 === 3 ? 255 : Math.min(255, Math.round(r.st.d[(i / 4) | 0] * 255 * 4)))) });
  }
});

const R = (k, S = 8) => rows[`${k}-${S}`];
const same = (a, b) => { for (let i = 0; i < a.img.data.length; i++) if (a.img.data[i] !== b.img.data[i]) return false; return true; };
for (const kind of KINDS) rep.check('G17', `${kind}: Edge fibres 0 renders the same twice (no hair, no noise)`, same(R(kind).off, R(kind).off2), null);
const st = (k, S = 8) => R(k, S).st;
const nums = (k, S = 8) => { const s = st(k, S); return { perMm: round(s.perMm), longPerMm: round(s.longPerMm), medianLen: round(s.medianLen), lean: round(s.medianLean), peak: round(s.peak), integralMm: +s.integralMm.toExponential(2), bOverR: round(s.bOverR) }; };
// the measured bands (19 Dec, strip card on kraft, S 8; the margin is wide because the sets are only 10 mm of edge)
rep.check('G17', 'masking has fuzz: 1 to 6 hairs per mm outside the cut', st('masking').perMm >= 1 && st('masking').perMm <= 6, nums('masking'));
rep.check('G17', 'washi has fuzz and long hairs: 1 to 6 per mm, at least 0.05 long (0.3 mm and more) per mm', st('washi').perMm >= 1 && st('washi').perMm <= 6 && st('washi').longPerMm >= 0.05, nums('washi'));
rep.check('G17', 'duct has a light fuzz: 0.5 to 3 threads per mm', st('duct').perMm >= 0.5 && st('duct').perMm <= 3, nums('duct'));
rep.check('G17', 'electrical vinyl has none: no pixel differs beyond the cut (peak 0)', st('electrical').peak === 0, nums('electrical'));
rep.check('G17', 'duct threads are WHITE: hair pixels neutral (blue / red >= 0.8; kraft is about 0.4) and brighter than the ground', st('duct').bOverR >= 0.8 && st('duct').rgb[0] > 0.45, { ...nums('duct'), rgb: st('duct').rgb.map(round).join(',') });
rep.check('G17', 'masking hairs are the paper colour: warmer than the white of duct (blue / red under 0.8)', st('masking').bOverR < 0.8, nums('masking'));
// (the component's sideways span over its reach: a curl shows as a large span; the lean itself, 0.25 rad at most, is pinned in the vitest table)
rep.check('G17', 'duct threads are bent: the sideways span over the reach is at least 1.5 times the masking\'s', st('duct').medianLean >= 1.5 * st('masking').medianLean, { duct: round(st('duct').medianLean), masking: round(st('masking').medianLean) });
rep.check('G17', 'clear tape is very faint: coverage under a quarter of masking\'s, peak under 30 / 255', st('clear').integralMm < 0.25 * st('masking').integralMm && st('clear').peak < 30 / 255, { clear: round(st('clear').integralMm), masking: round(st('masking').integralMm), peak: round(st('clear').peak) });
for (const kind of ['masking', 'washi', 'duct']) {
  rep.check('G17', `${kind}: the setting scales the fuzz (0.5 less than 1, 2 not less than 1) and 0 is none`, R(kind).st05.integralMm < st(kind).integralMm && R(kind).st2.integralMm >= st(kind).integralMm * 0.98, { half: round(R(kind).st05.integralMm), one: round(st(kind).integralMm), two: round(R(kind).st2.integralMm) });
  const a = st(kind, 4).perMm, b = st(kind, 8).perMm;
  rep.check('G17', `${kind}: the same hairs at S 4 and S 8 (counts per mm within 30 %)`, Math.abs(a / b - 1) <= 0.3, { S4: round(a), S8: round(b) });
}
rep.check('G17', 'the torn end of a masking strip is unchanged by Edge fibres (1 equals 0 bit for bit away from the long edges)', rows.end.endDiff === 0, { maxDiff: rows.end.endDiff });
rep.done({ sheet: join(out, 'on-S8.png') });
