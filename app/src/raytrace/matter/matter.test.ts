import { describe, expect, it } from 'vitest';
import type { RtMaterial } from '../scene';
import { denoiseWgsl, traceWgsl } from '../shaders';
import { MATS, MAT_SLOPE, fibreMat, matTexels } from './fibres';
import { CLEAR, MATTER, MATTER_FLOATS, glueMatter, matterOf, matterRows, photoMaterial, tapeMatter } from './table';
import { COLOURS, DEPTHS, absorptionTable, depthAt, sheetOf, walks } from './walk';

describe('light inside a sheet', () => {
  it('loses nothing in a sheet that absorbs nothing', () => {
    for (const depth of [1, 6, 24]) {
      const s = sheetOf(walks(depth, 4000, 5), 0);
      expect(s.front + s.back).toBeGreaterThan(0.995);
      expect(s.front + s.back).toBeLessThanOrEqual(1);
    }
  });

  it('lets less through the thicker the sheet, close to 1 / (1 + 3/4 depth)', () => {
    for (const depth of [1, 4, 12]) expect(Math.abs(sheetOf(walks(depth, 8000, 6), 0).back - 1 / (1 + 0.75 * depth))).toBeLessThan(0.04);
  });

  it('a sheet shows the colour it is given, in other walks than the table was made of', () => {
    const table = absorptionTable(3000);
    for (const row of [6, 10, DEPTHS - 1]) {
      const w = walks(depthAt(row), 12000, 999);
      for (const j of [8, 16, 24, 32, 40]) {
        const want = (j / (COLOURS - 1)) ** 2;
        expect(Math.abs(sheetOf(w, table[row * COLOURS + j] ** 2).over - want)).toBeLessThan(0.02);
      }
    }
  });

  it('absorbs more the darker the colour', () => {
    const t = absorptionTable(600);
    for (let i = 0; i < DEPTHS; i++) for (let j = 1; j < COLOURS; j++) expect(t[i * COLOURS + j]).toBeLessThanOrEqual(t[i * COLOURS + j - 1] + 1e-6);
  });
});

describe('fibre mats', () => {
  const n = 512;
  it('are the same every time and repeat without a seam', () => {
    const a = matTexels(n, MATS.fine, 7);
    expect(matTexels(n, MATS.fine, 7)).toEqual(a);
    const { height: H } = fibreMat(n, MATS.coarse, 7);
    let seam = 0, inside = 0;
    for (let y = 0; y < n; y++) {
      seam += Math.abs(H[y * n] - H[y * n + n - 1]);
      inside += Math.abs(H[y * n + 200] - H[y * n + 199]);
    }
    expect(seam).toBeLessThan(inside * 1.4);
  });

  it('have the spread of heights the shader reckons with, and slopes a texel can hold', () => {
    for (const id of ['coarse', 'fine'] as const) {
      const m = 2048, { height: H } = fibreMat(m, MATS[id], 101);
      let s = 0, steep = 0;
      for (let i = 0; i < H.length; i++) {
        s += H[i] * H[i];
        if (Math.abs(H[(i + 1) % H.length] - H[i]) * (m / 10) > MAT_SLOPE) steep++;
      }
      // (two mats, each at 0.75)
      expect(Math.abs((0.75 * Math.SQRT2 * Math.sqrt(s / H.length)) / MATS[id].sd - 1)).toBeLessThan(0.15);
      expect(steep / H.length).toBeLessThan(0.01);
    }
  });
});

describe('which matter a body has', () => {
  it('papers have one, foil and glitter have none in front and are paper behind and at the cut', () => {
    expect(matterOf('construction', 'front')).toBe('woolly');
    expect(matterOf('glossy-photo', 'front')).toBe('coated');
    expect(matterOf('foil', 'front')).toBeUndefined();
    expect(matterOf('foil', 'wall')).toBe('plain');
    expect(matterOf('glossy-photo', 'back')).toBe('plain');
  });

  it('gives a row per material, zeros for what is not paper', () => {
    const base = { color: [1, 1, 1], transmit: 0.2, thicknessMm: 0.1 } as unknown as RtMaterial;
    const rows = matterRows([base, { ...base, matter: 'plain' }], ['coarse', 'fine']);
    expect(rows.length).toBe(2 * MATTER_FLOATS);
    expect([...rows.slice(0, MATTER_FLOATS)].every((v) => v === 0)).toBe(true);
    const [kind, depth, free, layer] = rows.slice(MATTER_FLOATS);
    expect([kind, layer]).toEqual([1, 1]);
    expect(depth).toBeCloseTo((1 / 0.2 - 1) / 0.75, 4);
    expect(depth * free).toBeCloseTo(0.1, 4);
    expect(photoMaterial(base)).toBe(base);
    for (const m of Object.values(MATTER)) expect(m.relief).toBeGreaterThan(0);
  });

  it('glue and tape have a word of their own; duct tape and glitter glue keep the look the app paints', () => {
    expect(['pva', 'milk', 'hot', 'glitter', 'thread'].map(glueMatter)).toEqual(['glue-dry', 'glue-wet', 'glue-hot', undefined, undefined]);
    expect(['clear', 'masking', 'washi', 'duct', 'electrical', undefined].map(tapeMatter)).toEqual(['tape-clear', 'tape-masking', 'tape-washi', undefined, undefined, undefined]);
  });

  it('clear matter: a kind of its own in the table, wet white glue hides the paper, dried glue does not', () => {
    const base = { color: [1, 1, 1], transmit: 0, thicknessMm: 0.1 } as unknown as RtMaterial;
    const rows = matterRows([{ ...base, matter: 'glue-dry' }, { ...base, matter: 'tape-masking' }], ['coarse', 'fine']);
    expect([rows[0], rows[MATTER_FLOATS]]).toEqual([2, 3]);
    for (const m of Object.values(CLEAR)) expect(m.ior).toBeGreaterThan(1.3);
    const hides = (id: 'glue-dry' | 'glue-wet', mm: number): number => 1 - Math.exp(-CLEAR[id].milk * mm);
    expect(hides('glue-dry', 1.5)).toBeLessThan(0.05);
    expect(hides('glue-wet', 0.4)).toBeGreaterThan(0.95);
  });

  it('is in the photo shader only', () => {
    expect(denoiseWgsl('photo')).toContain('log(alb(i))');
    expect(denoiseWgsl('live')).not.toContain('log(');
    expect(traceWgsl('photo')).toContain('bodyWalk(');
    for (const word of ['bodyWalk', 'matTex', 'fibresLet', 'struct Matter', 'meetClear', 'leaveClear']) expect(traceWgsl('live')).not.toContain(word);
  });
});
