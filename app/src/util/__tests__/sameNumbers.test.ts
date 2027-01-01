/** The quick look at long rows of numbers (sameNumbers.ts) says yes only where vitest would, and nothing else. */
import { describe, expect, it } from 'vitest';
import { sameNumbers } from './sameNumbers';

const row = (n = 200, f = (i: number): number => i / 7): number[] => Array.from({ length: n }, (_, i) => f(i));

describe('the quick look at long rows of numbers', () => {
  it('says yes to the same numbers, in a list or a typed one', () => {
    expect(sameNumbers(row(), row())).toBe(true);
    expect(sameNumbers(Float32Array.from(row()), Float32Array.from(row()))).toBe(true);
    expect(sameNumbers(row(200, () => NaN), row(200, () => NaN))).toBe(true);
  });
  it('says nothing about anything else: one number off, 0 and -0, another length or kind, short, or not numbers', () => {
    const off = row();
    off[199] += 1e-9;
    for (const [a, b] of [[row(), off], [row(200, () => 0), row(200, () => -0)], [row(), row(201)], [row(), Float32Array.from(row())], [Uint8Array.from(row()), Uint8ClampedArray.from(row())], [row(9), row(9)], [Array(200), Array(200)], [row().map(String), row().map(String)], [row(), null], [{}, {}]])
      expect(sameNumbers(a, b)).toBeUndefined();
  });
  it('is asked by every test, inside of things too, and what differs still fails', () => {
    const off = row();
    off[100] = -1;
    expect({ a: row() }).toEqual({ a: row() });
    expect(row()).not.toEqual(off);
    expect({ a: [row()] }).not.toEqual({ a: [off] });
    expect(() => expect(row()).toEqual(off)).toThrow(/expected/);
    expect(() => expect(row(200, () => 0)).toEqual(row(200, () => -0))).toThrow();
  });
});
