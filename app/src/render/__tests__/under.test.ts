import { describe, expect, it } from 'vitest';
import type { RenderInput, RenderLayer } from '../contracts';
import { cutBelow, keepsUnder, sameBelow, underRoom } from '../under';

const M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** A drawn layer: `on` = the id of the layer its writing stands on. */
const rl = (id: string, o: { kind?: string; glue?: string; on?: string } = {}): RenderLayer =>
  ({
    layer: { id, kind: o.kind ?? 'shape', glue: o.glue },
    built: { pieces: [o.on ? { ink: { on: { id: o.on } } } : {}] },
    layerMatrix: [...M],
    baseHeightMm: 0,
    elevationMm: 0,
  }) as unknown as RenderLayer;

describe('sameBelow', () => {
  const a = [rl('a'), rl('b'), rl('c')];
  it('counts the layers from the bottom that did not change', () => {
    expect(sameBelow(a, [...a])).toBe(3);
    expect(sameBelow(a, [a[0], rl('x'), a[2]])).toBe(1);
    expect(sameBelow(a, a.slice(0, 2))).toBe(2);
    expect(sameBelow([], a)).toBe(0);
  });
  it('takes a new object with the same content as the same, and any change as a change', () => {
    expect(sameBelow(a, [{ ...a[0], layerMatrix: [...a[0].layerMatrix] } as unknown as RenderLayer, a[1], a[2]])).toBe(3);
    const moved = [...M];
    moved[6] = 0.001;
    for (const d of [{ layerMatrix: moved }, { baseHeightMm: 0.1 }, { elevationMm: 0.1 }, { built: { pieces: [] } }, { ownEdge: {} }, { layer: { ...a[1].layer } }])
      expect(sameBelow(a, [a[0], { ...a[1], ...d } as unknown as RenderLayer, a[2]])).toBe(1);
  });
});

describe('cutBelow', () => {
  it('keeps everything that may be kept', () => {
    expect(cutBelow([rl('a'), rl('b'), rl('c')], 2)).toBe(2);
    expect(cutBelow([rl('a')], 5)).toBe(1);
    expect(cutBelow([], 3)).toBe(0);
  });
  it('never keeps hot glue or anything over it: what is pressed on it changes it', () => {
    const l = [rl('a'), rl('g', { kind: 'glue', glue: 'hot-glue' }), rl('b'), rl('c')];
    expect(cutBelow(l, 3)).toBe(1);
    expect(cutBelow([rl('a'), rl('g', { kind: 'glue', glue: 'stick' }), rl('b')], 2)).toBe(2);
  });
  it('never keeps a piece that is written on by a layer still to be drawn', () => {
    expect(cutBelow([rl('a'), rl('b'), rl('c'), rl('w', { on: 'b' })], 3)).toBe(1);
    expect(cutBelow([rl('a'), rl('b'), rl('w', { on: 'gone' })], 2)).toBe(2);
  });
  it('never splits the entries of one layer', () => {
    expect(cutBelow([rl('a'), rl('t'), rl('t'), rl('t'), rl('b')], 3)).toBe(1);
    expect(cutBelow([rl('a'), rl('t'), rl('t'), rl('b')], 3)).toBe(3);
  });
  it('follows one bound into the next', () => {
    // the writing pulls the cut into the middle of `t`, which then goes as a whole
    expect(cutBelow([rl('a'), rl('t'), rl('t'), rl('b'), rl('w', { on: 't' })], 4)).toBe(1);
    // ... and `t` in turn is written on the piece below
    expect(cutBelow([rl('a'), rl('t', { on: 'a' }), rl('t'), rl('b')], 2)).toBe(0);
  });
});

describe('underRoom', () => {
  it('is wide, and as before on a computer with little memory', () => {
    const MB = 1024 * 1024;
    expect(underRoom(undefined)).toBe(480 * MB);
    expect(underRoom(8)).toBe(480 * MB);
    expect(underRoom(4)).toBe(196 * MB);
  });
});

describe('keepsUnder', () => {
  it('leaves a crumpled card alone', () => {
    expect(keepsUnder({ project: {} } as RenderInput)).toBe(true);
    expect(keepsUnder({ project: { crease: {} } } as unknown as RenderInput)).toBe(false);
  });
});
