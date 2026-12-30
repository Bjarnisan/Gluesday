/**
 * The last step of a photo, as a camera does it to what its sensor saw (NFR-REAL): white paper comes up to white, a little more contrast, and
 * the edges are sharpened for the size at which the picture is looked at. Measured against real photos of paper on tables, both at 1100 dots
 * long: their lightest thousandth is at 253 (ours was 238) and their edges go over in 1.1 dots (ours 1.6). A strong colour is only made
 * lighter as a whole, so that it is still the one that was picked. Only the photos of cards with the mark finishedAs, by a phone or the good camera.
 */
import type { PixelImage } from '../../engine/renderModes';
import type { Project } from '../../model/types';
import { renderedCapture } from '../../render/capture/caps';

/** How much of it: 0 = as before there was any, 0.5 = gentler, 1 = full. */
export const FINISH = 1;

/** The lightest thousandths of a picture go up to this, but never by more than so many times. */
const WHITE = 251, MOST_GAIN = 1.14;
/** The S round the middle of the picture; and the most the dark end goes down, of 255. */
const CONTRAST = 0.17, DARKER = 10;
/** Above this the curve bends over, so that nothing is flat white. */
const SHOULDER = 249;
/** How strong a colour is (0..1, its spread over its largest): from the first on it is more and more, from the second on altogether, only made
 *  lighter or darker as a whole, so that its hue stays (a curve for each colour by itself turns a red brown and a yellow white). Kraft paper is below. */
const STRONG: readonly [number, number] = [0.55, 0.78];
/** Sharpening: two widths in dots of a picture this long, how much of each, and the most it adds or takes. */
const SEEN = 1100, NARROW = 0.8, WIDE = 1.9, OF_NARROW = 1.1, OF_WIDE = 0.35, UP = 22, DOWN = 26;
/** How far past the darkest and lightest dot round it a sharpened dot may go: more, and one sees a halo. */
const PAST = 7;

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** What a level of one colour becomes, 0..255, for a picture whose middle is at `mid` and whose light end needs `gain`; `off` comes off the dark end. */
export function toneOf(gain: number, mid: number, off: number, strength = 1): Float32Array {
  const piv = Math.min(0.6, Math.max(0.3, mid / 255)), k = 1 + CONTRAST, out = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    const x = Math.max(0, ((v - off * (1 - v / 255)) * gain) / 255);
    let s = 255 * (x < piv ? piv * (x / piv) ** k : 1 - (1 - piv) * (Math.max(0, 1 - x) / (1 - piv)) ** k) + 255 * Math.max(0, x - 1);
    if (s > SHOULDER) s = SHOULDER + (255 - SHOULDER) * (1 - Math.exp(-(s - SHOULDER) / (255 - SHOULDER)));
    out[v] = v + strength * (s - v);
  }
  return out;
}

/** The level under which so much of the counted dots are. */
const levelAt = (counts: Uint32Array, all: number, share: number): number => {
  let sum = 0, v = 0;
  while (v < 255 && (sum += counts[v]) < share * all) v++;
  return v;
};

/** White and contrast, in place. A dot that is black all over is outside the card and is left out. */
function tone(d: Uint8Array, strength: number): void {
  const tops = new Uint32Array(256), lums = new Uint32Array(256);
  let all = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], top = Math.max(r, g, b);
    if (top < 3) continue;
    all++;
    tops[top]++;
    lums[(0.2126 * r + 0.7152 * g + 0.0722 * b) | 0]++;
  }
  if (!all) return;
  const gain = Math.max(1, Math.min(WHITE / Math.max(1, levelAt(tops, all, 0.998)), MOST_GAIN));
  const lut = toneOf(gain, levelAt(lums, all, 0.5), Math.min(DARKER, Math.max(0, levelAt(lums, all, 0.005) - 15)), strength);
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], top = Math.max(r, g, b);
    if (top < 3) continue;
    const strong = smooth(STRONG[0], STRONG[1], (top - Math.min(r, g, b)) / top), by = lut[top] / top;
    let R = lut[r], G = lut[g], B = lut[b];
    // (each colour for itself makes colours a trace stronger: taken back)
    const y = 0.2126 * R + 0.7152 * G + 0.0722 * B, c = 1 - 0.04 * strength;
    R = y + (R - y) * c; G = y + (G - y) * c; B = y + (B - y) * c;
    // (its strongest part gets all of the change and its weak ones hardly any: a red is then as deep as the owner saw it, and no paler)
    const own = (v: number): number => (by > 1 ? v * (1 + (by - 1) * (v / top) ** 2) : v * by);
    R += (own(r) - R) * strong; G += (own(g) - G) * strong; B += (own(b) - B) * strong;
    // (the dither of 8 bits: a curve leaves gaps between the levels)
    const n = ((Math.imul(i, 0x9e3779b1) >>> 24) / 256 - 0.5) * strength;
    d[i] = R + n + 0.5;
    d[i + 1] = G + n + 0.5;
    d[i + 2] = B + n + 0.5;
  }
}
/** A soft copy as a bell curve of this spread, dots. A wide one is made of a picture made smaller, `by` times, which is as good and much quicker. */
function soften(Y: Float32Array, w: number, h: number, spread: number): { at: (x: number, y: number) => number } {
  const by = Math.max(1, Math.floor(spread / 1.4)), W = Math.ceil(w / by), H = Math.ceil(h / by), small = by === 1 ? Y : new Float32Array(W * H);
  if (by > 1) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let sum = 0, n = 0;
      for (let v = y * by; v < Math.min(h, (y + 1) * by); v++) for (let u = x * by; u < Math.min(w, (x + 1) * by); u++) (sum += Y[v * w + u]), n++;
      small[y * W + x] = sum / n;
    }
  }
  const s = spread / by, n = Math.max(1, Math.round(s * 3));
  const weights = Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-0.5 * ((i - n) / s) ** 2));
  const all = weights.reduce((a, b) => a + b, 0), k = Float32Array.from(weights, (v) => v / all);
  const across = new Float32Array(W * H), out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let j = -n; j <= n; j++) v += k[j + n] * small[row + (x + j < 0 ? 0 : x + j >= W ? W - 1 : x + j)];
      across[row + x] = v;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let j = -n; j <= n; j++) {
      const at = W * (y + j < 0 ? 0 : y + j >= H ? H - 1 : y + j), f = k[j + n];
      for (let x = 0; x < W; x++) out[y * W + x] += f * across[at + x];
    }
  }
  if (by === 1) return { at: (x, y) => out[y * W + x] };
  return {
    at: (x, y) => {
      const u = Math.min(W - 1, Math.max(0, (x + 0.5) / by - 0.5)), v = Math.min(H - 1, Math.max(0, (y + 0.5) / by - 0.5));
      const a = u | 0, b = v | 0, c = a + 1 < W ? a + 1 : a, d = b + 1 < H ? b + 1 : b, fx = u - a, fy = v - b;
      return (out[b * W + a] * (1 - fx) + out[b * W + c] * fx) * (1 - fy) + (out[d * W + a] * (1 - fx) + out[d * W + c] * fx) * fy;
    },
  };
}

/** The sharpening, in place: light only, so that no colour fringes; less in the dark, where it would only bring out the grain. Its widths are
 *  those of the size the picture is looked at (SEEN): a picture with more dots is sharpened as much wider, so that it is still there made small. */
function sharpen(d: Uint8Array, w: number, h: number, amount: number): void {
  const Y = new Float32Array(w * h);
  for (let p = 0, i = 0; p < Y.length; p++, i += 4) Y[p] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  const unit = Math.max(1, Math.max(w, h) / SEEN);
  const narrow = soften(Y, w, h, NARROW * unit), wide = soften(Y, w, h, WIDE * unit);
  // (the darkest and lightest dot of the eight round each, a step of `unit` away)
  const s = Math.max(1, Math.round(unit));
  for (let y = 0, p = 0; y < h; y++) {
    const up = w * Math.max(0, y - s), mid = w * y, down = w * Math.min(h - 1, y + s);
    for (let x = 0; x < w; x++, p++) {
      const v = Y[p];
      if (v < 1) continue;
      let by = (v - narrow.at(x, y)) * OF_NARROW + (v - wide.at(x, y)) * OF_WIDE;
      by = Math.min(UP, Math.max(-DOWN, by)) * Math.min(1, Math.max(0.35, v / 70));
      const l = x >= s ? x - s : 0, r = x + s < w ? x + s : w - 1;
      let lo = v, hi = v, n: number;
      n = Y[up + l]; if (n < lo) lo = n; else if (n > hi) hi = n;
      n = Y[up + x]; if (n < lo) lo = n; else if (n > hi) hi = n;
      n = Y[up + r]; if (n < lo) lo = n; else if (n > hi) hi = n;
      n = Y[mid + l]; if (n < lo) lo = n; else if (n > hi) hi = n;
      n = Y[mid + r]; if (n < lo) lo = n; else if (n > hi) hi = n;
      n = Y[down + l]; if (n < lo) lo = n; else if (n > hi) hi = n;
      n = Y[down + x]; if (n < lo) lo = n; else if (n > hi) hi = n;
      n = Y[down + r]; if (n < lo) lo = n; else if (n > hi) hi = n;
      by = amount * (Math.min(hi + PAST, Math.max(lo - PAST, v + by)) - v);
      const i = 4 * p, top = Math.max(d[i], d[i + 1], d[i + 2]), low = Math.min(d[i], d[i + 1], d[i + 2]);
      // (never to flat white, and nothing of a colour is cut off: then it would be another colour)
      by = by > 0 ? Math.min(by, Math.max(0, 254 - top)) : Math.max(by, -low);
      d[i] = d[i] + by + 0.5;
      d[i + 1] = d[i + 1] + by + 0.5;
      d[i + 2] = d[i + 2] + by + 0.5;
    }
  }
}
export interface Finishing {
  /** White and contrast, 0..1. */
  tone: number;
  /** Sharpening, 0..1. */
  sharp: number;
}

/** The picture as the camera hands it over: a new one, or the same when there is nothing to do. */
export function finished(px: PixelImage, how: Finishing | null | undefined): PixelImage {
  if (!how || (how.tone <= 0 && how.sharp <= 0)) return px;
  const data = new Uint8Array(px.data);
  if (how.tone > 0) tone(data, Math.min(1, how.tone));
  if (how.sharp > 0) sharpen(data, px.width, px.height, Math.min(1, how.sharp));
  return { width: px.width, height: px.height, data };
}

/** What a photo of this card gets; null: it stays as it is. (A phone and the good camera, which new cards have, get all of it, as the owner saw it
 *  on photos by that camera; an old digicam and the other looks keep what they have, and so does a card made before there was any of this.) */
export function finishingOf(p: Pick<Project, 'finish' | 'finishedAs'>, strength = FINISH): Finishing | null {
  if (!p.finishedAs || strength <= 0) return null;
  const c = renderedCapture(p);
  if (c.mode === 'phone' || (c.mode === 'camera' && c.camera.body === 'dslr')) return { tone: strength, sharp: strength };
  return null;
}