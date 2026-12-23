import { describe, expect, it } from 'vitest';
import { NO_CRACK_MM, paleMm, type CreaseMap } from '../../crumple/bake';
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
  it('cracks in the print and pale lines go along with the fold, each as what it was, and nowhere else', () => {
    // (the upper half of the sheet is printed, the lower half one colour all through)
    const broken = data.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = Math.min(NO_CRACK_MM, Math.abs((x + 0.5) * mm - 20.6)); broken[4 * (y * W + x) + 3] = y < H / 2 ? v : paleMm(v); }
    const out = finish(sharpen({ width: W, height: H, data: broken }, mm)).map.data, print = [0, 0], pale = [0, 0];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = out[4 * (y * W + x) + 3], half = y < H / 2 ? 0 : 1;
      if (v < 0.35) print[half]++;
      if (paleMm(v) < 0.35) pale[half]++;
      if (Math.abs((x + 0.5) * mm - 20) > 3) expect(Math.min(v, paleMm(v))).toBeGreaterThan(0.35);
    }
    expect(print[0]).toBeGreaterThan(20);
    expect(pale[1]).toBeGreaterThan(20);
    // (where the two meet, a fold may keep a millimetre of the other)
    expect(print[1]).toBeLessThan(0.3 * print[0]);
    expect(pale[0]).toBeLessThan(0.3 * pale[1]);
    expect(print[0] + print[1] + pale[0] + pale[1]).toBeLessThan(0.06 * W * H);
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
    const own = data.slice(), red = [0.42, 0.018, 0.022], pale = paler(red);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = Math.abs((x + 0.5) * mm - 20) - 0.1; own[4 * (y * W + x) + 3] = v < NO_CRACK_MM ? paleMm(v) : NO_CRACK_MM; } // (a line 0.2 mm wide)
    const { map: made } = finish(sharpen({ width: W, height: H, data: own }, mm)), film = finish(cracksOf([made], W * mm, false, false))!, n = film.width * film.height, sum = [0, 0, 0];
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
