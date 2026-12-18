/**
 * detail.ts (lane N4): structure of the two render-detail programs (no GL here; the compile and the pixels are measured by
 * tests/zoom/detail-harness.mjs).
 */
import { describe, expect, it } from 'vitest';
import { PIECE_FS, PIECE_VS } from '../shaders/piece';
import { NOISE } from '../shaders/common';
import {
  DETAIL_CARD_FS,
  DETAIL_CARD_PROGRAM,
  DETAIL_FS,
  DETAIL_GEOMETRY_UNIFORMS,
  DETAIL_PROGRAM,
  DETAIL_SAMPLERS,
  DETAIL_UNIFORMS,
  DETAIL_VS,
  buildDetailFs,
  cardSdfChunk,
} from '../shaders/detail';
import { HEAVY_NOISE_H_HELPERS } from '../shaders/noiseH';
import { bracketBalance, colourOutputs, countCallSites, definedFunctions, loopBounds, loopCount, stripGlslComments } from '../shaders/noiseHRef';

const variants: [string, string][] = [
  ['piece', DETAIL_FS],
  ['card', DETAIL_CARD_FS],
];

describe('render-detail programs', () => {
  it('names and vertex shader', () => {
    expect(DETAIL_PROGRAM).toBe('render-detail');
    expect(DETAIL_CARD_PROGRAM).toBe('render-detail-card');
    expect(DETAIL_VS).toBe(PIECE_VS);
  });
  for (const [name, fs] of variants) {
    describe(`${name} variant`, () => {
      const src = stripGlslComments(fs);
      it('is balanced, has one colour output and a version header', () => {
        expect(fs.trimStart().startsWith('#version 300 es')).toBe(true);
        expect(bracketBalance(src).ok).toBe(true);
        expect(colourOutputs(src)).toBe(1);
      });
      it('has only constant loop bounds', () => {
        const lb = loopBounds(src);
        expect(lb.length).toBeGreaterThan(0);
        expect(lb.length).toBe(loopCount(src));
        for (const b of lb) expect(b, b).toMatch(/^-?\d+$/);
      });
      it('calls each heavy helper at most once (Z3)', () => {
        for (const fn of [...HEAVY_NOISE_H_HELPERS, 'detailHairs']) expect(countCallSites(src, fn), fn).toBeLessThanOrEqual(1);
        expect(countCallSites(src, 'bandFbm4')).toBe(1); // the tooth: 4 octaves, packed
        expect(countCallSites(src, 'bandFbmL')).toBe(0);
        expect(countCallSites(src, 'bandFbm8')).toBe(0);
        expect(countCallSites(src, 'fibres2')).toBe(1);
        expect(countCallSites(src, 'specks')).toBe(1);
        expect(countCallSites(src, 'detailHairs')).toBe(1);
              });
      it('declares every uniform of the contract and nothing undeclared is sampled', () => {
        for (const u of [...DETAIL_UNIFORMS, 'u_texSize', 'u_pieceScale', 'u_pieceRotV', 'u_pxPerMm', 'u_scale', 'u_grainV', 'u_clip']) expect(src).toMatch(new RegExp(`uniform\\s+\\w+\\s+${u}\\b`));
        expect(DETAIL_GEOMETRY_UNIFORMS).toContain('u_view');
        const samplers = [...src.matchAll(/uniform\s+sampler2D\s+(\w+)/g)].map((m) => m[1]);
        expect(samplers.sort()).toEqual([...(name === 'piece' ? DETAIL_SAMPLERS.piece : DETAIL_SAMPLERS.card)].sort());
      });
      it('writes the premultiplied sRGB multiplier pair (rgb = hair, a = multiplier)', () => {
        expect(src).toMatch(/pow\(m, 1\.0 \/ 2\.2\)/);
        expect(src).toMatch(/o_color = vec4\(hairC \* hairA, \(1\.0 - hairA\)/);
      });
      it('defines no function twice', () => {
        const names = definedFunctions(src);
        expect(new Set(names).size).toBe(names.length);
      });
    });
  }
  it('PIECE variant has no u_noise, no vnoise and no fract(sin()) hash (Z2 / Z3)', () => {
    const src = stripGlslComments(DETAIL_FS);
    expect(src).not.toMatch(/u_noise/);
    expect(src).not.toMatch(/\bvnoise4?\s*\(/);
    expect(src).not.toMatch(/fract\s*\(\s*sin\s*\(/);
  });
  it('CARD variant reuses the card path SDF and noise by import, not by copy', () => {
    const chunk = cardSdfChunk();
    expect(chunk).toContain('cardSdfAt');
    expect(chunk).toContain('cardDisp');
    expect(chunk).toContain('cardNormal');
    expect(PIECE_FS).toContain(chunk); // the very text of the card path
    expect(DETAIL_CARD_FS).toContain(chunk);
    expect(DETAIL_CARD_FS).toContain(NOISE);
    expect(DETAIL_CARD_FS).toMatch(/uniform\s+sampler2D\s+u_noise/);
    // the integer hash exists once (NOISE's), noiseH was asked for hash:false
    expect(definedFunctions(stripGlslComments(DETAIL_CARD_FS)).filter((f) => f === 'uhash2').length).toBe(1);
    expect(DETAIL_CARD_FS).toMatch(/cardSdfAt\(v_canvas, u_clip\.xy/);
  });
  it('the tooth part can be switched off for cost measurements and then has no bandFbm', () => {
    const off = stripGlslComments(buildDetailFs(false, { tooth: false }));
    expect(countCallSites(off, 'bandFbm4')).toBe(0);
    expect(countCallSites(off, 'fibres2')).toBe(1);
  });
});


