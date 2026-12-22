#!/usr/bin/env node
/**
 * The measuring of the Edge fibres gates, on synthetic images (docs/EDGE_FIBRES.md section 11.2). No browser, no shader: it runs
 * today and must always pass, so a later FAIL in profile.mjs is the picture's, not the ruler's.
 *
 *   node tests/fibres/selftest.mjs
 */
import { reporter } from '../zoom/lib.mjs';
import { boxBlur, correlation, coverageIntegral, coverageProfile, downsample, farthestMm, luminanceImage, measureHairs, measureOutside, mirrorX, subsetFraction, syntheticCrop } from './measure.mjs';

const rep = reporter('fibres-selftest');
const ppm = 100; // 100 px per mm: a hair of 30 px is 0.3 mm
const W = 500, H = 400; // 5 mm out, 4 mm of edge

// 8 hairs: lengths 10, 20, 30, 40, 60, 80, 120, 200 px; rows 40 px apart (separate components)
const lens = [10, 20, 30, 40, 60, 80, 120, 200];
const hairs = lens.map((len, i) => ({ y: 20 + i * 45, len }));
const img = syntheticCrop(W, H, hairs);
const m = measureHairs(img, ppm);
rep.check('S1', 'counts the 8 synthetic hairs (rooted at the edge)', m.n === 8, { n: m.n });
rep.check('S1', 'per mm = 8 hairs over 4 mm of edge = 2 per mm', Math.abs(m.perMm - 2) < 1e-9, { perMm: m.perMm });
rep.check('S1', 'long hairs (>= 0.3 mm): 30, 40, 60, 80, 120, 200 px = 6', m.long === 6, { long: m.long });
rep.check('S1', 'the median length of the long ones is 0.8 mm (60, 80 px: the upper median)', Math.abs(m.medianLong - 0.8) < 0.011, { medianLong: m.medianLong });
rep.check('S1', 'the farthest reach is the longest hair (2.00 mm)', Math.abs(farthestMm(img, ppm) - 1.99) < 0.02, { far: farthestMm(img, ppm) });

// a hair floating free of the edge is not a hair of this edge (not rooted)
const floating = syntheticCrop(W, H, [{ y: 100, len: 50 }, { y: 200, len: 60 }]);
for (let y = 0; y < H; y++) for (let x = 0; x < 20; x++) { const j = (y * W + x) * 4; floating.data[j] = floating.data[j + 1] = floating.data[j + 2] = 40; }
rep.check('S2', 'a hair whose root is cut off the edge band is not counted', measureHairs(floating, ppm).n === 0, { n: measureHairs(floating, ppm).n });

// mirror: the outward flip of a left-side crop measures the same
const mirrored = measureHairs(mirrorX(mirrorX(img)), ppm);
rep.check('S3', 'mirroring twice measures the same', mirrored.n === m.n && mirrored.long === m.long, { n: mirrored.n });

// footprint: a blur to 5 px then a downsample by 2 keeps the area under the profile (area preserving), within 8 %
const prof = coverageProfile(img, ppm);
const area = coverageIntegral(prof, ppm);
const lum = luminanceImage(img);
const blurred = boxBlur(lum, W, H, 5);
const down = downsample(blurred, W, H, 2);
const asImg = { w: down.w, h: down.h, data: new Uint8Array(down.w * down.h * 4) };
for (let i = 0; i < down.lum.length; i++) { const c = Math.round(255 * (down.lum[i] <= 0.0031308 ? down.lum[i] * 12.92 : 1.055 * Math.pow(down.lum[i], 1 / 2.4) - 0.055)); asImg.data[i * 4] = asImg.data[i * 4 + 1] = asImg.data[i * 4 + 2] = c; asImg.data[i * 4 + 3] = 255; }
const area2 = coverageIntegral(coverageProfile(asImg, ppm / 2), ppm / 2);
rep.check('S4', 'the coverage integral survives a blur and a half-resolution resample (area preserving, 8 %)', Math.abs(area2 / area - 1) < 0.08, { area, area2 });

// correlation: identical = 1, shifted by a row = lower, noise = ~0
const a = luminanceImage(img);
rep.check('S5', 'correlation of an image with itself is 1', Math.abs(correlation(a, a) - 1) < 1e-9, null);
const shifted = luminanceImage(syntheticCrop(W, H, hairs.map((hh) => ({ ...hh, y: hh.y + 6 }))));
rep.check('S5', 'a hair field shifted by 6 rows no longer correlates (< 0.5)', correlation(a, shifted) < 0.5, { r: correlation(a, shifted) });

// tilted hairs still count once
const tilted = measureHairs(syntheticCrop(W, H, [{ y: 50, len: 120, tilt: 0.3 }, { y: 250, len: 90, tilt: -0.4 }]), ppm);
rep.check('S6', 'tilted hairs are one component each', tilted.n === 2, { n: tilted.n });

// nested sets: the hairs of a subset image are inside the full image, the other way round they are not
const fewer = syntheticCrop(W, H, hairs.filter((_, i) => i % 2 === 0));
rep.check('S7', 'a subset of the hairs is a subset (fraction 1)', subsetFraction(fewer, img, ppm) > 0.99, { f: subsetFraction(fewer, img, ppm) });
rep.check('S7', 'the full set is NOT a subset of the smaller one (fraction < 0.8)', subsetFraction(img, fewer, ppm) < 0.8, { f: subsetFraction(img, fewer, ppm) });

// a raw crop with a lit paper body: only what is brighter than the ground is a hair, the dark streaks of a shadow are not
const rawCrop = (streaks) => {
  const inPx = 60, w = 560, h = 400, data = new Uint8Array(w * h * 4);
  const put = (x, y, c) => { const j = (y * w + x) * 4; data[j] = data[j + 1] = data[j + 2] = c; data[j + 3] = 255; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x, y, x < inPx ? 230 : 70);
  for (const { y, len, c } of streaks) for (let k = 0; k < 2; k++) for (let x = inPx; x < inPx + len; x++) put(x, y + k, c);
  return measureOutside({ w, h, data }, inPx, ppm);
};
const lit = [40, 60, 80, 120].map((len, i) => ({ y: 30 + i * 90, len, c: 190 }));
const dark = [50, 70, 90].map((len, i) => ({ y: 70 + i * 90, len, c: 20 }));
rep.check('S8', 'measureOutside counts the 4 lit hairs beside a paper body', rawCrop(lit).n === 4, { n: rawCrop(lit).n });
rep.check('S8', 'dark streaks (shadow) add no hairs, alone or among lit ones', rawCrop(dark).n === 0 && rawCrop([...lit, ...dark]).n === 4, { dark: rawCrop(dark).n, both: rawCrop([...lit, ...dark]).n });

rep.done();
