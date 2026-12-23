/** How a torn sheet lies in a photo (life.ts): flat for some mm of its tear, off the ground by some tenths at others, and it slopes there instead of curling. */
import { describe, expect, it } from 'vitest';
import type { BuiltPiece } from '../../../build/types';
import { getPaperType } from '../../../model/papers';
import type { PaperTypeId } from '../../../model/types';
import { LIFE } from '../life';
import { layerGone } from '../tear';

const PX = 4, W = 90, H = 60, PAD = 6;
/** A piece of 78 x 48 mm in its frame, stuck down all over. */
function sheet(type: PaperTypeId, tool: 'torn' | 'laser', skill: number, seed = 7): BuiltPiece {
  const width = W * PX, height = H * PX, fields = new Float32Array(4 * width * height), glue = new Uint8ClampedArray(4 * width * height).fill(255);
  for (let y = 0, k = 0; y < height; y++) for (let x = 0; x < width; x++, k += 4) fields[k] = Math.max(-PAD * PX, Math.min(9 * PX, Math.min(x + 0.5, y + 0.5, width - x - 0.5, height - y - 0.5) - PAD * PX));
  return { key: 'k', seed, width, height, pad: PAD * PX, x: 0, y: 0, fields, glue, rings: [], paper: getPaperType(type), look: { cut: { tool, skill, seed: 7 }, paper: { type }, glue: { type: 'glue-stick', amount: 0.6, mess: 0, lift: 0.1 } } } as unknown as BuiltPiece;
}
/** What the tear adds to the height, mm, `inMm` in from the outline, once round. */
function lifted(type: PaperTypeId, skill: number, seed = 7): (inMm: number) => number[] {
  const [torn, clean] = (['torn', 'laser'] as const).map((tool) => LIFE.piece(sheet(type, tool, skill, seed), { mm: 1 / PX, skill, grain: 0, spacing: 0.25 }) as unknown as (u: number, v: number, edgeMm: number) => number);
  return (inMm) => {
    const a = PAD + inMm, out: number[] = [], see = (u: number, v: number): void => void out.push(torn(u, -v, inMm) - clean(u, -v, inMm));
    for (let u = a; u < W - a; u++) see(u, a);
    for (let v = a; v < H - a; v++) see(W - a, v);
    for (let u = W - a; u > a; u--) see(u, H - a);
    for (let v = H - a; v > a; v--) see(a, v);
    return out;
  };
}
const longest = (v: number[], yes: (x: number) => boolean): number => v.reduce(([most, now], x) => (yes(x) ? [Math.max(most, now + 1), now + 1] : [most, 0]), [0, 0])[0];

describe('a torn sheet in a photo', () => {
  it('lies flat along some mm of its tear and stands off by some tenths of a mm along others', () => {
    const edge = lifted('printer', 0.5)(0.4), flat = edge.filter((z) => z < 0.06).length / edge.length;
    expect(flat).toBeGreaterThan(0.15);
    expect(flat).toBeLessThan(0.75);
    expect(longest(edge, (z) => z < 0.06)).toBeGreaterThanOrEqual(4);
    expect(longest(edge, (z) => z > 0.25)).toBeGreaterThanOrEqual(4);
    expect(Math.max(...edge)).toBeGreaterThan(0.4);
    expect(Math.max(...edge)).toBeLessThan(1.1);
  });

  it('stands off in few places and lies down between them, more on one sheet than on another', () => {
    const down = (skill: number): number[] => Array.from({ length: 16 }, (_, i) => { const edge = lifted('printer', skill, 7919 * i + 3)(0.4); return edge.filter((z) => z < 0.1).length / edge.length; }).sort((a, b) => a - b);
    const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length, week = down(0.5);
    expect(mean(week)).toBeGreaterThan(0.45);
    expect(week[13] - week[2]).toBeGreaterThan(0.15);
    // a child's sheet stands off in more places than a Master's
    expect(mean(down(0))).toBeLessThan(mean(down(0.75)) - 0.05);
  });

  it('has a faint second step inside a wide white band, in patches, and none in a narrow one', () => {
    const at = (gap: number): number[] => Array.from({ length: 400 }, (_, i) => layerGone(0.5 * i, -7, 0.1 * gap, gap, 7)), wide = at(2), there = wide.filter((x) => x > 0.05).length / wide.length;
    expect(there).toBeGreaterThan(0.15);
    expect(there).toBeLessThan(0.75);
    expect(Math.max(...at(0.5))).toBe(0);
  });

  it('slopes gently from there: the face gets no shine beside the tear, as a curled one would', () => {
    const at = lifted('printer', 0.5), near = at(2), far = at(6);
    // (both walks have a point every mm; the inner one is shorter: only its first side is compared)
    for (let i = 0; i < 60; i++) expect(Math.abs(near[i + 4] - far[i])).toBeLessThan(4 * 0.09);
    expect(Math.max(...at(23))).toBeLessThan(0.05);
  });

  it('stands lower the limper the paper, and lies as it always did from a perfect hand', () => {
    const most = (type: PaperTypeId, skill: number): number => Math.max(...lifted(type, skill)(0.4).map(Math.abs));
    expect(most('magazine', 0.5)).toBeLessThan(0.65 * most('printer', 0.5));
    expect(most('printer', 0)).toBeGreaterThan(most('printer', 0.75));
    expect(most('printer', 1)).toBeLessThan(1e-6);
  });
});
