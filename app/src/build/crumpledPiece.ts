/**
 * A crumpled piece flattened out, as it is drawn for a piece fetched back since 25 Dec 2026 (DOC-168, FromDesk.folds 2;
 * one fetched back before keeps the drawing of build/keptPiece.ts). Real reflattened paper (references 05 and 17) has no
 * ruled lines across the sheet: its ridges are short, meet in knots, and between them lie small faces that are not quite
 * flat, of very uneven size, with a finer crinkle here and there.
 *
 * So the sheet is a surface of triangles (Delaunay, of points strewn unevenly) with a height at every point. Each face is lit
 * by its own slope, softened towards its neighbours by its own amount. A ridge is a side where the slope changes much.
 */
import { paperFx } from '../fx/paperFx';
import { fbm2D } from '../geometry/noise';
import { hashSeed, mulberry32 } from '../util/random';
import { stampCrease } from './rasterize';
import { creaseSegments, type PieceCrease } from './keptPiece';
import type { BuiltPiece } from './types';

type P = [number, number];
type Tri = [number, number, number];

/** Bowyer-Watson. The points come in any order; triangles that use the frame are left out. */
function delaunay(pts: P[]): Tri[] {
  const n = pts.length;
  const all: P[] = [...pts, [-1e5, -1e5], [1e5, -1e5], [0, 1e5]];
  interface T { v: Tri; x: number; y: number; r: number }
  const make = (a: number, b: number, c: number): T => {
    const [ax, ay] = all[a], bx = all[b][0] - ax, by = all[b][1] - ay, cx = all[c][0] - ax, cy = all[c][1] - ay;
    const d = 2 * (bx * cy - by * cx) || 1e-12, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const x = (cy * b2 - by * c2) / d, y = (bx * c2 - cx * b2) / d;
    return { v: [a, b, c], x: ax + x, y: ay + y, r: x * x + y * y };
  };
  let tris: T[] = [make(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) {
    const [px, py] = all[i], edges = new Map<number, [number, number] | null>(), keep: T[] = [];
    for (const t of tris) {
      if ((px - t.x) ** 2 + (py - t.y) ** 2 >= t.r) { keep.push(t); continue; }
      for (let k = 0; k < 3; k++) {
        const a = t.v[k], b = t.v[(k + 1) % 3], key = Math.min(a, b) * (n + 3) + Math.max(a, b);
        edges.set(key, edges.has(key) ? null : [a, b]); // (a side two of them share is inside the hole)
      }
    }
    for (const e of edges.values()) if (e) keep.push(make(e[0], e[1], i));
    tris = keep;
  }
  return tris.filter((t) => t.v.every((v) => v < n)).map((t) => t.v);
}

/** Points over a w x h box (mm, from 0) and a little past it, `gap` mm apart on average: close together in places, far apart in others. */
function strew(seed: number, w: number, h: number, gap: number): P[] {
  const rnd = mulberry32(seed), out: P[] = [], m = gap * 1.6, cell = gap * 0.5;
  const nx = Math.ceil((w + 2 * m) / cell) + 1, ny = Math.ceil((h + 2 * m) / cell) + 1;
  const grid: P[][] = Array.from({ length: nx * ny }, () => []);
  const tries = Math.min(40000, Math.ceil((10 * (w + 2 * m) * (h + 2 * m)) / (gap * gap)));
  for (let t = 0; t < tries && out.length < 2500; t++) {
    const x = -m + rnd() * (w + 2 * m), y = -m + rnd() * (h + 2 * m);
    const near = gap * Math.min(1.7, Math.max(0.45, 1 + 1.5 * fbm2D(x, y, seed ^ 0x5a, gap * 4, 2))) * (0.55 + 0.6 * rnd());
    const gx = Math.floor((x + m) / cell), gy = Math.floor((y + m) / cell), r = Math.ceil(near / cell);
    let free = true;
    for (let j = Math.max(0, gy - r); free && j <= Math.min(ny - 1, gy + r); j++)
      for (let i = Math.max(0, gx - r); free && i <= Math.min(nx - 1, gx + r); i++)
        for (const q of grid[j * nx + i]) if ((q[0] - x) ** 2 + (q[1] - y) ** 2 < near * near) { free = false; break; }
    if (!free) continue;
    out.push([x, y]);
    grid[gy * nx + gx].push([x, y]);
  }
  return out;
}

export interface Ridge { a: P; b: P; sharp: number; up: boolean }
export interface Sheet {
  pts: P[];
  tris: Tri[];
  /** Per triangle: its light (mean 0, spread 1) and how far it is softened into its neighbours (0..1). */
  light: number[];
  soft: number[];
  /** The light at each point: the mean of the faces around it. */
  at: number[];
  /** The sides inside the sheet; `sharp`: the change of slope there, 1 = as usual. */
  ridges: Ridge[];
}

/** A light from the upper left, as everywhere. */
const L = Math.SQRT1_2;

export function crumpledSheet(seed: number, w: number, h: number, gap: number): Sheet {
  const pts = strew(hashSeed(seed, 'knots'), w, h, gap), tris = delaunay(pts), rnd = mulberry32(hashSeed(seed, 'heights'));
  // (a slow hill and hollow, and every knot its own height)
  const z = pts.map(([x, y]) => gap * (1.1 * fbm2D(x, y, seed ^ 0x77, gap * 3.5, 2) + 0.45 * (rnd() - 0.5)));
  const slope = tris.map(([a, b, c]): P => {
    const [ax, ay] = pts[a], bx = pts[b][0] - ax, by = pts[b][1] - ay, cx = pts[c][0] - ax, cy = pts[c][1] - ay;
    const d = bx * cy - by * cx || 1e-9, zb = z[b] - z[a], zc = z[c] - z[a];
    return [(zb * cy - zc * by) / d, (zc * bx - zb * cx) / d];
  });
  const raw = slope.map(([gx, gy]) => L * (gx + gy));
  // (from the middle one, not the mean: the slivers round the outside are as steep as walls)
  const spread = 1.48 * ([...raw.map(Math.abs)].sort((a, b) => a - b)[raw.length >> 1] ?? 0) || 1;
  const light = raw.map((v) => Math.max(-2.2, Math.min(2.2, v / spread)));
  const soft = tris.map(() => 0.15 + 0.6 * rnd());
  const at = pts.map(() => 0), n = pts.map(() => 0);
  tris.forEach((t, i) => t.forEach((v) => ((at[v] += light[i]), n[v]++)));
  at.forEach((v, i) => (at[i] = v / (n[i] || 1)));
  const seen = new Map<number, number>(), ridges: Ridge[] = [];
  tris.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3], key = Math.min(a, b) * pts.length + Math.max(a, b), j = seen.get(key);
      if (j === undefined) { seen.set(key, i); continue; }
      const other = tris[j].find((v) => v !== a && v !== b)!;
      // (the far point of the neighbour below this face's plane: the side stands up)
      const up = z[other] < z[a] + slope[i][0] * (pts[other][0] - pts[a][0]) + slope[i][1] * (pts[other][1] - pts[a][1]);
      ridges.push({ a: pts[a], b: pts[b], up, sharp: Math.hypot(slope[i][0] - slope[j][0], slope[i][1] - slope[j][1]) / spread });
    }
  });
  return { pts, tris, light, soft, at, ridges };
}

/** Multiplies `tone` (w x h texels) by the light of the sheet's faces. `ox, oy`: where the piece lies in the sheet's box, texels. */
/** How far (mm) a ridge wanders from the straight: paper is not glass. */
const WANDER_MM = 0.9;
const WARP_MM = 3.5;
const wanderAt = (x: number, y: number, seed: number): P => [WANDER_MM * fbm2D(x, y, seed ^ 0x1d3, WARP_MM, 2), WANDER_MM * fbm2D(x, y, seed ^ 0x2e7, WARP_MM, 2)];

function shade(tone: Float32Array, w: number, h: number, warp: Float32Array, s: Sheet, k: number, ox: number, oy: number, amp: number, where?: (x: number, y: number) => number): void {
  s.tris.forEach((t, i) => {
    const q = t.map((v): P => [s.pts[v][0] * k - ox, s.pts[v][1] * k - oy]);
    const [[ax, ay], [bx, by], [cx, cy]] = q, d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy) || 1e-9;
    const e = WANDER_MM * k;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - e)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx) + e));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - e)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy) + e));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const o = 2 * (y * w + x), px = x + 0.5 + warp[o] - cx, py = y + 0.5 + warp[o + 1] - cy;
        const u = ((by - cy) * px + (cx - bx) * py) / d, v = ((cy - ay) * px + (ax - cx) * py) / d, r = 1 - u - v;
        if (u < -1e-6 || v < -1e-6 || r < -1e-6) continue;
        const round = u * s.at[t[0]] + v * s.at[t[1]] + r * s.at[t[2]], m = s.light[i] + (round - s.light[i]) * s.soft[i];
        tone[y * w + x] = 1 + amp * m * (where ? where((x + ox) / k, (y + oy) / k) : 1);
      }
  });
}

/**
 * Draws the crumple of `seed` into one piece's colour and height, in place; `box`: of the whole layer, mm, so that it runs
 * on from one piece to the next. Returns its sharper ridges, as the folds the Ray traced paper bends along.
 */
export function crumpleInto(p: BuiltPiece, pxPerMm: number, seed: number, box: { x: number; y: number; w: number; h: number }, albedo: Uint8ClampedArray, fields: Float32Array): PieceCrease[] {
  const w = p.width, h = p.height, k = pxPerMm, stiff = p.paper.stiffness ?? 0.5;
  // (thin paper crinkles small, card in larger faces)
  const gap = Math.min(11, Math.max(3.2, paperFx(p.paper.id).creaseMm * 0.75));
  const ox = p.x - box.x * k, oy = p.y - box.y * k;
  const big = crumpledSheet(seed, box.w, box.h, gap), fine = crumpledSheet(hashSeed(seed, 'fine'), box.w, box.h, gap * 0.4);
  const one = new Float32Array(w * h).fill(1), two = new Float32Array(w * h).fill(1), warp = new Float32Array(2 * w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [dx, dy] = wanderAt((x + 0.5 + ox) / k, (y + 0.5 + oy) / k, seed);
      (warp[2 * (y * w + x)] = dx * k), (warp[2 * (y * w + x) + 1] = dy * k);
    }
  shade(one, w, h, warp, big, k, ox, oy, 0.052 + 0.016 * stiff);
  // (the fine crinkle strong in places, faint everywhere)
  const patch = (x: number, y: number) => 0.3 + 0.7 * Math.max(0, Math.min(1, 3 * fbm2D(x, y, seed ^ 0x3b, gap * 3, 2)));
  shade(two, w, h, warp, fine, k, ox, oy, 0.028, patch);
  for (let q = 0; q < w * h; q++) {
    if (fields[4 * q] <= 0) continue;
    const m = one[q] * two[q];
    for (let c = 0; c < 3; c++) albedo[4 * q + c] = albedo[4 * q + c] * m;
  }

  const px = (a: P): [number, number] => [a[0] * k - ox, a[1] * k - oy];
  const creases: PieceCrease[] = [];
  const add = (s: Sheet, from: number, gain: number, salt: string, where?: (x: number, y: number) => number) =>
    s.ridges.forEach((r, i) => {
      if (r.sharp < from) return;
      const rnd = mulberry32(hashSeed(seed, salt, i));
      let strength = Math.min(1, 0.3 + 0.35 * (r.sharp - from) + 0.3 * rnd()) * gain;
      if (where) strength *= where((r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2);
      if (strength < 0.08) return;
      const fade = rnd() < 0.55 ? (rnd() < 0.5 ? -1 : 1) * (0.35 + 0.6 * rnd()) : 0;
      creases.push({ a: px(r.a), b: px(r.b), strength, up: r.up, fade });
    });
  add(big, 0.9, 1, 'ridge');
  add(fine, 1.9, 0.5, 'crinkle', patch);

  const width = Math.min(0.6, Math.max(0.25, 0.22 + (p.paper.thicknessMm ?? 0.1))) * k;
  // (where a point of the straight line is seen, having wandered)
  const seen = (q: readonly [number, number]): [number, number] => { const [dx, dy] = wanderAt((q[0] + ox) / k, (q[1] + oy) / k, seed); return [q[0] - dx * k, q[1] - dy * k]; };
  for (const s of creaseSegments(creases.filter((c) => c.strength > 0.5), k)) stampCrease(seen(s.a), seen(s.b), 0.75 * s.strength, width, fields, w, h, 0, 0);
  // the ridge itself: a thin lit flank and a thin shaded one; on stiff paper the print cracks along a strong one, here and there
  const pale = Math.min(1, Math.max(0, (stiff - 0.45) / 0.35)), flank = (0.22 + 0.18 * stiff) * k, core = 0.06 * k;
  creases.forEach((c, i) => {
    const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const facing = -(nx + ny) * L * (c.up ? 1 : -1) * (0.15 + 0.05 * stiff), reach = 2 * flank, e = reach + WANDER_MM * k;
    const cracked = pale > 0 && mulberry32(hashSeed(seed, 'pale', i))() < 0.3;
    for (let j = Math.max(0, Math.floor(Math.min(c.a[1], c.b[1]) - e)); j <= Math.min(h - 1, Math.ceil(Math.max(c.a[1], c.b[1]) + e)); j++)
      for (let x = Math.max(0, Math.floor(Math.min(c.a[0], c.b[0]) - e)); x <= Math.min(w - 1, Math.ceil(Math.max(c.a[0], c.b[0]) + e)); x++) {
        const q = j * w + x;
        if (fields[4 * q] <= 0) continue;
        const rx = x + 0.5 + warp[2 * q] - c.a[0], ry = j + 0.5 + warp[2 * q + 1] - c.a[1], t = (rx * dx + ry * dy) / (l * l);
        if (t < 0 || t > 1) continue;
        const d = rx * nx + ry * ny, ad = Math.abs(d);
        if (ad >= reach) continue;
        // (a ridge is highest near its middle and dies into the knots)
        const st = c.strength * Math.min(1, 0.35 + 2.6 * t * (1 - t)) * (c.fade ? Math.min(1, Math.max(0, (1 - (c.fade < 0 ? 1 - t : t)) / Math.abs(c.fade))) : 1);
        const m = 1 + Math.tanh(d / 0.7) * facing * st * Math.exp(-((ad / flank) ** 2));
        for (let ch = 0; ch < 3; ch++) albedo[4 * q + ch] = albedo[4 * q + ch] * m;
        if (cracked && ad < core && st > 0.55) for (let ch = 0; ch < 3; ch++) albedo[4 * q + ch] += (245 - albedo[4 * q + ch]) * 0.45 * pale * (1 - ad / core);
      }
  });
  return creases;
}
