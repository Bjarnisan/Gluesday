/**
 * The redrawn picture put together with the exact one: where a photo is seen (keepMask.ts) the pixels of the exact one, made as light or
 * dark as the redrawn picture is around them, with a soft edge outside the mask.
 */
import type { PixelImage } from '../../../engine/renderModes';
import type { KeepMask } from './keepMask';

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

/** Both pictures and the mask have the same size. */
export function compose(exact: PixelImage, redrawn: PixelImage, keep: KeepMask | null): PixelImage {
  const { width, height } = exact;
  if (redrawn.width !== width || redrawn.height !== height || (keep && (keep.width !== width || keep.height !== height))) throw new Error('compose: the sizes differ');
  const data = new Uint8ClampedArray(redrawn.data);
  if (!keep) return { width, height, data: new Uint8Array(data.buffer) };
  const { cell, w, h, gain } = gainField(exact, redrawn, keep), soft = softMask(keep, Math.max(width, height) * 0.003);
  for (let y = 0; y < height; y++) {
    const gy = Math.min(h - 1, Math.max(0, (y + 0.5) / cell - 0.5)), y0 = gy | 0, y1 = Math.min(h - 1, y0 + 1), fy = gy - y0;
    for (let x = 0; x < width; x++) {
      const p = y * width + x, m = soft[p];
      if (!m) continue;
      const gx = Math.min(w - 1, Math.max(0, (x + 0.5) / cell - 0.5)), x0 = gx | 0, x1 = Math.min(w - 1, x0 + 1), fx = gx - x0;
      const g = (gain[y0 * w + x0] * (1 - fx) + gain[y0 * w + x1] * fx) * (1 - fy) + (gain[y1 * w + x0] * (1 - fx) + gain[y1 * w + x1] * fx) * fy;
      const i = 4 * p, top = Math.max(exact.data[i], exact.data[i + 1], exact.data[i + 2]);
      // (one number for red, green and blue, and none of them may clip: the colour stays)
      const k = top * g > 255 ? 255 / top : g;
      for (let c = 0; c < 3; c++) data[i + c] = m * exact.data[i + c] * k + (1 - m) * redrawn.data[i + c];
    }
  }
  return { width, height, data: new Uint8Array(data.buffer) };
}
