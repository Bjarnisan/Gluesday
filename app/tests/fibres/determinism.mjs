#!/usr/bin/env node
/**
 * Gates G2 and G3 of docs/EDGE_FIBRES.md section 11.2: brightness, and determinism.
 *   G2  no hair pixel brighter than the lit core of the sheet (+2 %); on the dark ground of the strip a hair reads between 25 and 90 %
 *       of the paper luminance (REAL, section 1.3).
 *   G3  the same project rendered twice, in two FRESH browsers, is byte-identical (the hair crop of the printer torn edge and of the
 *       scissors edge); reseeding the piece changes the hairs and keeps the statistics inside G1.
 *
 *   node tests/fibres/determinism.mjs [--S 8] [--out <dir>] [--force]
 *
 * SKIPS with the reason until lane F1 lands.
 */
import { createHash } from 'node:crypto';
import { BANDS, edgeCrop, flag, geometry, gpuBlocked, hairsOf, inBand, openFibres, reporter, withDemo } from './lib.mjs';
import { luminanceImage } from './measure.mjs';

const rep = reporter('fibres-determinism');
const S = Number(flag('S', '8'));
const KEYS = ['torn-printer', 'scissors-printer'];

if (await gpuBlocked(rep, [['G2', 'brightness: no hair brighter than the lit core, 25 to 90 % of the paper on a dark ground'], ['G3', 'two fresh browsers are byte-identical; reseeding changes the hairs and keeps the statistics']])) {
  rep.done();
  process.exit(0);
}

const hashOf = (img) => createHash('sha256').update(Buffer.from(img.data)).digest('hex');

async function oneRun(reseed) {
  const out = {};
  await withDemo({ width: 1000, height: 700, dpr: 1, setup: (h) => openFibres(h.page, { efib: 1 }) }, async (h) => {
    const { page } = h;
    if (reseed) await page.evaluate(() => { const s = window.__store.getState(); s.updateProject((d) => { for (const l of d.layers) l.seed = (l.seed ?? 0) + 7919; }, { label: 'reseed' }); });
    if (reseed) await new Promise((r) => setTimeout(r, 600));
    const g = await geometry(page);
    for (const key of KEYS) {
      const c = await edgeCrop(page, g, S, key, 'right', {});
      if (c.error) { out[key] = { error: c.error }; continue; }
      const m = await hairsOf(page, g, key, { S, side: 'right' });
      const lum = luminanceImage(c.img);
      // the sheet's lit core: the median of the piece's inside (the raw crop's first columns, inside the edge)
      const inside = [];
      for (let y = 0; y < c.raw.h; y += 4) for (let x = 0; x < Math.max(1, c.inPx - 2); x++) inside.push(c.raw.data[(y * c.raw.w + x) * 4]);
      inside.sort((a, b) => a - b);
      const core = inside.length ? inside[inside.length >> 1] : 255;
      let maxHair = 0;
      for (let i = 0; i < lum.length; i++) maxHair = Math.max(maxHair, lum[i]);
      // (hairs only: the brightest pixel of a component rooted outside the paper body, against the 90th percentile of the paper face)
      out[key] = { hash: hashOf(c.img), n: m.n, perMm: m.perMm, longPerMm: m.longPerMm, p95: m.p95, core8: core, maxLum: m.maxHairLum ?? maxHair, paperLin: m.paperTop ?? null, ground: m.ground };
    }
  });
  return out;
}

const a = await oneRun(false);
const b = await oneRun(false);
const c = await oneRun(true);
for (const key of KEYS) {
  if (a[key].error) { rep.fail('G3', `${key}: ${a[key].error}`); continue; }
  rep.check('G3', `${key}: two fresh browsers are byte-identical`, a[key].hash === b[key].hash, { hashA: a[key].hash.slice(0, 12), hashB: b[key].hash.slice(0, 12) });
  rep.check('G3', `${key}: reseeding the piece changes the hairs`, a[key].hash !== c[key].hash, { n: a[key].n, nReseeded: c[key].n });
  const band = BANDS[key];
  if (band?.total) rep.check('G3', `${key}: the reseeded statistics stay inside the band`, inBand(c[key].perMm, band.total), { perMm: +c[key].perMm.toFixed(3) });
  // G2: the brightest pixel of the crop is the hair, the lit core of the sheet is the inside median (8-bit value of the core)
  const coreLin = a[key].paperLin ?? (() => { const v = a[key].core8 / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })();
  rep.check('G2', `${key}: no hair brighter than the lit core of the sheet (+2 %)`, a[key].maxLum <= coreLin * 1.02, { maxLum: +a[key].maxLum.toFixed(4), core: +coreLin.toFixed(4) });
  const rel = (a[key].maxLum - a[key].ground) / Math.max(1e-6, coreLin);
  rep.check('G2', `${key}: the brightest hair on the dark ground reads at 25 to 90 % of the paper`, rel >= 0.25 && rel <= 0.9, { rel: +rel.toFixed(3) });
}
rep.done();
