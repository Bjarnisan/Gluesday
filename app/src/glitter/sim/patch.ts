/**
 * Patchiness: real glitter never lies evenly. It sits in dense clumps with bare gaps between them, thins out into a
 * speckled fringe at the edge of the glue, and a hard breath strips it away in blotches (owner request, 19 Dec 2026, from
 * photos of real glitter on glue). One smooth noise field of three scales (about 12, 4.5 and 1.6 mm) decides where.
 *
 * `patchNoise(seed, x, y)` is the field (0..1, mean 0.5); `buildPatchMap` bakes it for a box of the card at 0.5 mm so the
 * pour reads one byte per flake instead of hashing; `luck(n)` turns a noise value into 0..1 where 0 = bare, 1 = dense.
 * Arithmetic and integer hashes only (no trig / exp), so every engine agrees.
 */
import { hash4, mix32 } from './rng';

/** Period (mm) and weight of the three octaves. */
const PERIODS = [12, 4.5, 1.6] as const;
const WEIGHTS = [0.5, 0.3, 0.2] as const;
/** How far the raw noise (sd about 0.15) is stretched about its middle before the thresholds. */
const CONTRAST = 1.8;
export const PATCH_CELL_MM = 0.5;

const INV_2_32 = 1 / 4294967296;
const smooth = (f: number): number => f * f * (3 - 2 * f);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function corner(seed: number, o: number, ix: number, iy: number): number {
  return hash4(seed, ix, iy, 4100 + o) * INV_2_32;
}

/** The raw three-octave value noise at (x, y) mm, 0..1. */
export function patchNoise(seed: number, x: number, y: number): number {
  let n = 0;
  for (let o = 0; o < 3; o++) {
    const gx = x / PERIODS[o];
    const gy = y / PERIODS[o];
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = smooth(gx - ix);
    const fy = smooth(gy - iy);
    const a = corner(seed, o, ix, iy);
    const b = corner(seed, o, ix + 1, iy);
    const c = corner(seed, o, ix, iy + 1);
    const d = corner(seed, o, ix + 1, iy + 1);
    const top = a + (b - a) * fx;
    const bot = c + (d - c) * fx;
    n += WEIGHTS[o] * (top + (bot - top) * fy);
  }
  return n;
}

/** Noise -> 0 (bare) .. 1 (dense): the stretched noise through a soft step. */
export function luck(n: number, lo = 0.28, hi = 0.58): number {
  const v = clamp01(0.5 + (n - 0.5) * CONTRAST);
  return smooth(clamp01((v - lo) / (hi - lo)));
}

/** The share of the glue's grab that a flake keeps at noise `n`: 1 at patchiness 0, down to `FLOOR` in a bare patch at 1. */
export const PATCH_FLOOR = 0.04;
export function densityOf(n: number, patchiness: number): number {
  if (!(patchiness > 0)) return 1;
  const p = patchiness > 1 ? 1 : patchiness;
  return 1 - p * (1 - (PATCH_FLOOR + (1 - PATCH_FLOOR) * luck(n)));
}

/**
 * The patch pattern belongs to the glue of one glitter layer, not to one action, so the blow sees the same bare patches the
 * pour left (a flake blown over a bare patch of the glue must not stick there and fill it in): it is seeded by the lattice key.
 */
export function patchSeedOf(latticeKey: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < latticeKey.length; i++) {
    h ^= latticeKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return mix32((h ^ 0x51ed270b) >>> 0);
}

/** Whether slot `slotIndex` at (x, y) mm can hold a flake at all: a fixed draw of the slot against the density there. */
export function slotTakes(patchSeed: number, patchiness: number, x: number, y: number, slotIndex: number): boolean {
  const dens = densityOf(patchNoise(patchSeed, x, y), patchiness);
  return dens >= 1 || mix32((slotIndex ^ mix32((patchSeed ^ 0x2f6b1d93) >>> 0)) >>> 0) * INV_2_32 < dens;
}

/** A baked density map (0..255) over the box x0..x0+w*cell, y0..y0+h*cell. */
export interface PatchMap {
  x0: number;
  y0: number;
  w: number;
  h: number;
  data: Uint8Array;
}

/**
 * Bakes the density of a box (card mm). The three octaves are hashed on their own coarse grids once and then
 * interpolated per cell, so a map costs a few hundred thousand multiplications, not as many hashes.
 */
export function buildPatchMap(seed: number, patchiness: number, x0: number, y0: number, x1: number, y1: number): PatchMap {
  const w = Math.max(1, Math.ceil((x1 - x0) / PATCH_CELL_MM));
  const h = Math.max(1, Math.ceil((y1 - y0) / PATCH_CELL_MM));
  const data = new Uint8Array(w * h);
  const noise = new Float32Array(w * h);
  for (let o = 0; o < 3; o++) {
    const per = PERIODS[o];
    const gx0 = Math.floor(x0 / per);
    const gy0 = Math.floor(y0 / per);
    const gw = Math.ceil(x1 / per) - gx0 + 2;
    const gh = Math.ceil(y1 / per) - gy0 + 2;
    const grid = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) grid[j * gw + i] = corner(seed, o, gx0 + i, gy0 + j);
    const wt = WEIGHTS[o];
    for (let j = 0; j < h; j++) {
      const gy = (y0 + (j + 0.5) * PATCH_CELL_MM) / per - gy0;
      const iy = Math.floor(gy);
      const fy = smooth(gy - iy);
      const r0 = iy * gw;
      const r1 = r0 + gw;
      for (let i = 0; i < w; i++) {
        const gx = (x0 + (i + 0.5) * PATCH_CELL_MM) / per - gx0;
        const ix = Math.floor(gx);
        const fx = smooth(gx - ix);
        const a = grid[r0 + ix];
        const b = grid[r0 + ix + 1];
        const c = grid[r1 + ix];
        const d = grid[r1 + ix + 1];
        const top = a + (b - a) * fx;
        noise[j * w + i] += wt * (top + (c + (d - c) * fx - top) * fy);
      }
    }
  }
  for (let k = 0; k < noise.length; k++) data[k] = Math.round(densityOf(noise[k], patchiness) * 255);
  return { x0, y0, w, h, data };
}

const FEATHER_RINGS = [0.5, 1.1, 1.8];

/**
 * Glue never ends on a clean line: near the rim of the glue the density is thinned, unevenly (a mid-scale noise decides how far
 * each stretch of rim reaches), so the glitter along the border breaks up into specks and bare notches instead of stopping on the
 * outline of the stroke. Proximity to the rim is the share of 8 probes per ring (0.5, 1.1, 1.8 mm out) that fall on bare card.
 */
export function featherGlueEdges(m: PatchMap, seed: number, grab: Uint8Array, fw: number, fh: number, cell: number): void {
  for (let j = 0; j < m.h; j++) {
    for (let i = 0; i < m.w; i++) {
      const k = j * m.w + i;
      if (!m.data[k]) continue;
      m.data[k] = Math.round(m.data[k] * featherAt(seed, grab, fw, fh, cell, m.x0 + (i + 0.5) * PATCH_CELL_MM, m.y0 + (j + 0.5) * PATCH_CELL_MM));
    }
  }
}

/** The share of the glue's grab left at (x, y) mm by the thinning near its rim (see featherGlueEdges): 1 deep inside. */
export function featherAt(seed: number, grab: Uint8Array, fw: number, fh: number, cell: number, x: number, y: number): number {
  const inv = 1 / cell;
  const probe = (px: number, py: number): number => {
    const i = Math.floor(px * inv);
    const j = Math.floor(py * inv);
    return i >= 0 && j >= 0 && i < fw && j < fh && grab[j * fw + i] ? 0 : 1;
  };
  const D = 0.7071;
  let bare = 0;
  let w = 0;
  for (let r = 0; r < 3; r++) {
    const d = FEATHER_RINGS[r];
    const dd = d * D;
    const s = probe(x + d, y) + probe(x - d, y) + probe(x, y + d) + probe(x, y - d) + probe(x + dd, y + dd) + probe(x - dd, y + dd) + probe(x + dd, y - dd) + probe(x - dd, y - dd);
    bare += s * (3 - r);
    w += 8 * (3 - r);
  }
  if (!bare) return 1;
  const near = bare / w; // 0 deep inside .. about 0.5 on the rim
  const reach = 0.25 + 0.75 * luck(patchNoise((seed ^ 0x9e3779b1) >>> 0, x * 2.2, y * 2.2), 0.25, 0.75);
  return Math.max(0, 1 - Math.min(1, near * 2.4) * reach * 1.15);
}

/** The density (0..1) of a baked map at (x, y) mm; 1 outside the box. */
export function patchAt(m: PatchMap, x: number, y: number): number {
  const i = Math.floor((x - m.x0) / PATCH_CELL_MM);
  const j = Math.floor((y - m.y0) / PATCH_CELL_MM);
  if (i < 0 || j < 0 || i >= m.w || j >= m.h) return 1;
  return m.data[j * m.w + i] / 255;
}
