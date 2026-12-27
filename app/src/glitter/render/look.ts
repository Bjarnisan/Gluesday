/**
 * The pure side of the glitter draw (docs/GLITTER.md 1.8): the sheen table (colour of a flake's body and of its glint),
 * the lattice bounding box, the per-lattice salt and the flake-size class. No DOM, no GL: unit tested.
 */

export interface Sheen {
  /** sRGB hex of the flake's glint (the colour of the lamp's reflection in it). */
  glint: string;
  /** sRGB hex of the flake body (what an unlit flake looks like: the metal seen against a dim room). */
  body: string;
}

/**
 * Sheen per ink id (glitter/model.ts GLITTER_INKS). Gold is the design's table (glint #f0b030, body #a8741a); the others
 * follow the same pattern: a bright saturated glint and a body about 0.6 of it, a little more saturated.
 */
export const GLITTER_SHEEN: Readonly<Record<string, Sheen>> = {
  gold: { glint: '#f0b030', body: '#a8741a' },
  silver: { glint: '#e8ebf0', body: '#8c9097' },
  red: { glint: '#e8343c', body: '#8e1420' },
  green: { glint: '#34b45c', body: '#136a2c' },
  blue: { glint: '#4c86e6', body: '#1a3f98' },
  copper: { glint: '#e08c54', body: '#86421c' },
  pink: { glint: '#f48cbc', body: '#ac4676' },
  purple: { glint: '#a05cd8', body: '#512180' },
  snow: { glint: '#fbfbfd', body: '#b8bac4' },
  // holographic: a silver mirror; the shader colours each flake as a diffraction grating (GLU-148)
  holo: { glint: '#eef2f8', body: '#aab0ba' },
};
const FALLBACK = GLITTER_SHEEN.gold;

/**
 * The metals that differ for glitter made since GlitterLayer.metal 2. Gold is yellower (real gold mirrors red, green and blue
 * about 1 : 0.76 : 0.33 in linear light); with the old colour its dimmer flakes read as brown.
 */
const NEW_SHEEN: Readonly<Record<string, Sheen>> = {
  gold: { glint: '#ffc446', body: '#c68a24' },
  silver: { glint: '#f4f6fa', body: '#a6aab2' },
};

/** The sheen of an ink id (an unknown id reads as gold, never as an error). */
export function sheenOf(ink: string, metal?: 2): Sheen {
  const own = GLITTER_SHEEN[ink] ? ink : 'gold';
  return (metal === 2 ? NEW_SHEEN[own] : undefined) ?? GLITTER_SHEEN[own] ?? FALLBACK;
}

/** [r, g, b] in 0..1 of a #rrggbb colour. */
export function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  if (!Number.isFinite(n)) return [0, 0, 0];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** sRGB 0..1 to linear light (the shader's toLin is a 2.2 power, so is this: the glue pass's convention). */
export const toLinear = (c: number): number => Math.pow(Math.max(c, 0), 2.2);

/** Slot box [x0, y0, x1, y1) of the occupied slots of an R8 lattice (slots, x1 and y1 exclusive), or null when empty. */
export function occupiedBox(data: Uint8Array, w: number, h: number): [number, number, number, number] | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let first = -1;
    let last = -1;
    for (let x = 0; x < w; x++) {
      if (data[row + x]) {
        if (first < 0) first = x;
        last = x;
      }
    }
    if (first < 0) continue;
    if (y < y0) y0 = y;
    y1 = y;
    if (first < x0) x0 = first;
    if (last > x1) x1 = last;
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}

/**
 * The texels of a lattice texture: two bytes per slot, R = the slot byte (flags and loose count), G = 255 where the slot is
 * occupied. The explicit path reads R with texelFetch; the statistical path reads the mip-mapped G (a density).
 */
export function presenceTexels(data: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) {
    const v = data[i];
    out[2 * i] = v;
    out[2 * i + 1] = v ? 255 : 0;
  }
  return out;
}

/** 0 (fine, 0.2 mm, and ultrafine below it) .. 1 (chunky, 1 mm): how large the flakes of a lattice are. Tilt spread and the cupped normal follow it. */
export function sizeClass(pitchMm: number): number {
  return Math.max(0, Math.min(1, (pitchMm - 0.2) / 0.8));
}

/**
 * A small integer salt (0..4095) from a deposit id and a lattice key: it moves the flake hash, so two inks of one layer,
 * and two different deposits, never share a pattern. The same deposit always gives the same salt (undo, redo, save and
 * reopen draw the same flakes).
 */
export function latticeSalt(depositId: string, key: string): number {
  let h = 2166136261 >>> 0;
  const s = `${depositId}|${key}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 7) & 4095;
}

/** Target px per slot below which the draw uses the statistical (average) path instead of drawing each flake. */
export const STAT_BELOW_PX = 1.25;
