import { describe, expect, it } from 'vitest';
import { captureFor, captureLighting, RETRO_PALETTES, RETRO_VARIANT_PRESETS, renderableCapture } from '../../model/capture';
import { captureLayout, captureRaster, nativeGrid } from '../../model/captureLayout';
import { captureFinish } from '../../model/capture';
import type { RetroVariant } from '../../model/types';
import { SHIPPED_FEATURES } from '../capture/caps';
import { osdText } from '../capture/osd';
import { RETRO_PALETTE_ID, screenLookFor } from '../capture/screenLook';
import { cameraNoise, cameraNoiseCurve } from '../capture/uniforms';
import { FIXED_PALETTES } from '../shaders/screenLookOther';

describe('90s computer art (RND-100)', () => {
  it('lights flat by default and by the user only when asked (RND-112)', () => {
    expect(captureLighting(captureFor('retro')).replaceWith).toBe('flat');
    expect(captureLighting(captureFor('retro', { retro: { light: 'mine' } })).replaceWith).toBeNull();
  });

  it('every variant is shipped, drawn by the composite (no native raster pass) and keeps its mode', () => {
    for (const variant of Object.keys(RETRO_VARIANT_PRESETS) as RetroVariant[]) {
      const c = captureFor('retro', { retro: { ...RETRO_VARIANT_PRESETS[variant], variant } });
      expect(renderableCapture(c, SHIPPED_FEATURES), variant).toBe(c);
      const layout = captureLayout({ widthPx: 1500, heightPx: 2100, dpi: 300 }, captureFinish(c, false), c);
      expect(captureRaster(layout, c)).toBeNull();
      const g = nativeGrid(layout, c)!;
      const look = screenLookFor(c);
      expect(look.kind).toBe(3);
      expect(look.lines, variant).toBe(Math.max(g.nativeW, g.nativeH));
      for (const p of RETRO_PALETTES[variant]) expect(RETRO_PALETTE_ID[p]).toBeGreaterThanOrEqual(0);
    }
  });

  it('the fixed palettes have the sizes the shader assumes', () => {
    expect([FIXED_PALETTES.desktop16.length, FIXED_PALETTES.classic16.length, FIXED_PALETTES.paintbox28.length]).toEqual([16, 16, 28]);
  });
});

describe('Studio render and old photo', () => {
  it('ask for their looks', () => {
    expect(screenLookFor(captureFor('render')).kind).toBe(4);
    expect(screenLookFor(captureFor('render', { render: { backdrop: 'table' } })).a[1]).toBe(2);
    expect(screenLookFor(captureFor('antique')).kind).toBe(5);
  });
  it('clay and early 3D fall back to Studio', () => {
    for (const variant of ['clay', 'early3d'] as const) {
      expect(renderableCapture(captureFor('render', { render: { variant } }), SHIPPED_FEATURES).render.variant).toBe('studio');
    }
  });
});

describe('camcorder REC marker', () => {
  it('takes the PLAY marker place and lights the dot', () => {
    const c = captureFor('vhs', { vhs: { playOsd: true, recOsd: true } });
    expect(osdText(c).play).toBe('REC');
    expect(screenLookFor(c).b[3]).toBeGreaterThan(10);
    expect(screenLookFor(captureFor('vhs')).b[3]).toBe(0);
  });
});

describe('camera noise (RND-120)', () => {
  it('the encoded sd falls from shadows to highlights and is 1 x the control at mid-grey', () => {
    let last = Infinity;
    for (let L = 0.05; L <= 1; L += 0.05) {
      expect(cameraNoiseCurve(L)).toBeLessThanOrEqual(last);
      last = cameraNoiseCurve(L);
    }
    expect(cameraNoise([1, 1, 1])[3] * cameraNoiseCurve(0.5)).toBeCloseTo(1, 9);
  });
  it('blue is noisiest under lamp light, channels equal under neutral light', () => {
    const [r, b] = cameraNoise([1.3, 0.95, 0.5]);
    expect(b).toBeGreaterThan(1);
    expect(r).toBeLessThan(1);
    expect(cameraNoise([1, 1, 1]).slice(0, 2)).toEqual([1, 1]);
  });
});
