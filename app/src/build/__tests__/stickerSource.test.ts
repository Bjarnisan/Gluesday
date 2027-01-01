import { afterEach, describe, expect, it, vi } from 'vitest';
import { cutPiece } from '../../cut';
import { circleRing, lookFor, maskFromRings, MM, source } from '../../cut/__tests__/fixtures';
import { distToPolyline, hasSelfIntersections, signedArea } from '../../geometry';
import { getPaperType } from '../../model/papers';
import { DEFAULT_STICKER } from '../../model/sticker';
import { createPaperMaterials } from '../../three/material';
import { applySticker, stickerSupersample, STICKER_BACKING_COLOR } from '../stickerSource';

const R = 12 * MM;
const W = Math.round(R * 3);
const disc = circleRing(W / 2, W / 2, R);

function discSource(skill: number, withOutline: boolean) {
  const mask = maskFromRings([disc], W, W);
  return source(mask, lookFor('scissors', skill, { marginMm: 2 }), withOutline ? { outline: [disc] } : {});
}

describe('applySticker (GLU-128 build integration)', () => {
  it('cuts a clean outline outlineMm outside the contour at ANY skill, wobble-free', () => {
    const outlines: number[][][][] = [];
    for (const skill of [0, 0.5, 1]) {
      const sticker = { ...DEFAULT_STICKER, outlineMm: 2 };
      const src = applySticker(discSource(skill, true), sticker, MM);
      const cut = cutPiece(src, MM);
      expect(cut.rings.length).toBeGreaterThan(0);
      const outer = cut.rings.reduce((m, r) => (Math.abs(signedArea(r)) > Math.abs(signedArea(m)) ? r : m));
      expect(hasSelfIntersections(outer)).toBe(false);
      // the cut lies 2 mm outside the contour, to within a quarter mm, all the way round
      // (cut rings are in the sticker's own mask px; the contour was shifted by the pad: compare with the source outline)
      const contour = src.outline!;
      void contour;
      const shifted = disc.map((p) => [p[0] + (src.mask.width - W) / 2, p[1] + (src.mask.height - W) / 2] as [number, number]);
      for (const p of outer) expect(Math.abs(distToPolyline(p[0], p[1], shifted, true) / MM - 2)).toBeLessThan(0.25);
      outlines.push(cut.rings);
    }
    // the same line at Daycare and God-like: no hand
    expect(outlines[0]).toEqual(outlines[2]);
    expect(outlines[1]).toEqual(outlines[2]);
  });

  it('shines evenly in 3D paper from version 3 on: it lies flat, and has none of the waves of a loose print', () => {
    const of = (v: 2 | 3 | undefined) => applySticker(discSource(0.5, true), { ...DEFAULT_STICKER, v }, MM).look.paper;
    expect([of(3).evenSheen, of(2).evenSheen, of(undefined).evenSheen]).toEqual([true, undefined, undefined]);
    // (nothing else about it changes)
    const { evenSheen: _, ...rest } = of(3);
    expect(rest).toEqual(of(2));
    const made = (stuck?: true) => createPaperMaterials({ paper: getPaperType('glossy-photo'), seed: 7, ...(stuck ? { stuck } : {}) }).front, now = made(true), was = made();
    expect(['P_WAVE', 'P_STUCK'].map((k) => [k in was.defines!, k in now.defines!])).toEqual([[true, false], [false, true]]);
    const [waves, lean] = [was, now].map((m) => m.userData.paperUniforms.pWave.value as { x: number; y: number });
    expect(lean.x).toBeGreaterThan(4 * waves.x);
    expect(lean.y).toBeLessThan(0.4 * waves.y);
  });

  it('traces the mask when the source has no exact outline, and prints the backing colour over the border', () => {
    const src = applySticker(discSource(0, false), { ...DEFAULT_STICKER, outlineMm: 1.5, backing: 'clear' }, MM);
    expect(src.fill.kind).toBe('printed');
    if (src.fill.kind === 'printed') expect(src.fill.paperColor).toBe(STICKER_BACKING_COLOR.clear);
    expect(src.look.cut.tool).toBe('laser');
    expect(src.marginMm).toBe(0);
    // the mask covers the picture and the border, and is empty in the corner
    const m = src.mask;
    expect(m.data[(m.height >> 1) * m.width + (m.width >> 1)]).toBe(255);
    expect(m.data[0]).toBe(0);
    // grown by the border on every side
    expect(m.width).toBeGreaterThan(W + 2 * Math.round(1.5 * MM));
    expect(src.originX).toBeLessThan(discSource(0, false).originX);
  });

  it('marks only a clear-film sticker for the see-through shader (white backing leaves the look untouched)', () => {
    const clear = applySticker(discSource(0, false), { ...DEFAULT_STICKER, backing: 'clear' }, MM);
    const white = applySticker(discSource(0, false), { ...DEFAULT_STICKER, backing: 'white' }, MM);
    expect(clear.look.paper.clearFilm).toBe(true);
    expect('clearFilm' in white.look.paper).toBe(false);
  });

  it('a liner grows the piece by the liner margin; without it the result is the old one', () => {
    const plain = applySticker(discSource(0, true), { ...DEFAULT_STICKER, outlineMm: 1.5 }, MM);
    const off = applySticker(discSource(0, true), { ...DEFAULT_STICKER, outlineMm: 1.5, liner: false }, MM);
    expect(off.mask).toEqual(plain.mask);
    const withLiner = applySticker(discSource(0, true), { ...DEFAULT_STICKER, outlineMm: 1.5, liner: true }, MM);
    expect(withLiner.mask.width).toBeGreaterThan(plain.mask.width + Math.round(2 * 1.4 * MM));
  });

  it('gloss 0..1 rides on the piece paper gloss override (clamped)', () => {
    expect(applySticker(discSource(0, true), { ...DEFAULT_STICKER, gloss: 0.3 }, MM).look.paper.gloss).toBe(0.3);
    expect(applySticker(discSource(0, true), { ...DEFAULT_STICKER, gloss: 1 }, MM).look.paper.gloss).toBe(1);
  });

  it('a border of 0 cuts right on the contour; an empty mask is returned unchanged', () => {
    const src = applySticker(discSource(0, true), { ...DEFAULT_STICKER, outlineMm: 0 }, MM);
    const cut = cutPiece(src, MM);
    expect(cut.rings.length).toBeGreaterThan(0);
    const empty = discSource(0, false);
    empty.mask.data.fill(0);
    expect(applySticker(empty, DEFAULT_STICKER, MM)).toBe(empty);
  });
});

describe('sticker picture edge supersampling', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('draws the clipped picture on a 2x canvas and scales it down onto the sheet; output size unchanged', () => {
    const made: { w: number; h: number; calls: string[] }[] = [];
    class FakeCanvas {
      rec = { w: 0, h: 0, calls: [] as string[] };
      constructor(w: number, h: number) {
        this.rec.w = w;
        this.rec.h = h;
        made.push(this.rec);
      }
      getContext() {
        const calls = this.rec.calls;
        return new Proxy({}, { get: (_t, k) => (k === 'drawImage' || k === 'clip' || k === 'scale' ? () => void calls.push(String(k)) : () => {}), set: () => true });
      }
    }
    vi.stubGlobal('OffscreenCanvas', FakeCanvas);
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} closePath() {} });
    const base = discSource(0, true);
    const src = applySticker(base, { ...DEFAULT_STICKER, outlineMm: 2 }, MM);
    const { width: w, height: h } = src.mask;
    expect(src.fill.kind).toBe('printed');
    const target = new FakeCanvas(w, h);
    const outer: string[] = [];
    const ctx = target.getContext() as unknown as OffscreenCanvasRenderingContext2D;
    if (src.fill.kind === 'printed') src.fill.draw(ctx, w, h);
    void outer;
    const big = made.find((m) => m.w === w * 2 && m.h === h * 2);
    expect(big, 'a 2x canvas was made').toBeTruthy();
    expect(big!.calls).toContain('scale');
    expect(big!.calls).toContain('clip');
    expect(target.rec.calls).toContain('drawImage'); // the 2x canvas is scaled down onto the sheet
    expect(src.mask.width).toBe(base.mask.width + 2 * (Math.ceil(2 * MM) + 3));
  });

  it('skips the supersample for very large stickers', () => {
    expect(stickerSupersample(1000, 1000)).toBe(2);
    expect(stickerSupersample(3000, 3000)).toBe(1);
  });
});
