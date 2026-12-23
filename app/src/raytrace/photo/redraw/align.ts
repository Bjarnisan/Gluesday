/**
 * The generator moves and stretches what it draws by some dots: the redrawn picture is pushed back onto the exact one, stretch by
 * stretch, so that the outlines of the two lie on each other before they are put together (compose.ts).
 */
import type { PixelImage } from '../../../engine/renderModes';

type Grey = { v: Float32Array; w: number; h: number };

function lightness(px: PixelImage): Grey {
  const d = px.data, v = Float32Array.from({ length: px.width * px.height }, (_, p) => 0.2126 * d[4 * p] + 0.7152 * d[4 * p + 1] + 0.0722 * d[4 * p + 2]);
  return { v, w: px.width, h: px.height };
}

function halved(g: Grey): Grey {
  const w = g.w >> 1, h = g.h >> 1, v = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = (g.v[2 * y * g.w + 2 * x] + g.v[2 * y * g.w + 2 * x + 1] + g.v[(2 * y + 1) * g.w + 2 * x] + g.v[(2 * y + 1) * g.w + 2 * x + 1]) / 4;
  return { v, w, h };
}

/** Only the edges and the grain: what is left when the light round each dot is taken out. */
function edges(v: Float32Array, w: number, h: number, r = 4): Float32Array {
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let line = 0;
    for (let x = 0; x < w; x++) sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + (line += v[y * w + x]);
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (sums[y1 * (w + 1) + x1] - sums[y0 * (w + 1) + x1] - sums[y1 * (w + 1) + x0] + sums[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      out[y * w + x] = Math.max(-40, Math.min(40, v[y * w + x] - mean));
    }
  }
  return out;
}

export interface Field {
  /** Dots of the full picture between two places of the field. */
  cell: number;
  w: number;
  h: number;
  /** How far right and down the redrawn picture has it, in dots of the full picture. */
  dx: Float32Array;
  dy: Float32Array;
}

/**
 * One search, on a grid `step` dots apart: how far from `from` (dots of these pictures) each place of the exact one is in the redrawn one,
 * looked for `far` dots to every side.
 */
function search(ea: Float32Array, eb: Float32Array, w: number, h: number, step: number, far: number, from: (x: number, y: number) => [number, number]) {
  const gw = Math.floor(w / step) + 1, gh = Math.floor(h / step) + 1, half = step;
  const dx = new Float32Array(gw * gh), dy = new Float32Array(gw * gh), sure = new Float32Array(gw * gh);
  const side = 2 * far + 1, costs = new Float32Array(side * side);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const i = gy * gw + gx, [ou, ov] = from(gx * step, gy * step).map(Math.round);
      dx[i] = ou;
      dy[i] = ov;
      const x0 = Math.max(far - Math.min(0, ou), gx * step - half), x1 = Math.min(w - far - Math.max(0, ou), gx * step + half);
      const y0 = Math.max(far - Math.min(0, ov), gy * step - half), y1 = Math.min(h - far - Math.max(0, ov), gy * step + half);
      if (x1 - x0 < 6 || y1 - y0 < 6) continue;
      let strength = 0, count = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2, count++) strength += Math.abs(ea[y * w + x]);
      if (strength / count < 1.2) continue; // (nothing there to go by)
      let best = Infinity, bx = 0, by = 0, sum = 0;
      for (let v = -far; v <= far; v++) {
        for (let u = -far; u <= far; u++) {
          let cost = 0;
          const o = (v + ov) * w + u + ou;
          for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) cost += Math.abs(ea[y * w + x] - eb[y * w + x + o]);
          // (of two places as good as each other, the nearer)
          cost = cost / count + (0.15 * Math.hypot(u, v)) / far;
          costs[(v + far) * side + u + far] = cost;
          sum += cost;
          if (cost < best) {
            best = cost;
            bx = u;
            by = v;
          }
        }
      }
      // (between two dots: where a curve through the three round the best is lowest)
      const at = (u: number, v: number) => costs[(v + far) * side + u + far];
      const fit = (lo: number, hi: number) => (lo + hi - 2 * best > 1e-6 ? (0.5 * (lo - hi)) / (lo + hi - 2 * best) : 0);
      const fx = Math.abs(bx) < far ? fit(at(bx - 1, by), at(bx + 1, by)) : 0, fy = Math.abs(by) < far ? fit(at(bx, by - 1), at(bx, by + 1)) : 0;
      const mean = sum / costs.length;
      dx[i] = ou + bx + fx;
      dy[i] = ov + by + fy;
      // (a clear best place counts for much)
      sure[i] = Math.max(0, (mean - best) / (mean + 1e-6)) ** 2 * (strength / count);
    }
  }
  return { w: gw, h: gh, ...evened(dx, dy, sure, gw, gh) };
}

/** The value of a grid at a place between its points. */
function between(v: Float32Array, w: number, h: number, gx: number, gy: number): number {
  const x = Math.max(0, Math.min(w - 1.001, gx)), y = Math.max(0, Math.min(h - 1.001, gy)), i = x | 0, j = y | 0, tx = x - i, ty = y - j, k = j * w + i;
  return (v[k] * (1 - tx) + v[k + 1] * tx) * (1 - ty) + (v[k + w] * (1 - tx) + v[k + w + 1] * tx) * ty;
}

/**
 * Where the redrawn picture has what the exact one has at each place: first roughly at a quarter of the size, up to `reach` (a part of the
 * long side) away, then close to that at half the size.
 */
export function movement(exact: PixelImage, redrawn: PixelImage, reach = 0.035): Field {
  const a = halved(lightness(exact)), b = halved(lightness(redrawn)), c = halved(a), d = halved(b), long = Math.max(a.w, a.h);
  const step = Math.max(8, Math.round(long / 64)), rough = Math.max(6, step >> 1);
  const far = Math.max(2, Math.round((long / 2) * reach));
  const first = search(edges(c.v, c.w, c.h, 3), edges(d.v, d.w, d.h, 3), c.w, c.h, rough, far, () => [0, 0]);
  const from = (x: number, y: number): [number, number] => [2 * between(first.dx, first.w, first.h, x / 2 / rough, y / 2 / rough), 2 * between(first.dy, first.w, first.h, x / 2 / rough, y / 2 / rough)];
  const fine = search(edges(a.v, a.w, a.h), edges(b.v, b.w, b.h), a.w, a.h, step, 3, from);
  // (a movement of less than a dot is the measuring itself)
  const full = (v: number) => 2 * Math.sign(v) * Math.max(0, Math.abs(v) - 0.5);
  return { cell: 2 * step, w: fine.w, h: fine.h, dx: fine.dx.map(full), dy: fine.dy.map(full) };
}

/** Places that stand out from those round them are put right, and places with nothing to go by take after their neighbours. */
function evened(dx: Float32Array, dy: Float32Array, sure: Float32Array, w: number, h: number): { dx: Float32Array; dy: Float32Array } {
  const middle = (v: Float32Array): Float32Array =>
    Float32Array.from(v, (own, i) => {
      const x = i % w, y = (i / w) | 0, near: number[] = [];
      for (let q = Math.max(0, y - 1); q <= Math.min(h - 1, y + 1); q++) for (let p = Math.max(0, x - 1); p <= Math.min(w - 1, x + 1); p++) if (sure[q * w + p] > 0) near.push(v[q * w + p]);
      if (!near.length) return own;
      near.sort((s, t) => s - t);
      return near[near.length >> 1];
    });
  const mx = middle(dx), my = middle(dy);
  const spread = (v: Float32Array): Float32Array => {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0, weight = 1e-4; // (the faintest pull towards not moved at all)
        for (let q = Math.max(0, y - 3); q <= Math.min(h - 1, y + 3); q++) {
          for (let p = Math.max(0, x - 3); p <= Math.min(w - 1, x + 3); p++) {
            const k = sure[q * w + p] * Math.exp(-((p - x) ** 2 + (q - y) ** 2) / 2);
            sum += k * v[q * w + p];
            weight += k;
          }
        }
        out[y * w + x] = sum / weight;
      }
    }
    return out;
  };
  return { dx: spread(mx), dy: spread(my) };
}

/** The redrawn picture, moved back to where the exact one has things. */
export function align(exact: PixelImage, redrawn: PixelImage): PixelImage {
  const { width, height } = redrawn;
  if (exact.width !== width || exact.height !== height) throw new Error('align: the sizes differ');
  const f = movement(exact, redrawn), data = new Uint8Array(redrawn.data.length), from = redrawn.data;
  for (let y = 0, o = 0; y < height; y++) {
    for (let x = 0; x < width; x++, o += 4) {
      const sx = Math.max(0, Math.min(width - 1.001, x + between(f.dx, f.w, f.h, x / f.cell, y / f.cell))), sy = Math.max(0, Math.min(height - 1.001, y + between(f.dy, f.w, f.h, x / f.cell, y / f.cell)));
      const px = sx | 0, py = sy | 0, ax = sx - px, ay = sy - py, p = 4 * (py * width + px), q = p + 4 * width;
      for (let c = 0; c < 4; c++) data[o + c] = (from[p + c] * (1 - ax) + from[p + 4 + c] * ax) * (1 - ay) + (from[q + c] * (1 - ax) + from[q + 4 + c] * ax) * ay + 0.5;
    }
  }
  return { width, height, data };
}
