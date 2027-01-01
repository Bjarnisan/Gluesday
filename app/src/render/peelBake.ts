/**
 * Peel-mark bake (docs/REQUIREMENTS.md DOC-112..130, 139): Project.peels -> one card-sized RGBA8 map, on the CPU.
 * Pure and deterministic (same marks + same size = same bytes); nothing here touches GL.
 *
 * The bake holds WHAT is on the surface, not colours; the colours come from the card's paper (render/peelDraw.ts):
 *   R  torn pulp: how far the surface shows the paper's inside (0 = untouched surface)
 *   G  dried stain: how much warm adhesive tint (0..1)
 *   B  relief height, 128 = flat, 127 steps = PEEL_RELIEF_MM (torn hollows, fibre fuzz, glue domes, crumbs)
 *   A  gloss / pale film: dried adhesive that catches the light, foam and glue-stick crumbs
 * Untouched texel = [0, 0, 128, 0].
 *
 * Per glue (the outline is the piece's own box + turn; everything is seeded per mark):
 *  - fibre-tear (PVA): elongated torn islands that start at one corner and run along the pull, fibrous fringes and
 *    whiskers, a few glossy flecks of dried glue and a broken tide line where the wet glue dried from the edge.
 *  - glue stick: patchy stick strokes, an irregular tide line, a few dried crumbs.
 *  - rubber cement: rolled rubbery crumbs on a thin yellowed film.  spray: fine speckle.  glitter glue: thick rim.
 *  - hot glue: a glassy lump with a pulled thread.
 *  - foam pads: the pads' squares with torn foam crumbs streaked along the pull.
 *  - tape: the strip across each corner: adhesive with sharp long edges, torn ends, skinned fibres when ripped.
 * Not done yet (DOC rows say so): grain following the paper, coating pick, remnants in the piece's colours, dents.
 */
import { cornerOf } from '../model/peelMarks';
import type { PeelMark } from '../model/types';
import { finish } from '../util/steps';
import { SOON, runInSteps, type StepJob } from '../util/stepRunner';

/** Texels per card mm of the bake, at most; the long side is capped at PEEL_MAX_SIDE texels. */
export const PEEL_PX_PER_MM = 8;
export const PEEL_MAX_SIDE = 1600;
/** Relief height (mm) of a full B step range. */
export const PEEL_RELIEF_MM = 0.4;

export interface PeelBake {
  width: number;
  height: number;
  /** Texels per card mm (x and y). */
  pxPerMm: number;
  /** RGBA8, row 0 = card y 0. */
  data: Uint8Array;
}

/** A stable key of the marks and the card size (an FNV-1a over the numbers): the cache key of the bake and of its texture. */
export function peelKey(peels: readonly PeelMark[] | undefined, widthMm: number, heightMm: number): string {
  if (!peels || peels.length === 0) return '';
  let h = 0x811c9dc5;
  const mix = (v: number): void => {
    h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619);
  };
  mix(widthMm);
  mix(heightMm);
  for (const p of peels) {
    mix(p.x); mix(p.y); mix(p.rotation); mix(p.w); mix(p.h); mix(p.strength); mix(p.seed | 0);
    mix(p.kind === 'fibre-tear' ? 1 : p.kind === 'residue' ? 2 : p.kind === 'scar' ? 3 : 4);
    if (p.points) for (const q of p.points) (mix(q[0]), mix(q[1]));
    for (const rings of [p.outline, p.within]) if (rings) for (const r of rings) for (const q of r) (mix(q[0]), mix(q[1]));
    if (p.along) mix(1);
    for (let i = 0; i < p.glue.length; i++) h = Math.imul(h ^ p.glue.charCodeAt(i), 16777619);
  }
  return `${peels.length}:${(h >>> 0).toString(16)}`;
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed | 0, -2048144777);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise, 0..1. */
function vn(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Three octaves, each turned so the lattice never lines up (no square islands). Mean about 0.5. */
function fbm(x: number, y: number, seed: number): number {
  return (
    0.57 * vn(x, y, seed) +
    0.29 * vn(1.64 * x - 1.21 * y + 5.3, 1.21 * x + 1.64 * y + 1.7, seed + 101) +
    0.14 * vn(2.51 * x + 3.36 * y + 9.1, -3.36 * x + 2.51 * y + 4.2, seed + 202)
  );
}

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** What one texel of one mark puts on the surface. */
interface Sample {
  pulp: number;
  stain: number;
  height: number;
  gloss: number;
}

/** (u, v) = mm from the mark's centre in its own axes. */
type Shape = (u: number, v: number, o: Sample) => void;

/** mm inside the (slightly ragged) box outline; the outline stays the piece's (DOC-116). */
function insideBox(u: number, v: number, hw: number, hh: number, seed: number, amp: number): number {
  const sd = Math.max(Math.abs(u) - hw, Math.abs(v) - hh);
  if (sd > amp + 0.3) return -1;
  return -(sd + (fbm(u * 0.9, v * 0.9, seed + 7) - 0.5) * 2 * amp + (vn(u * 5, v * 5, seed + 8) - 0.5) * 0.25);
}

/** Glue squeezes a little past the cut edge (mm). */
const SPILL_MM = 0.3;
const SDF_MM = 0.3;

/** Signed distance to an outline (mm, > 0 inside), sampled from a grid: even-odd over all rings. Each point of the grid is worked out when it is first read. */
function ringField(rings: readonly (readonly (readonly [number, number])[])[]): (u: number, v: number) => number {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
  x0 -= 2; y0 -= 2; x1 += 2; y1 += 2;
  const step = Math.max(SDF_MM, Math.max(x1 - x0, y1 - y0) / 320);
  const nx = Math.ceil((x1 - x0) / step) + 2, ny = Math.ceil((y1 - y0) / step) + 2;
  const grid = new Float32Array(nx * ny).fill(NaN);
  const seg: number[] = [];
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) seg.push(r[j][0], r[j][1], r[i][0] - r[j][0], r[i][1] - r[j][1]);
  const at = (i: number): number => {
    const had = grid[i];
    if (had === had) return had;
    const x = x0 + (i % nx) * step, y = y0 + Math.floor(i / nx) * step;
    let d2 = Infinity, inside = false;
    for (let k = 0; k < seg.length; k += 4) {
      const ax = seg[k], ay = seg[k + 1], dx = seg[k + 2], dy = seg[k + 3];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const ex = x - ax - t * dx, ey = y - ay - t * dy;
      d2 = Math.min(d2, ex * ex + ey * ey);
      if (ay > y !== ay + dy > y && x < ax + (dx * (y - ay)) / dy) inside = !inside;
    }
    return (grid[i] = (inside ? 1 : -1) * Math.sqrt(d2)), grid[i];
  };
  return (u, v) => {
    const fx = (u - x0) / step, fy = (v - y0) / step;
    if (fx < 0 || fy < 0 || fx >= nx - 1 || fy >= ny - 1) return -2;
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, i = iy * nx + ix;
    return (at(i) * (1 - tx) + at(i + 1) * tx) * (1 - ty) + (at(i + nx) * (1 - tx) + at(i + nx + 1) * tx) * ty;
  };
}

/** mm inside where the glue was: the piece's cut outline (a little over its edge), or its box when the mark has no outline. */
type Edge = (u: number, v: number, seed: number, amp: number) => number;

function edgeOf(p: PeelMark, hw: number, hh: number): Edge {
  if (!p.outline) return (u, v, seed, amp) => insideBox(u, v, hw, hh, seed, amp);
  const own = ringField(p.outline);
  const within = p.within ? ringField(p.within) : null;
  return (u, v, seed, amp) => {
    let e = own(u, v) + SPILL_MM;
    if (within) e = Math.min(e, within(u, v));
    if (e < -amp - 0.3) return -1;
    return e + (fbm(u * 0.9, v * 0.9, seed + 7) - 0.5) * 1.2 * amp + (vn(u * 5, v * 5, seed + 8) - 0.5) * 0.25;
  };
}

/** A broken, uneven tide line just inside the outline (e = mm inside): wet glue dries from the edge in. */
function tideAt(u: number, v: number, e: number, seed: number): number {
  const wide = 0.35 + 1.5 * vn(u * 0.17 + 3, v * 0.17 + 8, seed + 11) ** 2;
  const d = (e - 0.2 - 0.25 * wide) / (0.18 + 0.4 * wide);
  const gaps = 0.15 + 0.85 * smooth(0.28, 0.6, fbm(u * 0.22, v * 0.22, seed + 12));
  const sharp = 1 - smooth(0.05, 0.55, e); // the last, darkest drying edge
  return (Math.exp(-d * d) * 0.65 + sharp * 0.55) * gaps * smooth(0, 0.1, e);
}

/** Scattered small lumps in loose groups (one per grid cell at most), each its own shape and lie, mostly along the angle a. */
function crumbs(u: number, v: number, seed: number, cell: number, prob: number, radius: number, long: number, a: number): number {
  const x = u / cell, y = v / cell;
  const ix = Math.floor(x), iy = Math.floor(y);
  const group = 2.2 * smooth(0.4, 0.65, vn(ix * 0.37, iy * 0.37, seed + 6));
  if (hash2(ix, iy, seed) > prob * group) return 0;
  const dx = (x - ix - 0.2 - 0.6 * hash2(ix, iy, seed + 1)) * cell;
  const dy = (y - iy - 0.2 - 0.6 * hash2(ix, iy, seed + 2)) * cell;
  const t = a + (hash2(ix, iy, seed + 7) - 0.5) * 2.4;
  const c = Math.cos(t), s = Math.sin(t);
  const stretch = 1 + (long - 1) * hash2(ix, iy, seed + 8);
  const r = radius * (0.35 + 1.1 * hash2(ix, iy, seed + 3) ** 2);
  const d = Math.hypot((dx * c + dy * s) / stretch, -dx * s + dy * c) / r + (vn(u * 4, v * 4, seed + 4) - 0.5) * 1.1;
  return d >= 1 ? 0 : Math.sqrt(1 - Math.max(0, d) ** 2);
}
/** The pull: it starts at a seeded corner and runs to the opposite one. along = mm from that corner. */
function pullAxes(hw: number, hh: number, seed: number): (u: number, v: number) => [number, number] {
  const sx = hash2(1, 2, seed) < 0.5 ? -1 : 1, sy = hash2(3, 4, seed) < 0.5 ? -1 : 1;
  const len = Math.hypot(hw, hh) || 1;
  const dx = (-sx * hw) / len, dy = (-sy * hh) / len;
  return (u, v) => [(u - sx * hw) * dx + (v - sy * hh) * dy, -(u - sx * hw) * dy + (v - sy * hh) * dx];
}

function fibreTear(p: PeelMark, hw: number, hh: number, s: number, edge: Edge): Shape {
  const seed = p.seed | 0;
  const axes = pullAxes(hw, hh, seed);
  const cover = 0.08 + 0.55 * clamp01(s);
  const t = 0.5 + (0.45 - cover) * 0.5;
  return (u, v, o) => {
    const e = edge(u, v, seed, 0.35);
    if (e <= 0) return;
    const [al, ac] = axes(u, v);
    // tongues: the islands are longer along the pull than across it; the start corner tears most
    const wu = al + (fbm(al * 0.3, ac * 0.3, seed + 20) - 0.5) * 4;
    const wv = ac + (fbm(al * 0.3 + 7, ac * 0.3, seed + 21) - 0.5) * 4;
    const n = fbm(wu / 7, wv / 3.2, seed + 1) + 0.1 * (1 - smooth(3, 12, al));
    const fringe = (fbm(al * 1.3, ac * 2.2, seed + 2) - 0.5) * 0.13 + (vn(al * 2.4, ac * 9, seed + 3) - 0.5) * 0.07;
    const d = n + fringe - t;
    const torn = smooth(-0.006, 0.012, d) * smooth(0, 0.15, e);
    // fibres lie every way but mostly along the sheet: short streaks
    const fa = vn(u * 2.2, v * 11, seed + 4), fb = vn((u + v) * 8, (u - v) * 1.7, seed + 5);
    const fib = 0.6 * fa + 0.4 * fb;
    if (torn > 0) {
      const deep = smooth(0.09, 0.12, d + (vn(u * 1.3, v * 1.3, seed + 6) - 0.5) * 0.08); // a second, deeper layer
      o.pulp = torn * clamp01(0.3 + 0.6 * fib + 0.25 * deep);
      o.height = torn * (-0.035 - 0.025 * deep + (fib - 0.5) * 0.07);
    }
    const lip = Math.exp(-(((d + 0.004) / 0.018) ** 2));
    o.height += lip * 0.03 * smooth(0, 0.2, e);
    // whiskers: hairs lifted just outside an island
    if (d > -0.07 && d < 0) {
      const hair = Math.max(vn(u * 11, v * 2.4, seed + 9), vn(u * 2.4, v * 11, seed + 10));
      const w = smooth(0.74, 0.84, hair) * (1 + d / 0.07);
      o.pulp = Math.max(o.pulp, 0.6 * w);
      o.height += 0.04 * w;
    }
    if (torn < 1) {
      // the glue that let go: a thin glossy film in places and the tide line
      const film = smooth(0.5, 0.68, fbm(u * 0.3 + 40, v * 0.3, seed + 13));
      const tide = tideAt(u, v, e, seed);
      o.stain = (1 - torn) * (0.04 + 0.08 * film + 0.3 * tide) * (0.5 + 0.5 * s);
      o.gloss = (1 - torn) * (0.3 * film + 0.12 * tide);
      o.height += (1 - torn) * 0.02 * (film + tide);
    }
  };
}

function residue(p: PeelMark, s: number, edge: Edge): Shape {
  const seed = p.seed | 0;
  const cement = p.glue === 'rubber-cement', spray = p.glue === 'spray', glitter = p.glue === 'glitter-glue';
  const amp = 0.2 + 1.1 * s;
  const a = hash2(5, 6, seed) * Math.PI; // the direction of the stick strokes
  const ca = Math.cos(a), sa = Math.sin(a);
  return (u, v, o) => {
    const e = edge(u, v, seed, spray ? 0.6 : 0.3);
    if (e <= 0) return;
    const inside = smooth(0, 0.2, e);
    if (spray) {
      const dot = crumbs(u, v, seed + 30, 0.7, 0.7, 0.16, 1, 0);
      o.stain = inside * (0.07 + 0.25 * dot) * amp;
      o.gloss = inside * 0.25 * dot;
      return;
    }
    const al = u * ca + v * sa, ac = -u * sa + v * ca;
    const stroke = fbm(al / 7, ac / 1.6, seed + 4);
    const patch = fbm(u / 6, v / 6, seed + 5);
    const tide = tideAt(u, v, e, seed);
    const body = cement ? 0.1 + 0.16 * smooth(0.45, 0.7, patch) : smooth(0.33, 0.6, patch * 0.55 + stroke * 0.45) * (0.1 + 0.16 * stroke);
    o.stain = inside * clamp01((body + (cement ? 0.3 : glitter ? 0.55 : 0.48) * tide) * amp);
    const shine = smooth(0.55, 0.75, stroke * 0.5 + patch * 0.5);
    o.gloss = inside * (0.3 * shine + 0.15 * tide) * amp;
    o.height = inside * ((body - 0.1) * 0.06 + tide * (glitter ? 0.05 : 0.02));
    // dried lumps: rubber cement rolls into stringy balls, a glue stick leaves small waxy crumbs
    const lump = cement
      ? crumbs(u, v, seed + 30, 2.2, 0.85 * s, 0.4, 2.6, a)
      : crumbs(u, v, seed + 30, 2.8, 0.8 * s, 0.35, 1.4, a);
    if (lump > 0) {
      o.stain = clamp01(o.stain + lump * (cement ? 0.3 : 0.08));
      o.height += lump * (cement ? 0.16 : 0.1);
      o.gloss = Math.max(o.gloss, smooth(0, 0.6, lump) * (cement ? 0.3 : 0.5));
    }
  };
}

function hotChunk(p: PeelMark, hw: number, hh: number, s: number): Shape {
  const seed = p.seed | 0;
  // one pulled thread: a gently bent line leaving the lump
  const dir = hash2(7, 8, seed) * 2 * Math.PI, bend = (hash2(9, 10, seed) - 0.5) * 0.25;
  const len = 4 + 7 * hash2(11, 12, seed);
  const cd = Math.cos(dir), sd = Math.sin(dir);
  return (u, v, o) => {
    const r = Math.hypot(u / hw, v / hh) + (fbm(u * 0.7, v * 0.7, seed + 1) - 0.5) * 0.9;
    if (r < 0.95) {
      const dome = Math.sqrt(1 - Math.max(0, r / 0.95) ** 2);
      const lumpy = fbm(u * 1.4, v * 1.4, seed + 2);
      o.height = 0.26 * dome + (lumpy - 0.5) * 0.14 * dome;
      o.stain = clamp01(0.2 + 0.25 * (1 - smooth(0, 0.6, dome)) + 0.2 * (fbm(u, v, seed + 5) - 0.4)) * (0.6 + 0.4 * s);
      o.gloss = 0.15 + 0.7 * smooth(0.58, 0.72, lumpy);
      // where the lump was ripped off the paper came with it, on one side
      const rip = smooth(0.58, 0.64, fbm(u * 0.5 + 20, v * 0.5, seed + 3)) * smooth(0.5, 0.75, r);
      o.pulp = rip * 0.7 * s;
    }
    const al = u * cd + v * sd - Math.min(hw, hh) * 0.6, ac = -u * sd + v * cd;
    if (al > 0 && al < len) {
      const off = Math.abs(ac - bend * al * al * 0.3 - (vn(al * 0.45, 0.5, seed + 4) - 0.5) * 2.2 * smooth(0, 3, al) - (vn(al * 1.7, 3.5, seed + 6) - 0.5) * 0.4);
      const rad = 0.2 * (1 - al / len) + 0.06;
      if (off < rad) {
        const k = Math.sqrt(1 - (off / rad) ** 2);
        o.height = Math.max(o.height, 0.09 * k);
        o.gloss = Math.max(o.gloss, 0.45 * k);
        o.stain = Math.max(o.stain, 0.3 * k);
      }
    }
  };
}

function foamPads(p: PeelMark, hw: number, hh: number, s: number): Shape {
  const seed = p.seed | 0;
  const axes = pullAxes(hw, hh, seed);
  const half = Math.max(1.2, Math.min(3, Math.min(hw, hh) * 0.4)); // 5-6 mm square pads near the corners
  const cx = Math.max(0, hw - half - 1.5), cy = Math.max(0, hh - half - 1.5);
  const cover = Math.min(0.7, 0.1 + 3.4 * s); // DOC-121: crumbs over 30-70 %; a clean lift leaves few
  const t = 0.5 + (0.5 - cover) * 0.5;
  // (on a cut-out shape the pads sit where it has paper: toward the far points of its outline)
  const centre = (sx: number, sy: number): readonly [number, number] => (p.outline ? cornerOf(p.outline, sx, sy, p.w, p.h) : [sx * cx, sy * cy]);
  const centres = [centre(-1, -1), centre(1, -1), centre(-1, 1), centre(1, 1)];
  return (u, v, o) => {
    const sx = u < 0 ? -1 : 1, sy = v < 0 ? -1 : 1;
    const q = 8 + (sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0);
    const a = (hash2(q, 1, seed) - 0.5) * 0.24; // each pad was pressed down a little turned
    const [px, py] = centres[(sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0)];
    const du = u - px - (hash2(q, 2, seed) - 0.5), dv = v - py - (hash2(q, 3, seed) - 0.5);
    const e = insideBox(du * Math.cos(a) + dv * Math.sin(a), -du * Math.sin(a) + dv * Math.cos(a), half, half, seed + q, 0.2);
    if (e <= 0) return;
    const inside = smooth(0, 0.15, e);
    const [al, ac] = axes(u, v);
    const n = fbm(al / 2.2, ac / 0.9, seed + 2) + (vn(u * 4, v * 4, seed + 3) - 0.5) * 0.18;
    const foam = smooth(t - 0.02, t + 0.04, n) * inside;
    const rim = 1 - smooth(0.1, 0.8, e);
    o.stain = inside * (0.07 + 0.16 * rim * smooth(0.35, 0.65, vn(u * 1.2, v * 1.2, seed + 4)));
    o.gloss = Math.max(foam * (0.55 + 0.3 * vn(u * 6, v * 6, seed + 5)), inside * 0.14);
    o.height = foam * (0.07 + 0.09 * vn(u * 3, v * 3, seed + 6));
    o.pulp = foam * 0.25;
  };
}

/** out = the direction (mark axes, unit) from the piece towards this corner: the strip lay across it. */
function tapeStrip(p: PeelMark, hw: number, hh: number, s: number, out: readonly [number, number]): Shape {
  const seed = p.seed | 0;
  // (a whole strip lifted off keeps its own length and width; a corner mark is a short end of one)
  const half = p.along ? Math.max(1.5, hh) : Math.max(1.5, Math.min(3, Math.min(hw, hh) * 0.75));
  const run = p.along ? hw : Math.hypot(hw, hh) * 1.15;
  const [ox, oy] = out;
  const within = p.along && p.within ? ringField(p.within) : null; // only where it lay on the card itself
  return (u, v, o) => {
    const q = u * ox + v * oy; // across the strip
    const t = -u * oy + v * ox; // along it
    const endRag = (vn(q * 1.7, t > 0 ? 3 : 9, seed + 1) - 0.5) * 1.6 + (vn(q * 6, 1, seed + 2) - 0.5) * 0.4;
    let e = Math.min(half - Math.abs(q) + (vn(t * 1.5, q > 0 ? 2 : 5, seed + 3) - 0.5) * 0.15, run - Math.abs(t) + endRag);
    if (within) e = Math.min(e, within(u, v));
    if (e <= 0) return;
    const inside = smooth(0, 0.12, e);
    const edge = 1 - smooth(0.05, 0.45, e); // adhesive builds up along the tape's edge
    const beads = smooth(0.3, 0.65, vn(t * 1.1, q * 1.1, seed + 4));
    const ridges = smooth(0.55, 0.8, fbm(t / 0.7, q / 3.5, seed + 5)); // the adhesive splits into streaks across the strip
    o.stain = inside * (0.08 + 0.07 * ridges + 0.28 * edge * beads);
    o.gloss = inside * (0.16 + 0.3 * ridges + 0.2 * edge);
    o.height = inside * 0.015 * (ridges + edge * beads);
    // ripped off: the adhesive took the surface fibres with it in islands
    const n = fbm(t / 3 + 11, q / 2, seed + 6) + (vn(t * 4, q * 9, seed + 7) - 0.5) * 0.14;
    const thr = 0.82 - 0.6 * s;
    const skin = smooth(thr - 0.01, thr + 0.02, n) * inside;
    if (skin > 0) {
      const fib = vn(t * 3, q * 11, seed + 8);
      o.pulp = skin * (0.4 + 0.45 * fib);
      o.height = skin * (-0.03 + (fib - 0.5) * 0.05);
      o.stain *= 1 - skin;
      o.gloss *= 1 - skin;
    }
  };
}

/** What a God-like hand leaves of a PVA bond: a faint scuff inside a ghost of the outline. */
function scuff(p: PeelMark, s: number, edge: Edge): Shape {
  const seed = p.seed | 0;
  return (u, v, o) => {
    const e = edge(u, v, seed, 0.25);
    if (e <= 0) return;
    const inside = smooth(0, 0.2, e);
    const streak = smooth(0.58, 0.8, vn(u * 1.2, v * 7, seed + 6) * 0.6 + vn(u * 4, v * 18, seed + 8) * 0.4);
    const where = smooth(0.45, 0.65, fbm(u / 5, v / 5, seed + 9));
    o.pulp = inside * streak * where * (0.15 + 0.6 * s);
    o.stain = inside * 0.3 * tideAt(u, v, e, seed);
    o.gloss = inside * 0.12 * smooth(0.5, 0.7, fbm(u / 4 + 9, v / 4, seed + 10));
  };
}

/** Tape marks only: the corner direction, from the piece's other corner marks (same layer). */
function cornerDir(p: PeelMark, peels: readonly PeelMark[]): [number, number] {
  let sx = 0, sy = 0, n = 0;
  const near = 40 + 8 * Math.max(p.w, p.h);
  for (const q of peels) {
    if (q.glue !== 'tape-corners' || q.layerId !== p.layerId || Math.abs(q.rotation - p.rotation) > 1e-3) continue;
    if (Math.hypot(q.x - p.x, q.y - p.y) > near) continue;
    sx += q.x; sy += q.y; n++;
  }
  const dx = n > 1 ? p.x - sx / n : hash2(1, 1, p.seed) - 0.5, dy = n > 1 ? p.y - sy / n : hash2(2, 2, p.seed) - 0.5;
  const c = Math.cos(p.rotation), s = Math.sin(p.rotation);
  const u = dx * c + dy * s, v = -dx * s + dy * c;
  // across a corner the strip lies at about 45 degrees to the piece's sides, never exactly
  const a = Math.atan2(v < 0 ? -1 : 1, u < 0 ? -1 : 1) + (hash2(3, 3, p.seed) - 0.5) * 0.4;
  return [Math.cos(a), Math.sin(a)];
}

/** Needle holes left in the card: a dark little pit with the fibres pushed up round it. */
function holes(p: PeelMark): Shape {
  const seed = p.seed | 0;
  const cell = 3;
  const near = new Map<number, (readonly [number, number])[]>();
  const key = (i: number, j: number) => i * 4096 + j;
  for (const q of p.points ?? []) {
    const k = key(Math.floor(q[0] / cell), Math.floor(q[1] / cell));
    near.set(k, [...(near.get(k) ?? []), q]);
  }
  return (u, v, o) => {
    const i = Math.floor(u / cell), j = Math.floor(v / cell);
    let d = Infinity;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const q of near.get(key(a, b)) ?? []) d = Math.min(d, Math.hypot(u - q[0], v - q[1]));
    if (d > 1) return;
    d += (vn(u * 7, v * 7, seed + 1) - 0.5) * 0.12;
    const pit = 1 - smooth(0.2, 0.4, d);
    const lip = Math.exp(-(((d - 0.5) / 0.14) ** 2));
    o.height = -0.3 * pit + 0.08 * lip;
    o.pulp = 0.55 * pit + 0.2 * lip;
    o.stain = 0.95 * pit;
  };
}

/** How far (mm) from its middle a mark can be seen. */
export function peelReachMm(p: PeelMark): number {
  let far = Math.hypot(p.w / 2, p.h / 2);
  if (p.outline) for (const r of p.outline) for (const [x, y] of r) far = Math.max(far, Math.hypot(x, y));
  if (p.kind === 'holes' || p.kind === 'fibre-tear') return far + 2;
  return p.glue === 'hot-glue' ? far + 14 : p.glue === 'tape-corners' ? (far + 2) * 1.3 + 3 : far + 2;
}

function shapeOf(p: PeelMark, peels: readonly PeelMark[]): { shape: Shape; reach: number } {
  const hw = p.w / 2, hh = p.h / 2;
  const s = clamp01(p.strength);
  const reach = peelReachMm(p);
  const edge = (): Edge => edgeOf(p, hw, hh);
  if (p.kind === 'holes') return { shape: holes(p), reach };
  if (p.kind === 'fibre-tear') return { shape: fibreTear(p, hw, hh, s, edge()), reach };
  if (p.glue === 'hot-glue') return { shape: hotChunk(p, hw, hh, s), reach };
  if (p.glue === 'foam-pads') return { shape: foamPads(p, hw, hh, s), reach };
  if (p.glue === 'tape-corners') return { shape: tapeStrip(p, hw, hh, s, p.along ? [0, 1] : cornerDir(p, peels)), reach };
  if (p.kind === 'scar') return { shape: scuff(p, s, edge()), reach };
  return { shape: residue(p, s, edge()), reach };
}

/**
 * Bakes every mark into one map of the card (widthMm x heightMm), or null when there is nothing to draw
 * (no marks, or an empty card): the renderer then draws nothing and the frame is bit-identical to one without peels.
 */
export function bakePeelMarks(peels: readonly PeelMark[] | undefined, widthMm: number, heightMm: number): PeelBake | null {
  if (!peels || peels.length === 0 || !(widthMm > 0) || !(heightMm > 0)) return null;
  const { width, height, pxPerMm, data } = emptyBake(widthMm, heightMm);
  let any = false;
  for (const p of peels) if (shows(p) && stamp(data, width, height, pxPerMm, p, peels, true)) any = true;
  return any ? { width, height, pxPerMm, data } : null;
}

function gridOf(widthMm: number, heightMm: number): { width: number; height: number; pxPerMm: number } {
  const pxPerMm = Math.min(PEEL_PX_PER_MM, PEEL_MAX_SIDE / Math.max(widthMm, heightMm));
  return { width: Math.max(1, Math.ceil(widthMm * pxPerMm)), height: Math.max(1, Math.ceil(heightMm * pxPerMm)), pxPerMm };
}

function emptyBake(widthMm: number, heightMm: number): PeelBake {
  const { width, height, pxPerMm } = gridOf(widthMm, heightMm);
  const data = new Uint8Array(width * height * 4);
  for (let o = 2; o < data.length; o += 4) data[o] = 128;
  return { width, height, pxPerMm, data };
}

const shows = (p: PeelMark): boolean => p.w > 0 && p.h > 0 && p.strength > 0;

/** Texels: x0, y0, x1, y1 (the last two left out). */
export type TexelBox = [number, number, number, number];
/** The most bytes of what lay under the last marks, for undo. */
const PEEL_UNDO_BYTES = 24 * 1024 * 1024;

/**
 * The same map, kept while the card is worked on. Every mark goes over the ones before it, so a new mark is one more stamp on the map
 * there is, and undo puts back what lay under it (all marks were made again at every change: a tenth of a second and more after twenty
 * moves). The bytes are those of bakePeelMarks. A book that has nothing to go on from takes over the map of another one with these marks:
 * 3D paper and the normal view each have a book of the same card.
 */
export class PeelBook {
  /** Every book there is; one whose view is gone is let go with it. */
  private static all = new Set<WeakRef<PeelBook>>();
  constructor() {
    PeelBook.all.add(new WeakRef(this));
  }
  private map: PeelBake | null = null;
  private size = '';
  private marks: readonly PeelMark[] = [];
  /** What each of the last marks went over, and whether any mark was to be seen before it. */
  private under: { box: TexelBox; was: Uint8Array; any: boolean }[] = [];
  private any = false;

  /** The map of these marks (null: nothing to see) and the part of it that is another than after the last call; 'all': a new map. */
  to(peels: readonly PeelMark[], widthMm: number, heightMm: number): { bake: PeelBake | null; changed: TexelBox | 'all' | null } {
    const size = `${widthMm}x${heightMm}`;
    let changed: TexelBox | 'all' | null = null, same = this.goesOn(peels, size);
    if (same < 0) {
      changed = 'all';
      let best: PeelBook | undefined;
      for (const ref of PeelBook.all) {
        const o = ref.deref(), n = o ? o.goesOn(peels, size) : -1;
        if (!o) PeelBook.all.delete(ref);
        else if (n > Math.max(0, same)) (best = o), (same = n);
      }
      // (what lay under a mark is never written to: both books may hold it)
      if (best) (this.map = { ...best.map!, data: best.map!.data.slice() }), (this.under = [...best.under]), (this.any = best.any), (this.marks = best.marks), (this.size = size);
    }
    const had = this.marks;
    const also = (b: TexelBox) => {
      if (changed !== 'all') changed = changed ? [Math.min(changed[0], b[0]), Math.min(changed[1], b[1]), Math.max(changed[2], b[2]), Math.max(changed[3], b[3])] : b;
    };
    if (!this.map || same < 0) {
      this.map = emptyBake(widthMm, heightMm);
      this.size = size;
      this.under = [];
      this.any = false;
      same = 0;
    } else
      for (let n = had.length; n > same; n--) {
        const u = this.under.pop()!;
        put(this.map, u.box, u.was);
        this.any = u.any;
        also(u.box);
      }
    const m = this.map;
    let bytes = this.under.reduce((n, u) => n + u.was.length, 0);
    for (let i = same; i < peels.length; i++) {
      const p = peels[i], box: TexelBox = shows(p) ? texelsOf(m.width, m.height, m.pxPerMm, p) : [0, 0, 0, 0];
      const was = take(m, box);
      this.under.push({ box, was, any: this.any });
      for (bytes += was.length; bytes > PEEL_UNDO_BYTES; ) bytes -= this.under.shift()!.was.length;
      if (!shows(p)) continue;
      if (stamp(m.data, m.width, m.height, m.pxPerMm, p, peels)) this.any = true;
      also(box);
    }
    this.marks = peels;
    return { bake: this.any ? m : null, changed };
  }

  /** How many of these marks its map has already and can stay as they are; -1: it cannot go on from its map. */
  private goesOn(peels: readonly PeelMark[], size: string): number {
    const had = this.marks;
    if (!this.map || this.size !== size) return -1;
    let same = 0;
    while (same < had.length && same < peels.length && had[same] === peels[same]) same++;
    // (which way a strip lay across a corner is told from the marks of the other corners: those of the same piece are made again too)
    const taped = new Set([...had.slice(same), ...peels.slice(same)].filter((p) => p.glue === 'tape-corners').map((p) => p.layerId));
    if (taped.size) for (let i = 0; i < same; i++) if (peels[i].glue === 'tape-corners' && taped.has(peels[i].layerId)) same = i;
    return had.length - same > this.under.length ? -1 : same;
  }
}

function take(m: PeelBake, [x0, y0, x1, y1]: TexelBox): Uint8Array {
  const w = Math.max(0, x1 - x0) * 4, out = new Uint8Array(w * Math.max(0, y1 - y0));
  for (let y = y0; w && y < y1; y++) out.set(m.data.subarray((y * m.width + x0) * 4, (y * m.width + x0) * 4 + w), (y - y0) * w);
  return out;
}
function put(m: PeelBake, [x0, y0, x1, y1]: TexelBox, was: Uint8Array): void {
  const w = Math.max(0, x1 - x0) * 4;
  for (let y = y0; w && y < y1; y++) m.data.set(was.subarray((y - y0) * w, (y - y0 + 1) * w), (y * m.width + x0) * 4);
}

/** The texels a mark can touch. */
function texelsOf(W: number, H: number, ppm: number, p: PeelMark): TexelBox {
  const reach = peelReachMm(p);
  const x0 = Math.max(0, Math.floor((p.x - reach) * ppm)), x1 = Math.min(W - 1, Math.ceil((p.x + reach) * ppm));
  const y0 = Math.max(0, Math.floor((p.y - reach) * ppm)), y1 = Math.min(H - 1, Math.ceil((p.y + reach) * ppm));
  return [x0, y0, Math.max(x0, x1 + 1), Math.max(y0, y1 + 1)];
}

/** What a mark is at each of its texels, row by row: pulp, stain, height, gloss. */
function* sampleMark(W: number, H: number, ppm: number, p: PeelMark, peels: readonly PeelMark[]): Generator<void, Float64Array> {
  const { shape } = shapeOf(p, peels);
  const cos = Math.cos(p.rotation), sin = Math.sin(p.rotation);
  const [x0, y0, xe, ye] = texelsOf(W, H, ppm, p), out = new Float64Array(Math.max(0, xe - x0) * Math.max(0, ye - y0) * 4);
  const o: Sample = { pulp: 0, stain: 0, height: 0, gloss: 0 };
  let n = 0;
  for (let py = y0; py < ye; py++) {
    for (let px = x0; px < xe; px++) {
      // texel centre in card mm, then into the mark's own axes (centre origin, turned back by -rotation)
      const dx = (px + 0.5) / ppm - p.x, dy = (py + 0.5) / ppm - p.y;
      o.pulp = o.stain = o.height = o.gloss = 0;
      shape(dx * cos + dy * sin, -dx * sin + dy * cos, o);
      out[n++] = o.pulp; out[n++] = o.stain; out[n++] = o.height; out[n++] = o.gloss;
    }
    yield;
  }
  return out;
}

/** Marks that are not on the card yet, by what they will be (foreseeMarks). */
let foreseen = new Map<string, StepJob<Float64Array>>();
/** Which way a corner's tape lay hangs on the marks of the other corners. */
const markKey = (W: number, H: number, p: PeelMark, peels: readonly PeelMark[]): string => `${W}x${H} ${JSON.stringify(p)} ${p.glue === 'tape-corners' && !p.along ? cornerDir(p, peels).join() : ''}`;

/**
 * The marks that `coming` will leave if the piece one has in hand is moved: worked out now, a few milliseconds at a time, for they hang
 * only on where it lies. Then the first move of a drag has them ready. (Those of the piece before are forgotten.)
 */
export function foreseeMarks(coming: readonly PeelMark[], peels: readonly PeelMark[] | undefined, widthMm: number, heightMm: number): void {
  const { width: W, height: H, pxPerMm } = gridOf(widthMm, heightMm), all = [...(peels ?? []), ...coming], next = new Map<string, StepJob<Float64Array>>();
  for (const p of coming) {
    if (!shows(p)) continue;
    const key = markKey(W, H, p, all);
    next.set(key, foreseen.get(key) ?? runInSteps(sampleMark(W, H, pxPerMm, p, all), { urgency: SOON }));
  }
  for (const [key, job] of foreseen) if (!next.has(key)) job.cancel();
  foreseen = next;
}

/** What a mark is where there is anything of it: the texels (first number of each in the map), and pulp, stain, height, gloss of each. */
interface Seen { at: Uint32Array; is: Float64Array }
/** Marks as they were sampled, the last used ones last: a mark that comes back (redo, the other view) is not worked out again. */
const kept = new Map<string, Seen>(), KEPT_BYTES = 32 * 1024 * 1024;
const bytesOf = (s: Seen): number => s.at.byteLength + s.is.byteLength;
/** Marks worked out so far, and the bytes kept of them (tests). */
export const peelStats = { sampled: 0, bytes: 0 };

function seen(W: number, H: number, p: PeelMark, box: TexelBox, all: Float64Array): Seen {
  const [x0, y0, x1, y1] = box, there: number[] = [];
  for (let k = 0; k < all.length; k += 4) if (all[k] > 0 || all[k + 1] > 0 || all[k + 3] > 0 || all[k + 2] !== 0) there.push(k);
  const at = new Uint32Array(there.length), is = new Float64Array(there.length * 4), w = x1 - x0;
  there.forEach((k, n) => {
    const c = k / 4;
    at[n] = ((y0 + Math.floor(c / w)) * W + x0 + (c % w)) * 4;
    for (let i = 0; i < 4; i++) is[n * 4 + i] = all[k + i];
  });
  return { at, is };
}

/** `anew`: from nothing, whatever is kept. */
function markAt(W: number, H: number, ppm: number, p: PeelMark, peels: readonly PeelMark[], anew: boolean): Seen {
  const box = texelsOf(W, H, ppm, p);
  if (anew) return seen(W, H, p, box, finish(sampleMark(W, H, ppm, p, peels)));
  const key = markKey(W, H, p, peels);
  let s = kept.get(key);
  if (s) kept.delete(key);
  else {
    peelStats.sampled++;
    s = seen(W, H, p, box, foreseen.get(key)?.now() ?? finish(sampleMark(W, H, ppm, p, peels)));
    if (bytesOf(s) > KEPT_BYTES) return s;
    peelStats.bytes += bytesOf(s);
  }
  kept.set(key, s);
  for (const [k, old] of kept) {
    if (peelStats.bytes <= KEPT_BYTES) break;
    kept.delete(k);
    peelStats.bytes -= bytesOf(old);
  }
  return s;
}

function stamp(data: Uint8Array, W: number, H: number, ppm: number, p: PeelMark, peels: readonly PeelMark[], anew = false): boolean {
  const { at, is } = markAt(W, H, ppm, p, peels, anew);
  for (let k = 0, n = 0; k < at.length; k++) {
    const i = at[k], pulp = is[n++], stain = is[n++], height = is[n++], gloss = is[n++];
    // a later tear takes away what lay on the surface; a later residue lies on top
    const keep = 1 - clamp01(pulp);
    data[i] = Math.round(255 - (255 - data[i]) * keep);
    data[i + 1] = Math.min(255, Math.round(data[i + 1] * keep + clamp01(stain) * 255));
    data[i + 2] = Math.max(1, Math.min(255, Math.round(data[i + 2] + (height / PEEL_RELIEF_MM) * 127)));
    data[i + 3] = Math.max(Math.round(data[i + 3] * keep), Math.round(clamp01(gloss) * 255));
  }
  return at.length > 0;
}
