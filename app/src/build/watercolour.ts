/**
 * Watercolour on absorbent cotton paper (owner, 21 Dec: "the water color needs work to be more realistic. The lines are
 * too sharp and the colors should be more muted and blend into each other a bit"; references/29-watercolour).
 *
 * A blur or a fine mottle only looks out of focus, so the picture is repainted as washes:
 *  - flat washes: fine detail is smoothed away while real edges stay (guided filter), then tones settle into soft layers;
 *  - a dry edge is crisp but wanders (the picture is sampled through a small noise warp) and carries a thin, darker rim
 *    where pigment was carried to the drying front;
 *  - edges go soft only where two pigmented areas were wet at the same time;
 *  - inside a wash the pigment density drifts slowly over centimetres; towards the corners it runs out into bare paper;
 *  - pigment settles into the paper tooth; where a wash ends the dry brush breaks it up on the tooth;
 *  - everything is transparent: density is a power of the transmittance over the paper colour, so hues stay clean.
 *
 * CPU, deterministic (seeded by the sheet, in piece coordinates), skill independent (a material behaviour), and applied ONLY
 * where PAPER_INK_BLEED has a row (the 'watercolor' paper). Works on the RGBA tile before the cut mask; alpha is left alone.
 */
import type { InkBleed } from '../model/papers';

/** Box radius (px) of two box passes that approximate a gaussian of standard deviation sigma (px). */
export function boxRadiusFor(sigma: number): number {
  return Math.max(0, Math.round(Math.sqrt(1.5 * sigma * sigma + 0.25) - 0.5));
}

/** In-place separable box blur of the RGB channels, radius r (clamped edges), running sums: O(n) for any r. */
function boxBlur(d: Uint8ClampedArray, tmp: Uint8ClampedArray, w: number, h: number, r: number): void {
  if (r < 1) return;
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += d[row + Math.min(w - 1, Math.max(0, k)) * 4 + c];
      for (let x = 0; x < w; x++) {
        tmp[row + x * 4 + c] = s * inv + 0.5;
        const xa = Math.min(w - 1, x + r + 1), xb = Math.max(0, x - r);
        s += d[row + xa * 4 + c] - d[row + xb * 4 + c];
      }
    }
  }
  const stride = w * 4;
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      const col = x * 4 + c;
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, k)) * stride + col];
      for (let y = 0; y < h; y++) {
        d[y * stride + col] = s * inv + 0.5;
        const ya = Math.min(h - 1, y + r + 1), yb = Math.max(0, y - r);
        s += tmp[ya * stride + col] - tmp[yb * stride + col];
      }
    }
  }
}

/** Two box passes = a close-enough gaussian. */
function gaussBlur(d: Uint8ClampedArray, tmp: Uint8ClampedArray, w: number, h: number, sigmaPx: number): void {
  const r = boxRadiusFor(sigmaPx);
  boxBlur(d, tmp, w, h, r);
  boxBlur(d, tmp, w, h, r);
}

/** Integer lattice hash -> [0,1). */
function lattice(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, cell size 1, in [0,1). */
function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = lattice(ix, iy, seed), b = lattice(ix + 1, iy, seed), c = lattice(ix, iy + 1, seed), e = lattice(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
}

/**
 * The slider value look.paper.inkBleed -> the multiplier of the designed amount: undefined / not a number = 1 (the designed
 * look = 50 %), 0 = 0 (crisp), 1 = 2 (twice as much); out-of-range values are clamped.
 */
export function inkBleedScale(ink: number | undefined): number {
  return ink === undefined || !Number.isFinite(ink) ? 1 : 2 * Math.min(1, Math.max(0, ink));
}

/** Whether the Ink bleed slider is offered: a picture in the selection and the watercolour paper. */
export function inkBleedSliderShown(hasPrint: boolean, paperType: string): boolean {
  return hasPrint && paperType === 'watercolor';
}

/**
 * Whether the cut piece is a plain rectangle (a whole picture). Only then may the wash run out towards the corners: on a
 * die-cut shape that would bleach whatever part of the subject reaches into them.
 */
export function isRectangularPiece(mask: { width: number; height: number; data: ArrayLike<number> }): boolean {
  const N = 48;
  let inside = 0, x0 = N, x1 = -1, y0 = N, y1 = -1;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      if (mask.data[Math.floor(((j + 0.5) * mask.height) / N) * mask.width + Math.floor(((i + 0.5) * mask.width) / N)] < 128) continue;
      inside++;
      if (i < x0) x0 = i;
      if (i > x1) x1 = i;
      if (j < y0) y0 = j;
      if (j > y1) y1 = j;
    }
  }
  return inside > 0 && inside >= 0.95 * (x1 - x0 + 1) * (y1 - y0 + 1);
}

/** ln of a channel value as a transmittance (1..255 -> ln(v/255)). */
const LN = new Float32Array(256);
for (let v = 0; v < 256; v++) LN[v] = Math.log(Math.max(v, 1) / 255);

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Smooth fields that change over a millimetre or more, on a coarse grid anchored to the piece frame (so tiles line up). */
interface Coarse { step: number; gw: number; x0: number; y0: number; data: Float32Array }
const NF = 6; // warp x, warp y (px), density exponent, wetness 0..1, rim kept 0..1, wash-end wobble -0.5..0.5

function coarseFields(w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, warpPx: number, gradient: number): Coarse {
  const step = Math.max(2, Math.round(0.22 * pxPerMm));
  const x0 = Math.floor(ox / step), y0 = Math.floor(oy / step);
  const gw = Math.ceil(w / step) + 3, gh = Math.ceil(h / step) + 3;
  const data = new Float32Array(gw * gh * NF);
  for (let j = 0, k = 0; j < gh; j++) {
    const my = ((y0 + j) * step) / pxPerMm;
    for (let i = 0; i < gw; i++, k += NF) {
      const mx = ((x0 + i) * step) / pxPerMm;
      data[k] = warpPx * (1.5 * (valueNoise(mx / 2.4, my / 2.4, seed ^ 0x1b873593) - 0.5) + 0.8 * (valueNoise(mx / 0.7, my / 0.7, seed ^ 0x2545f491) - 0.5));
      data[k + 1] = warpPx * (1.5 * (valueNoise(mx / 2.4, my / 2.4, seed ^ 0x68e31da4) - 0.5) + 0.8 * (valueNoise(mx / 0.7, my / 0.7, seed ^ 0x3c6ef372) - 0.5));
      const g = valueNoise(mx / 19, my / 19, seed ^ 0x510e527f) * 0.7 + valueNoise(mx / 8, my / 8, seed ^ 0x1f83d9ab) * 0.3;
      data[k + 2] = 1 + (g - 0.5) * 2 * gradient;
      data[k + 3] = smooth(0.56, 0.76, valueNoise(mx / 6.5, my / 6.5, seed ^ 0x5be0cd19));
      data[k + 4] = smooth(0.34, 0.62, valueNoise(mx / 3.2, my / 3.2, seed ^ 0x71374491));
      data[k + 5] = valueNoise(mx / 9, my / 9, seed ^ 0x3956c25b) * 0.75 + valueNoise(mx / 3, my / 3, seed ^ 0x59f111f1) * 0.25 - 0.5;
    }
  }
  return { step, gw, x0, y0, data };
}

/** Bilinear read of the coarse fields at tile pixel (x, y) into out (NF values). */
function coarseAt(c: Coarse, x: number, y: number, ox: number, oy: number, out: Float32Array): void {
  const gx = (x + ox) / c.step - c.x0, gy = (y + oy) / c.step - c.y0;
  const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j;
  const a = (j * c.gw + i) * NF, b = a + c.gw * NF, d = c.data;
  for (let k = 0; k < NF; k++) {
    const top = d[a + k] + (d[a + NF + k] - d[a + k]) * fx;
    const bot = d[b + k] + (d[b + NF + k] - d[b + k]) * fx;
    out[k] = top + (bot - top) * fy;
  }
}

/** Box mean of a Float32 plane, radius r, clamped edges, running sums. */
function boxMean(src: Float32Array, tmp: Float32Array, dst: Float32Array, w: number, h: number, r: number): void {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[row + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s * inv;
      s += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = s * inv;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
}

/**
 * The picture as flat washes, read through the edge warp: a fast (subsampled) guided filter per channel removes texture
 * weaker than `eps` levels and keeps real edges; the result is sampled at (x + warpX, y + warpY).
 */
function washes(data: Uint8ClampedArray, out: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, radiusPx: number, eps: number, c: Coarse): void {
  const s = Math.max(1, Math.round(radiusPx / 3));
  const lw = Math.ceil(w / s), lh = Math.ceil(h / s), n = lw * lh;
  const r = Math.max(1, Math.round(radiusPx / s));
  const I = new Float32Array(n), II = new Float32Array(n), tmp = new Float32Array(n), m = new Float32Array(n), mm = new Float32Array(n);
  const A: Float32Array[] = [], B: Float32Array[] = [];
  const e2 = eps * eps;
  for (let ch = 0; ch < 3; ch++) {
    for (let y = 0; y < lh; y++) {
      const sy = Math.min(h - 1, y * s + (s >> 1));
      for (let x = 0; x < lw; x++) {
        const v = data[(sy * w + Math.min(w - 1, x * s + (s >> 1))) * 4 + ch];
        I[y * lw + x] = v;
        II[y * lw + x] = v * v;
      }
    }
    boxMean(I, tmp, m, lw, lh, r);
    boxMean(II, tmp, mm, lw, lh, r);
    for (let i = 0; i < n; i++) {
      const v = Math.max(0, mm[i] - m[i] * m[i]);
      I[i] = v / (v + e2);
      II[i] = m[i] * (1 - I[i]);
    }
    const a = new Float32Array(n), b = new Float32Array(n);
    boxMean(I, tmp, a, lw, lh, r);
    boxMean(II, tmp, b, lw, lh, r);
    A.push(a);
    B.push(b);
  }
  const f = new Float32Array(NF);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      coarseAt(c, x, y, ox, oy, f);
      const sx = Math.min(w - 1, Math.max(0, x + f[0])), sy = Math.min(h - 1, Math.max(0, y + f[1]));
      const j = (Math.round(sy) * w + Math.round(sx)) * 4;
      const gx = Math.min(lw - 1, Math.max(0, (sx - (s >> 1)) / s)), gy = Math.min(lh - 1, Math.max(0, (sy - (s >> 1)) / s));
      const i0 = gx | 0, j0 = gy | 0, fx = gx - i0, fy = gy - j0;
      const p0 = j0 * lw + i0, p1 = p0 + (i0 < lw - 1 ? 1 : 0), dn = j0 < lh - 1 ? lw : 0;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const k = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const a = A[ch], b = B[ch];
        out[k + ch] = (a[p0] * w00 + a[p1] * w10 + a[p0 + dn] * w01 + a[p1 + dn] * w11) * data[j + ch] + b[p0] * w00 + b[p1] * w10 + b[p0 + dn] * w01 + b[p1 + dn] * w11;
      }
    }
  }
}

/** Watercolour is light: darks become transparent mid-darks (by luminance, hue kept, paper white unchanged). */
function raiseKey(d: Uint8ClampedArray, amount: number): void {
  const ratio = new Float32Array(256);
  for (let l = 0; l < 256; l++) {
    const u = 1 - l / 255;
    ratio[l] = l < 255 ? 1 - (amount * u * u) / (255 - l) : 1;
  }
  for (let i = 0; i < d.length; i += 4) {
    const k = ratio[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8];
    d[i] = 255 - (255 - d[i]) * k;
    d[i + 1] = 255 - (255 - d[i + 1]) * k;
    d[i + 2] = 255 - (255 - d[i + 2]) * k;
  }
}

/** Tones settle into a few soft layers of wash (by luminance; paper white stays paper white). */
function layerTones(d: Uint8ClampedArray, amount: number): void {
  const STEP = 46;
  const ratio = new Float32Array(256);
  for (let l = 0; l < 256; l++) {
    const dens = 255 - l, base = Math.floor(dens / STEP);
    const q = (base + smooth(0.36, 0.64, dens / STEP - base)) * STEP;
    ratio[l] = 1 + amount * ((q + 5) / (dens + 5) - 1);
  }
  for (let i = 0; i < d.length; i += 4) {
    const k = ratio[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8];
    d[i] = 255 - (255 - d[i]) * k;
    d[i + 1] = 255 - (255 - d[i + 1]) * k;
    d[i + 2] = 255 - (255 - d[i + 2]) * k;
  }
}

/**
 * The printed or painted tile as it ends up in watercolour paper. data = RGBA of the w x h tile whose top-left is (ox, oy)
 * in the piece frame, px/mm of that tile, the sheet's seed and its colour. grainAngle (radians, optional): the paper's
 * machine direction; wet bleeds run a little further along it. uniform: the tile is one flat colour (a painted shape or
 * letter), so there is no picture to repaint.
 */
export function applyWatercolourPrint(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, paperRgb: [number, number, number], p: InkBleed, grainAngle?: number, uniform = false): void {
  const n = w * h;
  if (n === 0 || !(p.amount > 0)) return;
  const a = p.amount, a1 = Math.min(1, a);
  const c = coarseFields(w, h, ox, oy, pxPerMm, seed, uniform ? 0 : p.warpMm * a * pxPerMm, p.gradient * a);

  let paint = data, soft = data, wet = data, detail = data;
  if (!uniform) {
    const tmp = new Uint8ClampedArray(data.length);
    paint = new Uint8ClampedArray(data.length);
    washes(data, paint, w, h, ox, oy, Math.max(1, p.smoothMm * a * pxPerMm), 6 + p.flatten * a, c);
    // the steps are taken from an even softer wash, so they make a few big shapes and no speckle
    if (0.25 * a * pxPerMm >= 0.6) gaussBlur(paint, tmp, w, h, 0.25 * a * pxPerMm);
    layerTones(paint, p.layers * a1);
    raiseKey(paint, p.key * a1);
    // the picture itself, barely smoothed (weave and grain drop out), for the strokes painted on top at the end
    detail = data.slice();
    if (0.11 * pxPerMm >= 0.6) gaussBlur(detail, tmp, w, h, 0.11 * pxPerMm);
    raiseKey(detail, p.key * a1);
    soft = paint.slice();
    const sig = p.edgeMm * a * pxPerMm;
    if (sig >= 0.4) gaussBlur(soft, tmp, w, h, sig);
    wet = soft.slice();
    const sigW = p.washMm * a * pxPerMm;
    if (sigW >= 0.6) gaussBlur(wet, tmp, w, h, Math.max(0.6, Math.sqrt(Math.max(0, sigW * sigW - sig * sig))));
  }
  const [pr, pg, pb] = paperRgb;
  const lnR = LN[pr], lnG = LN[pg], lnB = LN[pb];
  const hasGrain = grainAngle !== undefined && Number.isFinite(grainAngle);
  const reach = 0.7 * a * pxPerMm;
  const gdx = hasGrain ? Math.round(Math.cos(grainAngle as number) * reach * p.aniso) : 0;
  const gdy = hasGrain ? Math.round(Math.sin(grainAngle as number) * reach * p.aniso) : 0;
  const tooth = Math.max(1, 0.2 * pxPerMm), tooth3 = tooth * 3.1;
  const dry = Math.min(1, p.dryBrush * a), fade = Math.min(1, p.fade * a1);
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const lift = Math.min(0.5, p.lift * a), mute = Math.min(0.8, p.mute * a), rimK = p.edgeDark * a, gran = p.granulation * a;
  const softMix = Math.min(1, 0.3 * a);
  const f = new Float32Array(NF);

  for (let y = 0; y < h; y++) {
    const py = y + oy;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      coarseAt(c, x, y, ox, oy, f);
      let r = paint[i], g = paint[i + 1], b = paint[i + 2];
      let rim = 0;
      if (!uniform) {
        const br = soft[i], bg = soft[i + 1], bb = soft[i + 2];
        const dr = r - br, dg = g - bg, db = b - bb;
        const darker = -(0.3 * dr + 0.59 * dg + 0.11 * db);
        const denser = Math.min(br, bg, bb) - Math.min(r, g, b);
        // how near the side of a big wash this is (a small detail leaves no trace in the wide blur)
        const side = smooth(8, 36, Math.abs(0.3 * (br - wet[i]) + 0.59 * (bg - wet[i + 1]) + 0.11 * (bb - wet[i + 2])));
        // pooled rim: the pigmented side of the edge of a big wash, broken along its length
        rim = smooth(8, 40, Math.max(darker, denser * 0.7)) * side * f[4];
        r += (br - r) * softMix;
        g += (bg - g) * softMix;
        b += (bb - b) * softMix;
        // wet into wet: only where both this place and its surroundings carry pigment
        if (f[3] > 0) {
          let j = i;
          if (hasGrain) {
            const t = lattice(x + ox, py, seed) < 0.5 ? -1 : 1;
            j = (Math.min(h - 1, Math.max(0, y + gdy * t)) * w + Math.min(w - 1, Math.max(0, x + gdx * t))) * 4;
          }
          const here = (255 - Math.min(r, g, b)) / 255, there = (255 - Math.min(wet[j], wet[j + 1], wet[j + 2])) / 255;
          const apart = Math.abs(wet[j] - r) + Math.abs(wet[j + 1] - g) + Math.abs(wet[j + 2] - b);
          const q = f[3] * a1 * smooth(0.1, 0.3, Math.min(here, there)) * (1 - smooth(30, 100, apart));
          r += (wet[j] - r) * q;
          g += (wet[j + 1] - g) * q;
          b += (wet[j + 2] - b) * q;
          rim *= 1 - q;
        }
      }
      if (!uniform) {
        // a handful of strokes on top of the dry wash: where the picture is clearly darker or lighter than its wash, that
        // detail is painted back crisp, so eyes, noses, mouths and whiskers survive
        const j = (Math.round(Math.min(h - 1, Math.max(0, y + f[1] * 0.4))) * w + Math.round(Math.min(w - 1, Math.max(0, x + f[0] * 0.4)))) * 4;
        const lp = 0.3 * r + 0.59 * g + 0.11 * b;
        const deeper = lp - (0.3 * detail[j] + 0.59 * detail[j + 1] + 0.11 * detail[j + 2]);
        const from = deeper > 0 ? 9 + 0.05 * lp : 18;
        const d = Math.abs(deeper);
        if (d > from) {
          const q = smooth(from, from + 18, d);
          // a dark stroke goes on a touch stronger than the picture, so an eye or a mouth line reads as drawn
          const push = deeper > 0 ? 1.25 : 1;
          r = Math.max(0, r + (detail[j] - r) * q * push);
          g = Math.max(0, g + (detail[j + 1] - g) * q * push);
          b = Math.max(0, b + (detail[j + 2] - b) * q * push);
          rim *= 1 - q;
        }
      }
      // muted: chroma toward the neutral of the same lightness (a dark warm grey would turn to mud)
      const l = 0.3 * r + 0.59 * g + 0.11 * b;
      r += (l - r) * mute;
      g += (l - g) * mute;
      b += (l - b) * mute;
      const dens = Math.min(1, Math.max(0, (255 - Math.min(r, g, b)) / 190));
      if (dens <= 0.02) {
        data[i] = Math.min(r, pr);
        data[i + 1] = Math.min(g, pg);
        data[i + 2] = Math.min(b, pb);
        continue;
      }
      const px = x + ox;
      // pigment density as an exponent of the transmittance: thinner than the screen colour, drifting slowly
      const nz = valueNoise(px / tooth, py / tooth, seed) * 0.65 + valueNoise(px / tooth3, py / tooth3, seed ^ 0x5bd1e995) * 0.35;
      let k = (1 - lift) * f[2] * (1 + rimK * rim) * (1 + gran * (0.5 - nz) * 2);
      // towards the corners the brush runs out into bare paper: an irregular wash end with a little pooled pigment inside it,
      // broken up on the tooth where the brush ran dry
      let white = 0;
      if (!uniform && fade > 0) {
        const ex = (x - cx) / (cx + 1), ey = (y - cy) / (cy + 1);
        const rad = Math.sqrt(ex * ex + ey * ey) + 1e-6;
        // the wash reaches further on some sides than others
        const e = rad + f[5] * 0.45 + (valueNoise((ex / rad) * 1.6 + 5, (ey / rad) * 1.6 + 5, seed ^ 0x243f6a88) - 0.5) * 0.3 - 1.13;
        if (e > -0.09) {
          // rotated lattice, two sizes: a ragged painted edge without square steps
          const rx = (0.8 * px + 0.6 * py) / tooth3, ry = (0.8 * py - 0.6 * px) / tooth3;
          const rag = valueNoise(rx, ry, seed ^ 0x12835b01) * 0.6 + valueNoise(rx * 2.3, ry * 2.3, seed ^ 0x550c7dc3) * 0.4;
          const end = smooth(-0.022, 0.04, e + (rag - 0.5) * 0.08 * dry);
          white = fade * end;
          k *= 1 + 0.45 * f[4] * smooth(-0.09, -0.02, e) * (1 - end);
        }
      }
      k *= 1 - white;
      if (k < 0) k = 0;
      data[i] = pr * Math.exp(k * Math.min(0, LN[r < 10 ? 10 : r | 0] - lnR));
      data[i + 1] = pg * Math.exp(k * Math.min(0, LN[g < 10 ? 10 : g | 0] - lnG));
      data[i + 2] = pb * Math.exp(k * Math.min(0, LN[b < 10 ? 10 : b | 0] - lnB));
    }
  }
}
