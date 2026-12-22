import { describe, expect, it } from 'vitest';
import type { CreaseMap } from '../../crumple/bake';
import { finish } from '../../util/steps';
import type { RtMesh } from '../scene';
import { sharpen } from '../shape/creases';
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
