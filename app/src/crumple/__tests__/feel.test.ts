import { describe, expect, it } from 'vitest';
import { bakeSheet } from '../bake';
import { feelOf } from '../feel';
import { decodeSheet, encodeSheet, type CreaseSheet } from '../format';
import { facetsOf } from '../facets';
import { eachNear, netOf } from '../net';
import { runStory } from '../story';
import { makeSheet } from '../sim';
import { getPaperType } from '../../model/papers';

/** FNV-1a over the bytes of the numbers. */
const sum = (a: Float32Array): string => {
  let h = 0x811c9dc5;
  for (const b of new Uint8Array(a.buffer, a.byteOffset, a.byteLength)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h.toString(16);
};

/** A sheet folded like a fan and across it: facets and sharp creases, no simulation. */
function folded(): CreaseSheet {
  const sheet = makeSheet(60, 84, 4, 3);
  const nv = sheet.mat.length / 2, nb = sheet.bend.length / 4;
  const zig = (v: number, p: number) => Math.abs((((v / p) % 2) + 2) % 2 - 1);
  const z = Float32Array.from({ length: nv }, (_, i) => 5 * zig(sheet.mat[i * 2], 17) + 3 * zig(sheet.mat[i * 2 + 1], 23) + 0.4 * Math.sin(i * 7.3));
  const peak = Float32Array.from({ length: nb }, (_, k) => (k % 5 === 0 ? 1.3 : 0.2) * (k % 2 ? 1 : -1));
  return { w: 60, h: 84, mat: sheet.mat, tris: sheet.tris, bend: sheet.bend, z, peak, rest: peak.map((v) => v * 0.6), core: { w: 8, h: 8, data: new Uint8Array(64) }, ruled: true };
}

describe('a sheet crumpled before the paper had a say', () => {
  it('bakes as it did, to the bit', () => {
    const bytes = encodeSheet(folded()), s = decodeSheet(bytes);
    expect('feel' in s).toBe(false);
    expect(bytes[29]).toBe(0);
    expect(sum(bakeSheet(s, 3).data)).toBe('1eb696a4');
  });
  it('and the hands, told nothing of the paper, do with it what they did', () => {
    const r = runStory({ w: 60, h: 84, seed: 5, step: 5, solid: () => 0 }, () => {}, {}, () => true);
    expect('feel' in r).toBe(false);
    expect(sum(r.z)).toBe('4fc34b74');
  });
});

describe('a sheet crumpled since', () => {
  const felt = (id: Parameters<typeof getPaperType>[0]) => feelOf(getPaperType(id).thicknessMm, getPaperType(id).stiffness);
  it('knows its paper: construction paper and card are ordinary, printer paper thin, grey board thick', () => {
    expect(felt('construction')).toBe(0);
    expect(felt('cardstock')).toBe(0);
    expect(felt('printer')).toBeGreaterThan(0.9);
    expect(felt('greyboard')).toBe(-1);
  });
  it('keeps what it was told in its file, in a byte that was always 0, and is still a ruled one', () => {
    for (const feel of [-1, -0.37, 0, 1]) {
      const bytes = encodeSheet({ ...folded(), feel }), s = decodeSheet(bytes);
      expect(s.feel).toBe(feel);
      expect(s.ruled).toBe(true);
      expect(bytes[29]).not.toBe(0);
      expect(encodeSheet(s)).toEqual(bytes);
    }
  });
  it('has wide facets on thick paper', () => {
    const edges = (feel: number) => {
      const s = { ...folded(), feel }, n = s.mat.length / 2;
      return facetsOf(s, Float64Array.from({ length: n }, (_, i) => s.mat[i * 2] + s.w / 2), Float64Array.from({ length: n }, (_, i) => s.h / 2 - s.mat[i * 2 + 1])).edges.length;
    };
    expect(edges(0)).toBeGreaterThan(edges(-1));
  });
  it('bakes to numbers everywhere, the same every time, and no lower than the table', () => {
    for (const feel of [-1, 0, 1]) {
      const map = bakeSheet({ ...folded(), feel }, 3);
      expect(map.data.every(Number.isFinite)).toBe(true);
      expect(sum(bakeSheet({ ...folded(), feel }, 3).data)).toBe(sum(map.data));
      expect(map.data.filter((_, i) => i % 4 === 2).every((v) => v > -0.001)).toBe(true);
    }
  });
  it('lays a net of long straight creases over thin paper alone, the same every time', () => {
    const s = { ...folded(), feel: 1 }, n = s.mat.length / 2;
    const x = Float64Array.from({ length: n }, (_, i) => s.mat[i * 2] + s.w / 2), y = Float64Array.from({ length: n }, (_, i) => s.h / 2 - s.mat[i * 2 + 1]);
    const long = netOf(s, x, y).filter((c) => Math.hypot(c.bx - c.ax, c.by - c.ay) >= 25);
    expect(long.length).toBeGreaterThan(8);
    expect(netOf(s, x, y)).toEqual(netOf(s, x, y));
    for (const feel of [0, -1]) expect(netOf({ ...s, feel }, x, y)).toEqual([]);
  });
  it('and the net keeps the paper whole: across a crease the height does not jump', () => {
    const c = { ax: 0, ay: 0, bx: 50, by: 0, turn: 0.15, left: 5, right: 9 };
    const at = (y: number) => eachNear(c, 25, y)[0];
    expect(Math.abs(at(0.001) - at(-0.001))).toBeLessThan(0.001);
    expect(at(0)).toBeGreaterThan(0);
    expect(at(9.5)).toBe(0);
    expect(at(-9.5)).toBe(0);
  });
  it('stands higher on thick paper', () => {
    const high = (thicknessMm: number) => {
      const r = runStory({ w: 60, h: 84, seed: 5, thicknessMm, stiffness: 0.6, solid: () => 0 }, () => {}, {}, () => true);
      return r.z.reduce((p, v) => p + v, 0) / r.z.length;
    };
    expect(high(0.6)).toBeGreaterThan(1.4 * high(0.22));
  });
});
