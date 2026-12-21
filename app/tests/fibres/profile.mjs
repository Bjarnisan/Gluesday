#!/usr/bin/env node
/**
 * Gates G1, G7, G8, G9 of docs/EDGE_FIBRES.md section 11.2 on the real renderer: hairs per mm, long-hair share, median and p95
 * length of every tool x paper of the strip card (src/harness/fibresStrip.ts), measured on an S 8 export crop of a straight
 * edge, against the REAL bands (BANDS in lib.mjs; the real photographs are in references/, the sheet script lays them beside the
 * renders); the skill ladder; the setting (0 removes every hair, 2 has at most 2.1x the hairs of 1, reach <= 2.7 mm).
 *
 *   node tests/fibres/profile.mjs [--only G1,G7] [--S 8] [--out <dir>] [--force]
 *
 * SKIPS every row with the reason until lane F1 (the shader) lands. The measuring itself is proved by selftest.mjs (runs today).
 */
import { BANDS, BANDS_S1, flag, gpuBlocked, geometry, hairsBoth, hairsOf, inBand, log, openFibres, reporter, setFibres, withDemo } from './lib.mjs';
import { farthestMm, subsetFraction } from './measure.mjs';

const rep = reporter('fibres-profile');
const S = Number(flag('S', '8'));
const only = flag('only') && flag('only') !== true ? String(flag('only')).split(',') : null;
const want = (g) => !only || only.includes(g);
const GATES = [
  ['G1', 'profile bands, RENDERED against REAL (torn, scissors, knife, laser, folded)'],
  ['G7', 'skill ladder: Daycare > Kindergarten > Weekend > Master >= God-like, ratio 2 to 4.5'],
  ['G8', 'setting: 0 removes every hair, 2 has at most 2.1x the hairs of 1, reach <= 2.7 mm'],
];

if (await gpuBlocked(rep, GATES.filter(([g]) => want(g)))) {
  rep.done();
  process.exit(0);
}

const round = (v) => (Number.isFinite(v) ? +v.toFixed(3) : v);

await withDemo({ width: 1000, height: 700, dpr: 1, setup: (h) => openFibres(h.page, { efib: 1 }) }, async (h) => {
  const { page } = h;
  const g = await geometry(page);
  const meas = {};
  const measure = async (key) => {
    const r = await hairsBoth(page, g, key, { S });
    if (r.error) { rep.fail('G1', `${key}: ${r.error}`); return null; }
    return (meas[key] = r);
  };

  if (want('G1')) {
    // (at the normal view S 1 the visibility floor makes the hairs bolder than the REAL numbers: BANDS_S1, measured; S >= 2 the REAL bands)
    for (const [key, band] of Object.entries(S <= 1 ? BANDS_S1 : BANDS)) {
      const r = await measure(key);
      if (!r) continue;
      const nums = { total: round(r.perMm), long: round(r.longPerMm), median: round(r.median), medianLong: round(r.medianLong), p95: round(r.p95), p95Long: round(r.p95Long) };
      const bad = Object.entries(band).filter(([k, b]) => !inBand(k === 'long' ? r.longPerMm : k === 'total' ? r.perMm : r[k], b)).map(([k]) => k);
      rep.check('G1', `${key}: ${Object.keys(band).join(', ')} inside the ${S <= 1 ? 'S 1 (floor)' : 'REAL'} band`, bad.length === 0, { ...nums, outside: bad.join(',') || 'none' });
    }
  }

  if (want('G7')) {
    const keys = ['scissors-printer-daycare', 'scissors-printer-kindergarten', 'scissors-printer-weekend', 'scissors-printer', 'scissors-printer-godlike'];
    const per = [];
    for (const k of keys) { const r = await measure(k); per.push(r ? r.perMm : NaN); }
    const [dc, kg, wk, ms, gl] = per;
    rep.check('G7', 'counts per mm fall down the ladder (Daycare >= Kindergarten within 5 % (both sit near the fibreK cap, so the order is the sampled stretch\'s), > Weekend > Master >= God-like)', dc >= kg * 0.95 && kg > wk && wk > ms && ms >= gl, { dc: round(dc), kg: round(kg), wk: round(wk), ms: round(ms), gl: round(gl) });
    rep.check('G7', 'Daycare / Master between 2 and 4.5', dc / ms >= 2 && dc / ms <= 4.5, { ratio: round(dc / ms) });
    rep.check('G7', 'God-like between 0.7 and 1.0 times Master, and at least 1.5 per mm (never a vector line)', gl / ms >= 0.7 && gl / ms <= 1.0 && gl >= 1.5, { ratio: round(gl / ms), godlike: round(gl) });
  }

  if (want('G8')) {
    const key = 'torn-printer';
    const out = {};
    for (const v of [0, 0.5, 1, 2]) {
      await setFibres(page, v);
      const r = await hairsOf(page, g, key, { S, side: 'right' });
      if (r.error) { rep.fail('G8', `${key} at ${v}: ${r.error}`); continue; }
      out[v] = { n: r.n, perMm: r.perMm, far: farthestMm(r.img, r.ppm), img: r.img, ppm: r.ppm };
    }
    rep.check('G8', 'setting 0: no hair at all', out[0] && out[0].n === 0, { n: out[0]?.n });
    rep.check('G8', 'counts are non-decreasing in the setting', out[0].perMm <= out[0.5].perMm && out[0.5].perMm <= out[1].perMm && out[1].perMm <= out[2].perMm, { 0: round(out[0].perMm), 0.5: round(out[0.5].perMm), 1: round(out[1].perMm), 2: round(out[2].perMm) });
    rep.check('G8', 'the hair set is nested: the hairs at 0.5 are a subset of the hairs at 1 (99 % of the pixels beyond 0.1 mm; a re-drawn set gives 0.97)', subsetFraction(out[0.5].img, out[1].img, out[1].ppm, { skipMm: 0.1 }) >= 0.99, { f: +subsetFraction(out[0.5].img, out[1].img, out[1].ppm, { skipMm: 0.1 }).toFixed(3) });
    rep.check('G8', 'setting 2 has at most 2.1x the hairs of setting 1', out[2].perMm <= 2.1 * out[1].perMm, { ratio: round(out[2].perMm / Math.max(1e-9, out[1].perMm)) });
    rep.check('G8', 'reach at setting 2 is at most 2.7 mm', out[2].far <= 2.7 + 0.02, { far: round(out[2].far) });
    const key2 = await page.evaluate(async () => (await import('/src/model/capture.ts')).finishSceneKey(window.__store.getState().project.finish));
    await setFibres(page, 0.5);
    const key3 = await page.evaluate(async () => (await import('/src/model/capture.ts')).finishSceneKey(window.__store.getState().project.finish));
    rep.check('G8', 'moving it changes finishSceneKey (the viewport and export tile keys refresh)', key2 !== key3, null);
  }
  log('profile done');
});

rep.done();
