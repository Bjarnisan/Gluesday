import { describe, expect, it } from 'vitest';
import { keptAnswers, sameQuestion } from './keptAnswers';

describe('answers kept for a test', () => {
  it('asks the real function once for each question, and hands out copies', () => {
    let asked = 0;
    const f = keptAnswers<[number[], number?], { sum: number[] }>((v, by = 1) => (asked++, { sum: v.map((x) => x * by) }), 100);
    const a = f([1, 2, 3]);
    a.sum[0] = 99;
    expect(f([1, 2, 3])).toEqual({ sum: [1, 2, 3] });
    expect(f([1, 2, 3], 2)).toEqual({ sum: [2, 4, 6] });
    expect(f([1, 2, 4])).toEqual({ sum: [1, 2, 4] });
    expect(asked).toBe(3);
  });
  it('a question that was changed afterwards is not the one that was asked', () => {
    let asked = 0;
    const f = keptAnswers((v: Float32Array) => (asked++, v[0])), v = Float32Array.of(1, 2);
    expect(f(v)).toBe(1);
    v[0] = 5;
    expect(f(v)).toBe(5);
    expect(asked).toBe(2);
  });
  it('keeps no more than it is told, the last ones', () => {
    let asked = 0;
    const f = keptAnswers((n: number) => (asked++, n), 2);
    for (const n of [1, 2, 3, 3, 2, 1]) expect(f(n)).toBe(n);
    expect(asked).toBe(4);
  });
  it('is strict about what is the same', () => {
    for (const [a, b] of [[0, -0], [1, 1 + 1e-15], [[1], [1, 2]], [{ a: 1 }, { a: 1, b: undefined }], [{ a: undefined }, { b: undefined }], [Float32Array.of(0), Float32Array.of(-0)], [Uint8Array.of(1), Int8Array.of(1)], [new Map(), new Map()], [() => 1, () => 1], ['1', 1], [null, {}]]) expect(sameQuestion(a, b)).toBe(false);
    for (const [a, b] of [[NaN, NaN], [[1, [2, { a: 'b' }]], [1, [2, { a: 'b' }]]], [Float64Array.of(1, 2), Float64Array.of(1, 2)], [undefined, undefined]]) expect(sameQuestion(a, b)).toBe(true);
  });
});
