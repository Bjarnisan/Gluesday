/**
 * Peel-mark bake (docs/REQUIREMENTS.md DOC-112..130, 139; first, simple slice): Project.peels -> one small card-sized RGBA8
 * "gain" texture, on the CPU. Pure and deterministic (same marks + same size = same bytes); nothing here touches GL.
 *
 * Encoding: RGB = the colour FACTOR the mark applies to the lit card colour, byte / 128 (so 128 = x1.0 = no change, 255 = x1.99);
 * A = 255 where any mark touched the texel, else 0. The renderer multiplies the card by it (blend DST_COLOR, ZERO), so the marks
 * are lit like the paper below them and a pale tear over white card changes nothing, as in life.
 *
 * Per kind (shapes from the mark's box + rotation, ragged edges from the seed):
 *  - fibre-tear: patchy islands of pale, rough, slightly warm torn pulp with a darker raised rim round each island.
 *  - residue:    a faint tacky patch, a hair darker (2-5 %), a darker tide line along the edge, a little glossy mottle.
 *  - scar:       a pale scuffed rectangle, streaked along the piece's own axis.
 * Not done yet (DOC rows say so): tongues, grain-following islands, coating pick, per-glue tints, remnants on the piece beneath.
 */
import type { PeelMark } from '../model/types';

/** Texels per card mm of the bake, at most; the long side is capped at PEEL_MAX_SIDE texels. */
export const PEEL_PX_PER_MM = 4;
export const PEEL_MAX_SIDE = 1024;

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
    mix(p.kind === 'fibre-tear' ? 1 : p.kind === 'residue' ? 2 : 3);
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

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Bakes every mark into one texture of the card (widthMm x heightMm), or null when there is nothing to draw
 * (no marks, or an empty card): the renderer then draws nothing and the frame is bit-identical to one without peels.
 */
export function bakePeelMarks(peels: readonly PeelMark[] | undefined, widthMm: number, heightMm: number): PeelBake | null {
  if (!peels || peels.length === 0 || !(widthMm > 0) || !(heightMm > 0)) return null;
  const pxPerMm = Math.min(PEEL_PX_PER_MM, PEEL_MAX_SIDE / Math.max(widthMm, heightMm));
  const width = Math.max(1, Math.ceil(widthMm * pxPerMm));
  const height = Math.max(1, Math.ceil(heightMm * pxPerMm));
  // factor per channel, 1 = unchanged
  const f = new Float32Array(width * height * 3).fill(1);
  const touched = new Uint8Array(width * height);
  let any = false;
  for (const p of peels) {
    if (!(p.w > 0) || !(p.h > 0) || !(p.strength > 0)) continue;
    if (stamp(f, touched, width, height, pxPerMm, p)) any = true;
  }
  if (!any) return null;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, o = 0; i < width * height; i++, o += 4) {
    for (let c = 0; c < 3; c++) data[o + c] = Math.max(0, Math.min(255, Math.round(f[i * 3 + c] * 128)));
    data[o + 3] = touched[i] ? 255 : 0;
  }
  return { width, height, pxPerMm, data };
}

function stamp(f: Float32Array, touched: Uint8Array, W: number, H: number, ppm: number, p: PeelMark): boolean {
  const hw = p.w / 2, hh = p.h / 2;
  const reach = Math.hypot(hw, hh) + 2; // + the ragged edge
  const cos = Math.cos(p.rotation), sin = Math.sin(p.rotation);
  const x0 = Math.max(0, Math.floor((p.x - reach) * ppm)), x1 = Math.min(W - 1, Math.ceil((p.x + reach) * ppm));
  const y0 = Math.max(0, Math.floor((p.y - reach) * ppm)), y1 = Math.min(H - 1, Math.ceil((p.y + reach) * ppm));
  const s = Math.min(1, Math.max(0, p.strength));
  const seed = p.seed | 0;
  const edgeAmp = p.kind === 'fibre-tear' ? 0.9 : p.kind === 'residue' ? 0.6 : 0.3;
  let drew = false;
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      // texel centre in card mm, then into the mark's own axes (centre origin, turned back by -rotation)
      const dx = (px + 0.5) / ppm - p.x, dy = (py + 0.5) / ppm - p.y;
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      const sd = Math.max(Math.abs(u) - hw, Math.abs(v) - hh);
      const ragged = (vn(u * 1.1, v * 1.1, seed) - 0.5) * 2 * edgeAmp + (vn(u * 5, v * 5, seed + 7) - 0.5) * 0.35;
      const e = -(sd + ragged); // mm inside the (ragged) outline
      if (e <= 0) continue;
      let r = 1, g = 1, b = 1;
      if (p.kind === 'fibre-tear') {
        const patch = vn(u * 0.45 + 31, v * 0.45 + 17, seed + 1);
        const t = 0.78 - 0.5 * s;
        const cover = smooth(t - 0.09, t + 0.09, patch) * smooth(0, 0.2, e);
        if (cover <= 0) continue;
        const fine = vn(u * 7, v * 1.6, seed + 2) * 0.6 + vn(u * 19, v * 4, seed + 3) * 0.4; // fibres streak along u
        const pale = (0.04 + 0.08 * fine) * (0.5 + 0.5 * s);
        const rim = (1 - smooth(0, 0.1, patch - t)) * 0.1 * (0.4 + 0.6 * s); // darker raised rim round each island
        const k = cover * (pale - rim);
        r = 1 + k * 1.0; g = 1 + k * 0.95; b = 1 + k * 0.82;
        if (rim > pale) { r = 1 + k; g = 1 + k; b = 1 + k; }
      } else if (p.kind === 'residue') {
        const body = (0.3 + 0.7 * s) * (0.75 + 0.25 * vn(u * 0.8 + 5, v * 0.8 + 9, seed + 4));
        const tide = 1 + 1.9 * (1 - smooth(0, 1.5, e)); // tide line 1.4-2.4x the interior
        const sheen = (vn(u * 3, v * 3, seed + 5) - 0.5) * 0.03;
        const k = body * smooth(0, 0.15, e) * (0.035 * tide) - sheen * s;
        r = 1 - k * 0.8; g = 1 - k * 0.95; b = 1 - k * 1.2; // blue drops at least as much as red
      } else {
        const scuff = vn(u * 2.5 + 3, v * 9, seed + 6) * 0.6 + vn(u * 11, v * 30, seed + 8) * 0.4;
        const cover = smooth(0, 0.25, e) * (0.35 + 0.65 * scuff);
        const k = 0.1 * (0.3 + 0.7 * s) * cover;
        r = 1 + k; g = 1 + k * 0.97; b = 1 + k * 0.9;
      }
      const i = py * W + px;
      f[i * 3] *= r; f[i * 3 + 1] *= g; f[i * 3 + 2] *= b;
      touched[i] = 1;
      drew = true;
    }
  }
  return drew;
}

