/** Felt has a look of its own in a photo, and no other paper has any of it. */
import { describe, expect, it } from 'vitest';
import { PAPER_TYPES, getPaperType } from '../../../model/papers';
import { createPaperMaterials } from '../../../three/material';
import { FELT_TILE_MM, feltTile } from '../../../three/material/feltTile';
import { packRelief } from '../../../three/material/noise';
import { paperTile, reliefTile, standardTile } from '../../../three/material/paperTiles';
import { readyTile } from '../../../three/material/textures';
import { triangulateSheet } from '../../../three/scene3d/triangulate';
import type { Mesh3D } from '../../../three/scene3d/types';
import { addFuzz, feltRound, FELT_RIM_MM } from '../../../three/scene3d/feltRim';
import { NEEDS, needsOf } from '../../photo/needs';
import type { RtMaterial } from '../../scene';
import { traceWgsl } from '../../shaders';
import { hairColour } from '../feltHairs';
import { asFlat } from '../pile';
import { MATTER_FLOATS, matterRows } from '../table';

const RING: [number, number][] = [[0, 0], [20, 0], [20, 12], [0, 12]];
const inner = (x: number, y: number): number => Math.min(x, y, 20 - x, 12 - y);

describe('felt', () => {
  it('only its own cards have its words in their shader', () => {
    const without = traceWgsl('photo', new Set(NEEDS.filter((n) => n !== 'pile'))), plain = traceWgsl('photo', new Set()), felt = traceWgsl('photo', new Set(['pile']));
    for (const t of [without, plain]) for (const word of ['pileSide', 'matted(', 'inPile(', 'loose = true']) expect(t).not.toContain(word);
    for (const word of ['pileSide', 'matted(', 'inPile(', 'loose = true']) expect(felt).toContain(word);
    const sheet: RtMaterial = { color: [1, 1, 1], transmit: 0, thicknessMm: 0.2, roughness: 0.6, f0: 0.04, tooth: 0 };
    expect(needsOf([{ ...sheet, matter: 'felted' }]).has('pile')).toBe(true);
    for (const matter of ['card', 'pulp', 'woolly'] as const) expect(needsOf([{ ...sheet, matter }]).has('pile')).toBe(false);
  });

  it('has the light of its face on its cut side only, and not where its face is bent (felt.w 3)', () => {
    const t = traceWgsl('photo', new Set(['pile']));
    expect(t).toContain('let cut_ = matter[ix].felt.w < 2.5;');
    expect(t).toMatch(/let shared_ = cut_ && over\.on/);
    expect(asFlat(0.75, true)).toBeGreaterThan(0.3); expect(asFlat(0.75, false)).toBe(0); expect(asFlat(1, true)).toBe(0);
    const felt: RtMaterial = { color: [0.2, 0.5, 0.3], transmit: 0, thicknessMm: 1, roughness: 0.6, f0: 0.01, tooth: 0, matter: 'felted', paper: { seed: 1 } as RtMaterial['paper'] }, row = matterRows([felt, { ...felt, bentFace: true }], ['coarse']);
    expect([row[27], row[MATTER_FLOATS + 27]]).toEqual([2, 3]);
  });

  it('only its own sheets are drawn as a mat in 3D paper, and they hardly shine', () => {
    for (const p of PAPER_TYPES) {
      const { front, wall, dispose } = createPaperMaterials({ paper: p, seed: 3, sheetColor: '#bc1d30' });
      expect('P_MAT' in front.defines!, p.id).toBe(p.id === 'felt');
      expect('P_MAT' in wall.defines!, p.id).toBe(p.id === 'felt');
      if (p.id === 'felt') expect(front.specularIntensity).toBeLessThan(0.15);
      else expect(front.specularIntensity).toBeGreaterThan(0.5);
      dispose();
    }
    expect(getPaperType('felt').thicknessMm).toBeGreaterThan(0.5);
  });

  it('no size stands out in its mat: about as much light and shade at 0.3 mm as at 1.3', () => {
    const n = 1024, { h } = feltTile(n, n / FELT_TILE_MM);
    /** Spread of what blocks of `k` px differ from the four of them round them. */
    const band = (k: number): number => {
      const m = Math.floor(n / k), mean = new Float32Array(m * m);
      for (let y = 0; y < m * k; y++) for (let x = 0; x < m * k; x++) mean[Math.floor(y / k) * m + Math.floor(x / k)] += h[y * n + x] / (k * k);
      let s = 0;
      for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
        const d = mean[y * m + x] - 0.25 * (mean[y * m + ((x + 1) % m)] + mean[y * m + ((x + m - 1) % m)] + mean[((y + 1) % m) * m + x] + mean[((y + m - 1) % m) * m + x]);
        s += d * d;
      }
      return Math.sqrt(s / (m * m));
    };
    const at = [4, 8, 16, 32].map((k) => band(k)), most = Math.max(...at);
    for (const v of at) expect(v / most).toBeGreaterThan(0.3);
  });

  it('Standard draws the mat as large as the other two (its tile is 48 times the fibre scale)', () => {
    expect(48 * getPaperType('felt').fiberScaleMm).toBeCloseTo(FELT_TILE_MM, 6);
  });

  it('its rim is a round shoulder, full thickness further in', () => {
    expect(feltRound(FELT_RIM_MM)).toBe(1);
    expect(feltRound(5)).toBe(1);
    expect(feltRound(0)).toBeLessThan(0.7);
    expect(feltRound(0)).toBeGreaterThan(0.4);
    for (let k = 0; k < 9; k++) expect(feltRound((FELT_RIM_MM * (k + 1)) / 9)).toBeGreaterThan(feltRound((FELT_RIM_MM * k) / 9));
  });

  it('what a worker made ready is what the page would have made; other papers are not made ready', () => {
    const t = readyTile('felt')!;
    const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => a.length === b.length && Array.prototype.every.call(a, (v: number, i: number) => v === b[i]);
    expect(same(reliefTile(t), packRelief(t.h, t.n))).toBe(true);
    expect(same(standardTile(t), standardTile({ ...t, ready: undefined }))).toBe(true);
    expect(readyTile('kraft')).toBe(paperTile('kraft'));
    expect(readyTile('kraft')!.ready).toBeUndefined();
    expect(readyTile('construction')).toBeNull();
  });

  it('a sheet has a second row of points inside its outline only where it is asked for', () => {
    const at = (nearer?: number): number => {
      const { xy } = triangulateSheet([RING], 3, inner, 0.45, undefined, nearer)!;
      let c = 0;
      for (let i = 0; i < xy.length; i += 2) if (inner(xy[i], xy[i + 1]) > 0.05 && inner(xy[i], xy[i + 1]) < 0.3) c++;
      return c;
    };
    expect(at()).toBe(0);
    expect(at(0.15)).toBeGreaterThan(40);
  });

  it('the fuzz of 3D paper is part of the front, stays close to the outline, and is the same every time', () => {
    const tri = triangulateSheet([RING], 3, inner)!, n = tri.xy.length / 2, position = new Float32Array(6 * n);
    for (let i = 0; i < n; i++) {
      position.set([tri.xy[2 * i], tri.xy[2 * i + 1], 0.6], 3 * i);
      position.set([tri.xy[2 * i], tri.xy[2 * i + 1], 0], 3 * (n + i));
    }
    const m = { position, normal: new Float32Array(6 * n), uv: new Float32Array(4 * n), paperMm: new Float32Array(4 * n), edgeMm: new Float32Array(2 * n), index: new Uint32Array(tri.index), groups: [{ part: 'front', start: 0, count: tri.index.length }] } as unknown as Mesh3D;
    const run = (): Mesh3D => {
      const g = addFuzz(m, tri, 5);
      for (;;) {
        const r = g.next();
        if (r.done) return r.value;
      }
    };
    const a = run(), all = a.position.length / 3;
    expect((all - 2 * n) / 64).toBeGreaterThan(40);
    expect(a.groups[0].count).toBe(a.index.length);
    for (let i = 2 * n; i < all; i++) expect(Math.abs(inner(a.position[3 * i], a.position[3 * i + 1]))).toBeLessThan(1.6);
    expect(run().position).toEqual(a.position);
  });

  it('a loose fibre has the colour of its piece, a little paler, never another hue', () => {
    const red: [number, number, number] = [0.5, 0.012, 0.03], c = hairColour(red);
    c.forEach((v, i) => expect(v).toBeGreaterThanOrEqual(red[i]));
    expect(c[0]).toBeGreaterThan(5 * c[1]);
    expect(c[0]).toBeGreaterThan(5 * c[2]);
  });
});
