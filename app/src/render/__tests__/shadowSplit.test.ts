/**
 * The map of a cast shadow in two parts (shadowMap.ts): what a piece worker makes and what the page lays out of it. The hashes are of
 * the maps that the code before the split made, 28 Dec 2026.
 */
import { describe, expect, it } from 'vitest';
import type { BuiltPiece } from '../../build/types';
import { mulberry32 } from '../../util/random';
import { PieceCache } from '../resources';
import { layMap, packMap, shadowMap } from '../shadowMap';

type Kind = 'sheet' | 'noise' | 'flat' | 'empty';

function fieldsOf(kind: Kind, w: number, t: number, rnd: () => number): Float32Array {
  const f = new Float32Array(4 * w * t);
  for (let y = 0, i = 0; y < t; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const n = rnd(), d = Math.min(x, y, w - 1 - x, t - 1 - y) - 8 + n;
      f[i] = kind === 'noise' ? 6 * n - 2 : kind === 'empty' ? -1 - n : d;
      f[i + 3] = kind === 'flat' ? 0 : kind === 'noise' ? 1.3 * rnd() - 0.1 : Math.max(0, 0.8 - d / 40);
    }
  return f;
}

async function hashOf(kind: Kind): Promise<string> {
  const rnd = mulberry32(17), parts: Uint8Array[] = [];
  for (let r = 0; r < 60; r++) {
    const w = 1 + Math.floor(rnd() * 120), t = 1 + Math.floor(rnd() * 120), pad = Math.floor(rnd() * 50), bend = rnd() * 90;
    const m = shadowMap(fieldsOf(kind, w, t, rnd), w, t, pad, bend);
    parts.push(m.data, new TextEncoder().encode(String(m.liftTop)));
  }
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (all.set(p, at), at + p.length), 0);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', all)), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
}

describe('the shadow map in two parts', () => {
  it('is bit for bit the map it was', async () => {
    expect(await hashOf('sheet')).toBe('46b572bcf051b83f89a8');
    expect(await hashOf('noise')).toBe('e93a9010625d2b91c7a7');
    expect(await hashOf('flat')).toBe('187617b233d6b1090277');
    expect(await hashOf('empty')).toBe('28b136ca209ebb421227');
  });

  it('is small while it waits: a few percent of the piece', () => {
    const w = 700, h = 500, m = packMap(fieldsOf('sheet', w, h, mulberry32(3)), w, h, 142, 60);
    expect(m.lift!.byteLength + m.runs.byteLength).toBeLessThan(0.03 * w * h * 24);
    expect(m.runs.buffer.byteLength).toBe(m.runs.byteLength);
  });
});

/** A kit that keeps what each texture was made of. */
function fake() {
  const live = new Set<object>();
  const gl = new Proxy({ deleteTexture: (t: object) => live.delete(t) } as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : /^[A-Z_0-9]+$/.test(String(k)) ? String(k) : () => {}) });
  return { live, cache: new PieceCache({ gl, colorBufferFloat: true, texture: (o: object) => { const t = { ...o }; live.add(t); return t; } } as never) };
}
const W = 40, H = 30;
function piece(more: Partial<BuiltPiece> = {}): BuiltPiece {
  return { version: 'a:1', width: W, height: H, albedo: { data: new Uint8ClampedArray(W * H * 4) }, fields: fieldsOf('sheet', W, H, mulberry32(5)), glue: null, ...more } as never;
}
const map = (t: { cov: unknown }) => Array.from((t.cov as { data: Uint8Array }).data);

describe('a piece on the graphics card', () => {
  it('has a shadow map only when a shadow is drawn, and then the same one', () => {
    const { cache, live } = fake(), p = piece(), bare = cache.bare(p, 6, 5), want = shadowMap(p.fields, W, H, 6, 5);
    expect([bare.cov, live.size]).toEqual([null, 2]);
    const all = cache.get(p, 9, 9); // (the first who asked says for what size, as ever)
    expect(all).toBe(bare);
    expect([map(all), all.liftTop, all.covPad, live.size]).toEqual([Array.from(want.data), want.liftTop, 6, 3]);
    expect(cache.bare(p)).toBe(all);
    cache.gc(new Set());
    expect(live.size).toBe(0);
    cache.bare(p);
    cache.gc(new Set());
    expect(live.size).toBe(0);
  });

  it('takes the map that came with it, but not one of another size or of fields it no longer has', () => {
    const p = piece(), right = { ...packMap(p.fields, W, H, 6, 5), of: p.fields };
    // (a map that is told apart: all of it paper)
    const told = { ...right, runs: Uint16Array.from({ length: 4 * H }, (_, i) => [1, 0, W, 0][i % 4]), liftTop: 0.123 };
    const drawn = (shade: BuiltPiece['shade']) => map(fake().cache.get({ ...p, shade }, 6, 5));
    const want = drawn(undefined);
    expect(drawn(told)).not.toEqual(want);
    expect(fake().cache.get({ ...p, shade: told }, 6, 5).liftTop).toBe(0.123);
    expect(drawn(right)).toEqual(want);
    expect(drawn({ ...told, of: new Float32Array(p.fields) })).toEqual(want);
    expect(drawn({ ...told, bend: 4 })).toEqual(want);
    expect(drawn({ ...told, pad: 7 })).toEqual(want);
    expect(Array.from(layMap(right, W, H))).toEqual(want);
  });

  it('asked for without its map while it is uploaded ahead: nothing twice, and the map still comes', () => {
    const { cache, live } = fake(), p = piece(), g = cache.ahead(p, 6, 5);
    g.next();
    expect(cache.bare(p, 6, 5).cov).toBe(null);
    while (!g.next().done);
    expect(live.size).toBe(3);
    expect(map(cache.get(p, 6, 5))).toEqual(Array.from(shadowMap(p.fields, W, H, 6, 5).data));
    expect(live.size).toBe(3);
    const other = fake();
    other.cache.bare(p, 6, 5);
    for (const _ of other.cache.ahead(p, 6, 5));
    expect(other.live.size).toBe(3);
  });
});
