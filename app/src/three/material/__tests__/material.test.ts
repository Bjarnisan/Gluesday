import { describe, expect, it } from 'vitest';
import { MeshPhysicalMaterial, ShaderLib } from 'three';
import { PAPER_TYPES, getPaperType } from '../../../model/papers';
import { coherentFraction, paperPbr, reliefMtf } from '../params';
import { patchShader } from '../glsl';
import { MOMENT_RANGE, SLOPE_RANGE } from '../noise';
import { creaseBytes, meanColor } from '../fromSheet';
import { crumpleData, facetData, fibreData, toothData } from '../textures';

const front = (id: Parameters<typeof getPaperType>[0]) => paperPbr(getPaperType(id));

describe('paperPbr', () => {
  it('gives finite, physical numbers for every paper and side', () => {
    for (const p of PAPER_TYPES) {
      for (const side of ['front', 'back', 'wall'] as const) {
        const m = paperPbr(p, side);
        for (const [k, v] of Object.entries(m)) if (typeof v === 'number') expect(Number.isFinite(v), `${p.id} ${side} ${k}`).toBe(true);
        expect(m.roughness).toBeGreaterThan(0);
        expect(m.roughness).toBeLessThanOrEqual(1);
        expect(m.transmittance).toBeLessThan(0.7);
        if (m.seeThrough) expect(m.transmittance, p.id).toBeGreaterThanOrEqual(0.3);
      }
    }
  });
  it('keeps the colour of plain dyed paper nearly flat (CV 0.5-0.8 %)', () => {
    const m = front('construction');
    expect(m.mottleCv).toBeGreaterThanOrEqual(0.005);
    expect(m.mottleCv).toBeLessThanOrEqual(0.008);
  });
  it('orders gloss: photo < magazine < matte photo < office < construction in roughness', () => {
    const r = (['glossy-photo', 'magazine', 'matte-photo', 'printer', 'construction'] as const).map((id) => front(id).roughness);
    expect([...r].sort((a, b) => a - b)).toEqual(r);
  });
  it('mirrors in photo paper straight down, in magazine paper only at grazing view', () => {
    const photo = front('glossy-photo').coatSigmaUm;
    const mag = front('magazine').coatSigmaUm;
    expect(coherentFraction(photo, 1)).toBeGreaterThan(0.5);
    expect(coherentFraction(mag, 1)).toBeLessThan(0.01);
    expect(coherentFraction(mag, Math.cos((80 * Math.PI) / 180))).toBeGreaterThan(0.4);
    expect(front('printer').coatSigmaUm).toBe(0);
  });
  it('lets light through thin sheets only, and less through a thicker one', () => {
    expect(front('cardboard').transmittance).toBe(0);
    expect(front('foil').transmittance).toBe(0);
    expect(front('printer').transmittance).toBeCloseTo(0.14);
    expect(PAPER_TYPES.filter((p) => paperPbr(p).seeThrough).map((p) => p.id).sort()).toEqual(['tissue', 'vellum', 'washi']);
    expect(paperPbr(getPaperType('tissue'), 'wall').seeThrough).toBe(false);
    // two sheets of office paper: 0.075 (Kubelka)
    expect(paperPbr(getPaperType('printer'), 'front', { thicknessMm: 0.2 }).transmittance).toBeCloseTo(0.075, 3);
  });
  it('crumples more with paper.wrinkle and leaves the cut wall alone', () => {
    const at = (wrinkle: number, side: 'front' | 'wall' = 'front') => paperPbr(getPaperType('printer'), side, { wrinkle }).crumpleSlope;
    expect(at(0)).toBe(0);
    expect(at(0.8)).toBeGreaterThan(at(0.3));
    expect(at(0.8, 'wall')).toBe(0);
  });
  it('uses the screen the piece asks for, newsprint a step coarser', () => {
    const lpi = (print: 'halftone' | 'newsprint', v?: number) => paperPbr(getPaperType('magazine'), 'front', { print, lpi: v }).lpi;
    expect(lpi('halftone', 65)).toBe(65);
    expect(lpi('newsprint', 85)).toBeCloseTo(68);
    expect(lpi('halftone')).toBe(150);
  });
  it('gives coated, foil and glitter sheets a plain paper back and a paper core', () => {
    for (const id of ['foil', 'glitter', 'wrapping'] as const) {
      const b = paperPbr(getPaperType(id), 'back');
      expect(b.metalness).toBe(0);
      expect(b.flakeMm).toBe(0);
      expect(b.coatSigmaUm).toBe(0);
      expect(b.roughness).toBeGreaterThan(0.8);
      expect(paperPbr(getPaperType(id), 'wall').colorHex).toBe(getPaperType(id).coreColor);
    }
  });
  it('folds foil sharply and steeply enough to mirror more than one spot of the room', () => {
    const m = front('foil');
    expect(m.facets).toBe(true);
    const rmsTilt = (Math.atan(m.crumpleSlope) * 180) / Math.PI;
    expect(rmsTilt).toBeGreaterThan(14);
    expect(rmsTilt).toBeLessThan(24);
    expect(front('tissue').facets).toBe(false);
    expect(paperPbr(getPaperType('foil'), 'back').crumpleSlope).toBeLessThanOrEqual(m.crumpleSlope);
  });
  it('blurs fine relief for diffuse light more than coarse relief', () => {
    expect(reliefMtf(0.1, 0.07)).toBeLessThan(0.3);
    expect(reliefMtf(1, 0.07)).toBeGreaterThan(0.85);
  });
});

describe('detail textures', () => {
  it('store unit-RMS slopes whose variance is not lost in the mips', () => {
    for (const [d, n] of [[fibreData(256), 256], [toothData(256), 256], [crumpleData(256), 256], [facetData(256), 256]] as const) {
      let mx = 0, my = 0, s2 = 0, m2 = 0;
      for (let i = 0; i < n * n; i++) {
        const x = ((d[i * 4] - 128) / 127) * SLOPE_RANGE;
        const y = ((d[i * 4 + 1] - 128) / 127) * SLOPE_RANGE;
        mx += x; my += y; s2 += x * x + y * y; m2 += (d[i * 4 + 2] / 255) * MOMENT_RANGE;
      }
      const k = 1 / (n * n);
      expect(Math.abs(mx * k)).toBeLessThan(0.02);
      expect(Math.abs(my * k)).toBeLessThan(0.02);
      expect(s2 * k).toBeGreaterThan(0.85);
      expect(s2 * k).toBeLessThan(1.05);
      expect(Math.abs(m2 * k - s2 * k)).toBeLessThan(0.04);
    }
  });
  it('are the same every time', () => {
    expect(toothData(64)).toEqual(toothData(64));
  });
});

describe('sheet adapter', () => {
  it('takes the colour of an unprinted piece from its opaque texels only', () => {
    const data = new Uint8ClampedArray([255, 0, 0, 0, 0, 0, 255, 255, 0, 0, 255, 255, 0, 255, 0, 100]);
    expect(meanColor({ width: 2, height: 2, data })?.toArray()).toEqual([0, 0, 1]);
    expect(meanColor({ width: 1, height: 1, data: new Uint8ClampedArray(4) })).toBeNull();
  });
  it('uploads creases only when the piece has some', () => {
    const data = new Float32Array(2 * 1 * 4);
    expect(creaseBytes({ width: 2, height: 1, data })).toBeNull();
    data[6] = 0.5;
    expect(Array.from(creaseBytes({ width: 2, height: 1, data })!)).toEqual([0, 128]);
  });
});

describe('shader splice', () => {
  it('finds every anchor in this three.js version', () => {
    const s = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    patchShader(s);
    expect(s.fragmentShader).toContain('pTrans * RECIPROCAL_PI');
    expect(s.fragmentShader).toContain('getIBLIrradiance( pNd )');
    expect(s.vertexShader).toContain('P_SHIFT( directionalShadowMatrix[ i ]');
    expect(new MeshPhysicalMaterial().isMeshPhysicalMaterial).toBe(true);
  });
});
