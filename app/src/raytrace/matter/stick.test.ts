import { describe, expect, it } from 'vitest';
import type { RtFilm } from '../films';
import { driedStick } from './stick';

/** Four texels: nothing, a thin smear, a full one, a crumb. */
const film = (): RtFilm => ({
  tex: { width: 4, height: 1, data: Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 20, 8, 8, 6, 51, 190, 188, 180, 150]) },
  skin: { width: 4, height: 1, data: Uint8Array.from([188, 188, 0, 255, 188, 188, 40, 64, 190, 186, 80, 64, 188, 188, 188, 60]) },
  crop: [0, 0, 1, 1], cells: new Uint8Array(1),
});

describe('dried glue stick', () => {
  const from = film(), dry = driedStick(from), px = (i: number): number[] => [...dry.tex.data.slice(4 * i, 4 * i + 4)];
  it('is nearly clear where it was damp: much less dark, a thin pale veil', () => {
    expect(px(0)).toEqual([0, 0, 0, 0]);
    expect(px(2)[3]).toBeLessThan(0.45 * 51);
    expect(px(1)[3]).toBeLessThan(px(2)[3]);
    expect(px(2)[0]).toBeGreaterThan(8);
    expect(px(2)[0]).toBeGreaterThan(px(2)[2]);
  });
  it('keeps its crumbs', () => {
    expect(px(3)).toEqual([190, 188, 180, 150]);
  });
  it('shines more than the app paints it, never more than clear plastic, and leans as it did', () => {
    const s = dry.skin!.data;
    expect(s[2]).toBe(0);
    expect(s[10]).toBeGreaterThan(80);
    expect(s[14]).toBeLessThanOrEqual(188);
    expect([s[8], s[9], s[11]]).toEqual([190, 186, 64]);
  });
  it('is made once for a film and leaves that one as it was', () => {
    expect(driedStick(from)).toBe(dry);
    expect(from.tex.data).toEqual(film().tex.data);
  });
});
