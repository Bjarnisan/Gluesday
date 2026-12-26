import { describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../../model/factory';
import { packStroke } from '../../build/drawing';
import { hasWaves, spillRelief, RELIEF_PX_PER_MM } from '../relief';
import { paintedIds, wettings } from '../paintWet';
import type { PaperTypeId, Project } from '../../model/types';
import type { StoredStroke } from '../../build/drawing';

const W = 100, H = 80;
const mm = (v: number) => Math.round((v * 300) / 25.4);

/** A card with a patch painted on it, 36 x 24 mm in its left half. */
function card(paper: PaperTypeId, tool: StoredStroke['t'] = 'poster', skill = 0.5, old = false): Project {
  const p = createProject({ styleId: 'cutglue' });
  p.canvas = { widthPx: mm(W), heightPx: mm(H), dpi: 300, presetId: 'custom' };
  p.background = { ...p.background, paper: { ...p.background.paper, type: paper } };
  const pts: number[][] = [];
  for (let i = 0; i <= 8; i++) pts.push([i % 2 ? 6 : -30, -12 + i * 3]);
  const s = packStroke(tool, '#c81e32', 5, pts as [number, number][], skill, 3);
  if (old) delete s.e;
  const layer = createTextLayer(p, ' ');
  layer.text = '';
  layer.written = { v: 1, tool, strokes: [s] };
  layer.transform = { ...layer.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
  p.layers = [layer];
  return p;
}

/** The highest and lowest the sheet stands, mm, and the steepest it leans. */
function heights(p: Project): { up: number; down: number; slope: number } {
  const m = spillRelief(p);
  let up = 0, down = 0, slope = 0;
  if (m)
    for (let q = 0; q < m.data.length; q += 4) {
      up = Math.max(up, m.data[q + 2]);
      down = Math.min(down, m.data[q + 2]);
      slope = Math.max(slope, Math.hypot(m.data[q], m.data[q + 1]));
    }
  return { up, down, slope };
}
const swing = (p: Project) => heights(p).up - heights(p).down;

describe('thin paper waves under wet brush paint', () => {
  it('is low and broad on copy paper, and flat away from the paint', () => {
    const p = card('printer');
    const h = heights(p);
    expect(h.up - h.down).toBeGreaterThan(0.15);
    expect(h.up - h.down).toBeLessThan(1);
    expect(h.slope).toBeLessThan(0.15);
    const m = spillRelief(p)!;
    expect(m.data[(Math.round(70 * RELIEF_PX_PER_MM) * m.width + Math.round(92 * RELIEF_PX_PER_MM)) * 4 + 2]).toBe(0);
    expect(spillRelief(p)).toBe(m);
  });

  it('is much less on thicker paper, and nothing on card', () => {
    const thin = swing(card('printer')), thick = swing(card('construction'));
    expect(thick).toBeGreaterThan(0);
    expect(thick).toBeLessThan(thin / 3);
    expect(spillRelief(card('cardstock'))).toBeNull();
  });

  it('goes by the hand: less for Master paper artist, nothing at God-like', () => {
    expect(swing(card('printer', 'poster', 0.75))).toBeLessThan(swing(card('printer')));
    expect(swing(card('printer', 'poster', 0))).toBeGreaterThan(swing(card('printer')));
    expect(spillRelief(card('printer', 'poster', 1))).toBeNull();
  });

  it('comes from brush paint drawn from now on, not from felt pen, crayon or older paint', () => {
    for (const p of [card('printer', 'felt'), card('printer', 'crayon'), card('printer', 'poster', 0.5, true)]) {
      expect(hasWaves(p)).toBe(false);
      expect(spillRelief(p)).toBeNull();
      expect(paintedIds(p).size).toBe(0);
    }
  });

  it('is gone when the drawing is hidden, and lifts the drawing with the card in 3D', () => {
    const p = card('printer');
    expect(paintedIds(p).has(p.layers[0].id)).toBe(true);
    expect(wettings({ ...p, layers: [{ ...p.layers[0], visible: false }] })).toEqual([]);
  });
});
