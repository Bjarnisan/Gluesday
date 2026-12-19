import { describe, expect, it } from 'vitest';
import { GLITTER_SLOTS_FS, GLITTER_SLOTS_VS } from '../render/shaders';
import { GLITTER_SHEEN, hexRgb, latticeSalt, occupiedBox, presenceTexels, sheenOf, sizeClass, STAT_BELOW_PX, toLinear } from '../render/look';
import { glueProgramList } from '../../glue/gluePass';

describe('glitter render look helpers', () => {
  it('finds the occupied box of a lattice, or null when empty', () => {
    const w = 8;
    const h = 6;
    const d = new Uint8Array(w * h);
    expect(occupiedBox(d, w, h)).toBeNull();
    d[2 * w + 3] = 1;
    d[4 * w + 6] = 5;
    expect(occupiedBox(d, w, h)).toEqual([3, 2, 7, 5]);
  });

  it('gives every ink valid sRGB hex colours', () => {
    for (const [ink, s] of Object.entries(GLITTER_SHEEN)) {
      for (const hex of [s.glint, s.body]) {
        expect(hex, ink).toMatch(/^#[0-9a-f]{6}$/i);
        expect(hexRgb(hex).every((c) => c >= 0 && c <= 1)).toBe(true);
      }
    }
    expect(sheenOf('gold').glint).toBe(GLITTER_SHEEN.gold.glint);
  });

  it('keeps the size class and salt stable and in range', () => {
    expect(sizeClass(0.2)).toBeCloseTo(0, 5);
    expect(sizeClass(1.0)).toBeCloseTo(1, 5);
    const a = latticeSalt('asset-a', 'gold|0.2');
    expect(a).toBe(latticeSalt('asset-a', 'gold|0.2'));
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(4096);
    expect(latticeSalt('asset-b', 'gold|0.2')).not.toBe(a);
  });

  it('builds RG8 texels: the slot byte and a presence byte', () => {
    const t = presenceTexels(new Uint8Array([0, 1, 12]), 3);
    expect(Array.from(t)).toEqual([0, 0, 1, 255, 12, 255]);
  });

  it('linearises like the glue pass (2.2 power)', () => {
    expect(toLinear(0)).toBe(0);
    expect(toLinear(1)).toBeCloseTo(1, 6);
    expect(toLinear(0.5)).toBeCloseTo(Math.pow(0.5, 2.2), 6);
    expect(STAT_BELOW_PX).toBeGreaterThan(1);
  });
});

describe('glitter-slots program', () => {
  it('reads the lattice with texelFetch from a sampler2D, never a usampler2D', () => {
    expect(GLITTER_SLOTS_FS).toContain('texelFetch(u_lat');
    expect(GLITTER_SLOTS_FS).toContain('sampler2D u_lat');
    expect(GLITTER_SLOTS_FS).not.toContain('usampler2D');
    expect(GLITTER_SLOTS_VS).toContain('u_box');
  });

  it('is registered in the glue warm-up list', () => {
    const entry = glueProgramList().find((p) => p[0] === 'glitter-slots');
    expect(entry).toBeDefined();
    expect(entry![1]).toBe(GLITTER_SLOTS_VS);
    expect(entry![2]).toBe(GLITTER_SLOTS_FS);
  });
});
