import { describe, expect, it } from 'vitest';
import { MeshPhysicalMaterial, ShaderLib } from 'three';
import { PAPER_TYPES, getPaperType } from '../../../model/papers';
import { coherentFraction, paperPbr, reliefMtf } from '../params';
import { patchShader } from '../glsl';
import { MOMENT_RANGE, SLOPE_RANGE } from '../noise';
import { creaseBytes } from '../fromSheet';
import { crumpleData, fibreData, toothData } from '../textures';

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
        expect(m.seeThrough).toBeLessThan(m.transmittance || 1);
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
    expect(front('printer').seeThrough).toBe(0);
    expect(front('tissue').seeThrough).toBeGreaterThan(0.1);
    expect(front('vellum').seeThrough).toBeGreaterThan(0.1);
    // two sheets of office paper: 0.075 (Kubelka)
    expect(paperPbr(getPaperType('printer'), 'front', { thicknessMm: 0.2 }).transmittance).toBeCloseTo(0.075, 3);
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
  it('blurs fine relief for diffuse light more than coarse relief', () => {
    expect(reliefMtf(0.1, 0.07)).toBeLessThan(0.3);
    expect(reliefMtf(1, 0.07)).toBeGreaterThan(0.85);
  });
});

describe('detail textures', () => {
  it('store unit-RMS slopes whose variance is not lost in the mips', () => {
    for (const [d, n] of [[fibreData(256), 256], [toothData(256), 256], [crumpleData(256), 256]] as const) {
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
