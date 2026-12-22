/**
 * Puts what a piece went through on the desk (layer.fromDesk, model/fromDesk.ts) on its built pieces: only the kept part
 * remains, with the pale torn paper along its torn edge, and a crumpled one keeps its creases. Loaded only for such a layer.
 */
import { sdfFromCoverage } from '../geometry/edt';
import { marchingSquares } from '../geometry/contour';
import { rdp } from '../geometry/polygon';
import { rasterizeCoverage } from '../geometry/raster';
import { coreGap, fibreSkips, showsOwnColour } from '../cut/tornLine';
import { TORN, tornCoreMm } from '../cut/torn';
import { fbm2D } from '../geometry/noise';
import { hashSeed } from '../util/random';
import type { FromDesk } from '../model/fromDesk';
import type { Vec2 } from '../model/types';
import { TORN_LINE_BIAS } from './rasterize';
import type { BuiltPiece } from './types';

export interface KeptOpts {
  map: FromDesk;
  buildScale: number;
  /** Build px per mm. */
  pxPerMm: number;
  /** Changes with the map (texture cache key). */
  tag: string;
}

/** The kept outline was simplified when the desk stored it: an edge that is not torn gets this much back, mm. */
const SPARE_MM = 0.3;
/** Spacing of the samples along a torn run, mm, and how far into the paper its second line is worked out. */
const STEP_MM = 0.1, REACH_MM = 2.5;
/** Creases: the size of a facet, mm. */
const FACET_MM = 8;

const hash = (a: number, b: number, c: number): number => {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** One sample of a torn run: where (layer build px), how far the edge strays there and how far behind it the print ends, mm. */
interface Torn {
  x: number;
  y: number;
  out: number;
  gap: number;
}

/**
 * The torn runs as the tear cut makes them (cut/torn.ts): fibre skips and tongues on the outline, and behind it the second
 * line where the printed skin ends (cut/tornLine.ts), by the piece's own paper: a sheet that shows its own dye has a narrow,
 * barely paler rim, a printed one its pale core.
 */
function tornSamples(o: KeptOpts, p: BuiltPiece): Torn[] {
  const out: Torn[] = [];
  const paper = p.paper;
  const look = p.look.paper;
  const dyed = showsOwnColour(look.printMode, paper.defaultPrint);
  const coreMm = tornCoreMm(paper, p.look, dyed);
  const skipMm = TORN.skipMm * (0.65 + 0.35 * Math.max(0.3, paper.tearFiberMm));
  const k = o.buildScale / o.pxPerMm;
  o.map.torn?.forEach((run, ri) => {
    const pts: [number, number, number, number][] = []; // x, y (mm) and the way out of the paper
    for (let n = 0; n + 3 < run.length; n += 2) {
      const ax = run[n] * k, ay = run[n + 1] * k, dx = run[n + 2] * k - ax, dy = run[n + 3] * k - ay, l = Math.hypot(dx, dy);
      const count = Math.ceil(l / STEP_MM);
      for (let i = 0; i < count; i++) pts.push([ax + (dx * i) / count, ay + (dy * i) / count, dy / l, -dx / l]);
    }
    const n = pts.length;
    if (n < 8) return;
    const seed = hashSeed('kept', ri, Math.round(run[0]), Math.round(run[1]));
    const pulls = Array.from({ length: Math.max(1, Math.round((n * STEP_MM) / 15)) }, (_, i) => Math.floor((i * n) / Math.max(1, Math.round((n * STEP_MM) / 15))));
    const c = coreGap({ seed, n, ds: STEP_MM, coreMm, skipMm, pulls, normal: (i) => [pts[i][2], pts[i][3]], side: (seed % 628) / 100, widthMm: () => 20, dyed });
    const skips = fibreSkips(hashSeed(seed, 'skips'), n, STEP_MM, skipMm);
    pts.forEach(([x, y], i) => out.push({ x: x * o.pxPerMm, y: y * o.pxPerMm, out: skips[i] + c.tongue[i] + 0.12 * fbm2D(x, y, seed, 0.7, 2), gap: c.gap[i] }));
  });
  return out;
}

/** For each pixel near a torn run: the distance to it (mm) and which sample is nearest. */
function nearTorn(samples: readonly Torn[], o: KeptOpts, p: BuiltPiece): { d: Float32Array; at: Int32Array } | null {
  if (!samples.length) return null;
  const w = p.width, h = p.height, d = new Float32Array(w * h).fill(99), at = new Int32Array(w * h);
  const reach = REACH_MM * o.pxPerMm;
  samples.forEach((s, n) => {
    const x = s.x - p.x, y = s.y - p.y;
    for (let j = Math.max(0, Math.floor(y - reach)); j <= Math.min(h - 1, Math.ceil(y + reach)); j++)
      for (let i = Math.max(0, Math.floor(x - reach)); i <= Math.min(w - 1, Math.ceil(x + reach)); i++) {
        const v = Math.hypot(i + 0.5 - x, j + 0.5 - y) / o.pxPerMm, k = j * w + i;
        if (v < d[k]) (d[k] = v), (at[k] = n);
      }
  });
  return { d, at };
}

/** The creases of a flattened ball: flat facets, each leaning its own way, with a ridge or a furrow between them. */
function crease(p: BuiltPiece, o: KeptOpts, seed: number, albedo: Uint8ClampedArray, fields: Float32Array): void {
  const w = p.width, h = p.height;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i, q = 4 * k;
      if (fields[q] <= 0) continue;
      const mx = (p.x + i) / o.pxPerMm, my = (p.y + j) / o.pxPerMm;
      // (a little bent, so the creases are not ruler straight)
      const u = (mx + 1.2 * fbm2D(mx, my, 5, 7, 2)) / FACET_MM, v = (my + 1.2 * fbm2D(mx, my, 6, 7, 2)) / FACET_MM;
      let d1 = 9, d2 = 9, c1 = 0, c2 = 0;
      for (let y = Math.floor(v) - 1; y <= Math.floor(v) + 1; y++)
        for (let x = Math.floor(u) - 1; x <= Math.floor(u) + 1; x++) {
          const d = Math.hypot(u - x - hash(x, y, seed), v - y - hash(x, y, seed + 1));
          const id = x * 7919 + y;
          if (d < d1) (d2 = d1), (c2 = c1), (d1 = d), (c1 = id);
          else if (d < d2) (d2 = d), (c2 = id);
        }
      // the lean of this facet towards the lamp (upper left)
      const lean = (hash(c1, 1, seed) - 0.5) * 0.7 + (hash(c1, 2, seed) - 0.5) * 0.7;
      const edge = ((d2 - d1) * FACET_MM) / 2;
      const ridge = Math.exp(-((edge / 0.3) ** 2));
      const up = hash(Math.min(c1, c2), Math.max(c1, c2), seed) > 0.45 ? 1 : -1;
      const strength = 0.4 + 0.6 * hash(Math.min(c1, c2) + 1, Math.max(c1, c2), seed);
      const m = 1 + 0.13 * lean;
      const shine = 34 * ridge * strength * (up > 0 ? 1 : 0);
      const dark = 1 - 0.2 * ridge * strength * (up > 0 ? 0 : 1);
      for (let c = 0; c < 3; c++) albedo[q + c] = albedo[q + c] * m * dark + shine;
      fields[q + 3] = Math.min(1, fields[q + 3] + 0.05 * hash(c1, 3, seed) + 0.07 * ridge * (up > 0 ? strength : 0));
    }
}

export function keptPieces(pieces: BuiltPiece[], o: KeptOpts): BuiltPiece[] {
  const out: BuiltPiece[] = [];
  const keep = o.map.keep?.map((r) => Array.from({ length: r.length / 2 }, (_, i): Vec2 => [r[2 * i] * o.buildScale, r[2 * i + 1] * o.buildScale]));
  for (const p of pieces) {
    const w = p.width, h = p.height, n = w * h;
    const albedo = new Uint8ClampedArray(p.albedo.data);
    const fields = new Float32Array(p.fields);
    const glue = p.glue ? new Uint8ClampedArray(p.glue) : null;
    let rings = p.rings;
    if (keep && !p.ink) {
      const cov = rasterizeCoverage(keep.map((r) => r.map(([x, y]): Vec2 => [x - p.x, y - p.y])), w, h);
      const sdf = sdfFromCoverage(cov, w, h, 1); // (+ inside the kept part)
      const samples = tornSamples(o, p);
      const torn = nearTorn(samples, o, p);
      let left = 0;
      for (let k = 0; k < n; k++) {
        const q = 4 * k, t = torn ? torn.d[k] : 99;
        const by = t < 99 ? samples[torn!.at[k]] : null;
        const spare = by && t < 1.6 ? by.out * o.pxPerMm : SPARE_MM * o.pxPerMm;
        const inside = Math.max(-p.pad, sdf[k] + spare);
        if (inside < fields[q]) {
          // cut here: no flap, no crease from the part that went
          fields[q] = inside;
          if (inside < -1 && !by) albedo[q + 3] = 0; // (by a tear the colour stays: loose fibres stand out there)
          if (glue && inside < 0) glue[q] = glue[q + 1] = glue[q + 2] = glue[q + 3] = 0;
        }
        if (fields[q] > 0) left++;
        if (by && fields[q] > -2 * o.pxPerMm) {
          // (in G, below 0, as for any torn piece: build/rasterize.ts stampTornLine)
          const v = Math.min(fields[q] - by.gap * o.pxPerMm, 23);
          fields[q + 1] = Math.max(-7, v) - TORN_LINE_BIAS;
        }
      }
      // (a letter that did not come: nothing of it is left)
      if (left < 2 * o.pxPerMm * o.pxPerMm) continue;
      const sd = new Float32Array(n);
      for (let k = 0; k < n; k++) sd[k] = fields[4 * k];
      rings = marchingSquares(sd, w, h, 0, { minVertices: 6 })
        .map((r) => rdp(r, 0.6).map(([x, y]): Vec2 => [x + p.x, y + p.y]))
        .filter((r) => r.length > 2);
      if (!rings.length) continue;
    }
    if (o.map.creased !== undefined && !p.ink) crease(p, o, o.map.creased, albedo, fields);
    out.push({ ...p, albedo: { width: w, height: h, data: albedo }, fields, glue, rings, version: `${p.version}:${o.tag}` });
  }
  return out;
}
