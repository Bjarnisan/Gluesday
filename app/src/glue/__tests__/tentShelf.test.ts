import { describe, expect, it } from 'vitest';
import type { GLKit } from '../../render/glkit';
import { TentShelf, texelsFor, type Tent } from '../tentShelf';

const shelf = () => {
  const live = new Set<object>();
  const gl = new Proxy({}, { get: (_, k) => (k === 'deleteTexture' ? (t: object) => live.delete(t) : () => undefined) });
  const kit = { gl, texture: () => (live.add({}), [...live].pop()!) } as unknown as GLKit;
  return { s: new TentShelf(kit), live };
};
const tent = (nx: number, ny: number): Tent => ({ tex: {} as WebGLTexture, grid: [0, 0, 1], n: [nx, ny], size: [512, 512] });
const fbo = {} as WebGLFramebuffer;

describe('TentShelf', () => {
  it('sizes are powers of two that hold the cells', () => {
    for (let n = 1; n <= 512; n++) {
      const t = texelsFor(n);
      expect(t).toBeGreaterThanOrEqual(n);
      expect(Math.log2(t) % 1).toBe(0);
      if (n > 16) expect(t).toBeLessThan(2 * n);
    }
  });
  it('gives back what lies the same way, only while it is read, and nothing worked out from half a strip', () => {
    const { s } = shelf();
    s.put('a', 'here', tent(300, 40), fbo);
    expect(s.get('a', 'here')).toBeNull();
    s.reading = true;
    expect(s.get('a', 'here')?.size).toEqual([512, 64]);
    expect(s.get('a', 'there')).toBeNull();
    s.whole = (id) => id !== 'b';
    s.put('b', 'here', tent(300, 40), fbo);
    expect(s.has('b')).toBe(false);
  });
  it('keeps no texture it has let go of', () => {
    const { s, live } = shelf();
    for (const id of ['a', 'b', 'c']) s.put(id, 'x', tent(100, 20), fbo);
    s.put('a', 'x', tent(100, 20), fbo);
    expect(live.size).toBe(3);
    s.put('a', 'x', tent(200, 20), fbo);
    expect(live.size).toBe(3);
    s.keep(new Set(['b']));
    expect([s.has('a'), s.has('b'), s.has('c'), live.size]).toEqual([false, true, false, 1]);
    s.clear();
    expect(live.size).toBe(0);
    for (let i = 0; i < 60; i++) s.put(`t${i}`, 'x', tent(100, 20), fbo);
    expect(live.size).toBeLessThanOrEqual(24);
  });
});
