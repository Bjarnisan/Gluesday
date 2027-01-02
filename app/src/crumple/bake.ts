/**
 * A crumpled sheet -> the picture the renderer reads (render/creaseDraw.ts): per texel the slope of the paper (mm per mm along x and
 * y of the canvas), its height (mm) and the distance to the nearest place where the print has cracked (mm, below 0 = inside the
 * crack; so a crack has a sharp edge at any zoom). Paper of one colour all through has no print to crack: there the fibres let go and the
 * line is only paler; its distance is kept as 2 x NO_CRACK_MM less itself. Pure; runs in the worker.
 */
import type { CreaseSheet } from './format';
import { valueNoise2D } from '../geometry/noise';
import { CHIPS, FAINT_MM, cracksAlong, harmOf, nearBits, type Bit } from './cracks';
import { cracksAlong as cracksAlongV1 } from './cracksV1';
import { BOW, facetsOf } from './facets';
import { creaseLines, straightened, type CreaseLine } from './lines';

export interface CreaseMap {
  width: number;
  height: number;
  /** RGBA per texel: slope x, slope y (y down), height, distance to a crack. First row = top of the card. */
  data: Float32Array;
  /** The same cracks as straight bits (only of a `ruled` sheet), for a picture finer than this one: x, y, half width at either end (mm, y down), then 1 where print broke, 2 where paper of one colour is only paler. */
  bits?: Float32Array;
  /** Where whatever lies on this paper broke, print or ink, 0..255, `TORN_PX` texels a mm: the same cracks wherever they run, over white paper too, for what was written there (build/worn.ts). */
  torn?: { width: number; height: number; data: Uint8Array };
  /** How the paper has moved in the plane (edge.ts); absent on a sheet that does not know it. */
  rim?: CreaseRim;
}

/** Per texel (the first and the last lie right on the card's edges): moved along x and y (y down), height; mm. */
export interface CreaseRim {
  width: number;
  height: number;
  data: Float32Array;
  /** Of a sheet that was told its paper (format.ts `feel`): its corners may go a long way, and edge.ts sees to that. */
  felt?: boolean;
}
const RIM_PX_PER_MM = 2;

export const MAP_PX_PER_MM = 5;
/** No crack anywhere near. */
export const NO_CRACK_MM = 4;
/** Distance to a pale line, from the same number. */
export const paleMm = (v: number): number => 2 * NO_CRACK_MM - v;
/** Two faces that met in a blunter bend than this in the ball (rad) are one soft bend, not a fold. */
const SOFT = 0.5;
/** Card does not fold like a knife edge: the radius of a fold (mm). */
const FOLD_MM = 0.22;
/** A fold keeps a fine raised (or sunk) line of its own: how steep its sides are at most, and how wide it is (mm). */
const LINE_SLOPE = 0.42;
const LINE_MM = 0.34;
/** On a sheet with facets a crease shorter than this (end to end, mm) gets no line of its own. */
const STAR_MM = 8;

export function bakeSheet(s: CreaseSheet, pxPerMm = MAP_PX_PER_MM): CreaseMap {
  const W = Math.max(8, Math.round(s.w * pxPerMm)), H = Math.max(8, Math.round(s.h * pxPerMm));
  const kx = W / s.w, ky = H / s.h;
  const nt = s.tris.length / 3, nv = s.mat.length / 2;
  const { tris } = s;
  let { z } = s;
  const lines = s.ruled ? straightened(creaseLines(s)) : creaseLines(s);
  // the mesh's zigzag along a fold is not the paper's: its points move onto the drawn-out line
  const mat = Float32Array.from(s.mat);
  const sum = new Float32Array(nv * 3);
  for (const l of lines) l.ids.forEach((i, k) => { sum[i * 3] += l.pts[k][0] * l.s; sum[i * 3 + 1] += l.pts[k][1] * l.s; sum[i * 3 + 2] += l.s; });
  const inside = (i: number) => Math.abs(s.mat[i * 2]) < s.w / 2 - 0.05 && Math.abs(s.mat[i * 2 + 1]) < s.h / 2 - 0.05;
  for (let i = 0; i < nv; i++) if (sum[i * 3 + 2] > 0 && inside(i)) { mat[i * 2] = sum[i * 3] / sum[i * 3 + 2]; mat[i * 2 + 1] = sum[i * 3 + 1] / sum[i * 3 + 2]; }
  for (const l of lines) l.ids.forEach((i, k) => (l.pts[k] = [mat[i * 2], mat[i * 2 + 1]]));
  // canvas mm: x right, y down
  let X = (i: number) => mat[i * 2] + s.w / 2, Y = (i: number) => s.h / 2 - mat[i * 2 + 1];
  // (a sheet that was told its paper has flat facets of the paper's width: facets.ts)
  const flat = s.feel === undefined ? null : facetsOf(s, Float64Array.from({ length: nv }, (_, i) => X(i)), Float64Array.from({ length: nv }, (_, i) => Y(i)));
  if (flat) {
    (X = (i) => flat.x[i]), (Y = (i) => flat.y[i]);
    z = flat.z;
  }
  const face = new Float32Array(nt * 3); // slope x, slope y, area
  const around: number[][] = Array.from({ length: nv }, () => []);
  for (let t = 0; t < nt; t++) {
    const a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
    const ux = X(b) - X(a), uy = Y(b) - Y(a), uz = z[b] - z[a], vx = X(c) - X(a), vy = Y(c) - Y(a), vz = z[c] - z[a];
    const det = ux * vy - uy * vx;
    if (Math.abs(det) > 1e-9) {
      face[t * 3] = (uz * vy - vz * uy) / det;
      face[t * 3 + 1] = (vz * ux - uz * vx) / det;
      face[t * 3 + 2] = Math.abs(det);
    }
    around[a].push(t); around[b].push(t); around[c].push(t);
  }
  // which faces go smoothly over into one another
  const folded = new Set<number>();
  for (let k = 0; k < s.peak.length; k++) if (Math.abs(s.peak[k]) > SOFT) folded.add(Math.min(s.bend[k * 4 + 2], s.bend[k * 4 + 3]) * nv + Math.max(s.bend[k * 4 + 2], s.bend[k * 4 + 3]));
  const third = (t: number, v: number, u: number) => tris[t * 3] + tris[t * 3 + 1] + tris[t * 3 + 2] - v - u;
  const data = new Float32Array(W * H * 4);
  const corner = new Float32Array(6);
  for (let t = 0; t < nt; t++) {
    const sx = face[t * 3], sy = face[t * 3 + 1];
    for (let e = 0; e < 3; e++) {
      const v = tris[t * 3 + e];
      let gx = sx * face[t * 3 + 2], gy = sy * face[t * 3 + 2], w = face[t * 3 + 2];
      // round the point both ways, up to a fold
      for (const start of [tris[t * 3 + ((e + 1) % 3)], tris[t * 3 + ((e + 2) % 3)]]) {
        let u = start, from = t;
        for (let guard = 0; guard < 12 && !folded.has(Math.min(u, v) * nv + Math.max(u, v)); guard++) {
          const f = around[v].find((q) => q !== from && (tris[q * 3] === u || tris[q * 3 + 1] === u || tris[q * 3 + 2] === u));
          if (f === undefined || f === t) break;
          const k = face[f * 3 + 2];
          gx += face[f * 3] * k; gy += face[f * 3 + 1] * k; w += k;
          u = third(f, v, u); from = f;
        }
      }
      corner[e * 2] = w ? gx / w : sx;
      corner[e * 2 + 1] = w ? gy / w : sy;
      // a facet slopes as one, with a little bow left in it: so the edge between two facets is sharp
      if (flat) {
        corner[e * 2] = flat.gx[t] * (1 - BOW) + corner[e * 2] * BOW;
        corner[e * 2 + 1] = flat.gy[t] * (1 - BOW) + corner[e * 2 + 1] * BOW;
      }
    }
    const [a, b, c] = [tris[t * 3], tris[t * 3 + 1], tris[t * 3 + 2]];
    const ax = X(a) * kx - 0.5, ay = Y(a) * ky - 0.5, bx = X(b) * kx - 0.5, by = Y(b) * ky - 0.5, cx = X(c) * kx - 0.5, cy = Y(c) * ky - 0.5;
    const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(det) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const v = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det;
        const w = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / det;
        const u = 1 - v - w;
        // (a little over the rim, so that the card's own outline is covered)
        const slack = x === 0 || y === 0 || x === W - 1 || y === H - 1 ? 0.3 : 1e-4;
        if (u < -slack || v < -slack || w < -slack) continue;
        const o = (y * W + x) * 4;
        data[o] = u * corner[0] + v * corner[2] + w * corner[4];
        data[o + 1] = u * corner[1] + v * corner[3] + w * corner[5];
        data[o + 2] = u * z[a] + v * z[b] + w * z[c];
      }
  }
  soften(data, W, H, FOLD_MM * pxPerMm);
  for (let i = 3; i < data.length; i += 4) data[i] = NO_CRACK_MM;
  // (with facets the short scraps of line are left out: where they ran together they made little stars)
  ridges(s, flat ? lines.filter((l) => Math.hypot(l.pts[l.pts.length - 1][0] - l.pts[0][0], l.pts[l.pts.length - 1][1] - l.pts[0][1]) > STAR_MM) : lines, data, W, H, kx, ky);
  if (flat) ridges(s, flat.edges, data, W, H, kx, ky, false);
  const { bits, torn } = cracks(s, lines, data, W, H, kx, ky);
  return { width: W, height: H, data, torn: tornPicture(torn, s.w, s.h), ...(bits ? { bits } : {}), ...(s.off ? { rim: bakeRim(flat ? { ...s, z } : s, s.off) } : {}) };
}

/**
 * The fold lines alone, for the film (show/stage.ts), as bytes: slope x and slope y of the fine ridges (128 = none, `LINES_SLOPE` at
 * either end), distance to a crack (0 = `-LINES_CRACK_MM` .. 255 = as far the other way), and to a pale line. First row = top of the card.
 */
export const LINES_SLOPE = 0.6;
export const LINES_CRACK_MM = 0.6;
export function bakeLines(s: CreaseSheet, pxPerMm: number): { width: number; height: number; data: Uint8Array } {
  const W = Math.max(8, Math.round(s.w * pxPerMm)), H = Math.max(8, Math.round(s.h * pxPerMm));
  const lines = s.ruled ? straightened(creaseLines(s)) : creaseLines(s);
  const f = new Float32Array(W * H * 4);
  for (let i = 3; i < f.length; i += 4) f[i] = NO_CRACK_MM;
  ridges(s, lines, f, W, H, W / s.w, H / s.h);
  cracks(s, lines, f, W, H, W / s.w, H / s.h);
  const data = new Uint8Array(W * H * 4);
  const byte = (v: number) => Math.round(Math.min(1, Math.max(-1, v)) * 127 + 128);
  for (let i = 0; i < f.length; i += 4) {
    data[i] = byte(f[i] / LINES_SLOPE);
    data[i + 1] = byte(f[i + 1] / LINES_SLOPE);
    data[i + 2] = byte(f[i + 3] / LINES_CRACK_MM);
    data[i + 3] = byte(paleMm(f[i + 3]) / LINES_CRACK_MM);
  }
  return { width: W, height: H, data };
}

export function bakeRim(s: CreaseSheet, off: Float32Array): CreaseRim {
  const W = Math.max(2, Math.round(s.w * RIM_PX_PER_MM) + 1), H = Math.max(2, Math.round(s.h * RIM_PX_PER_MM) + 1);
  const X = (i: number) => (s.mat[i * 2] / s.w + 0.5) * (W - 1), Y = (i: number) => (0.5 - s.mat[i * 2 + 1] / s.h) * (H - 1);
  const data = new Float32Array(W * H * 3);
  for (let t = 0; t < s.tris.length; t += 3) {
    const [a, b, c] = [s.tris[t], s.tris[t + 1], s.tris[t + 2]];
    const ax = X(a), ay = Y(a), bx = X(b) - ax, by = Y(b) - ay, cx = X(c) - ax, cy = Y(c) - ay;
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-9) continue;
    for (let y = Math.max(0, Math.ceil(ay + Math.min(0, by, cy) - 0.01)); y <= Math.min(H - 1, ay + Math.max(0, by, cy) + 0.01); y++)
      for (let x = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx) - 0.01)); x <= Math.min(W - 1, ax + Math.max(0, bx, cx) + 0.01); x++) {
        const v = ((x - ax) * cy - (y - ay) * cx) / det, w = (bx * (y - ay) - by * (x - ax)) / det;
        if (v < -0.01 || w < -0.01 || v + w > 1.01) continue;
        const o = (y * W + x) * 3, u = 1 - v - w;
        data[o] = u * off[a * 2] + v * off[b * 2] + w * off[c * 2];
        data[o + 1] = -(u * off[a * 2 + 1] + v * off[b * 2 + 1] + w * off[c * 2 + 1]);
        data[o + 2] = u * s.z[a] + v * s.z[b] + w * s.z[c];
      }
  }
  return { width: W, height: H, data, ...(s.feel === undefined ? {} : { felt: true }) };
}

/** A small Gaussian over slope and height: the round back of a fold. */
function soften(d: Float32Array, W: number, H: number, sigma: number): void {
  const r = Math.ceil(sigma * 2.4);
  const k = Array.from({ length: r + 1 }, (_, i) => Math.exp((-i * i) / (2 * sigma * sigma)));
  const sum = k.reduce((s, v, i) => s + (i ? 2 * v : v), 0);
  k.forEach((v, i) => (k[i] = v / sum));
  const line = new Float32Array(Math.max(W, H));
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < H; y++) {
      const row = y * W * 4 + c;
      for (let x = 0; x < W; x++) line[x] = d[row + x * 4];
      for (let x = 0; x < W; x++) {
        let v = line[x] * k[0];
        for (let i = 1; i <= r; i++) v += k[i] * (line[x - i < 0 ? 0 : x - i] + line[x + i >= W ? W - 1 : x + i]);
        d[row + x * 4] = v;
      }
    }
    for (let x = 0; x < W; x++) {
      const col = x * 4 + c, up = W * 4;
      for (let y = 0; y < H; y++) line[y] = d[col + y * up];
      for (let y = 0; y < H; y++) {
        let v = line[y] * k[0];
        for (let i = 1; i <= r; i++) v += k[i] * (line[y - i < 0 ? 0 : y - i] + line[y + i >= H ? H - 1 : y + i]);
        d[col + y * up] = v;
      }
    }
  }
}

/** Every pixel within `reach` mm of the segment a-b (canvas mm): how far along, how far off, on which side. */
function along(ax: number, ay: number, bx: number, by: number, reach: number, W: number, H: number, kx: number, ky: number, hit: (at: number, u: number, d: number, nx: number, ny: number, px: number, py: number) => void): void {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
  const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach) * kx)), x1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + reach) * kx));
  const y0 = Math.max(0, Math.floor((Math.min(ay, by) - reach) * ky)), y1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + reach) * ky));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const px = (x + 0.5) / kx, py = (y + 0.5) / ky;
      const u = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / l2));
      const ox = px - ax - dx * u, oy = py - ay - dy * u;
      const d = Math.sqrt(ox * ox + oy * oy);
      if (d < reach) hit(y * W + x, u, d, d > 1e-6 ? ox / d : 0, d > 1e-6 ? oy / d : 0, px, py);
    }
}

/** The fine line every fold leaves, on top of the bend between its two faces. */
function ridges(s: CreaseSheet, lines: CreaseLine[], d: Float32Array, W: number, H: number, kx: number, ky: number, ends = true): void {
  const reach = LINE_MM * 3;
  const near = new Float32Array(W * H).fill(reach);
  const gx = new Float32Array(W * H), gy = new Float32Array(W * H);
  for (const line of lines) {
    const n = line.pts.length;
    const h = LINE_SLOPE * line.s * (line.mountain ? 1 : -1);
    for (let i = 0; i + 1 < n; i++) {
      const [a, b] = [line.pts[i], line.pts[i + 1]];
      along(a[0] + s.w / 2, s.h / 2 - a[1], b[0] + s.w / 2, s.h / 2 - b[1], reach, W, H, kx, ky, (at, u, r, nx, ny) => {
        if (r >= near[at]) return;
        near[at] = r;
        // (runs out towards its ends)
        const end = ends ? Math.min(1, (i + u) / 1.5, (n - 1 - i - u) / 1.5) : 1;
        const q = r / LINE_MM;
        const v = -h * end * q * Math.exp(0.5 - 0.5 * q * q);
        gx[at] = nx * v;
        gy[at] = ny * v;
      });
    }
  }
  for (let i = 0; i < gx.length; i++) {
    d[i * 4] += gx[i];
    d[i * 4 + 1] += gy[i];
  }
}

/** Where the print cracked along the folds, or where the fibres of a sheet of one colour are loosened, as a distance. */
function cracks(s: CreaseSheet, lines: CreaseLine[], d: Float32Array, W: number, H: number, kx: number, ky: number): { bits?: Float32Array; torn: Bit[] } {
  const harm = new Float32Array(s.mat.length / 2);
  s.peak.forEach((p, k) => {
    const v = harmOf(p);
    if (v > 0) for (let e = 2; e < 4; e++) harm[s.bend[k * 4 + e]] = Math.max(v, harm[s.bend[k * 4 + e]]);
  });
  // (a bend that is all but gone was soft: it scatters what broke there, and nobody sees a fold)
  const kept = new Float32Array(harm.length);
  s.rest.forEach((p, k) => { for (let e = 2; e < 4; e++) kept[s.bend[k * 4 + e]] = Math.max(Math.abs(p), kept[s.bend[k * 4 + e]]); });
  const left = kept.map((v) => 0.25 + 0.75 * Math.min(1, v / 0.35));
  const { core } = s;
  const kind = (x: number, y: number) => core.data[Math.min(core.h - 1, Math.max(0, Math.floor((y / s.h) * core.h))) * core.w + Math.min(core.w - 1, Math.max(0, Math.floor((x / s.w) * core.w)))];
  const torn = (by: (i: number) => number) => lines.map(({ pts, ids }) => ({ pts: pts.map(([x, y]) => [x + s.w / 2, s.h / 2 - y]), harm: ids.map(by) }));
  const all: Bit[] = s.ruled ? [...cracksAlong(torn((i) => harm[i] * left[i]), 1, s.w * s.h)] : [...cracksAlongV1(torn((i) => harm[i]))];
  nearBits(all, W, H, kx, ky, (at, v, x, y) => {
    const o = at * 4 + 3, k = v < Math.min(d[o], paleMm(d[o])) ? kind(x, y) : 0;
    if (k) d[o] = k > 1 ? paleMm(v) : v;
  });
  if (!s.ruled) return { torn: all };
  return { torn: all, bits: Float32Array.from(all.flatMap((b) => { const k = kind((b[0] + b[3]) / 2, (b[1] + b[4]) / 2); return k ? [...b, Math.min(2, k)] : []; })) };
}

/** A crack is a tenth or two of a mm wide. */
export const TORN_PX = 10;
/** How far past its half width anything of a crack can show, mm. */
const TORN_REACH = 0.2;
const speckle = (x: number, y: number): number => 0.5 + 0.5 * valueNoise2D(x, y, 0x70a1);
function tornPicture(all: readonly Bit[], w: number, h: number): NonNullable<CreaseMap['torn']> {
  const width = Math.round(w * TORN_PX), height = Math.round(h * TORN_PX), near = new Float32Array(width * height).fill(9), data = new Uint8Array(width * height);
  nearBits(all, width, height, width / w, height / h, (k, d) => void (d < near[k] && (near[k] = d)), TORN_REACH);
  for (let k = 0; k < near.length; k++) {
    if (near[k] > TORN_REACH) continue;
    // (chipped: ragged sides, gaps along the fold)
    const x = (k % width) / TORN_PX, y = Math.floor(k / width) / TORN_PX, d = near[k] + (speckle(x * 6.5, y * 6.5) - 0.5) * CHIPS[0] + (speckle(x * 1.7 + 7, y * 1.7 + 7) - 0.4) * CHIPS[1];
    data[k] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - d / (2 * FAINT_MM))));
  }
  return { width, height, data };
}

