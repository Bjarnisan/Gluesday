/**
 * Watercolour print (owner, 21 Dec: "the water color needs work to be more realistic. The lines are too sharp and the colors
 * should be more muted and blend into each other a bit"). A picture printed on absorbent cotton watercolour paper does not
 * sit on the surface: the pigment soaks into the tooth, bleeds a fraction of a millimetre sideways, neighbouring colours
 * run together, the colours come out lighter and greyer than the screen (paper white shows through), pigment pools just
 * inside dark edges and settles into the hollows of the paper (granulation).
 *
 * CPU, deterministic (seeded by the sheet), skill independent (a material behaviour), and applied ONLY where
 * PAPER_INK_BLEED has a row (the 'watercolor' paper): every other paper never calls this, so its pixels are untouched.
 * Works on the RGBA picture tile before the cut mask is applied; alpha is left alone.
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

/** Paper-white skip threshold on the tooth value (0..1): higher = rarer; tuned for about 0.4 % coverage at skips 0.02. */
const SKIP_THRESHOLD = 0.87;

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

/** ln of a channel value as a transmittance (1..255 -> ln(v/255)); the geometric mean of two inks = transparent glazing. */
const LN = new Float32Array(256);
for (let v = 0; v < 256; v++) LN[v] = Math.log(Math.max(v, 1) / 255);

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * The printed picture as it ends up in watercolour paper. data = RGBA of the w x h tile whose top-left is (ox, oy) in the
 * piece frame (so the paper tooth and the blooms line up between tiles), px/mm of that tile, the sheet's seed and its colour.
 * grainAngle (radians, optional): the paper's machine direction; the wet bleed runs a little further along it.
 *
 * What it models (references/29-watercolour/NOTES.md): a gaussian blur only looks out of focus, so the edge is built from
 * wet-paint behaviour instead:
 *  - wet edge: pigment spreads OUT of a dark shape into the lighter neighbour (soft feather there) while the dark side stays
 *    defined, and a thin pooled rim just inside the dark edge comes out darker;
 *  - transparent mixing: the diffused neighbour colour is combined multiplicatively (geometric mean), so overlaps darken
 *    instead of greying;
 *  - blooms: slow density variation inside flat colour plus a few hard-edged back-run blooms with a darker rim;
 *  - paper-white skips where the tooth is high, granulation in the hollows, muting toward a warm grey.
 */
export function applyWatercolourPrint(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, paperRgb: [number, number, number], p: InkBleed, grainAngle?: number): void {
  const n = w * h;
  if (n === 0 || !(p.amount > 0)) return;
  const a = p.amount;
  const tmp = new Uint8ClampedArray(data.length);
  const orig = data.slice();
  // soft = outer feather; mid = the rim scale; wash = colours running into their neighbours (low frequency)
  const soft = data.slice();
  const sigSoft = p.edgeMm * a * pxPerMm;
  const sigMid = Math.sqrt(sigSoft * sigSoft + (0.1 * a * pxPerMm) ** 2);
  const sigWash = p.washMm * a * pxPerMm;
  if (sigSoft >= 0.4) gaussBlur(soft, tmp, w, h, sigSoft);
  const mid = soft.slice();
  if (sigMid > sigSoft + 0.3) gaussBlur(mid, tmp, w, h, Math.sqrt(sigMid * sigMid - sigSoft * sigSoft));
  const wash = mid.slice();
  if (sigWash >= 0.6) gaussBlur(wash, tmp, w, h, Math.max(Math.sqrt(Math.max(sigWash * sigWash - sigMid * sigMid, 0)), 0.6));
  const out = data; // result goes to data (orig, soft, mid, wash are separate buffers)

  const toothCell = Math.max(3, 0.16 * pxPerMm); // tooth peaks and valleys ~0.1 mm
  const grainCell = Math.max(1, 0.16 * pxPerMm);
  const bloomCell = Math.max(2, 2.2 * pxPerMm), bloomCell2 = bloomCell * 2.7;
  const gMul = p.granulation * a;
  const mute = Math.min(0.9, p.mute * a), lift = Math.min(0.6, p.lift * a), mixW = Math.min(0.9, p.wash * a);
  const rim = Math.min(0.45, p.edgeDark * a * 1.0);
  const skipP = p.skips * a, bloomAmt = p.bloom * a;
  const [pr, pg, pb] = paperRgb;
  // bleed runs further along the grain: a short line average along it (taps in px), only when the grain is known
  const hasGrain = grainAngle !== undefined && Number.isFinite(grainAngle) && sigSoft >= 0.4;
  const gdx = hasGrain ? Math.cos(grainAngle as number) : 0, gdy = hasGrain ? Math.sin(grainAngle as number) : 0;
  const reach = Math.max(1, 0.18 * a * pxPerMm);
  const lineMix = hasGrain ? Math.min(0.6, p.aniso * a) : 0;

  // paper-white skip map: the highest spots of the SAME tooth the granulation uses (so they line up with the grain), rare
  // (about 0.4 % of the picture), clumped, soft-edged by a 3 x 3 box pass so a skip never reads as a white dust speck
  let skipMask: Float32Array = new Float32Array(0);
  if (skipP > 0) {
    skipMask = new Float32Array(n);
    const thr = SKIP_THRESHOLD - 3 * (skipP - 0.02); // more skips (slider up) lowers the threshold
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const px = x + ox, py = y + oy;
        const v = valueNoise(px / grainCell, py / grainCell, seed) * 0.65 + valueNoise(px / (grainCell * 3.1), py / (grainCell * 3.1), seed ^ 0x5bd1e995) * 0.35;
        const clump = valueNoise(px / (toothCell * 4), py / (toothCell * 4), seed ^ 0x846ca68b);
        skipMask[y * w + x] = smooth(thr, thr + 0.07, v) * smooth(0.3, 0.7, clump);
      }
    }
    const t2 = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t2[y * w + x] = (skipMask[y * w + Math.max(0, x - 1)] + skipMask[y * w + x] + skipMask[y * w + Math.min(w - 1, x + 1)]) / 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) skipMask[y * w + x] = (t2[Math.max(0, y - 1) * w + x] + t2[y * w + x] + t2[Math.min(h - 1, y + 1) * w + x]) / 3;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const oR = orig[i], oG = orig[i + 1], oB = orig[i + 2];
      let sR = soft[i], sG = soft[i + 1], sB = soft[i + 2];
      if (lineMix > 0) {
        let lr = sR, lg = sG, lb = sB;
        for (const t of [-1, -0.5, 0.5, 1]) {
          const xx = Math.min(w - 1, Math.max(0, Math.round(x + gdx * reach * t))), yy = Math.min(h - 1, Math.max(0, Math.round(y + gdy * reach * t)));
          const j = (yy * w + xx) * 4;
          lr += soft[j]; lg += soft[j + 1]; lb += soft[j + 2];
        }
        sR += (lr / 5 - sR) * lineMix; sG += (lg / 5 - sG) * lineMix; sB += (lb / 5 - sB) * lineMix;
      }
      // wet edge: dark pigment spreads into its lighter neighbour (full feather), the dark side itself keeps most of its edge
      const lumO = 0.3 * oR + 0.59 * oG + 0.11 * oB;
      const lumS = 0.3 * sR + 0.59 * sG + 0.11 * sB;
      const k0 = lumS < lumO ? 1 : 0.35;
      let r = oR + (sR - oR) * k0, g = oG + (sG - oG) * k0, b = oB + (sB - oB) * k0;
      const lum1 = 0.3 * r + 0.59 * g + 0.11 * b;
      // pooled rim: just inside a dark edge the pigment is denser than the local mean
      const lumM = 0.3 * mid[i] + 0.59 * mid[i + 1] + 0.11 * mid[i + 2];
      const dd = lumM - lum1;
      if (dd > 0) {
        const kk = 1 - rim * Math.min(1, (dd / (lumM + 12)) * 3.2);
        r *= kk; g *= kk; b *= kk;
      }
      // transparent mixing: the diffused neighbour colour multiplies in (geometric mean) instead of averaging
      if (mixW > 0) {
        const wr = wash[i], wg = wash[i + 1], wb = wash[i + 2];
        r = Math.exp((1 - mixW) * Math.log(Math.max(r, 1) / 255) + mixW * LN[wr | 0]) * 255;
        g = Math.exp((1 - mixW) * Math.log(Math.max(g, 1) / 255) + mixW * LN[wg | 0]) * 255;
        b = Math.exp((1 - mixW) * Math.log(Math.max(b, 1) / 255) + mixW * LN[wb | 0]) * 255;
      }
      // how much pigment there is here (0 = paper white .. 1 = dense)
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const dens = Math.min(1, Math.max(0, (255 - Math.min(r, g, b)) / 200));
      const px = x + ox, py = y + oy;
      // blooms: slow density variation inside colour, and a few hard-edged back-run blooms (lighter inside, dark rim)
      if (bloomAmt > 0 && dens > 0.02) {
        const n1 = valueNoise(px / bloomCell, py / bloomCell, seed ^ 0x2545f491);
        const n2 = valueNoise(px / bloomCell2, py / bloomCell2, seed ^ 0x68e31da4);
        const nn = n1 * 0.6 + n2 * 0.4;
        let d = (nn - 0.5) * 2 * bloomAmt; // +-8 % pigment density
        const wob = valueNoise(px / (bloomCell * 0.22), py / (bloomCell * 0.22), seed ^ 0x1b873593) - 0.5; // scalloped, cauliflower edge
        const e = nn + wob * 0.11 - 0.6;
        const edge = smooth(-0.02, 0.0, e) * (1 - smooth(0.0, 0.022, e)); // thin dark rim at the front
        const inside = smooth(0.0, 0.05, e);
        d += (-0.55 * inside + 0.9 * edge) * bloomAmt * Math.min(1, dens * 2);
        r = pr - (pr - r) * (1 + d); g = pg - (pg - g) * (1 + d); b = pb - (pb - b) * (1 + d);
      }
      // granulation: pigment collects in the hollows of the tooth; shows most in the dense (dark) colours
      const nz = valueNoise(px / grainCell, py / grainCell, seed) * 0.65 + valueNoise(px / (grainCell * 3.1), py / (grainCell * 3.1), seed ^ 0x5bd1e995) * 0.35;
      const gf = 1 + gMul * (0.5 - nz) * 2 * (0.35 + 0.65 * (1 - lum / 255));
      r *= gf; g *= gf; b *= gf;
      // paper-white skips: pigment misses the high spots of the tooth, mostly in saturated colour
      if (skipP > 0 && dens > 0.12) {
        // soft everywhere (0.22); only inside very saturated colour a few get harder (up to 0.5)
        const sat = smooth(0.55, 0.85, dens);
        const sk = (0.22 + 0.28 * sat) * Math.min(1, skipMask[y * w + x] * 2) * Math.min(1, (dens - 0.12) * 2.2);
        if (sk > 0) {
          r += (pr - r) * sk; g += (pg - g) * sk; b += (pb - b) * sk;
        }
      }
      // muted: chroma toward a warm grey of the same lightness...
      const l2 = 0.3 * r + 0.59 * g + 0.11 * b;
      r += (l2 * 1.02 - r) * mute; g += (l2 * 0.99 - g) * mute; b += (l2 * 0.93 - b) * mute;
      // ...and lighter: the paper's white shows through the thin pigment (blacks lift)
      r += (pr - r) * lift; g += (pg - g) * lift; b += (pb - b) * lift;
      out[i] = r; out[i + 1] = g; out[i + 2] = b;
    }
  }
}

