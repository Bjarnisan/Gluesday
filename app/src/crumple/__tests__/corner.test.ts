import { describe, expect, it } from 'vitest';
import { bakeRim } from '../bake';
import { edgeOf } from '../edge';
import { makeSheet } from '../sim';

const W = 127, H = 177.8;
/** A card whose top right corner went 27 mm in, folded along a slanted line, the rest in small waves. */
function turned(feel?: number) {
  const s = makeSheet(W, H, 4, 1), n = s.mat.length / 2;
  const off = new Float32Array(n * 2), z = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = s.mat[i * 2], y = s.mat[i * 2 + 1];
    const past = Math.max(0, (x + y - (W / 2 + H / 2 - 40)) / Math.SQRT2);
    off[i * 2] = -0.67 * past - (x / W) * (1 + Math.sin(y / 9));
    off[i * 2 + 1] = -0.67 * past - (y / H) * (1 + Math.sin(x / 7));
    z[i] = 1 + 0.5 * past;
  }
  const sheet = { w: W, h: H, mat: s.mat, tris: s.tris, bend: s.bend, z, peak: new Float32Array(0), rest: new Float32Array(0), core: { w: 1, h: 1, data: new Uint8Array(1) }, ...(feel === undefined ? {} : { feel }) };
  return edgeOf('k', W, H, [{ rim: bakeRim(sheet, off), relief: 1 }]);
}
const far = (d: readonly number[]) => Math.hypot(d[0], d[1]);
const sum = (a: Float32Array): string => {
  let h = 0x811c9dc5;
  for (const b of new Uint8Array(a.buffer, a.byteOffset, a.byteLength)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h.toString(16);
};

describe('a corner that went a long way in', () => {
  it('on a sheet from before: drawn as it was, to the bit', () => {
    expect(sum(turned().back.data)).toBe('ce6d2cc8');
  });
  it('on thick paper: goes in ever further towards its tip, no bit of it lying there flat and square behind the fold', () => {
    const e = turned(-1);
    // (cut off at a fixed length, the last of both edges had one and the same shift: a rectangle standing out behind the slant)
    expect(far(e.shift(W, 0)) - far(e.shift(W - 5, 0))).toBeGreaterThan(1);
    expect(far(e.shift(W, 0)) - far(e.shift(W, 5))).toBeGreaterThan(1);
    // ... and it still goes no further than before
    for (let t = 0; t <= 1; t += 0.005) for (const [x, y] of [[t * W, 0], [t * W, H], [0, t * H], [W, t * H]]) expect(far(e.shift(x, y))).toBeLessThan(12.01);
    // ... while what is far from it keeps its own waves
    expect(e.shift(20, H)).toEqual(turned().shift(20, H));
  });
});
