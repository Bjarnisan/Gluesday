/**
 * The redrawn picture put together with the exact one. The generator gives the light and the texture; the colour is the exact photo's.
 * Where a photo is seen, and along every outline (keepMask.ts), the pixels are the exact ones, made as light or dark as the redrawn
 * picture is around them, with a soft edge. A dark or light mark of the generator's own on plain paper is taken away the same way.
 */
import type { PixelImage } from '../../../engine/renderModes';
import { smoothOut, type KeepMask, type Masks } from './keepMask';

/** The light is compared in squares of this share of the long side. */
const CELLS = 96;
const GAIN = [0.7, 1.4] as const;

const light = (d: ArrayLike<number>, i: number): number => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

/** How much lighter the redrawn picture is than the exact one, outside the mask; carried into it from all round. */
export function gainField(exact: PixelImage, redrawn: PixelImage, keep: KeepMask): { cell: number; w: number; h: number; gain: Float32Array } {
  const { width, height } = exact, cell = Math.max(1, Math.ceil(Math.max(width, height) / CELLS));
  const w = Math.ceil(width / cell), h = Math.ceil(height / cell), was = new Float64Array(w * h), is = new Float64Array(w * h), n = new Uint32Array(w * h);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (keep.data[p]) continue;
      const c = Math.floor(y / cell) * w + Math.floor(x / cell);
      was[c] += light(exact.data, 4 * p);
      is[c] += light(redrawn.data, 4 * p);
      n[c]++;
    }
  }
  const gain = new Float32Array(w * h).fill(1), known = new Uint8Array(w * h);
  let sum = 0, count = 0;
  for (let c = 0; c < w * h; c++) {
    // (a square that is nearly all mask, or nearly black, says little)
    if (n[c] < 0.2 * cell * cell || was[c] < 8 * n[c]) continue;
    gain[c] = Math.min(GAIN[1], Math.max(GAIN[0], is[c] / was[c]));
    known[c] = 1;
    sum += gain[c];
    count++;
  }
  const mean = count ? sum / count : 1;
  for (let c = 0; c < w * h; c++) if (!known[c]) gain[c] = mean;
  // the squares under the mask take after their neighbours; then all of it is smoothed, so that one odd square does not show
  const round = (c: number): number => {
    const x = c % w, y = (c / w) | 0;
    return (gain[x > 0 ? c - 1 : c] + gain[x < w - 1 ? c + 1 : c] + gain[y > 0 ? c - w : c] + gain[y < h - 1 ? c + w : c]) / 4;
  };
  for (let pass = 0; pass < 400; pass++) for (let c = 0; c < w * h; c++) if (!known[c]) gain[c] = round(c);
  for (let pass = 0; pass < 4; pass++) for (let c = 0; c < w * h; c++) gain[c] = (gain[c] + round(c)) / 2;
  return { cell, w, h, gain };
}

/**
 * How much lighter the redrawn picture is at the dots near by that look like this one in the exact photo; where there are few or none,
 * more and more `otherwise`. Along an
 * outline the two sides are lit differently by the generator: the table must not take the light of the card (a pale rim), nor the card
 * that of the table.
 */
function ofItsKind(exact: PixelImage, was: Float32Array, is: Float32Array, held: Uint8Array, p: number, r: number, otherwise: number): number {
  const { width, height, data } = exact, x = p % width, y = (p / width) | 0, i = 4 * p, step = Math.max(1, Math.round(r / 10));
  // (the dots looked at are the same for all that lie together, or the light would come in stripes; the far ones count for less and less)
  let sum = 0, weight = 0;
  for (let v = Math.ceil(Math.max(0, y - r) / step) * step; v <= Math.min(height - 1, y + r); v += step) {
    for (let u = Math.ceil(Math.max(0, x - r) / step) * step; u <= Math.min(width - 1, x + r); u += step) {
      const q = v * width + u, j = 4 * q;
      if (held[q]) continue;
      const a = data[j] - data[i], b = data[j + 1] - data[i + 1], c = data[j + 2] - data[i + 2];
      const w = Math.exp(-(a * a + b * b + c * c) / 600) * Math.max(0, 1 - (u - x) ** 2 / (r * r + 1)) * Math.max(0, 1 - (v - y) ** 2 / (r * r + 1));
      sum += (w * (is[q] + 4)) / (was[q] + 4);
      weight += w;
    }
  }
  // (deep inside a large stretch that is held: look further)
  if (weight < 1 && r < Math.max(width, height) / 20) return ofItsKind(exact, was, is, held, p, 3 * r, otherwise);
  return Math.min(GAIN[1], Math.max(GAIN[0], (sum + 0.3 * otherwise) / (weight + 0.3)));
}

/** 1 inside the mask, going down to 0 over about twice `radius` pixels outside it: a blur, but never less than the mask. */
export function softMask(keep: KeepMask, radius: number): Float32Array {
  const { width, height, data } = keep, out = Float32Array.from(data, (v) => v / 255), row = new Float32Array(Math.max(width, height));
  const r = Math.max(1, Math.round(radius));
  const blur = (start: number, step: number, len: number): void => {
    for (let i = 0; i < len; i++) row[i] = out[start + i * step];
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += row[Math.min(len - 1, Math.max(0, i))];
    for (let i = 0; i < len; i++) {
      out[start + i * step] = sum / (2 * r + 1);
      sum += row[Math.min(len - 1, i + r + 1)] - row[Math.max(0, i - r)];
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < height; y++) blur(y * width, 1, width);
    for (let x = 0; x < width; x++) blur(x, width, height);
  }
  for (let p = 0; p < out.length; p++) if (data[p]) out[p] = 1;
  return out;
}

/** A blur of one box along rows and columns. */
function boxed(v: Float32Array, width: number, height: number, r: number): Float32Array {
  const out = Float32Array.from(v), row = new Float32Array(Math.max(width, height));
  const line = (start: number, step: number, len: number): void => {
    for (let i = 0; i < len; i++) row[i] = out[start + i * step];
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += row[Math.min(len - 1, Math.max(0, i))];
    for (let i = 0; i < len; i++) {
      out[start + i * step] = sum / (2 * r + 1);
      sum += row[Math.min(len - 1, i + r + 1)] - row[Math.max(0, i - r)];
    }
  };
  for (let y = 0; y < height; y++) line(y * width, 1, width);
  for (let x = 0; x < width; x++) line(x, width, height);
  return out;
}

/**
 * A picture redrawn smaller than the exact one has lost the finest detail: it comes back from the exact one, but only where the two show
 * the same thing at the coarser size (elsewhere it would be a ghost of what was there). `small`: how many times smaller it was drawn.
 */
export function detailBack(exact: PixelImage, redrawn: PixelImage, small: number, share = 0.8): PixelImage {
  if (small < 1.15) return redrawn;
  const { width, height } = exact, n = width * height, r = Math.max(1, Math.round(small / 2));
  const was = Float32Array.from({ length: n }, (_, p) => light(exact.data, 4 * p)), is = Float32Array.from({ length: n }, (_, p) => light(redrawn.data, 4 * p));
  const soft = boxed(boxed(was, width, height, r), width, height, r);
  // (another light is taken out by one number for the whole picture; what is left apart round a dot, as a share of its lightness)
  const k = Float32Array.from({ length: Math.ceil(n / 37) }, (_, i) => (is[37 * i] + 1) / (soft[37 * i] + 1)).sort()[Math.floor(n / 74)] ?? 1;
  const far = boxed(Float32Array.from(is, (v, p) => Math.abs(v - k * soft[p]) / (soft[p] + 20)), width, height, 2 * r);
  const data = Uint8Array.from(redrawn.data);
  for (let p = 0; p < n; p++) {
    const w = share * Math.exp(-((far[p] / 0.18) ** 2)), add = w * (was[p] - soft[p]);
    for (let c = 0; c < 3; c++) data[4 * p + c] = Math.min(255, Math.max(0, redrawn.data[4 * p + c] + add));
  }
  return { width, height, data };
}

/** Of the generator's own colour only this much is let through, in the finest grain (of 255). White paper gets no more colour than this. */
export const GRAIN_COLOUR = 3;

/** A strongly coloured dot is made no more than this much lighter or darker than the paper round it was: or a green piece turns another green. */
export const COLOURED = 0.14;

/** How much lighter the light as a whole has become, dot by dot: by the pale dots, over a wide stretch. */
function paleLight(exact: PixelImage, was: Float32Array, is: Float32Array): Float32Array {
  const { width, height } = exact, n = width * height, r = Math.max(4, Math.round(Math.max(width, height) / 16));
  const pale = new Float32Array(n), change = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const i = 4 * p, top = Math.max(exact.data[i], exact.data[i + 1], exact.data[i + 2]);
    pale[p] = top - Math.min(exact.data[i], exact.data[i + 1], exact.data[i + 2]) < 0.25 * top ? 1 : 0.02;
    change[p] = (pale[p] * (is[p] + 4)) / (was[p] + 4);
  }
  const sum = boxed(boxed(change, width, height, r), width, height, r), count = boxed(boxed(pale, width, height, r), width, height, r);
  return Float32Array.from(sum, (v, p) => v / count[p]);
}

const lights = (px: PixelImage): Float32Array => Float32Array.from({ length: px.width * px.height }, (_, p) => light(px.data, 4 * p));

/** How far the generator may have moved an edge, as a part of the long side. */
const SHIFT = 0.006;

/** The most within r of every dot, along the lines and then down them. */
function highest(v: Float32Array, width: number, height: number, r: number): void {
  const line = new Float32Array(Math.max(width, height));
  const most = (start: number, step: number, n: number) => {
    for (let i = 0; i < n; i++) line[i] = v[start + i * step];
    for (let i = 0; i < n; i++) {
      let m = line[i];
      for (let j = Math.max(0, i - r), end = Math.min(n - 1, i + r); j <= end; j++) if (line[j] > m) m = line[j];
      v[start + i * step] = m;
    }
  };
  for (let y = 0; y < height; y++) most(y * width, 1, width);
  for (let x = 0; x < width; x++) most(x, width, height);
}

/** Where the exact picture has more than one colour within r: there a colour taken from the wrong dot would show. */
function mixed(exact: PixelImage, was: Float32Array, r: number): Uint8Array {
  const { width, height } = exact, n = width * height, out = new Uint8Array(n), one = new Float32Array(n);
  for (const c of [0, 2]) {
    for (let p = 0; p < n; p++) one[p] = exact.data[4 * p + c] - was[p];
    const near = boxed(one, width, height, 1), round = boxed(one, width, height, 2 * r);
    for (let p = 0; p < n; p++) one[p] = Math.abs(near[p] - round[p]);
    highest(one, width, height, r);
    for (let p = 0; p < n; p++) if (one[p] > 16) out[p] = 1;
  }
  return out;
}

/**
 * The redrawn picture's lightness at every dot, in the colour of the exact one. The generator moves edges by some dots, so where the
 * exact picture has several colours close together the colour is taken from those of its dots near by that are as light and as coloured
 * as the redrawn dot.
 */
export function recolour(exact: PixelImage, redrawn: PixelImage, was = lights(exact), is = lights(redrawn)): PixelImage {
  const { width, height } = exact, n = width * height, data = new Uint8ClampedArray(4 * n), long = Math.max(width, height);
  const colour = new Float32Array(n), grain = [0, 1, 2].map((c) => {
    for (let p = 0; p < n; p++) colour[p] = redrawn.data[4 * p + c] - is[p];
    const soft = boxed(colour, width, height, 2);
    return Float32Array.from(colour, (v, p) => Math.min(GRAIN_COLOUR, Math.max(-GRAIN_COLOUR, v - soft[p])));
  });
  const r = Math.max(2, Math.round(long * SHIFT)), uneven = mixed(exact, was, r);
  // (not every dot near by is looked at, the dot itself among them)
  const step = Math.max(2, Math.round(r / 5)), e = r - (r % step);
  // (the light as a whole taken out, so that the two can be compared dot by dot)
  const wide = Math.max(4, Math.round(long / 60)), then = boxed(boxed(was, width, height, wide), width, height, wide), now = boxed(boxed(is, width, height, wide), width, height, wide);
  const at = [0, 0, 0], pale = paleLight(exact, was, is);
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p++) {
      const i = 4 * p;
      at[0] = exact.data[i];
      at[1] = exact.data[i + 1];
      at[2] = exact.data[i + 2];
      let light_ = was[p];
      if (uneven[p]) {
        const want = ((is[p] + 4) * (then[p] + 4)) / (now[p] + 4) - 4;
        const cr = redrawn.data[i] - is[p], cb = redrawn.data[i + 2] - is[p];
        let sum = 0, sr = 0, sg = 0, sb = 0, sl = 0, best = Infinity;
        for (let v = y - e < 0 ? y % step : y - e; v <= Math.min(height - 1, y + e); v += step) {
          for (let u = x - e < 0 ? x % step : x - e; u <= Math.min(width - 1, x + e); u += step) {
            const q = v * width + u, j = 4 * q, dl = (want - was[q]) / 14, dr = (cr - (exact.data[j] - was[q])) / 36, db = (cb - (exact.data[j + 2] - was[q])) / 36;
            const cost = dl * dl + dr * dr + db * db + ((u - x) * (u - x) + (v - y) * (v - y)) / (r * r);
            if (cost > best + 6) continue;
            if (cost < best) best = cost;
            const w = Math.exp(-2 * cost);
            sum += w;
            sr += w * exact.data[j];
            sg += w * exact.data[j + 1];
            sb += w * exact.data[j + 2];
            sl += w * was[q];
          }
        }
        if (sum > 0) {
          at[0] = sr / sum;
          at[1] = sg / sum;
          at[2] = sb / sum;
          light_ = sl / sum;
        }
      }
      let k = (is[p] + 4) / (light_ + 4);
      const top = Math.max(at[0], at[1], at[2]), strong = Math.min(1, Math.max(0, (top - Math.min(at[0], at[1], at[2])) / (top || 1) - 0.25) * 4);
      k += strong * (Math.min(pale[p] * (1 + COLOURED), Math.max(pale[p] * (1 - COLOURED), k)) - k);
      // (none of the three may clip, or the colour would turn)
      const fit = Math.min(k, 255 / Math.max(at[0], at[1], at[2], 1));
      for (let c = 0; c < 3; c++) data[i + c] = at[c] * fit + grain[c][p];
      data[i + 3] = 255;
    }
  }
  return { width, height, data: new Uint8Array(data.buffer) };
}

/** A printed picture keeps every line of its own: of the generator only the slow light and a little grain. */
function asPrint(out: PixelImage, exact: PixelImage, print: KeepMask, was: Float32Array, is: Float32Array): void {
  const { width, height } = exact, r = Math.max(3, Math.round(Math.max(width, height) / 100));
  const then = boxed(boxed(was, width, height, r), width, height, r), now = boxed(boxed(is, width, height, r), width, height, r);
  const fine = boxed(is, width, height, 2), mine = boxed(was, width, height, 2), soft = softMask(print, r / 4);
  for (let p = 0; p < width * height; p++) {
    const m = soft[p];
    if (!m) continue;
    const i = 4 * p, k = (now[p] + 4) / (then[p] + 4), grain = Math.min(6, Math.max(-6, is[p] - fine[p] - (was[p] - mine[p])));
    const top = Math.max(exact.data[i], exact.data[i + 1], exact.data[i + 2]), fit = top * k > 255 ? 255 / top : k;
    for (let c = 0; c < 3; c++) out.data[i + c] = m * Math.min(255, Math.max(0, exact.data[i + c] * fit + grain)) + (1 - m) * out.data[i + c];
  }
}

/** A mark this much darker or lighter than what is round it, where the exact photo is even, is the generator's own. */
export const MARK = 26;
/** So is a stretch whose light has changed by this much more, or less, than the light round it (a patch of tape that was never there). */
const PATCH = 0.085;
/** And beside the card, a thing that has changed it by this much. */
const BESIDE = 0.3;

/** Such marks on the card and close to it, a little larger than they are; null: none. */
export function marks(was: Float32Array, is: Float32Array, card: KeepMask): KeepMask | null {
  const { width, height } = card, n = width * height, long = Math.max(width, height), least = Math.max(6, Math.round((long / 600) ** 2));
  const near = Float32Array.from(card.data);
  highest(near, width, height, Math.round(long / 30));
  const a = boxed(was, width, height, 1), b = boxed(is, width, height, 1), shift = Math.max(2, Math.round(long * SHIFT));
  const r = Math.max(4, Math.round(long / 150)), then = boxed(boxed(was, width, height, r), width, height, r), now = boxed(boxed(is, width, height, r), width, height, r);
  const uneven = Float32Array.from(a, (v, p) => Math.abs(v - then[p]));
  highest(uneven, width, height, shift);
  // (for a stretch, what is close by: a mark may lie near an edge)
  const close = boxed(was, width, height, shift >> 1), rough = Float32Array.from(a, (v, p) => Math.abs(v - close[p]));
  highest(rough, width, height, shift);
  // (how much the light has changed, dot by dot, and as it changes over a wide stretch of the card or of what is beside it)
  const fine = Math.max(2, shift >> 1), x = boxed(was, width, height, fine), y = boxed(is, width, height, fine);
  const change = Float32Array.from(x, (v, p) => Math.log((y[p] + 4) / (v + 4)));
  const wide = Math.round(long / 12);
  const slow = [true, false].map((on) => {
    const of = Float32Array.from({ length: n }, (_, p) => (!!card.data[p] === on ? 1 : 0)), sum = boxed(Float32Array.from(change, (v, p) => v * of[p]), width, height, wide), count = boxed(of, width, height, wide);
    return Float32Array.from(sum, (v, p) => v / Math.max(count[p], 1e-4));
  });
  const found = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    if (!near[p]) continue;
    const on = !!card.data[p], off = Math.abs(change[p] - slow[on ? 0 : 1][p]);
    // (its share of the lightness round it, so that another light does not count; even = nothing there in the exact photo)
    const before = a[p] - then[p], after = ((b[p] - now[p]) * (then[p] + 4)) / (now[p] + 4);
    if (uneven[p] < MARK / 2 && Math.abs(before) < MARK / 3 && Math.abs(after - before) > MARK) found[p] = 1;
    else if (on ? rough[p] < MARK / 3 && off > PATCH : off > BESIDE) found[p] = 1;
  }
  const data = new Uint8Array(width * height), spot: number[] = [], stack: number[] = [];
  let any = false;
  for (let start = 0; start < found.length; start++) {
    if (!found[start]) continue;
    spot.length = 0;
    found[start] = 0;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      spot.push(p);
      for (const q of [p - 1, p + 1, p - width, p + width]) {
        if (q >= 0 && q < found.length && found[q]) {
          found[q] = 0;
          stack.push(q);
        }
      }
    }
    if (spot.length < least) continue;
    any = true;
    for (const p of spot) data[p] = 255;
  }
  if (!any) return null;
  // (holes in a stretch are filled)
  smoothOut(data, width, height, Math.round(long / 100));
  const grown = boxed(Float32Array.from(data), width, height, Math.round(long / 300));
  for (let p = 0; p < data.length; p++) data[p] = grown[p] > 4 ? 255 : 0;
  return { width, height, data };
}

/** All the pictures and masks have the same size. */
export function compose(exact: PixelImage, redrawn: PixelImage, masks: Partial<Masks> = {}): PixelImage {
  const { width, height } = exact, given = [masks.keep, masks.card, masks.edges, masks.print];
  if (redrawn.width !== width || redrawn.height !== height || given.some((m) => m && (m.width !== width || m.height !== height))) throw new Error('compose: the sizes differ');
  const was = lights(exact), is = lights(redrawn), out = recolour(exact, redrawn, was, is);
  if (masks.print) asPrint(out, exact, masks.print, was, is);
  const flecks = masks.card ? marks(was, is, masks.card) : null, held = [masks.keep, masks.edges, flecks].filter((m): m is KeepMask => !!m);
  if (!held.length) return out;
  const keep: KeepMask = { width, height, data: Uint8Array.from(held[0].data) };
  for (const m of held.slice(1)) for (let p = 0; p < keep.data.length; p++) if (m.data[p]) keep.data[p] = 255;
  // (clamped: a bright dot made lighter must stop at white, not start over from black)
  const data = new Uint8ClampedArray(out.data.buffer);
  const made = lights(out), reach = Math.max(6, Math.round(Math.max(width, height) / 60));
  const { cell, w, h, gain } = gainField(exact, out, keep), soft = softMask(keep, Math.max(width, height) * 0.002);
  for (let y = 0; y < height; y++) {
    const gy = Math.min(h - 1, Math.max(0, (y + 0.5) / cell - 0.5)), y0 = gy | 0, y1 = Math.min(h - 1, y0 + 1), fy = gy - y0;
    for (let x = 0; x < width; x++) {
      const p = y * width + x, m = soft[p];
      if (!m) continue;
      const gx = Math.min(w - 1, Math.max(0, (x + 0.5) / cell - 0.5)), x0 = gx | 0, x1 = Math.min(w - 1, x0 + 1), fx = gx - x0;
      // (a photo takes one light, carried in from all round; an outline or a mark takes that of what it is a part of)
      const round = (gain[y0 * w + x0] * (1 - fx) + gain[y0 * w + x1] * fx) * (1 - fy) + (gain[y1 * w + x0] * (1 - fx) + gain[y1 * w + x1] * fx) * fy;
      const g = masks.keep?.data[p] ? round : ofItsKind(exact, was, made, keep.data, p, reach, round);
      const i = 4 * p, top = Math.max(exact.data[i], exact.data[i + 1], exact.data[i + 2]);
      // (one number for red, green and blue, and none of them may clip: the colour stays)
      const k = top * g > 255 ? 255 / top : g;
      for (let c = 0; c < 3; c++) data[i + c] = m * exact.data[i + c] * k + (1 - m) * data[i + c];
    }
  }
  return out;
}
