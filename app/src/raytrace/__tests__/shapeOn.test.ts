import { describe, expect, it } from 'vitest';
import type { CreaseMap } from '../../crumple/bake';
import { finish } from '../../util/steps';
import type { RtMesh } from '../scene';
import { srgbToLinear } from '../../three/scene3d';
import { brokenColour, cracksOf, openedFibres, paler, sharpen } from '../shape/creases';
import { traceWgsl } from '../shaders';
import { lifted, pressed } from '../shape/onGlue';

/** A flat square of n x n cells, `mm` wide, at height z(x, y). */
function sheet(mm: number, n: number, z: (x: number, y: number) => number): RtMesh {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i / n) * mm, y = (j / n) * mm; positions.push(x, y, z(x, y)); normals.push(0, 0, 1); uvs.push(1, 1); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; indices.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), indices: Uint32Array.from(indices), material: 0 };
}

describe('a crumpled card in a final picture', () => {
  // one straight fold, a roof 40 mm wide: slopes say +-0.4, the height was blunted
  const W = 200, H = 60, mm = 0.2, slope = 0.4;
  const data = new Float32Array(W * H * 4), roof = (x: number): number => slope * (20 - Math.abs(x - 20));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = (x + 0.5) * mm, o = 4 * (y * W + x);
    data[o] = X < 20 ? slope : -slope;
    data[o + 2] = Math.min(roof(X), roof(20) - 0.5);
    data[o + 3] = 4;
  }
  const map: CreaseMap = { width: W, height: H, data };
  const made = finish(sharpen(map, mm)), at = (x: number, k = 2) => made.map.data[4 * (30 * W + x) + k];

  it('gets the fold its slopes speak of', () => {
    const left = (at(98) - at(94)) / (4 * mm), right = (at(105) - at(101)) / (4 * mm);
    expect(left).toBeGreaterThan(0.3);
    expect(right).toBeLessThan(-0.3);
  });
  it('stands as high as before, and leaves the baked map alone', () => {
    let far = 0;
    for (let x = 0; x < W; x++) far = Math.max(far, Math.abs(at(x) - data[4 * (30 * W + x) + 2]));
    expect(far).toBeLessThan(0.6);
    expect(data[4 * (30 * W + 100) + 2]).toBeCloseTo(roof(20) - 0.5, 3);
  });
  /** A line of `kind` (1 broken print, 2 only paler) and half so wide, from (20, y0) to (20, y1). */
  const bit = (y0: number, y1: number, kind: number, half = 0.1): number[] => [20, y0, half, 20, y1, half, kind];
  it('a hair in the print is there in full, however coarse the map: as wide as it was, white over print and paler over dyed paper', () => {
    // (what went wrong once: read from the map it was gone half of the way, and the rest looked like confetti)
    const h = H * mm, bits = Float32Array.from([...bit(0, h / 2, 1, 0.05), ...bit(h / 2, h, 2, 0.05)]), sharp = finish(sharpen({ ...map, data: data.slice(), bits }, mm)).map;
    expect(sharp.bits).toEqual(bits);
    const film = finish(cracksOf([sharp], W * mm, false, false))!, px = (W * mm) / film.width, rows = [0, 0], white = [0, 0];
    let beside = 0;
    for (let y = 0; y < film.height; y++) {
      let most = 0, sum = 0;
      for (let x = 0; x < film.width; x++) { const o = 4 * (y * film.width + x); most = Math.max(most, film.data[o + 3]); sum += film.data[o + 3] / 255; if (Math.abs((x + 0.5) * px - 20) > 0.6) beside = Math.max(beside, film.data[o + 3]); }
      const half = y < film.height / 2 ? 0 : 1;
      rows[half] += most > 40 ? 1 : 0;
      white[half] += sum * px;
    }
    expect(beside).toBe(0);
    for (const half of [0, 1]) {
      expect(rows[half] / (film.height / 2)).toBeGreaterThan(0.75); // (chipped, so not quite everywhere)
      expect(white[half] / (film.height / 2)).toBeGreaterThan(0.05);
      expect(white[half] / (film.height / 2)).toBeLessThan(0.2);
    }
  });
  it('a plain piece breaks in its own colour, a little paler: never the white of the stock it was made of', () => {
    const green = [0.028, 0.147, 0.06], white = [0.96, 0.95, 0.91], c = brokenColour({ ownColour: true, faceColor: white, coreColor: green } as { ownColour: boolean; coreColor: number[] });
    // (less than in a fold that was pressed and pulled apart again, and far from white)
    for (let i = 0; i < 3; i++) { expect(c[i]).toBeGreaterThan(1.1 * green[i]); expect(c[i]).toBeLessThan(openedFibres(green)[i]); expect(c[i]).toBeLessThan(0.45); }
    expect(c[1]).toBeGreaterThan(1.5 * Math.max(c[0], c[2]));
    // (under a print it is the inside of the paper: white, and brown in printed kraft)
    expect(brokenColour({ coreColor: white })).toEqual(white);
  });

  it('crumpled orange tissue shows no white: its lines are orange, as much paler as those of real kraft', () => {
    const orange = [0.87, 0.165, 0.045], kraft = [0.508, 0.328, 0.202], own = (coreColor: number[]) => brokenColour({ ownColour: true, coreColor });
    const o = own(orange);
    // (it went wrong once: nearly white flecks. White has as much blue as red)
    expect(o[2] / o[0]).toBeLessThan(0.12);
    expect(o[1] / o[0]).toBeLessThan(0.3);
    // (measured on a photo: 1.11, 1.17 and 1.29 times the paper beside the line, over its soft edge; the middle may be a little more)
    own(kraft).forEach((v, i) => { expect(v / kraft[i]).toBeGreaterThan([1.08, 1.12, 1.2][i]); expect(v / kraft[i]).toBeLessThan([1.22, 1.3, 1.45][i]); });
  });
  it('a card dyed all through keeps its colour: paler along the lines, the same on average', () => {
    // (what went wrong once: "no line here" was read as "on a line", and the whole card came out white)
    const red = [0.42, 0.018, 0.022], pale = paler(red), { map: made } = finish(sharpen({ ...map, data: data.slice(), bits: Float32Array.from(bit(0, H * mm, 2)) }, mm)); // (a line 0.2 mm wide)
    const film = finish(cracksOf([made], W * mm, false, false))!, n = film.width * film.height, sum = [0, 0, 0];
    let most = 0;
    for (let k = 0; k < n; k++) {
      const a = film.data[4 * k + 3] / 255;
      most = Math.max(most, a);
      // (as the shader lays it on: the picture, which is colour times cover, times the colour of its material)
      for (let c = 0; c < 3; c++) sum[c] += srgbToLinear(film.data[4 * k + c] / 255) * pale[c] + red[c] * (1 - a);
    }
    expect(most).toBeGreaterThan(0.4); // (there is a line; so coarse a map covers half of its own dots)
    const light = (v: readonly number[]): number => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], mean = sum.map((v) => v / n);
    expect(light(mean) / light(red)).toBeGreaterThan(0.97);
    expect(light(mean) / light(red)).toBeLessThan(1.05);
    for (let c = 0; c < 3; c++) { expect(pale[c]).toBeGreaterThan(red[c]); expect(pale[c]).toBeLessThan(1.6 * red[c] + 0.02); }
    // (and the shader does lay it on so)
    expect(traceWgsl('photo', new Set())).toContain('paint = c.rgb / over * (*body).color');
  });
  it('knows where the fold is, and that the rest is flat', () => {
    expect(made.folds[30 * W + 100]).toBe(1);
    expect(made.folds[30 * W + 40]).toBe(0);
  });
});

describe('what lies on a bead of glue', () => {
  const flat = sheet(10, 20, () => 1), dome = sheet(10, 20, (x, y) => 1 + 0.8 * Math.sin((x / 10) * Math.PI) * Math.sin((y / 10) * Math.PI));
  const peak = (m: RtMesh): number => { let z = 0; for (let k = 2; k < m.positions.length; k += 3) z = Math.max(z, m.positions[k]); return z; };

  it('glitter rides up on the dome', () => {
    const { bead, rise } = pressed(flat, dome, flat.indices.length, []), film = lifted(sheet(10, 10, () => 1.01), [rise]);
    expect(peak(bead)).toBeCloseTo(1.8, 2);
    for (let k = 0; k < film.positions.length; k += 3) {
      const [x, y, z] = film.positions.slice(k, k + 3);
      expect(z).toBeGreaterThan(1 + 0.8 * Math.sin((x / 10) * Math.PI) * Math.sin((y / 10) * Math.PI) - 0.02);
    }
  });
  it('paper presses it flat', () => {
    const { bead } = pressed(flat, dome, flat.indices.length, [sheet(10, 2, () => 1.05)]);
    expect(peak(bead)).toBeLessThan(1.05);
  });
  it('beside the glue nothing moves', () => {
    const { rise } = pressed(flat, dome, flat.indices.length, []), far = sheet(4, 2, () => 0.3);
    for (let k = 0; k < far.positions.length; k += 3) far.positions[k] += 40;
    expect(lifted(far, [rise])).toBe(far);
  });
});
