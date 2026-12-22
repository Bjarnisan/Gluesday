/** The kept pictures of three/render/flat.ts: one painted while the full piece program was still compiling must not stay. */
import { describe, expect, it, vi } from 'vitest';
import type { GLKit } from '../../render/glkit';
import type { RenderInput } from '../../render/contracts';
import { FlatPainter } from '../../three/render/flat';
import type { Scene3D } from '../../three/scene3d';

describe('FlatPainter', () => {
  it('paints again when the full piece program is there, and only then', () => {
    let there = false;
    const kit = { isReady: (n: string) => n !== 'render-piece-full' || there, gl: { deleteFramebuffer: vi.fn(), deleteTexture: vi.fn() } } as unknown as GLKit;
    const flats = new FlatPainter(kit, vi.fn(), vi.fn());
    const paint = vi.fn(() => ({ tex: {}, fbo: {}, bytes: 1 }));
    Object.assign(flats, { paint });
    const layer = { id: 'a' };
    const scene = { sheets: [{ id: 'a#flat', layerId: 'a', castsShadow: true, material: { decal: { what: 'flat', rect: [0, 0, 10, 10] } } }] } as unknown as Scene3D;
    const input = { layers: [{ layer, built: null, layerMatrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] }], project: { lighting: {}, background: { color: '#fff', paper: { type: 'cardstock' } } }, style: {} } as unknown as RenderInput;
    const sync = () => flats.sync(scene, input, 6, new Map());
    sync();
    sync();
    expect(paint).toHaveBeenCalledTimes(1);
    there = true;
    sync();
    sync();
    expect(paint).toHaveBeenCalledTimes(2);
  });
});