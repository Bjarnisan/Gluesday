/**
 * Counter-based random numbers for the glitter simulation (docs/GLITTER.md 1.5, "Determinism").
 *
 * Every random decision is a pure function of (seed, a, b, c): there is no stream, so the order in which decisions
 * are asked for can never change an answer, a run split into slices of any size gives the same bytes, and leaving
 * one flake out changes no other flake's decisions. Only integer arithmetic (Math.imul, shifts, xor) and one
 * exact division by 2^32 are used: no Math.exp / sin / pow / log / atan2 anywhere in a decision (ECMA-262 lets those
 * differ between engines), so the main thread, a worker and a later build all give the same bytes.
 *
 * Pure and DOM-free.
 */

const INV_2_32 = 1 / 4294967296;

/** A strong 32-bit finaliser (the "lowbias32" mixer): every input bit changes about half of the output bits. */
export function mix32(x: number): number {
  x = x ^ (x >>> 16);
  x = Math.imul(x, 0x7feb352d);
  x = x ^ (x >>> 15);
  x = Math.imul(x, 0x846ca68b);
  x = x ^ (x >>> 16);
  return x >>> 0;
}

/** Hash of four integers into a u32 (a, b and c are taken as signed 32-bit integers). */
export function hash4(seed: number, a: number, b: number, c: number): number {
  let h = mix32((seed ^ 0x9e3779b9) >>> 0);
  h = mix32((h ^ mix32((a + 0x7f4a7c15) | 0)) >>> 0);
  h = mix32((h ^ mix32((b + 0x85ebca6b) | 0)) >>> 0);
  h = mix32((h ^ mix32((c + 0xc2b2ae35) | 0)) >>> 0);
  return h;
}

/** Uniform number in [0, 1) from (seed, a, b, c). */
export function rnd(seed: number, a: number, b: number, c: number): number {
  return hash4(seed, a, b, c) * INV_2_32;
}

/** The k-th further draw from a base hash `h` (one mix each): cheap extra numbers for one flake. */
export function draw(h: number, k: number): number {
  return mix32((h + Math.imul(k + 1, 0x9e3779b9)) >>> 0) * INV_2_32;
}

/** Smooth 1-D value noise in [-1, 1] along `x` (feature size `period`), from arithmetic only. */
export function noise1(seed: number, x: number, period: number): number {
  const t = x / period;
  const i = Math.floor(t);
  const f = t - i;
  const s = f * f * (3 - 2 * f);
  const a = rnd(seed, i, 11, 0) * 2 - 1;
  const b = rnd(seed, i + 1, 11, 0) * 2 - 1;
  return a + (b - a) * s;
}

/** Sum of three uniforms mapped to [-1, 1]: a bell-shaped spread (peak density 1.125) with a hard edge at +-1. */
export function bell3(h: number, k: number): number {
  return ((draw(h, k) + draw(h, k + 1) + draw(h, k + 2)) * 2) / 3 - 1;
}

/** Peak density of `bell3` over [-1, 1] (the stream's centre is this many times the uniform density). */
export const BELL3_PEAK = 1.125;
