/**
 * Is it still the same card? The exact photo and the redrawn one, made small and soft, compared colour by colour (CIE Lab). A change of
 * light over a wide area is allowed, and an outline that moved a dot or two; a piece that is gone, new or of another colour is not.
 * Where photos are (keepMask.ts) nothing is compared: those pixels are put back.
 */
import type { PixelImage } from '../../../engine/renderModes';
import type { KeepMask } from './keepMask';

/** The long side the two are compared at. */
const LONG = 600;
/** A difference (Lab, after the light is taken out) that a changed spot has at least. */
export const DIFFERENT = 14;
/** A changed spot this large (dots at LONG) means: not the same card. */
export const SPOT = 45;
/** A small spot of colour (a dot, a lamp on the tree) that lost or changed its colour this much (Lab a, b), and is this large. */
export const RECOLOURED = 22;
export const DOT = 10;

interface Lab {
  w: number;
  h: number;
  l: Float32Array;
  a: Float32Array;
  b: Float32Array;
}

/** A blur of three boxes, in place: close to a Gaussian, at any radius. */
function blur(v: Float32Array, w: number, h: number, r: number, passes = 3): void {
  const row = new Float32Array(Math.max(w, h));
  const line = (start: number, step: number, len: number): void => {
    for (let i = 0; i < len; i++) row[i] = v[start + i * step];
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += row[Math.min(len - 1, Math.max(0, i))];
    for (let i = 0; i < len; i++) {
      v[start + i * step] = sum / (2 * r + 1);
      sum += row[Math.min(len - 1, i + r + 1)] - row[Math.max(0, i - r)];
    }
  };
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) line(y * w, 1, w);
    for (let x = 0; x < w; x++) line(x, w, h);
  }
}

const linear = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

function small(px: PixelImage, w: number, h: number): Lab {
  const sum = new Float64Array(w * h * 3), n = new Uint32Array(w * h);
  for (let y = 0; y < px.height; y++) {
    const row = Math.min(h - 1, Math.floor((y * h) / px.height)) * w;
    for (let x = 0; x < px.width; x++) {
      const c = row + Math.min(w - 1, Math.floor((x * w) / px.width)), i = 4 * (y * px.width + x);
      for (let k = 0; k < 3; k++) sum[3 * c + k] += linear[px.data[i + k]];
      n[c]++;
    }
  }
  const out: Lab = { w, h, l: new Float32Array(w * h), a: new Float32Array(w * h), b: new Float32Array(w * h) };
  for (let c = 0; c < w * h; c++) {
    const [r, g, b] = [0, 1, 2].map((k) => sum[3 * c + k] / Math.max(1, n[c]));
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    out.l[c] = 116 * y - 16;
    out.a[c] = 500 * (x - y);
    out.b[c] = 200 * (y - z);
  }
  for (const v of [out.l, out.a, out.b]) blur(v, w, h, 1, 2);
  return out;
}

const median = (v: Float32Array): number => Float32Array.from(v.filter((_, i) => i % 7 === 0)).sort()[Math.floor(v.length / 14)] ?? 0;

const seenAt = (m: KeepMask, x: number, y: number, w: number, h: number): number => m.data[Math.floor(((y + 0.5) / h) * m.height) * m.width + Math.floor(((x + 0.5) / w) * m.width)];

export interface Sameness {
  same: boolean;
  /** The largest changed spot, dots at 600 along the long side. */
  spot: number;
  /** The largest spot that lost its colour. */
  dot: number;
  /** Where it is, as shares of width and height. */
  at: [number, number] | null;
}

/** The largest connected spot of the marked dots (they are unmarked on the way). */
function largest(marked: Uint8Array, w: number, h: number): { size: number; x: number; y: number } {
  let best = { size: 0, x: 0, y: 0 };
  const stack: number[] = [];
  for (let start = 0; start < marked.length; start++) {
    if (!marked[start]) continue;
    let size = 0, sx = 0, sy = 0;
    marked[start] = 0;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!, x = p % w, y = (p / w) | 0;
      size++;
      sx += x;
      sy += y;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q >= 0 && q < marked.length && marked[q]) {
          marked[q] = 0;
          stack.push(q);
        }
      }
    }
    if (size > best.size) best = { size, x: sx / size, y: sy / size };
  }
  return best;
}

/** `card`: only what is on the card is compared (the grain of a table may well be another). */
export function sameness(exact: PixelImage, redrawn: PixelImage, keep: KeepMask | null = null, card: KeepMask | null = null): Sameness {
  const k = LONG / Math.max(exact.width, exact.height), w = Math.max(8, Math.round(exact.width * k)), h = Math.max(8, Math.round(exact.height * k));
  const was = small(exact, w, h), is = small(redrawn, w, h), n = w * h;
  // the light may be another: what changes slowly is taken out of the lightness, and one tint out of the colours
  const dl = Float32Array.from(is.l, (v, i) => v - was.l[i]);
  blur(dl, w, h, 24);
  const da = median(Float32Array.from(is.a, (v, i) => v - was.a[i])), db = median(Float32Array.from(is.b, (v, i) => v - was.b[i]));
  const light = Float32Array.from(is.l, (v, i) => v - dl[i]), a = Float32Array.from(is.a, (v) => v - da), b = Float32Array.from(is.b, (v) => v - db);
  const apart = (l1: number, a1: number, b1: number, l2: number, a2: number, b2: number): number => (0.5 * (l1 - l2)) ** 2 + (a1 - a2) ** 2 + (b1 - b2) ** 2;
  const changed = new Uint8Array(n), recoloured = new Uint8Array(n), most = DIFFERENT * DIFFERENT;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (keep && seenAt(keep, x, y, w, h)) continue;
      if (card && !seenAt(card, x, y, w, h)) continue;
      // (each must have its like close by in the other: then an edge that moved does not count)
      let one = Infinity, other = Infinity;
      for (let j = Math.max(0, y - 3); j <= Math.min(h - 1, y + 3) && (one > most || other > most); j++) {
        for (let i = Math.max(0, x - 3); i <= Math.min(w - 1, x + 3); i++) {
          const q = j * w + i;
          one = Math.min(one, apart(light[p], a[p], b[p], was.l[q], was.a[q], was.b[q]));
          other = Math.min(other, apart(light[q], a[q], b[q], was.l[p], was.a[p], was.b[p]));
        }
      }
      if (one > most || other > most) changed[p] = 1;
      // (a colour that is nowhere to be found near its place)
      if (Math.hypot(was.a[p], was.b[p]) > 28) {
        let near = Infinity;
        for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2) && near > RECOLOURED; j++)
          for (let i = Math.max(0, x - 2); i <= Math.min(w - 1, x + 2); i++) near = Math.min(near, Math.hypot(a[j * w + i] - was.a[p], b[j * w + i] - was.b[p]));
        if (near > RECOLOURED) recoloured[p] = 1;
      }
      // (and a colour where there was none: a mark of the generator's own, a letter too many)
      else if (Math.hypot(a[p], b[p]) > 28) {
        let near = Infinity;
        for (let j = Math.max(0, y - 3); j <= Math.min(h - 1, y + 3) && near > RECOLOURED; j++)
          for (let i = Math.max(0, x - 3); i <= Math.min(w - 1, x + 3); i++) near = Math.min(near, Math.hypot(was.a[j * w + i] - a[p], was.b[j * w + i] - b[p]));
        if (near > RECOLOURED) recoloured[p] = 1;
      }
    }
  }
  const big = largest(changed, w, h), dot = largest(recoloured, w, h);
  const worst = big.size >= SPOT || dot.size < DOT ? big : dot;
  return { same: big.size < SPOT && dot.size < DOT, spot: big.size, dot: dot.size, at: worst.size ? [worst.x / w, worst.y / h] : null };
}
