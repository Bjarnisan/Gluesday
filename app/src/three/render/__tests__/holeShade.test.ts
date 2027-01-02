/** What is laid over the bent rims of holes (scene3d/bentRims.ts): after its own sheets, before those above it, and along with the piece a hand holds. */
import { describe, expect, it } from 'vitest';
import type { RimsOn } from '../../scene3d/bentRims';
import type { Scene3D } from '../../scene3d/types';
import type { Held } from '../sheets';
import { HoleShade } from '../holeShade';

const rims = (of: string, on: string, grey = false): RimsOn => ({
  of, on, light: { position: new Float32Array(9), half: new Float32Array(9).fill(0.5), index: new Uint32Array([0, 1, 2]) },
  graphite: grey ? [{ position: new Float32Array(9), normal: new Float32Array(9), uv: new Float32Array(6), index: new Uint32Array([0, 1, 2]), picture: { width: 1, height: 1, data: new Uint8Array([9, 9, 9, 128]) } }] : [],
});
const scene = (...all: RimsOn[]): Scene3D => ({ sheets: ['card', 'a', 'b'].map((id) => ({ id })), rims: all }) as unknown as Scene3D;

describe('what lies on bent rims', () => {
  it('is drawn after its own sheets and under the next, graphite before the light on it', () => {
    const h = new HoleShade(), s = scene(rims('card', 'card', true), rims('a', 'a'));
    expect(h.sync(null, s)).toBe(true);
    const at = h.onPaper.children.map((m) => m.renderOrder);
    expect(at).toHaveLength(3);
    expect(at[0]).toBeGreaterThan(0.9);
    expect(at[1]).toBeGreaterThan(at[0]);
    expect(at[1]).toBeLessThan(1);
    expect(at[2]).toBeGreaterThan(1.9);
    expect(at[2]).toBeLessThan(2);
    // (the same again: nothing is made anew, and the light sum of the picture goes on)
    const had = [...h.onPaper.children];
    expect(h.sync(null, s)).toBe(false);
    expect(h.onPaper.children).toEqual(had);
    expect(h.sync(null, scene())).toBe(true);
    expect(h.onPaper.children).toHaveLength(0);
  });
  it('goes along with a piece in the hand, and comes back', () => {
    const h = new HoleShade(), s = scene(rims('card', 'card'), rims('a', 'a')), held: Held = { key: 'x', shapes: new Map(), moved: new Map([['a', [0, 1, -1, 0, 5, -7]]]), lift: 2 };
    h.sync(null, s, held);
    const [card, a] = h.onPaper.children, at = (m: typeof a): number[] => { const e = m.matrix.elements; return [e[0], e[1], e[4], e[5], e[12], e[13], e[14]]; };
    expect(at(a)).toEqual([0, 1, -1, 0, 5, -7, 2]);
    expect(at(card)).toEqual([1, 0, 0, 1, 0, 0, 0]);
    h.sync(null, s);
    expect(at(a)).toEqual([1, 0, 0, 1, 0, 0, 0]);
  });
});
