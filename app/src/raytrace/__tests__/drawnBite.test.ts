/** A drawing with a bite in a photo: its strokes ask the bumps of the photo's own paper (matter/grip.ts), and a felt pen also where wax lies under it. */
import { describe, expect, it } from 'vitest';
import { packStroke } from '../../build/drawing';
import type { Grip } from '../../build/marks/bite';
import { createProject, createTextLayer } from '../../model/factory';
import type { TextLayer } from '../../model/types';
import type { Ink3D } from '../../three/scene3d';
import { inkFilm } from '../films';
import { traceWgsl } from '../shaders';
import { needsOfCard } from '../photo/needs';

const W = 12, H = 6;
function ink(tool: Grip['tool'], wax?: number): Ink3D {
  const n = W * H, grip: Grip = { tool, rgba: new Uint8ClampedArray(n * 4).fill(120), press: new Uint8ClampedArray(n).fill(200), ...(wax === undefined ? {} : { wax: new Uint8ClampedArray(n).map((_, i) => (i % W < W / 2 ? wax : 0)) }) };
  return { piece: { width: W, height: H, albedo: { width: W, height: H, data: new Uint8ClampedArray(n * 4) }, ink: { multiply: tool === 'felt', map: new Uint8ClampedArray(n * 4), grip, over: [] } }, toUv: [1, 0, 0, 1, 0, 0], under: [0.9, 0.9, 0.9], opacity: 1 } as unknown as Ink3D;
}
/** A channel of the skin in the left and in the right half of the film. */
const halves = (q: Ink3D, c: number): [number, number] => { const s = inkFilm(q, true)!.skin!, at = (x: number): number => s.data[(Math.floor(s.height / 2) * s.width + x) * 4 + c]; return [at(3), at(s.width - 4)]; };

describe('a drawing in a photo', () => {
  it('is a film that asks its sheet', () => {
    for (const tool of ['crayon', 'pencil', 'felt'] as const) expect(inkFilm(ink(tool), true)!.grip).toBe(tool);
  });
  it('of a felt pen it says where wax lies, and how hard that was borne down', () => {
    const [on, off] = halves(ink('felt', 180), 1), [more] = halves(ink('felt', 250), 1);
    expect(off).toBe(0);
    expect(on).toBeGreaterThan(100);
    expect(more).toBeGreaterThan(on);
    expect(halves(ink('felt'), 1)).toEqual([0, 0]);
  });
  it('the shader has the words for it only when a stroke needs them', () => {
    // (without the marks of hands, which take hold of the paper as well)
    const card = (bite: boolean) => { const p = { ...createProject({ name: 'T' }), markedAs: undefined }, l = createTextLayer(p, ' '), s = packStroke('felt', '#222222', 1.5, [[0, 0], [9, 0]], 0.5, 1); if (!bite) delete s.bite; l.written = { v: 1, tool: 'felt', strokes: [s] } as TextLayer['written']; p.layers = [l]; return needsOfCard(p); };
    expect([card(true).has('grip'), card(false).has('grip')]).toEqual([true, false]);
    expect(traceWgsl('photo', card(true))).toContain('held *= gripOnWax(');
    expect(traceWgsl('photo', card(false))).not.toContain('gripOnWax');
  });
});
