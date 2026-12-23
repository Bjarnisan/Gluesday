import { describe, expect, it } from 'vitest';
import { cutElsewhere } from '../popup/scene';
import type { SheetMaterial } from '../three/scene3d';
import { getPaperType } from '../model/papers';
import { paperPbr } from '../three/material/params';
import { FLOC_BAKE_GLSL, FLOC_GLSL, flocAmounts, flocField } from './flocs';

const N = 512;
const f = flocField(N);
const at = (x: number, y: number): number => f[((y + N) % N) * N + ((x + N) % N)];

describe('the clouds that both views draw', () => {
  it('are as strong as the amounts reckon with, light and dark alike', () => {
    let sum = 0, sq = 0, cube = 0;
    for (const v of f) sum += v;
    const mean = sum / f.length;
    for (const v of f) {
      sq += (v - mean) ** 2;
      cube += (v - mean) ** 3;
    }
    const sd = Math.sqrt(sq / f.length);
    expect(mean).toBeGreaterThan(0.48);
    expect(mean).toBeLessThan(0.52);
    expect(sd).toBeGreaterThan(0.165);
    expect(sd).toBeLessThan(0.195);
    expect(Math.abs(cube / f.length / sd ** 3)).toBeLessThan(0.25);
  });

  it('close at the edge of the tile, both ways', () => {
    const step = (dx: number, dy: number, line: (i: number) => [number, number]): number => {
      let s = 0;
      for (let i = 0; i < N; i++) {
        const [x, y] = line(i);
        s += Math.abs(at(x + dx, y + dy) - at(x, y));
      }
      return s / N;
    };
    expect(step(1, 0, (i) => [N - 1, i])).toBeLessThan(1.5 * step(1, 0, (i) => [200, i]));
    expect(step(0, 1, (i) => [i, N - 1])).toBeLessThan(1.5 * step(0, 1, (i) => [i, 200]));
  });

  it('have next to no direction: a lump is no streak', () => {
    let across = 0, along = 0;
    for (let y = 0; y < N; y += 2) for (let x = 0; x < N; x += 2) {
      along += (at(x + 6, y) - at(x, y)) ** 2;
      across += (at(x, y + 6) - at(x, y)) ** 2;
    }
    expect(across / along).toBeGreaterThan(0.75);
    expect(across / along).toBeLessThan(1.33);
  });

  it('darken a dyed sheet where it is thick, mostly in the dye; white gets lighter there, and less', () => {
    const blue = flocAmounts(0.1, [0.03, 0.12, 0.35], 1), white = flocAmounts(0.1, [0.92, 0.9, 0.85], 0);
    expect(blue.dye).toBeGreaterThan(0);
    expect(blue.light).toBeLessThan(0);
    expect(-blue.light).toBeLessThan(0.05);
    expect(white).toEqual({ light: expect.closeTo(0.07, 6), dye: 0 });
  });

  it('are written for shaders without a stray whole number', () => {
    for (const s of [FLOC_BAKE_GLSL, FLOC_GLSL]) expect(s).not.toMatch(/undefined|NaN|\[object/);
  });
});

describe('one paper in both views', () => {
  it('3D paper obeys the Paper texture slider', () => {
    const p = (texture?: number) => paperPbr(getPaperType('construction'), 'front', { print: 'none', pale: 0.2, lum: 0.12, texture });
    expect(p(1)).toEqual(p());
    expect(p(0.5).mottleCv).toBeLessThan(p(1).mottleCv);
  });

  it('no two parts of a pop-up card come from the same spot of the sheet, and each stays where it was', () => {
    const m = { seed: 1, clouds: [-1, 5, 6] } as unknown as SheetMaterial;
    const a = cutElsewhere(m, 'card', 'floor'), b = cutElsewhere(m, 'card', 'q strip 0');
    expect(a).toEqual(cutElsewhere(m, 'card', 'floor'));
    expect(a.seed).not.toBe(b.seed);
    expect(Math.hypot(a.clouds![1] - b.clouds![1], a.clouds![2] - b.clouds![2])).toBeGreaterThan(1);
    expect(a.clouds![0]).toBe(-1);
  });
});
