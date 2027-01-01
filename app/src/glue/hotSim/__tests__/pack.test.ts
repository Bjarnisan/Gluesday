/** Pressed glue is kept packed (../pack.ts): the same to the bit when it is asked for, and small. */
import { describe, expect, it } from 'vitest';
import { bytesOf } from '../kept';
import { overGroup } from '../over';
import { packGroup, packWords, unpackGroup, unpackWords } from '../pack';
import { pressGroup, type PressedGroup } from '../pressed';
import { solveStrokeQuick, strokeJob } from '../stroke';

const bits = (g: PressedGroup) => [g.part.shape.height, g.under.gap, ...(g.over ? [g.over.top, g.over.base, g.over.ground] : [])].map((a) => Array.from(new Uint32Array(a.buffer, a.byteOffset, a.length)));
const piece = (x0: number, y0: number, x1: number, y1: number) => ({ rings: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]] as [number, number][][], pressing: 0.5, mm: 0.3, thick: 0.3, raise: 0 });
const { job, ox, oy } = strokeJob([[24, 24], [50, 26], [70, 24]], 4, 0.5, 5), shape = solveStrokeQuick(job), part = { shape, x: ox + shape.x0, y: oy + shape.y0 };

describe('pressed glue, packed', () => {
  it('any numbers come back as they were: runs, single ones, -0 and what is no number', () => {
    const f = Float32Array.from([0, 0, 0, 0, 0, -0, 1.5, 1.5, NaN, NaN, NaN, NaN, NaN, 3, 4, 5, 5, 5, 5, 0]), a = new Uint32Array(f.buffer);
    for (const v of [a, a.subarray(0, 5), a.subarray(5, 7), new Uint32Array(0)]) expect(Array.from(unpackWords(packWords(v), v.length))).toEqual(Array.from(v));
  });
  it.each([
    ['a piece pressed onto it on level card', pressGroup([part], [piece(40, 18, 56, 30)], 0, 0, 94, 50, 0.5, 5)],
    ['over the edge of a sheet, a piece on it', overGroup({ over: true, parts: [part], strokes: [{ pts: [[24, 24], [50, 26], [70, 24]], widthMm: 4, skill: 0.5 }], pieces: [piece(10, 10, 45, 40)], ox: 0, oy: 0, wMm: 94, hMm: 50, above: { pieces: [piece(50, 18, 62, 30)], skill: 0.5, seed: 5 } })],
  ])('%s: the same to the bit, in a fifth of the room or less', (_, g) => {
    const packed = packGroup(g), back = unpackGroup(packed);
    expect(bits(back)).toEqual(bits(g));
    expect(back).toEqual(g);
    expect(bytesOf(packed)).toBeLessThan(bytesOf(g) / 5);
  });
});
