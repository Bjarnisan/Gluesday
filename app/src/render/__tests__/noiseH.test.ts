/**
 * noiseH (shaders/noiseH.ts): the infinite-zoom core library. Structure rules of the chunks (no lattice texture, no
 * float-sine hash, constant loop bounds, balanced braces), the integer hash equals common.ts (text and values, by the
 * JS reference in shaders/noiseHRef.ts), determinism, the double-precision cell fraction and float32 phase error of
 * gate G17, and the one-call-site rule of a consumer program assembled from the chunks (amendment Z3).
 * The GPU side of the same checks (the GLSL against this reference) is tests/zoom/noiseh-gpu.mjs.
 */
import { describe, expect, it } from 'vitest';
import {
  HEAVY_NOISE_H_HELPERS,
  NH_BAND_CONST,
  NH_BAND_FBM4,
  NH_BAND_FBM8,
  NH_BAND_FBM_L,
  NH_BAND_PACK,
  NH_EDGE_FIBRES,
  NH_FIBRES,
  NH_HASH,
  NH_LINE_COV,
  NH_SD_DIGIT,
  NH_SD_RBOX,
  NH_SPECKS,
  NH_VIS,
  NH_VNH,
  NH_VNH4,
  NOISE_H,
  NOISE_H_CHUNKS,
  NOISE_H_DEPS,
  NOISE_H_ORDER,
  noiseH,
  noiseHRot,
  type NoiseHName,
} from '../shaders/noiseH';
import {
  bandFbmRef,
  bracketBalance,
  cellFraction,
  cellU,
  colourOutputs,
  countCallSites,
  definedFunctions,
  functionText,
  hash12,
  hash22,
  hash42,
  latticeCoord32,
  latticeCoord64,
  lineCovRef,
  loopBounds,
  loopCount,
  phaseErrorPx,
  stripGlslComments,
  uhash2,
  visRef,
  vnH,
} from '../shaders/noiseHRef';
import { COLOR, HEADER, NOISE } from '../shaders/common';

const CHUNKS: [string, string][] = [
  ['NH_HASH', NH_HASH],
  ['NH_VIS', NH_VIS],
  ['NH_VNH', NH_VNH],
  ['NH_VNH4', NH_VNH4],
  ['NH_BAND_CONST', NH_BAND_CONST],
  ['NH_BAND_PACK', NH_BAND_PACK],
  ['NH_BAND_FBM4', NH_BAND_FBM4],
  ['NH_BAND_FBM8', NH_BAND_FBM8],
  ['NH_BAND_FBM_L', NH_BAND_FBM_L],
  ['NH_FIBRES', NH_FIBRES],
  ['NH_SPECKS', NH_SPECKS],
  ['NH_LINE_COV', NH_LINE_COV],
  ['NH_SD_RBOX', NH_SD_RBOX],
  ['NH_SD_DIGIT', NH_SD_DIGIT],
  ['NH_EDGE_FIBRES', NH_EDGE_FIBRES],
];
const ALL_SOURCES: [string, string][] = [...CHUNKS, ['NOISE_H', NOISE_H], ...NOISE_H_ORDER.map((n): [string, string] => [`noiseH(${n})`, noiseH([n])])];

/** The public function names every consumer lane may rely on (names are final, design 3.4). */
const PUBLIC_FUNCTIONS = ['vis', 'vnH', 'vnH4', 'bandFbm4', 'bandFbm8', 'bandFbmL', 'fibres', 'fibres2', 'specks', 'lineCov', 'sdRBox', 'sdDigit', 'edgeFibres'];
const HASH_FUNCTIONS = ['uhash2', 'cellU', 'hash12', 'hash22', 'hash42'];

/** Independent uint32 hash (BigInt, no Math.imul) to prove the JS reference against. */
function uhash2Big(x: number, y: number): number {
  const M = 0xffffffffn;
  const mul = (a: bigint, b: bigint): bigint => (a * b) & M;
  let h = (mul(BigInt(x), 0x8da6b343n) ^ mul(BigInt(y), 0xd8163841n)) & M;
  h ^= h >> 16n;
  h = mul(h, 0x7feb352dn);
  h ^= h >> 15n;
  h = mul(h, 0x846ca68bn);
  h ^= h >> 16n;
  return Number(h);
}

/** Small deterministic generator for the property tests. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('noiseH chunks: structure', () => {
  it('every chunk is a non-empty string and the composed source holds them all', () => {
    for (const [name, src] of CHUNKS) {
      expect(typeof src, name).toBe('string');
      expect(src.trim().length, name).toBeGreaterThan(20);
    }
    for (const n of NOISE_H_ORDER) expect(NOISE_H_CHUNKS[n].trim().length, n).toBeGreaterThan(20);
    for (const [, src] of CHUNKS) expect(NOISE_H.includes(src.trim().split('\n')[0]), 'first line of a chunk is in NOISE_H').toBe(true);
    expect(NOISE_H).toBe(noiseH(NOISE_H_ORDER));
  });

  it('has no lattice texture, no float-sine hash, no sampler, no uniform', () => {
    for (const [name, src] of ALL_SOURCES) {
      expect(src, name).not.toMatch(/u_noise/);
      expect(src, name).not.toMatch(/fract\s*\(\s*sin\s*\(/);
      expect(src, name).not.toMatch(/\bvnoise4?\b|\bvnoised\b|\bfbm3\b|\bfbmLod\b|\bvoronoiB\b/);
      expect(src, name).not.toMatch(/\b(?:sampler2D|texture|texelFetch|textureGrad|textureLod)\b/);
      expect(src, name).not.toMatch(/^\s*uniform\b/m);
    }
  });

  it('has only constant loop bounds (FXC compiles dynamic loops very slowly)', () => {
    let loops = 0;
    for (const [name, src] of ALL_SOURCES) {
      const bounds = loopBounds(src);
      expect(bounds.length, `${name}: every for header is recognised`).toBe(loopCount(src));
      for (const b of bounds) expect(/^(-?\d+|[A-Z_][A-Z0-9_]*)$/.test(b), `${name}: loop bound "${b}"`).toBe(true);
      loops += bounds.length;
    }
    expect(loops).toBeGreaterThan(0);
    // the library keeps its loops small: the octave loop (8), the fibre layers (3x3 and a 3x3 pair) and the edge hairs (3)
    expect(loopCount(NOISE_H)).toBe(1 + 2 + 2 + 1);
    expect(loopBounds(NOISE_H)).toEqual(['8', '1', '1', '1', '1', '1']);
  });

  it('has balanced braces and parentheses and no colour output', () => {
    for (const [name, src] of ALL_SOURCES) {
      const b = bracketBalance(src);
      expect(b.ok, `${name}: ${JSON.stringify(b)}`).toBe(true);
      expect(colourOutputs(src), `${name}: a library chunk never declares an out variable`).toBe(0);
    }
  });

  it('defines every public function and every function exactly once', () => {
    const defs = definedFunctions(NOISE_H);
    for (const f of [...PUBLIC_FUNCTIONS, ...HASH_FUNCTIONS]) expect(functionText(NOISE_H, f), f).not.toBeNull();
    expect(new Set(defs).size, `duplicate definitions: ${defs.filter((d, i) => defs.indexOf(d) !== i).join(', ')}`).toBe(defs.length);
  });

  it('noiseH(names) pulls in every dependency (each called library function is defined in the subset)', () => {
    const lib = new Set(definedFunctions(NOISE_H));
    for (const n of NOISE_H_ORDER) {
      const src = noiseH([n]);
      const have = new Set(definedFunctions(src));
      for (const f of lib) {
        if (countCallSites(src, f) > 0) expect(have.has(f), `noiseH([${n}]) calls ${f} without defining it`).toBe(true);
      }
      // bandConst is constants only; every other chunk defines at least one function
      if (n !== 'bandConst') expect(have.size, n).toBeGreaterThan(0);
      expect(src.length, n).toBeGreaterThan(0);
    }
    // order: dependencies first
    for (const n of NOISE_H_ORDER) for (const d of NOISE_H_DEPS[n]) expect(NOISE_H_ORDER.indexOf(d), `${n} after ${d}`).toBeLessThan(NOISE_H_ORDER.indexOf(n));
    // an unrelated request stays small
    expect(noiseH(['lineCov'])).toBe(NH_LINE_COV);
    expect(noiseH(['sdRBox', 'lineCov']).includes('uhash2')).toBe(false);
  });

  it('keeps its documented heavy helpers uncalled inside the library (the consumer owns the call site)', () => {
    for (const h of HEAVY_NOISE_H_HELPERS) {
      const inside = countCallSites(NOISE_H, h);
      // vnH4 is called once, by the shared octave pack; every other heavy helper is only called by consumers
      expect(inside, `${h} called inside the library`).toBe(h === 'vnH4' ? 1 : 0);
    }
    // the pack: one call in bandFbm4, two in bandFbm8; the capsule: one in fibres, two in fibres2
    expect(countCallSites(NOISE_H, 'nhPack')).toBe(3);
    expect(countCallSites(NOISE_H, 'nhCapsule')).toBe(3);
  });
});

describe('noiseH hash equals common.ts', () => {
  it('the five hash functions have identical text (whitespace aside)', () => {
    for (const f of HASH_FUNCTIONS) {
      const a = functionText(NOISE_H, f);
      const b = functionText(NOISE, f);
      expect(a, `${f} in noiseH`).not.toBeNull();
      expect(a, `${f}: noiseH text equals common.ts NOISE`).toBe(b);
    }
    expect(NH_HASH.includes('u_noise')).toBe(false);
  });

  it('uses the same constants, and the packed hash uses them too', () => {
    const consts = ['0x8da6b343u', '0xd8163841u', '0x7feb352du', '0x846ca68bu', '0x9e3779b9u', '0x7f4a7c15u', '0x2c1b3c6du', '0x297a2d39u', '1048576', '2.3283064e-10', '65535.0'];
    for (const c of consts) {
      expect(NH_HASH.includes(c), `NH_HASH has ${c}`).toBe(true);
      expect(NOISE.includes(c), `common NOISE has ${c}`).toBe(true);
    }
    const packed = functionText(NH_VNH4, 'uhash2x4')!;
    for (const c of ['0x8da6b343u', '0xd8163841u', '0x7feb352du', '0x846ca68bu']) expect(packed.includes(c), `uhash2x4 has ${c}`).toBe(true);
    // the same mixing steps in the same order with the same shifts (16, 15, 16), only on uvec4 lanes
    const steps = (t: string): string[] => (t.match(/0x[0-9a-f]+u|>>\s*\d+u?|\^=|\*=|\^/g) ?? []).map((s) => s.replace(/\s+/g, '').replace(/^(>>\d+)u$/, '$1'));
    expect(steps(packed)).toEqual(steps(functionText(NH_HASH, 'uhash2')!));
    expect(steps(packed)).toEqual(['0x8da6b343u', '^', '0xd8163841u', '^=', '>>16', '*=', '0x7feb352du', '^=', '>>15', '*=', '0x846ca68bu', '^=', '>>16']);
    // the packed noise adds the same cell offset as cellU and the same float scale as hash12
    expect(NH_VNH4.includes('1048576')).toBe(true);
    expect(NH_VNH4.includes('2.3283064e-10')).toBe(true);
    expect(stripGlslComments(NH_VNH).includes('hash12')).toBe(true);
  });

  it('the JS reference equals an independent BigInt implementation (including negative cells)', () => {
    const rnd = lcg(12345);
    for (let i = 0; i < 4000; i++) {
      const x = Math.floor(rnd() * 4294967296) >>> 0;
      const y = Math.floor(rnd() * 4294967296) >>> 0;
      expect(uhash2(x, y)).toBe(uhash2Big(x, y));
    }
    for (const [px, py] of [[-3.2, 4.9], [-1048576, 0], [0, -0.0001], [2.5e5, -2.5e5], [-0.5, -0.5]]) {
      const [x, y] = cellU(px, py);
      expect(uhash2(x, y)).toBe(uhash2Big(x, y));
      expect(x).toBe((Math.floor(px) + 1048576) >>> 0);
    }
    // pinned known answers (also what the GPU returns; tests/zoom/noiseh-gpu.mjs)
    expect(uhash2(0, 0)).toBe(0);
    expect(uhash2(1048576, 1048576)).toBe(1808785590);
    expect(uhash2(1048575, 1048577)).toBe(457934110);
    expect(uhash2(2097151, 0)).toBe(119456030);
    expect(uhash2(0xffffffff, 0xffffffff)).toBe(712684205);
  });
});

describe('noiseH JS reference: determinism and distribution', () => {
  it('is deterministic: the same cells give the same values, twice', () => {
    const run = (): number[] => {
      const out: number[] = [];
      for (let y = -20; y < 20; y++) {
        for (let x = -20; x < 20; x++) {
          out.push(hash12(x * 3.7, y * 2.9), ...hash22(x + 0.3, y), ...hash42(x, y + 0.9));
        }
      }
      return out;
    };
    expect(run()).toEqual(run());
    expect(vnH(12.3, -4.5)).toEqual(vnH(12.3, -4.5));
    expect(bandFbmRef(1.2, 3.4, 0.7, 0.002, 0.64, 5, 8)).toEqual(bandFbmRef(1.2, 3.4, 0.7, 0.002, 0.64, 5, 8));
  });

  it('hash12 is in [0, 1) with mean 0.5, hash22 and hash42 in [0, 1] with uncorrelated channels', () => {
    let s = 0;
    let mn = 1;
    let mx = 0;
    const n = 20000;
    const c = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const x = (i % 141) - 70;
      const y = Math.floor(i / 141) - 70;
      const v = hash12(x, y);
      s += v;
      mn = Math.min(mn, v);
      mx = Math.max(mx, v);
      const h = hash42(x, y);
      for (const k of h) {
        expect(k).toBeGreaterThanOrEqual(0);
        expect(k).toBeLessThanOrEqual(1);
      }
      c[0] += (h[0] - 0.5) * (h[1] - 0.5);
      c[1] += (h[0] - 0.5) * (h[2] - 0.5);
      c[2] += (h[0] - 0.5) * (h[3] - 0.5);
      c[3] += (h[1] - 0.5) * (h[2] - 0.5);
      c[4] += (h[2] - 0.5) * (h[3] - 0.5);
      c[5] += (v - 0.5) * (h[0] - 0.5);
    }
    expect(Math.abs(s / n - 0.5)).toBeLessThan(0.01);
    expect(mn).toBeLessThan(0.001);
    expect(mx).toBeLessThan(1);
    expect(mx).toBeGreaterThan(0.999);
    for (const k of c) expect(Math.abs(k / n), 'channel correlation').toBeLessThan(0.01);
  });

  it('the cell hash has no 256-cell period (the lattice texture it replaces repeats at 256)', () => {
    let same = 0;
    const n = 4096;
    for (let i = 0; i < n; i++) if (hash12(i, 7) === hash12(i + 256, 7)) same++;
    expect(same).toBeLessThan(3);
  });

  it('vnH is the quintic value noise: continuous, analytic gradient equals the finite difference, mean 0.5', () => {
    const rnd = lcg(99);
    let s = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const x = rnd() * 200 - 100;
      const y = rnd() * 200 - 100;
      const [v, dx, dy] = vnH(x, y);
      const e = 1e-6;
      const fx = (vnH(x + e, y)[0] - vnH(x - e, y)[0]) / (2 * e);
      const fy = (vnH(x, y + e)[0] - vnH(x, y - e)[0]) / (2 * e);
      expect(Math.abs(dx - fx)).toBeLessThan(2e-5);
      expect(Math.abs(dy - fy)).toBeLessThan(2e-5);
      s += v;
    }
    expect(Math.abs(s / n - 0.5)).toBeLessThan(0.03);
    // value at lattice points is the hash itself
    expect(vnH(5, -3)[0]).toBeCloseTo(hash12(5, -3), 6);
  });

  it('the band fbm core: octaves fade out, faded octaves add their mean (0), gradient equals the finite difference', () => {
    // pix >= lam0 / 2: everything faded
    expect(bandFbmRef(10.1, 3.3, 0.7, 0.35, 0.64, 5, 8)).toEqual([0, 0, 0]);
    expect(visRef(0.7, 0.35)).toBeCloseTo(0, 12);
    expect(visRef(0.7, 0.7 / 4)).toBeCloseTo(1, 12);
    // a smaller pixel adds octaves: the field gets rougher (more energy in the gradient)
    const rnd = lcg(7);
    const gradLen = (r: [number, number, number]): number => Math.hypot(r[1], r[2]);
    let g4 = 0;
    let g8 = 0;
    let gCoarse = 0;
    for (let i = 0; i < 300; i++) {
      const x = rnd() * 50;
      const y = rnd() * 50;
      g4 += gradLen(bandFbmRef(x, y, 0.7, 0.0005, 0.64, 3, 4));
      g8 += gradLen(bandFbmRef(x, y, 0.7, 0.0005, 0.64, 3, 8));
      gCoarse += gradLen(bandFbmRef(x, y, 0.7, 0.05, 0.64, 3, 8));
    }
    expect(g8).toBeGreaterThan(g4 * 1.5);
    expect(g4).toBeGreaterThan(gCoarse);
    // the analytic gradient
    for (let i = 0; i < 60; i++) {
      const x = rnd() * 80;
      const y = rnd() * 80;
      const [, gx, gy] = bandFbmRef(x, y, 0.7, 0.002, 0.64, 9, 8);
      const e = 2e-7;
      const fx = (bandFbmRef(x + e, y, 0.7, 0.002, 0.64, 9, 8)[0] - bandFbmRef(x - e, y, 0.7, 0.002, 0.64, 9, 8)[0]) / (2 * e);
      const fy = (bandFbmRef(x, y + e, 0.7, 0.002, 0.64, 9, 8)[0] - bandFbmRef(x, y - e, 0.7, 0.002, 0.64, 9, 8)[0]) / (2 * e);
      expect(Math.abs(gx - fx) / (1 + Math.abs(fx))).toBeLessThan(2e-4);
      expect(Math.abs(gy - fy) / (1 + Math.abs(fy))).toBeLessThan(2e-4);
    }
  });

  it('lineCov keeps its mean: a line of width w every period averages w / period, also when the pixel is bigger', () => {
    for (const [period, w] of [[1, 0.3], [10, 0.3], [10, 0.55]]) {
      for (const pix of [0.001, 0.05, 0.4, 3, 40]) {
        let s = 0;
        const n = 4000;
        for (let i = 0; i < n; i++) s += lineCovRef((i / n) * period * 8, period, w, pix);
        expect(s / n, `period ${period} w ${w} pix ${pix}`).toBeCloseTo(w / period, 1);
        if (pix >= 0.4 * period) expect(s / n).toBeCloseTo(w / period, 6);
      }
    }
  });
});

describe('noiseH octave rotation table', () => {
  it('noiseHRot(k) is the exact rotation R^k with R = mat2(0.8, 0.6, -0.6, 0.8)', () => {
    const th = Math.atan2(0.6, 0.8);
    for (let k = 0; k < 8; k++) {
      const [c, s] = noiseHRot(k);
      expect(c).toBeCloseTo(Math.cos(k * th), 12);
      expect(s).toBeCloseTo(Math.sin(k * th), 12);
      expect(c * c + s * s).toBeCloseTo(1, 12);
    }
    expect(noiseHRot(0)).toEqual([1, 0]);
    expect(noiseHRot(1)).toEqual([0.8, 0.6]);
    expect(noiseHRot(2)[0]).toBeCloseTo(0.28, 12);
    expect(noiseHRot(3)[1]).toBeCloseTo(0.936, 12);
  });

  it('the constants in the GLSL text are that table', () => {
    const grab = (name: string): number[] => {
      const m = new RegExp(`const vec4 ${name} = vec4\\(([^)]*)\\);`).exec(NH_BAND_CONST);
      expect(m, name).not.toBeNull();
      return m![1].split(',').map((x) => Number(x.trim()));
    };
    const c0 = grab('NH_C0');
    const s0 = grab('NH_S0');
    const c1 = grab('NH_C1');
    const s1 = grab('NH_S1');
    for (let k = 0; k < 4; k++) {
      expect(c0[k]).toBeCloseTo(noiseHRot(k)[0], 9);
      expect(s0[k]).toBeCloseTo(noiseHRot(k)[1], 9);
      expect(c1[k]).toBeCloseTo(noiseHRot(k + 4)[0], 9);
      expect(s1[k]).toBeCloseTo(noiseHRot(k + 4)[1], 9);
    }
    const sd0 = grab('NH_SD0');
    const sd1 = grab('NH_SD1');
    for (let k = 0; k < 4; k++) {
      expect(sd0[k]).toBeCloseTo(k * 17.3, 8);
      expect(sd1[k]).toBeCloseTo((k + 4) * 17.3, 8);
    }
    // every number in the constants is written as a GLSL float (a dot), never in exponent form
    expect(NH_BAND_CONST).not.toMatch(/\d+e[-+]?\d/);
  });
});

describe('float precision (gate G17): cell fraction in double, phase error of the float32 lattice', () => {
  it('cellFraction splits a coordinate exactly in double precision', () => {
    for (const [x, lam] of [[700.123456, 0.0055], [-300.5, 0.0123], [0, 0.7], [12.25, 0.25]]) {
      const { cell, frac } = cellFraction(x, lam);
      expect(Number.isInteger(cell)).toBe(true);
      expect(frac).toBeGreaterThanOrEqual(0);
      expect(frac).toBeLessThan(1);
      expect((cell + frac) * lam).toBeCloseTo(x, 9);
    }
    expect(cellFraction(12.25, 0.25)).toEqual({ cell: 49, frac: 0 });
    expect(cellFraction(-0.1, 1).cell).toBe(-1);
  });

  it('the packed lattice coordinate stays within 0.1 px of double at zoom 32, dpr 2 (700 mm mat, 300 mm piece)', () => {
    // 300 dpi canvas px = 0.0847 mm; zoom 32 x dpr 2 = 64 canvas-px magnification
    const pixMm = 25.4 / 300 / 64;
    let worst = 0;
    for (const [px, py] of [[700.123, 399.777], [300.317, 212.903], [-512.4, 701.2], [0.37, 0.91], [699.999, 0.001]]) {
      for (let k = 0; k < 8; k++) {
        const [cs, sn] = noiseHRot(k);
        const lam = 0.7 / 2 ** k;
        if (visRef(lam, pixMm) <= 0) continue;
        worst = Math.max(worst, phaseErrorPx(px, py, lam, pixMm, cs, sn, k * 17.3 + 5));
      }
    }
    expect(worst).toBeLessThan(0.1);
    // the check is not vacuous: float32 does differ from double
    expect(worst).toBeGreaterThan(1e-4);
    expect(latticeCoord32(700.123, 399.777, 0.7 / 128, ...noiseHRot(7), 5) - latticeCoord64(700.123, 399.777, 0.7 / 128, ...noiseHRot(7), 5)).not.toBe(0);
  });

  it('a lattice coordinate carried in a big offset loses the precision (why seeds stay small and p stays local)', () => {
    const pixMm = 25.4 / 300 / 64;
    const [cs, sn] = noiseHRot(7);
    const near = phaseErrorPx(0.5, 0.25, 0.7 / 128, pixMm, cs, sn, 5);
    const far = phaseErrorPx(50000.5, 50000.25, 0.7 / 128, pixMm, cs, sn, 5);
    expect(near).toBeLessThan(0.01);
    expect(far).toBeGreaterThan(0.5);
    expect(far).toBeGreaterThan(50 * near);
  });
});

describe('a consumer program assembled from noiseH: one call site per heavy helper, one colour output', () => {
  const MAIN = /* glsl */ `
uniform vec4 u_a;
uniform float u_pixMm;
in vec2 v_pmm;
out vec4 outColor;
void main() {
  vec3 tooth = bandFbm8(v_pmm, 0.7, u_pixMm, 0.64, 3.0);
  vec3 fa, fb;
  fibres2(v_pmm * vec2(1.0, 0.33), vec4(0.6, 0.4, 0.03, 0.5), vec4(0.15, 0.08, 0.012, 0.5), vec2(0.0, 4.0), u_pixMm, fa, fb);
  float fleck = specks(v_pmm, 0.5, 4.0, 0.08, u_pixMm, 2.0);
  float hair = edgeFibres(v_pmm, 0.2, 0.6, 0.09, 0.3, 0.018, 0.8, u_pixMm, 1.0);
  float digit = sdDigit(v_pmm, int(u_a.x), 2.0, 0.4);
  float grid = lineCov(v_pmm.x, 10.0, 0.3, u_pixMm) + lineCov(v_pmm.y, 10.0, 0.3, u_pixMm);
  float box = sdRBox(v_pmm, vec2(10.0), 2.0);
  float v = vis(0.1, u_pixMm) + hash12(v_pmm);
  outColor = vec4(tooth.x + fa.x + fb.x + fleck + hair + grid, digit, box, v);
}
`;
  const names: NoiseHName[] = ['bandFbm8', 'fibres', 'specks', 'edgeFibres', 'sdDigit', 'lineCov', 'sdRBox', 'vis', 'hash'];
  const lib = noiseH(names);
  const src = `${HEADER}${COLOR}${lib}${MAIN}`;
  const mainAt = src.indexOf('uniform vec4 u_a;');

  it('every heavy helper the consumer uses has exactly one call site, the others none', () => {
    const used = new Set(['bandFbm8', 'fibres2', 'specks', 'edgeFibres', 'sdDigit']);
    for (const h of HEAVY_NOISE_H_HELPERS) {
      expect(countCallSites(src, h, mainAt), `call sites of ${h}`).toBe(used.has(h) ? 1 : 0);
    }
    // the counter is not blind: a consumer that calls a helper twice reports two
    const twice = `${src}\nvoid extra() { vec3 a = bandFbm8(v_pmm, 0.7, u_pixMm, 0.64, 1.0); vec3 b = bandFbm8(v_pmm * 2.0, 0.7, u_pixMm, 0.64, 2.0); }`;
    expect(countCallSites(twice, 'bandFbm8', mainAt)).toBe(3); // main's one plus the two added
    // a definition is not a call
    expect(countCallSites(lib, 'bandFbm8')).toBe(0);
    expect(countCallSites(lib, 'hash42')).toBeGreaterThan(0);
  });

  it('has one colour output, constant loop bounds, balanced brackets and no duplicate function', () => {
    expect(colourOutputs(src)).toBe(1);
    for (const b of loopBounds(src)) expect(b).toMatch(/^-?\d+$/);
    expect(loopBounds(src).length).toBe(loopCount(src));
    expect(bracketBalance(src).ok).toBe(true);
    const defs = definedFunctions(src);
    expect(new Set(defs).size).toBe(defs.length);
    expect(defs).toContain('main');
    expect(src).not.toMatch(/u_noise|fract\s*\(\s*sin/);
  });

  it('the loop band fbm (bandFbmL) is a drop-in for bandFbm8: same arguments, one call site, one constant loop of 8', () => {
    const loopSrc = `${HEADER}${COLOR}${noiseH(['bandFbmL'])}\nuniform float u_pixMm;\nin vec2 v_pmm;\nout vec4 outColor;\nvoid main() { outColor = vec4(bandFbmL(v_pmm, 0.7, u_pixMm, 0.64, 3.0), 1.0); }\n`;
    expect(countCallSites(loopSrc, 'bandFbmL', loopSrc.indexOf('uniform float'))).toBe(1);
    expect(loopBounds(loopSrc)).toEqual(['8']);
    expect(colourOutputs(loopSrc)).toBe(1);
    expect(bracketBalance(loopSrc).ok).toBe(true);
    // it shares the rotation table and the seed offsets with the packed version (same lattice, same field)
    expect(noiseH(['bandFbmL'])).toContain('const vec4 NH_C0');
    expect(noiseH(['bandFbm8'])).toContain('const vec4 NH_C0');
    expect(NH_BAND_FBM_L).not.toContain('nhPack');
    // the packed and the loop version are never both pulled in by one name
    expect(noiseH(['bandFbm8']).includes('bandFbmL(')).toBe(false);
    expect(noiseH(['bandFbmL']).includes('nhPack(')).toBe(false);
  });

  it('beside common.ts NOISE the hash chunk must be left out (identical names would be redefined)', () => {
    const withBoth = definedFunctions(`${HEADER}${COLOR}${NOISE}${noiseH(names)}`);
    expect(new Set(withBoth).size, 'the duplicate hash').toBeLessThan(withBoth.length);
    const ok = `${HEADER}${COLOR}${NOISE}${noiseH(names, { hash: false })}${MAIN.replace('in vec2 v_pmm;', 'in vec2 v_pmm;')}`;
    const defs = definedFunctions(ok);
    expect(new Set(defs).size, `duplicates: ${defs.filter((d, i) => defs.indexOf(d) !== i).join(', ')}`).toBe(defs.length);
    // hash: false drops only the hash, not the chunks that use it
    expect(noiseH(names, { hash: false }).includes('uhash2(')).toBe(false);
    expect(noiseH(names, { hash: false }).includes('vec3 bandFbm8')).toBe(true);
    expect(countCallSites(noiseH(names, { hash: false }), 'hash42')).toBeGreaterThan(0);
  });
});
