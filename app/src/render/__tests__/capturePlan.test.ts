import { describe, expect, it } from 'vitest';
import { TAPE_TENT_REACH_MM, alignFor, apronFor, captureReachMm, gatherLevel, planCapture, regionReachMm, tileGrid, viewApron, viewReachMm } from '../capture/plan';
import { EDGE_AO_REACH_MM } from '../edgeOcclusion';
import { captureFor, captureFromLegacy } from '../../model/capture';
import { captureLayout, nativeGrid as captureRaster } from '../../model/captureLayout';
import type { Finish } from '../../model/types';

const CARD = { widthPx: 1500, heightPx: 2100, dpi: 300 };
const plain = (showSurface = false): Finish => ({ mode: 'photo', vignette: 0, grain: 0, showSurface });

describe('capture plan: alignment, apron, tiles [R2] [RV10]', () => {
  it('alignFor / apronFor', () => {
    expect([alignFor(0), alignFor(4), alignFor(5), alignFor(6), alignFor(7.2)]).toEqual([64, 64, 64, 128, 512]);
    // 2x 5x7 + table: 23.6 px/mm; 3.5 mm reach + fine glow levels <= 2 -> 83 + 24 + 8 = 115 -> 128
    expect(apronFor(3.5, 300 / 25.4, 2, 2, 64)).toBe(128);
    expect(apronFor(0, 300 / 25.4, 1, 0, 64)).toBe(64);
    for (const a of [apronFor(5.2, 11.8, 2, 4, 64), apronFor(1, 11.8, 0.5, 1, 128)]) expect(a % 64).toBe(0);
  });

  it('tileGrid covers every pixel exactly once, origins and sizes on alignPx, within maxTile', () => {
    const cases: [number, number, number, number, number][] = [
      [1500, 2100, 128, 64, 1000],
      [3540, 4740, 128, 64, 4096],
      [3540, 4740, 192, 64, 1000],
      [7, 5, 64, 64, 4096],
      [4097, 63, 64, 64, 4096],
      [2048, 2048, 256, 128, 2048],
    ];
    for (const [W, H, apron, align, maxTile] of cases) {
      const tiles = tileGrid(W, H, apron, align, maxTile);
      const hits = new Uint8Array(W * H);
      for (const t of tiles) {
        expect(Math.abs(t.rx % align), 'rx').toBe(0);
        expect(Math.abs(t.ry % align), 'ry').toBe(0);
        expect(t.rw % align, 'rw').toBe(0);
        expect(t.rh % align, 'rh').toBe(0);
        expect(t.rw).toBeLessThanOrEqual(maxTile);
        expect(t.rh).toBeLessThanOrEqual(maxTile);
        // the apron is rendered on every side, also at the frame border [RV10]
        expect(t.x - t.rx).toBe(apron);
        expect(t.y - t.ry).toBe(apron);
        expect(t.rx + t.rw).toBeGreaterThanOrEqual(t.x + t.w + apron);
        expect(t.ry + t.rh).toBeGreaterThanOrEqual(t.y + t.h + apron);
        for (let y = t.y; y < t.y + t.h; y++) for (let x = t.x; x < t.x + t.w; x++) hits[y * W + x]++;
      }
      expect(hits.every((h) => h === 1), `${W}x${H} @ ${maxTile}`).toBe(true);
    }
    // tile=1000 with the 128 apron: steps of 704
    expect(tileGrid(1500, 2100, 128, 64, 1000).map((t) => [t.x, t.y]).slice(0, 4)).toEqual([[0, 0], [704, 0], [1408, 0], [0, 704]]);
    expect(() => tileGrid(100, 100, 512, 64, 1000)).toThrow();
  });

  it('native grids (captureRaster) on a 5x7 card', () => {
    const vhs = captureFor('vhs');
    const r1 = captureRaster(captureLayout(CARD, plain(), vhs), vhs);
    expect(r1 && [r1.nativeW, r1.nativeH]).toEqual([343, 480]);
    const cam = captureFor('camera', { camera: { body: 'compact', megapixels: 2 } });
    const r2 = captureRaster(captureLayout(CARD, plain(), cam), cam);
    expect(r2 && [r2.nativeW, r2.nativeH]).toEqual([857, 1200]);
    const retro = captureFor('retro', { retro: { resolution: 'low' } });
    const r3 = captureRaster(captureLayout(CARD, plain(), retro), retro);
    expect(r3 && [r3.nativeW, r3.nativeH]).toEqual([229, 267]);
  });

  it('planCapture: optical modes have an apron on alignPx, raster modes none, every glare export reads one prepass', () => {
    const p = { canvas: CARD, finish: plain(true) } as Parameters<typeof planCapture>[0];
    const cam = captureFor('camera', { camera: { depthOfField: 0.3, glow: 0.35 } });
    const ex = planCapture(p, cam, 2, 1, { export: true, tiled: true });
    expect(ex.alignPx).toBe(64);
    expect(ex.apronPx % 64).toBe(0);
    expect(ex.glow && ex.linMips).toBe(true);
    expect(ex.globalGlow).not.toBeNull();
    expect(ex.globalGlow!.fromLevel).toBe(1);
    expect(ex.glowLevels).toBe(0);
    // (as built: one tile or many, the glare comes from the same prepass, so every tiling agrees)
    expect(planCapture(p, cam, 2, 1, { export: true, tiled: false }).globalGlow).toEqual(ex.globalGlow);
    expect(ex.globalGlow!.scale * Math.max(CARD.widthPx, CARD.heightPx)).toBeLessThanOrEqual(1024 * 1.2);
    const vp = planCapture(p, cam, 0.5, 2, { export: false, tiled: false });
    expect([vp.globalGlow, vp.glowLevels]).toEqual([null, 5]);
    // the DOF gather's coarse lin mips are inside the apron: 3 texels of the coarsest sampled level beyond the reach
    const reachPx = ex.reachMm * (CARD.dpi / 25.4) * 2;
    expect(ex.apronPx).toBeGreaterThanOrEqual(reachPx + 3 * 2 ** (gatherLevel(reachPx) + 1));
    expect([gatherLevel(1), gatherLevel(4), gatherLevel(8.1), gatherLevel(1e4)]).toEqual([0, 0, 2, 5]);
    const vhs = planCapture(p, captureFor('camera', { camera: { body: 'compact' } }), 1, 1, { export: true, tiled: true });
    expect(vhs.raster).not.toBeNull();
    expect(vhs.apronPx).toBe(0);
    const clean = planCapture(p, captureFromLegacy({ mode: 'clean', vignette: 0.1, grain: 0.1 }), 1, 1, { export: true, tiled: false });
    expect([clean.glow, clean.linMips, clean.reachMm]).toEqual([false, false, 0]);
  });
});

describe('the view frame reach [W2]', () => {
  it('a region served by the whole-frame glare prepass does not carry the near-glare reach; the frost only with a translucent sheet', () => {
    const cam = captureFor('camera', { camera: { depthOfField: 0, glow: 0.35, lens: 0.3 } });
    const full = captureReachMm(cam, 1500, 300 / 25.4);
    const region = regionReachMm(cam, 1500, 300 / 25.4, true);
    expect(region).toBeLessThan(full);
    expect(regionReachMm(cam, 1500, 300 / 25.4, false)).toBe(full);
    const noGlow = captureFor('camera', { camera: { depthOfField: 0, glow: 0, lens: 0.3 } });
    expect(regionReachMm(noGlow, 1500, 300 / 25.4, true)).toBe(captureReachMm(noGlow, 1500, 300 / 25.4));
    expect(viewReachMm(0.3, false, 3.5)).toBe(0.3);
    expect(viewReachMm(0.3, true, 3.5)).toBeCloseTo(3.8, 12);
  });
  it('W2c D3: the scene stages (frost, tape tent, edge-shadow ring) add their LARGEST reach, not their sum, to the capture reach (the export apron is one 3.5 mm constant)', () => {
    expect(TAPE_TENT_REACH_MM).toBe(1.2);
    expect(viewReachMm(0.3, false, 3.5, TAPE_TENT_REACH_MM)).toBeCloseTo(1.5, 12);
    expect(viewReachMm(0.3, false, 3.5, EDGE_AO_REACH_MM)).toBeCloseTo(2.64, 12); // the ring 2.34 (was 3.3 mm: 3.6)
    expect(viewReachMm(0.3, true, 3.5, EDGE_AO_REACH_MM)).toBeCloseTo(3.8, 12); // frost 3.5 holds the ring 2.34
    expect(viewReachMm(0.3, true, 3.5, 0)).toBeCloseTo(3.8, 12);
    expect(viewReachMm(0.3, false, 3.5, -1)).toBe(0.3);
    // never beyond the export's scene apron on top of the capture's reach
    for (const stage of [0, TAPE_TENT_REACH_MM, EDGE_AO_REACH_MM]) for (const tr of [false, true]) expect(viewReachMm(0.3, tr, 3.5, stage)).toBeLessThanOrEqual(0.3 + 3.5 + 1e-12);
  });
  it('W2c D3: viewApron follows the export formula; the mip term follows the blur only, so the ring does not buy 3 texels of a coarse mip', () => {
    const ppm = 300 / 25.4;
    const plain = viewApron(0.225, false, 3.5, 0, ppm);
    const ring = viewApron(0.225, false, 3.5, EDGE_AO_REACH_MM, ppm);
    for (const s of [1, 2, 4, 8, 16]) {
      expect(plain(s)).toBe(apronFor(0.225, ppm, s, gatherLevel(Math.ceil(0.225 * ppm * s)), 1));
      expect(ring(s)).toBe(apronFor(0.225 + EDGE_AO_REACH_MM, ppm, s, gatherLevel(Math.ceil(0.225 * ppm * s)), 1));
      expect(ring(s)).toBeGreaterThan(plain(s));
    }
  });
  it('an apron too large for the tile says what does not fit', () => {
    expect(() => tileGrid(100, 100, 512, 64, 1000)).toThrow(/apron of 512 px/);
  });
});
