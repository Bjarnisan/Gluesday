import { describe, expect, it } from 'vitest';
import type { BuiltPiece } from '../../build/types';
import { PieceCache } from '../resources';

/** A kit that only counts: each texture is an object with what it was made of. */
function fake() {
  const live = new Set<object>(), log: string[] = [];
  const gl = new Proxy({ deleteTexture: (t: object) => live.delete(t) } as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : /^[A-Z_0-9]+$/.test(String(k)) ? String(k) : () => {}) });
  const kit = { gl, colorBufferFloat: true, texture: (o: { width: number; height: number; internalFormat?: string; data: ArrayBufferView }) => { const t = { ...o }; live.add(t); log.push(`${o.width}x${o.height} ${o.internalFormat ?? 'RGBA8'}`); return t; } };
  return { cache: new PieceCache(kit as never), live, log };
}
function piece(version: string, glue = true): BuiltPiece {
  const w = 24, h = 16, fields = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) (fields[i * 4] = Math.min(i % w, w - 1 - (i % w)) - 3), (fields[i * 4 + 3] = (i % 7) / 9);
  return { version, width: w, height: h, albedo: { data: new Uint8ClampedArray(w * h * 4).fill(9) }, fields, glue: glue ? new Uint8ClampedArray(w * h * 4).fill(5) : null } as never;
}
const run = (g: Generator<void, void>): number => { let n = 0; while (!g.next().done) n++; return n; };

describe('a piece uploaded ahead', () => {
  it('has the same textures as one uploaded when it is drawn, made one at a time', () => {
    for (const glue of [true, false]) {
      const a = fake(), b = fake(), p = piece('a:1', glue);
      const drawn = a.cache.get(p, 6, 5);
      expect(run(b.cache.ahead(p, 6, 5))).toBeGreaterThan(2);
      expect(b.cache.get(p, 6, 5)).toEqual(drawn);
      expect(b.log).toEqual(a.log);
      expect(run(b.cache.ahead(p, 6, 5))).toBe(0);
      expect(b.live.size).toBe(glue ? 4 : 3);
    }
  });

  it('drawn while it is half done: the rest at once, nothing twice', () => {
    const a = fake(), b = fake(), p = piece('a:1'), g = b.cache.ahead(p, 6, 5);
    g.next();
    g.next();
    expect(b.cache.get(p, 6, 5)).toEqual(a.cache.get(p, 6, 5));
    expect(run(g)).toBe(0);
    expect(b.log).toEqual(a.log);
  });

  it('not wanted any more: nothing of it is left on the graphics card', () => {
    const { cache, live } = fake(), p = piece('a:1'), g = cache.ahead(p);
    g.next();
    g.next();
    cache.gc(new Set(['a:1']));
    expect(live.size).toBe(2);
    g.return();
    cache.gc(new Set());
    expect(live.size).toBe(0);
    run(cache.ahead(p));
    cache.gc(new Set(['b:1']));
    expect(live.size).toBe(0);
  });
});
