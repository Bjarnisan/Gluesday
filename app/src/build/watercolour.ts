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

/**
 * The printed picture as it ends up in watercolour paper. data = RGBA of the w x h tile whose top-left is (ox, oy) in the
 * piece frame (so the granulation lines up between tiles), px/mm of that tile, the sheet's seed and its colour.
 */
export function applyWatercolourPrint(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, pxPerMm: number, seed: number, paperRgb: [number, number, number], p: InkBleed): void {
  const n = w * h;
  if (n === 0 || !(p.amount > 0)) return;
  const a = p.amount;
  const tmp = new Uint8ClampedArray(data.length);
  // soft = the pigment bled sideways a little (edges); wash = colours running into their neighbours (low frequency)
  const soft = data; // result accumulates here
  const sigSoft = p.edgeMm * a * pxPerMm;
  const sigWash = p.washMm * a * pxPerMm;
  if (sigSoft >= 0.4) gaussBlur(soft, tmp, w, h, sigSoft);
  const wash = soft.slice();
  if (sigWash >= 0.6) gaussBlur(wash, tmp, w, h, Math.max(sigWash - sigSoft, 0.6));
  const grainCell = Math.max(1, 0.16 * pxPerMm); // paper tooth: ~0.16 mm
  const gMul = p.granulation * a;
  const mute = p.mute * a, lift = p.lift * a, dark = p.edgeDark * a, mixW = p.wash * a;
  const [pr, pg, pb] = paperRgb;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let r = soft[i], g = soft[i + 1], b = soft[i + 2];
      const wr = wash[i], wg = wash[i + 1], wb = wash[i + 2];
      // colours run into each other
      r += (wr - r) * mixW; g += (wg - g) * mixW; b += (wb - b) * mixW;
      // pigment pools just inside the edge of a dark shape: darker than its surroundings -> a touch darker still
      const lumS = 0.3 * soft[i] + 0.59 * soft[i + 1] + 0.11 * soft[i + 2];
      const lumW = 0.3 * wr + 0.59 * wg + 0.11 * wb;
      const dd = lumW - lumS;
      if (dd > 0) {
        const k = 1 - Math.min(0.35, (dark * dd) / 255 * 1.6);
        r *= k; g *= k; b *= k;
      }
      // granulation: pigment collects in the hollows of the tooth; shows most in the dense (dark) colours
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const nz = valueNoise((x + ox) / grainCell, (y + oy) / grainCell, seed) * 0.65 + valueNoise((x + ox) / (grainCell * 3.1), (y + oy) / (grainCell * 3.1), seed ^ 0x5bd1e995) * 0.35;
      const gf = 1 + gMul * (0.5 - nz) * 2 * (0.35 + 0.65 * (1 - lum / 255));
      r *= gf; g *= gf; b *= gf;
      // muted: chroma toward a warm grey of the same lightness...
      const l2 = 0.3 * r + 0.59 * g + 0.11 * b;
      r += (l2 * 1.02 - r) * mute; g += (l2 * 0.99 - g) * mute; b += (l2 * 0.93 - b) * mute;
      // ...and lighter: the paper's white shows through the thin pigment (blacks lift)
      r += (pr - r) * lift; g += (pg - g) * lift; b += (pb - b) * lift;
      soft[i] = r; soft[i + 1] = g; soft[i + 2] = b;
    }
  }
}
