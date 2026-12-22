/**
 * The shadow of a loose piece starts where the paper touches (shadowMap.ts, shaders/shadow.ts), and tape holds loose paper down
 * (tapePress.ts).
 */
import { describe, expect, it } from 'vitest';
import { shadowMap } from '../shadowMap';
import { HELD_LIFT_MM, tapePressedTop } from '../tapePress';
import { SHADOW_FS } from '../shaders/shadow';
import type { RenderLayer } from '../contracts';

const W = 120, H = 80, PAD = 32;
/** A sheet from x 20 to 100, y 20 to 60; its right end stands up. Beyond the outline the lift field says 1 everywhere, as the real one does. */
function sheet(lift: (x: number) => number): Float32Array {
  const f = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = Math.min(x + 0.5 - 20, 100 - x - 0.5, y + 0.5 - 20, 60 - y - 0.5);
      f[4 * (y * W + x)] = d;
      f[4 * (y * W + x) + 3] = d > 0 ? lift(x) : 1;
    }
  return f;
}
const rise = (x: number) => 0.8 * Math.max(0, (x - 60) / 40);
const at = (m: { data: Uint8Array }, x: number, y: number, ch: number) => m.data[((y + PAD) * (W + 2 * PAD) + x + PAD) * 2 + ch] / 255;

describe('the lift a cast shadow reads', () => {
  const m = shadowMap(sheet(rise), W, H, PAD, 8);
  it('beside an edge that lies down it is low, whatever the field says out there', () => {
    for (const x of [18, 10, 0, -20]) expect(at(m, x, 40, 1)).toBeLessThan(0.03);
  });
  it('beside an edge that stands up it is as high as that edge', () => {
    const edge = at(m, 98, 40, 1);
    expect(edge).toBeGreaterThan(0.6);
    for (const x of [102, 110, 125]) expect(Math.abs(at(m, x, 40, 1) - edge)).toBeLessThan(0.1);
  });
  it('keeps the coverage, and the highest point is one of the paper', () => {
    expect(at(m, 60, 40, 0)).toBe(1);
    expect(at(m, 10, 40, 0)).toBe(0);
    expect(m.liftTop).toBeGreaterThan(0.6);
    expect(m.liftTop).toBeLessThanOrEqual(0.8);
  });
  it('a flat sheet has no lift at all, also beyond its outline', () => {
    const flat = shadowMap(sheet(() => 0), W, H, PAD, 8);
    expect(flat.liftTop).toBe(0);
    expect(Math.max(...flat.data.filter((_, i) => i % 2 === 1))).toBe(0);
  });
});

/** The search of shaders/shadow.ts in one dimension: is the ray from x (on the card) towards the lamp stopped by the sheet? */
function shaded(m: { data: Uint8Array; liftTop: number }, x: number, reach: number, base: number): boolean {
  const g = (p: number) => { const i = Math.min(W + PAD - 1, Math.max(-PAD, Math.round(p))); return [at(m, i, 40, 0), at(m, i, 40, 1)]; };
  const top = 1.01 * m.liftTop, dr = top / 8;
  let a = g(x + reach * base), best = -1;
  for (let i = 1; i < 9; i++) {
    const b = g(x + reach * (base + dr * i)); b[1] -= dr * i;
    if (a[1] >= 0 && b[1] < 0) best = Math.max(best, a[0] + (b[0] - a[0]) * (a[1] / (a[1] - b[1])));
    a = b;
  }
  return best > 0.5;
}

describe('where the shadow falls', () => {
  // the lamp stands to the left, so the ray from a point on the card goes left (texels per unit of lift)
  it('runs unbroken from the edge that stands up', () => {
    const m = shadowMap(sheet(rise), W, H, PAD, 8);
    for (let x = 101; x < 112; x++) expect(shaded(m, x, -20, 0.02), `x ${x}`).toBe(true);
    for (let x = 122; x < 130; x++) expect(shaded(m, x, -20, 0.02), `x ${x}`).toBe(false);
  });
  it('beside the edge that lies down there is none', () => {
    const m = shadowMap(sheet((x) => 0.8 * Math.max(0, (60 - x) / 40)), W, H, PAD, 8);
    for (let x = 104; x < 125; x++) expect(shaded(m, x, -20, 0.02), `x ${x}`).toBe(false);
  });
  it('the shader follows the ray and asks for the crossing', () => {
    expect(SHADOW_FS).toContain('a.y >= 0.0 && b.y < 0.0');
    expect(SHADOW_FS).toContain('u_liftTop');
  });
});

describe('paper under tape', () => {
  const I = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]) as unknown as RenderLayer['layerMatrix'];
  const piece = (x: number, elevationMm = 0) => ({ x, y: 0, width: 100, height: 100, elevationMm, look: { paper: {} }, paper: { thicknessMm: 0.2 } });
  const layer = (kind: string, pieces: unknown[] | null, extra = {}) => ({ layer: { kind, ...extra }, built: pieces && { pieces }, baseHeightMm: 0.1, elevationMm: 0, layerMatrix: I }) as unknown as RenderLayer;
  const tape = layer('tape', null, { lengthMm: 20, widthMm: 10 }); // 10 px per mm, round the origin: x -100 to 100
  it('is held to its own height and a little', () => {
    expect(tapePressedTop([layer('shape', [piece(0)]), tape], tape, 0.3, 10)).toBeCloseTo(0.3 + 0.1 + 0.2 + HELD_LIFT_MM, 9);
  });
  it('counts only what lies under the strip and was there before it', () => {
    expect(tapePressedTop([layer('shape', [piece(500, 5)]), tape, layer('shape', [piece(0, 5)])], tape, 0.3, 10)).toBeCloseTo(0.3 + HELD_LIFT_MM, 9);
  });
  it('a piece on foam stays up', () => {
    expect(tapePressedTop([layer('shape', [piece(0, 2)]), tape], tape, 0.3, 10)).toBeGreaterThan(2.5);
  });
  it('a button is not pressed flat', () => {
    expect(tapePressedTop([layer('craft', null), tape], tape, 0.3, 10)).toBe(Infinity);
  });
});
