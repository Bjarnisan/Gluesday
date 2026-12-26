import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { packStroke } from '../../build/drawing';
import { paintSwell } from '../paintRelief';
import { wettings } from '../paintWet';
import type { PaperTypeId, Project } from '../../model/types';
import type { StoredStroke } from '../../build/drawing';

const W = 210, H = 148;
const mm = (v: number) => Math.round((v * 300) / 25.4);

/** An A5 card with a patch painted on it, 36 x 24 mm, left of the middle and near the foot. */
function card(paper: PaperTypeId, tool: StoredStroke['t'] = 'poster', skill = 0.5, old = false, top = 16, rows = 9): Project {
  const p = createProject({ styleId: 'cutglue' });
  p.canvas = { widthPx: mm(W), heightPx: mm(H), dpi: 300, presetId: 'custom' };
  p.id = 'waves'; // (the card's waves are its own: by its id)
  p.background = { ...p.background, paper: { ...p.background.paper, type: paper } };
  const pts: number[][] = [];
  for (let i = 0; i < rows; i++) pts.push([i % 2 ? -10 : -46, top + i * 3]);
  const s = packStroke(tool, '#c81e32', 5, pts as [number, number][], skill, 3);
  if (old) delete s.e;
  const layer = createTextLayer(p, ' ');
  layer.text = '';
  layer.written = { v: 1, tool, strokes: [s] };
  layer.transform = { ...layer.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
  p.layers = [layer];
  return p;
}

/** The highest the card stands, mm. */
function swing(p: Project): number {
  const f = paintSwell(p)?.card;
  let top = 0;
  if (f) for (let y = 0; y <= H; y += 2) for (let x = 0; x <= W; x += 2) top = Math.max(top, f(x, y));
  return top;
}

describe('thin paper waves under wet brush paint', () => {
  it('runs in pairs of flanks across the grain, from the wet part to the near edge, and dies far off', () => {
    const p = card('printer'), f = paintSwell(p)!.card!;
    expect(swing(p)).toBeGreaterThan(0.4);
    expect(swing(p)).toBeLessThan(1.6);
    // (landscape: the grain lies along x, so the waves go up and down along y; far to the right nothing)
    for (let y = 0; y <= H; y += 4) expect(f(W - 10, y)).toBe(0);
    // across the grain, through the patch: up and down again, flat well above it
    expect(Math.max(...Array.from({ length: H + 1 }, (_, y) => f(77, y)))).toBeGreaterThan(0.4);
    expect(f(77, 20)).toBe(0);
    expect(paintSwell(p)).toBe(paintSwell(p));
  });

  it('puts two to four waves on a sheet painted from top to foot', () => {
    const g = paintSwell(card('printer', 'poster', 0.5, false, -60, 41))!.card!;
    const line = Array.from({ length: H + 1 }, (_, y) => g(77, y));
    // (the full waves; the ones fading out at the two ends stay under this)
    const crests = line.filter((v, y) => v > 0.4 && v > line[y - 1] && v >= line[y + 1]).length;
    expect(crests).toBeGreaterThanOrEqual(2);
    expect(crests).toBeLessThanOrEqual(4);
  });

  it('is much less on thicker paper, and nothing on card', () => {
    const thin = swing(card('printer')), thick = swing(card('construction'));
    expect(thick).toBeGreaterThan(0);
    expect(thick).toBeLessThan(thin / 3);
    expect(paintSwell(card('cardstock'))).toBeNull();
  });

  it('goes by the hand: less for Master paper artist, nothing at God-like', () => {
    expect(swing(card('printer', 'poster', 0.75))).toBeLessThan(swing(card('printer')));
    expect(swing(card('printer', 'poster', 0))).toBeGreaterThan(swing(card('printer')));
    expect(paintSwell(card('printer', 'poster', 1))).toBeNull();
  });

  it('comes from brush paint drawn from now on, not from felt pen, crayon or older paint, and not from a hidden drawing', () => {
    for (const p of [card('printer', 'felt'), card('printer', 'crayon'), card('printer', 'poster', 0.5, true)]) expect(paintSwell(p)).toBeNull();
    const p = card('printer');
    expect(wettings({ ...p, layers: [{ ...p.layers[0], visible: false }] })).toEqual([]);
  });

  it('under a painted piece a thick card stays flat: only the piece waves', () => {
    const p = card('cardstock');
    const piece = createShapeLayer(p, 'rect');
    piece.id = 'piece';
    piece.width = mm(70);
    piece.height = mm(50);
    piece.transform = { ...piece.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
    piece.look = { ...piece.look, paper: { ...(piece.look.paper ?? {}), type: 'printer', marks: { azimuthDeg: 150, strokes: [{ tool: 'poster', color: '#1c4aa8', widthMm: 8, points: [[-20, 0], [20, 0]], skill: 0.5, seed: 1, edge: 3 }] } } } as typeof piece.look;
    p.layers = [piece];
    const s = paintSwell(p)!;
    expect(s.card).toBeNull();
    const f = s.on('piece')!;
    let top = 0;
    for (let y = 50; y <= 98; y += 1) top = Math.max(top, f(W / 2, y));
    expect(top).toBeGreaterThan(0.2);
    expect(f(10, 10)).toBe(0);
  });
});
