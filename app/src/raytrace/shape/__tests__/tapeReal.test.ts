/** What a photo adds to a painted strip of tape: a clear one gets its edge, duct tape its soft shine. The outline stays. */
import { describe, expect, it } from 'vitest';
import { FILM_CELLS, type RtFilm } from '../../films';
import { skinTexel } from '../../skin';
import { realTape } from '../tapeReal';

/** 20 mm across at 10 px per mm; the strip covers the middle: x 2..17 mm, y 2..17 mm. */
const S = 200, A = 20, B = 180;
function strip(alpha: number): RtFilm {
  const data = new Uint8Array(4 * S * S), skin = new Uint8Array(4 * S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = 4 * (y * S + x), on = x >= A && x < B && y >= A && y < B;
    if (on) data.set([x % 4 < 2 ? 90 : 60, 70, 70, alpha], i);
    skinTexel(skin, i, 0, 0, on ? 1 : 0, 0.04);
  }
  return { tex: { width: S, height: S, data }, skin: { width: S, height: S, data: skin }, crop: [0, 0, 1, 1], cells: new Uint8Array(FILM_CELLS ** 2) };
}
const px = (d: Uint8Array | Uint8ClampedArray, x: number, y: number): number[] => Array.from(d.subarray(4 * (y * S + x), 4 * (y * S + x) + 4));
const outline = (f: RtFilm): boolean[] => Array.from({ length: S * S }, (_, i) => f.tex.data[4 * i + 3] > 0);

describe('tape as a photo sees it', () => {
  it('gives clear tape an edge that leans outwards, and leaves its middle alone', () => {
    const was = strip(20), now = realTape(was, 'clear', 20, 1);
    expect(outline(now)).toEqual(outline(was));
    expect(px(now.tex.data, 100, 100)).toEqual(px(was.tex.data, 100, 100));
    expect(px(now.tex.data, A, 100)[3]).toBeGreaterThan(70);
    const flat = px(was.skin!.data, 100, 100)[0];
    expect(px(now.skin!.data, A, 100)[0]).toBeLessThan(flat);
    expect(px(now.skin!.data, B - 1, 100)[0]).toBeGreaterThan(flat);
  });
  it('makes the shine of duct tape uneven, within the same outline, the same each time', () => {
    const was = strip(255), now = realTape(was, 'duct', 20, 1);
    expect(outline(now)).toEqual(outline(was));
    const lean = new Set(Array.from({ length: 30 }, (_, k) => px(now.skin!.data, 25 + 5 * k, 100)[0]));
    expect(lean.size).toBeGreaterThan(3);
    // (ruled threads: every fourth texel along a row was the same, now they wander)
    expect(Array.from({ length: 36 }, (_, k) => px(now.tex.data, 24 + 4 * k, 100)[0]).every((v, _, all) => v === all[0])).toBe(false);
    expect(realTape(strip(255), 'duct', 20, 1).tex.data).toEqual(now.tex.data);
  });
  it('leaves other tape as it is', () => {
    const f = strip(255);
    expect(realTape(f, 'washi', 20, 1)).toBe(f);
  });
});
