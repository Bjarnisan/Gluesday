/** The white border of a print (build/printBorder.ts) and the coat of a glossy print by skill (raytrace/materials.ts printCoat). */
import { describe, expect, it } from 'vitest';
import { framedPrint, printBorderMm, printFrame, PRINT_BORDER_MAX_MM } from '../printBorder';
import { printCoat } from '../../raytrace/materials';
import type { SourceContext } from '../types';
import type { ImageLayer } from '../../model/types';

const layer = (more: Partial<ImageLayer> = {}, scale = 1, aspect?: number): ImageLayer => ({ transform: { x: 0, y: 0, rotation: 0, scale, ...(aspect ? { aspect } : {}) }, ...more }) as ImageLayer;
const ctx = (type: string, buildScale = 1): SourceContext => ({ pxPerMm: 10, buildScale, look: { paper: { type } } }) as unknown as SourceContext;

describe('white border of a print', () => {
  it('a card saved before has none: the picture is drawn as it was', () => {
    expect(printFrame(layer(), ctx('glossy-photo'), 400, 600)).toEqual({});
  });
  it('is only on photo paper', () => {
    for (const type of ['printer', 'cardstock', 'magazine']) expect(printFrame(layer({ printBorderMm: 4 }), ctx(type), 400, 600)).toEqual({});
    for (const type of ['glossy-photo', 'matte-photo']) expect(printFrame(layer({ printBorderMm: 4 }), ctx(type), 400, 600).frame).toEqual({ w: 400, h: 600, bx: 40, by: 40 });
  });
  it('is as wide in mm on the card however the piece is sized, stretched or built', () => {
    const l = layer({ printBorderMm: 4 }, 2, 2);
    // built at its own scale: 2x magnified on the card, so half as many build px, and across it is stretched twice more
    expect(printFrame(l, ctx('glossy-photo', 2), 4000, 4000).frame).toMatchObject({ by: 40, bx: 20 });
    expect(printFrame(layer({ printBorderMm: 4 }, 2), ctx('glossy-photo', 1), 4000, 4000).frame).toMatchObject({ by: 20 });
  });
  it('always leaves a picture', () => {
    expect(printFrame(layer({ printBorderMm: 8 }), ctx('glossy-photo'), 100, 80).frame).toMatchObject({ bx: 25, by: 20 });
  });
  it('reads only a sensible stored value', () => {
    for (const v of [undefined, null, 0, -3, NaN, '4']) expect(printBorderMm(v)).toBeUndefined();
    expect(printBorderMm(99)).toBe(PRINT_BORDER_MAX_MM);
    expect(printBorderMm(2.5)).toBe(2.5);
  });
  it('shrinks the picture by one factor about the middle, inside the white', () => {
    const calls: [string, ...number[]][] = [];
    const g = new Proxy({} as Record<string, unknown>, { get: (o, k) => (k === 'fillStyle' ? o.fillStyle : (...a: number[]) => calls.push([String(k), ...a])), set: (o, k, v) => ((o[k as string] = v), true) });
    framedPrint(g as unknown as OffscreenCanvasRenderingContext2D, { w: 400, h: 600, bx: 40, by: 40 }, 10, 20, 500, 700, [250, 250, 250]);
    expect(calls.find((c) => c[0] === 'rect')).toEqual(['rect', 30, 20, 320, 520]);
    const [, sx, sy] = calls.find((c) => c[0] === 'scale')!;
    expect(sx).toBe(sy);
    expect(sx).toBeCloseTo(520 / 600);
  });
});

describe('the coat of a glossy print by skill', () => {
  const seeds = Array.from({ length: 200 }, (_, i) => i * 7919 + 3);
  const held = (skill: number): number => seeds.filter((s) => printCoat(0.1, skill, s).smudge).length / seeds.length;
  it('finger marks: most prints at Daycare, fewer at Kindergarten, none from Weekend crafter on', () => {
    expect(held(0)).toBeGreaterThan(0.65);
    expect(held(0.25)).toBeGreaterThan(0.25);
    expect(held(0.25)).toBeLessThan(0.55);
    for (const skill of [0.5, 0.75, 1]) expect(held(skill)).toBe(0);
  });
  it('a better maker has a print that lies flatter', () => {
    const waves = [0, 0.25, 0.5, 0.75, 1].map((s) => printCoat(0.1, s, 1).waveSlope);
    expect([...waves].sort((a, b) => b - a)).toEqual(waves);
    expect(waves[4]).toBeGreaterThan(0);
  });
});
