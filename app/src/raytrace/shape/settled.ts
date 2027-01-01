/**
 * Sheets of a photo as they settled, kept by a sign of all that went in: the sheet itself and the heights under it. So a studio that is opened anew (the
 * calendar or the card, after a restart of the graphics card), the card built again once its hot glue is laid, a door cut out of it: only a sheet that
 * changed, or that lies on one that did, is settled again. It takes 4 bytes a point, 7 MB for a card of 149 layers, and is let go when the photo's
 * window closes or it is another card (photo/job.ts).
 */
import type { Plate } from './plate';

/** Bytes kept at most: far more than a card needs. */
const MOST_BYTES = 64e6;
const kept = new Map<string, Float32Array>();
let bytes = 0;
export function forgetSettled(): void {
  kept.clear();
  bytes = 0;
}
export const settledBytes = (): number => bytes;
export function keep(sign: string, z: Float32Array): void {
  if (kept.has(sign)) return;
  kept.set(sign, z);
  bytes += z.byteLength;
  for (const [k, v] of kept) {
    if (bytes <= MOST_BYTES) break;
    kept.delete(k);
    bytes -= v.byteLength;
  }
}

/** 128 bits of all that goes in, to the last bit of every number. */
export function signOf(p: Plate, rounds: readonly number[]): string {
  let a = 0x243f6a88, b = 0x85a308d3, c = 0x13198a2e, d = 0x03707344;
  const some = Float64Array.of(p.w, p.h, p.cell, p.press, p.lean ?? -1, ...rounds);
  for (const x of [some, p.z, p.low, p.to, p.hold, p.limit]) {
    const u = new Uint32Array(x.buffer, x.byteOffset, x.byteLength >> 2);
    for (let i = 0; i < u.length; i++) {
      const v = u[i];
      a = Math.imul(a ^ v, 0x9e3779b1); a ^= a >>> 15;
      b = Math.imul(b ^ v ^ a, 0x85ebca6b); b ^= b >>> 13;
      c = Math.imul(c + v, 0xc2b2ae35) ^ b; c = (c << 13) | (c >>> 19);
      d = Math.imul(d ^ c, 0x27d4eb2f) + v; d ^= d >>> 16;
    }
  }
  return [a, b, c, d].map((x) => (x >>> 0).toString(36)).join(' ');
}
/** As it settled before; the ones used last are kept longest. */
export function known(sign: string): Float32Array | null {
  const was = kept.get(sign);
  if (!was) return null;
  kept.delete(sign);
  kept.set(sign, was);
  return was;
}
