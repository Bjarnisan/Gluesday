/**
 * Small arithmetic-only helpers for the wind experiment (sim2). No Math.sin / cos / exp / pow / log anywhere: only
 * + - * / and Math.sqrt, which are exactly rounded in every engine, so the same input gives the same bytes everywhere
 * (the rule of sim/rng.ts). Pure and DOM-free.
 */
import * as rng from '../sim/rng';

// Local names for helpers called per flake (as in blow2.ts): vitest's module runner reaches imports through getters,
// which would keep them from being inlined. In the app and in plain Node this changes nothing.
const { draw, hash4 } = rng;

/** A bell that stands in for exp(-x), x >= 0: (1 + x/8)^-8. Within 6 % of exp(-x) up to x = 1, a slightly fatter tail after. */
export function bell(x: number): number {
  if (x <= 0) return 1;
  let a = 1 + x * 0.125;
  a *= a;
  a *= a;
  a *= a;
  return 1 / a;
}

/** exp(x) for small |x| (|x| <= about 3) as a ratio: used for log-normal spreads. */
export function expish(x: number): number {
  return x >= 0 ? 1 / bell(x) : bell(-x);
}

/** sin and cos of an angle given in turns (1 = full circle), by a short series on the first octant. */
export function sinCosTurn(turn: number): [number, number] {
  let t = turn - Math.floor(turn);
  const q = Math.floor(t * 4);
  t = (t * 4 - q) * 1.5707963267948966;
  const t2 = t * t;
  const s = t * (1 - (t2 / 6) * (1 - (t2 / 20) * (1 - (t2 / 42) * (1 - t2 / 72))));
  const c = 1 - (t2 / 2) * (1 - (t2 / 12) * (1 - (t2 / 30) * (1 - (t2 / 56) * (1 - t2 / 90))));
  return q === 0 ? [s, c] : q === 1 ? [c, -s] : q === 2 ? [-s, -c] : [-c, s];
}

/** About a standard normal number from a base hash (sum of three uniforms: variance 1, hard limits at +-3). */
export function gauss(h: number, k: number): number {
  return (draw(h, k) + draw(h, k + 1) + draw(h, k + 2) - 1.5) * 2;
}

const smooth = (f: number): number => f * f * (3 - 2 * f);

/** Smooth value noise in [-1, 1] over three coordinates (unit lattice). */
export function noise3(seed: number, x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const fz = smooth(z - iz);
  let out = 0;
  for (let dz = 0; dz < 2; dz++) {
    const wz = dz ? fz : 1 - fz;
    for (let dy = 0; dy < 2; dy++) {
      const wy = dy ? fy : 1 - fy;
      const a = hash4(seed, ix, iy + dy, iz + dz) / 2147483648 - 1;
      const b = hash4(seed, ix + 1, iy + dy, iz + dz) / 2147483648 - 1;
      out += wz * wy * (a + (b - a) * fx);
    }
  }
  return out;
}

/** Smooth value noise in [-1, 1] along one coordinate (unit lattice). */
export function noise1u(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = smooth(x - i);
  const a = hash4(seed, i, 7, 0) / 2147483648 - 1;
  const b = hash4(seed, i + 1, 7, 0) / 2147483648 - 1;
  return a + (b - a) * f;
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
