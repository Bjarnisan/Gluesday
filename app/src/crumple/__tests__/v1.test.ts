/**
 * A card that was crumpled in version 1.0.0 looks today as it did then. Its file holds the sheet, not the drawing, so the drawing of that time is kept (cracksV1.ts,
 * raytrace/shape/onFoldsV1.ts). The numbers below were made with the code of 1.0.0 itself. They are never changed to fit.
 */
import { describe, expect, it } from 'vitest';
import { cracksOf, sharpen } from '../../raytrace/shape/creases';
import { bakeSheet } from '../bake';
import { decodeSheet, encodeSheet, type CreaseSheet } from '../format';
import { makeSheet } from '../sim';

const all = <T>(g: Generator<void, T>): T => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
/** Folds along every third row and column of the mesh's edges, half of the paper printed and half dyed. */
const sheet = (): CreaseSheet => {
  const s = makeSheet(60, 80, 4, 1), n = s.bend.length / 4, x = (k: number) => s.mat[s.bend[k * 4 + 2] * 2], y = (k: number) => s.mat[s.bend[k * 4 + 2] * 2 + 1];
  const sharp = Array.from({ length: n }, (_, k) => Math.abs((x(k) + 0.6 * y(k)) % 17) < 3 || Math.abs((x(k) - y(k)) % 23) < 3);
  return { ...s, z: Float32Array.from({ length: s.mat.length / 2 }, (_, i) => 3 + 2 * Math.abs(((s.mat[i * 2] + 0.6 * s.mat[i * 2 + 1] + 170) % 17) / 8.5 - 1)), peak: Float32Array.from(sharp, (v, k) => (v ? (k % 3 ? 2.2 : -1.6) : 0.2)), rest: Float32Array.from(sharp, (v) => (v ? 0.5 : 0)), core: { w: 2, h: 1, data: Uint8Array.of(1, 2) } };
};
/** What one sees of it, in twelve fields of the sheet: how steep it is, how much of the print is broken or paler in Standard, and the same in the photo. */
function look(s: CreaseSheet): number[][] {
  const m = bakeSheet(decodeSheet(encodeSheet(s)), 5), sh = all(sharpen(m, s.w / m.width, 0.7)).map, film = all(cracksOf([sh], s.w, false, false))!;
  const fields = (w: number, h: number, v: (o: number) => number): number[] => { const f = new Array<number>(12).fill(0); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) f[3 * Math.floor((4 * j) / h) + Math.floor((3 * i) / w)] += (v(4 * (j * w + i)) * 12) / (w * h); return f; };
  return [fields(m.width, m.height, (o) => Math.hypot(m.data[o], m.data[o + 1])), fields(m.width, m.height, (o) => (m.data[o + 3] < 0.1 || m.data[o + 3] > 4.5 ? 1 : 0)), fields(m.width, m.height, (o) => Math.hypot(sh.data[o], sh.data[o + 1])), fields(film.width, film.height, (o) => film.data[o + 3] / 255)];
}
const THEN: number[][] = [
  [0.1865, 0.1626, 0.1545, 0.1951, 0.2186, 0.2071, 0.1599, 0.1746, 0.1695, 0.138, 0.1376, 0.2038],
  [0.0438, 0.0504, 0.1858, 0.0299, 0.223, 0.2955, 0.0307, 0.2197, 0.258, 0.0488, 0.0857, 0.3639],
  [0.1669, 0.1475, 0.1348, 0.181, 0.1902, 0.1743, 0.1467, 0.1527, 0.1458, 0.1364, 0.1356, 0.1775],
  [0.0158, 0.0091, 0.022, 0.0081, 0.0365, 0.0322, 0.0082, 0.0261, 0.0251, 0.0152, 0.0071, 0.0353],
];

describe('creases saved by version 1.0.0', () => {
  it('are drawn as they were: slopes and cracks, in Standard and in the photo', () => {
    const now = look(sheet());
    expect(now.length).toBe(THEN.length);
    now.forEach((row, r) => row.forEach((v, i) => expect(Math.abs(v - THEN[r][i]), `row ${r}, field ${i}`).toBeLessThan(0.002 + 0.01 * THEN[r][i])));
  });
  it('and a sheet of today is not: the mark in its file is kept', () => {
    const s = { ...sheet(), ruled: true }, bytes = encodeSheet(s);
    expect(decodeSheet(bytes).ruled).toBe(true);
    expect('ruled' in decodeSheet(encodeSheet(sheet()))).toBe(false);
    expect(bakeSheet(sheet(), 5).bits).toBeUndefined();
    expect(bakeSheet(s, 5).bits!.length).toBeGreaterThan(0);
    // (nothing else in the file is different: version 1.0.0 can read it too)
    expect(encodeSheet(sheet()).filter((v, i) => v !== bytes[i]).length).toBe(1);
  });
});
