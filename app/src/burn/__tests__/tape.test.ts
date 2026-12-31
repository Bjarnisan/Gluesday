/**
 * Paper tape burns as the thin paper it is: with the card under it, a little sooner where it hangs free, and what is cut loose falls off. Other tape, and
 * every strip made before (no TapeLayer.charV), shrinks and darkens as it always did.
 */
import { describe, expect, it } from 'vitest';
import { layerMatrix } from '../../engine/Engine';
import { decodeBurn, emptyGrid, encodeBurn, sampleBurn, type BurnMap } from '../../model/burn';
import { createProject, createTapeLayer } from '../../model/factory';
import type { Project, TapeKind, TapeLayer } from '../../model/types';
import { mat3Apply, mat3Invert } from '../../render/glkit';
import { singeEdges } from '../edges';
import { buildGrid, burnResult, writeBurn, type BurnResult, type Shapes } from '../grid';
import { burnsAsPaper } from '../tape';

const shapes: Shapes = { built: () => undefined, matrix: (l, b) => layerMatrix(l, b) };
const card = (): Project => ({ ...createProject({ dpi: 100, sizeMm: { w: 100, h: 140 } }), id: 'a card with tape' });
const mm = 100 / 25.4;
function strip(p: Project, tape: TapeKind, x: number, y: number, more: Partial<TapeLayer> = {}): TapeLayer {
  return { ...createTapeLayer(p, x * mm, y * mm, 0), id: tape, seed: 5, tape, lengthMm: 40, widthMm: 15, color: '#e6d9b3', ...more };
}
function edges(p: Project, skill = 0.5): BurnResult {
  const g = buildGrid(p, shapes);
  singeEdges(g, skill, 3);
  g.sim.crumble();
  return burnResult(g, shapes);
}
function match(p: Project, x: number, y: number, held = 2): BurnResult {
  const g = buildGrid(p, shapes);
  for (let t = 0; t < 6; t += 1 / 60) {
    if (t < held) g.sim.permit(x, y, 14);
    g.sim.stepHeld(1 / 60, t < held ? [{ x, y, power: 4, radius: 3.6 }] : [], t < held ? 0 : 3.2);
  }
  g.sim.crumble();
  return burnResult(g, shapes);
}
/** How much of the strip, and of the card, is gone at a spot of the card, mm. */
const of = (l: TapeLayer, r: BurnResult) => { const g = decodeBurn(r.layers.find((c) => c.id === l.id)!.burn!), inv = mat3Invert(layerMatrix(l, null)); return (x: number, y: number, what: 'gone' | 'scorch' = 'gone') => { const [u, v] = mat3Apply(inv, x * mm, y * mm); return sampleBurn(g, g[what], u, v); }; };
const ofCard = (r: BurnResult) => { const g = decodeBurn(r.card!); return (x: number, y: number, what: 'gone' | 'scorch' = 'gone') => sampleBurn(g, g[what], x * mm, y * mm); };

/** A card with a clean round hole from before. */
function holeAt(x: number, y: number, r: number): BurnMap {
  const g = emptyGrid(0, 0, mm, 100, 140);
  for (let k = 0; k < g.gone.length; k++) if (Math.hypot((k % 100) + 0.5 - x, Math.floor(k / 100) + 0.5 - y) < r) g.gone[k] = 255;
  return encodeBurn(g);
}

describe('paper tape in a fire', () => {
  it('is masking and washi tape, on strips made since', () => {
    const p = card();
    for (const [kind, is] of [['masking', true], ['washi', true], ['clear', false], ['glitter', false], ['duct', false], ['electrical', false]] as const) {
      expect(burnsAsPaper(strip(p, kind, 50, 50)), kind).toBe(is);
      expect(burnsAsPaper(strip(p, kind, 50, 50, { charV: undefined })), `${kind} from before`).toBe(false);
    }
  });

  it('across a burnt edge it ends where the card ends, browns there, keeps its size, and nothing is left hanging beside the card', () => {
    for (const kind of ['masking', 'washi'] as const)
      for (const overEdge of ['out', 'cut'] as const) {
        const p = card(), l = strip(p, kind, 95, 70, { overEdge }); // (from 75 to 115 mm: 15 mm of it beyond the card)
        p.layers = [l];
        const r = edges(p), at = of(l, r), under = ofCard(r);
        expect(r.layers).toHaveLength(1);
        expect(r.layers[0].tape).toBeUndefined();
        let end = 0, cardEnd = 0;
        for (let y = 64; y <= 76; y += 2) {
          for (let x = 80; x < 100; x += 0.2) { if (at(x, y) < 0.5) end = Math.max(end, x); if (under(x, y) < 0.5) cardEnd = Math.max(cardEnd, x); }
          for (let x = 100; x < 116; x += 0.5) expect(at(x, y), `${kind} at ${x}, ${y}`).toBeGreaterThan(0.5);
        }
        // (the upper sheet is never beyond the lower one, and hardly further back)
        expect(end).toBeLessThanOrEqual(cardEnd + 0.4);
        expect(end).toBeGreaterThan(cardEnd - 4);
        expect(at(end - 0.6, 70, 'scorch')).toBeGreaterThan(0.2);
        expect(at(80, 70, 'scorch')).toBeLessThan(0.1);
      }
  });

  it('a piece of it that a thing over the edge holds stays', () => {
    const p = card(), l = strip(p, 'masking', 95, 70, { overEdge: 'out' }), far = strip(p, 'duct', 112, 70, { id: 'held', overEdge: 'out' });
    l.holds = { v: 1, ids: ['held'], card: true };
    p.layers = [far, l];
    expect(of(l, edges(p))(110, 70)).toBeLessThan(0.5);
  });

  it('burns through with the card under the match, and not beside it', () => {
    const p = card(), l = strip(p, 'washi', 50, 70);
    p.layers = [l];
    const r = match(p, 50, 70), at = of(l, r), under = ofCard(r);
    expect([at(50, 70), under(50, 70)]).toEqual([1, 1]);
    let both = 0, only = 0;
    for (let x = 32; x <= 68; x += 0.5) for (let y = 64; y <= 76; y += 0.5) { if (at(x, y) > 0.5) { if (under(x, y) > 0.5) both++; else only++; } }
    expect(both).toBeGreaterThan(50);
    expect(only).toBeLessThan(0.6 * both);
    expect(at(33, 70)).toBe(0);
  });

  it('burns sooner where it hangs over a hole than where it is stuck on', () => {
    const burnt = (hole: boolean): number => {
      const p = card(), l = strip(p, 'masking', 50, 70, { lengthMm: 60 });
      if (hole) p.burn = holeAt(50, 70, 7);
      p.layers = [l];
      const g = buildGrid(p, shapes), i = Math.round(70 / g.cellMm) * g.sim.w + Math.round(50 / g.cellMm);
      for (let t = 0; t < 5; t += 1 / 60) { g.sim.permit(50, 70, 14); g.sim.stepHeld(1 / 60, [{ x: 50, y: 70, power: 4, radius: 3.6 }], 0); if (g.sim.f[g.level.get('masking')!][i] < 0.5) return t; }
      return 9;
    };
    expect(burnt(true)).toBeLessThan(burnt(false));
  });

  it('a strip that burns again goes on from where it was', () => {
    const p = card(), l = strip(p, 'masking', 80, 70);
    p.layers = [l];
    writeBurn(p, edges(p));
    const once = p.layers[0].burn!, r = match(p, 72, 70);
    const now = decodeBurn(r.layers[0].burn!), was = decodeBurn(once);
    expect([now.w, now.h]).toEqual([was.w, was.h]);
    expect(now.gone.every((v, k) => v >= was.gone[k])).toBe(true);
    expect(now.gone.reduce((n, v) => n + (v > 127 ? 1 : 0), 0)).toBeGreaterThan(was.gone.reduce((n, v) => n + (v > 127 ? 1 : 0), 0) + 40);
  });

  it('is gone with the paper when hardly any of it is left', () => {
    const p = card();
    p.layers = [strip(p, 'masking', 102, 70, { lengthMm: 8, overEdge: 'out' })];
    expect(edges(p, 0.1).layers).toEqual([{ id: 'masking', remove: true }]);
  });
});

describe('any other strip', () => {
  it('shrinks and darkens, a paper one from before too, and has no marks', () => {
    for (const [kind, charV] of [['clear', 1], ['glitter', 1], ['duct', 1], ['electrical', 1], ['masking', undefined], ['washi', undefined]] as const) {
      const p = card(), l = strip(p, kind, 60, 70, { charV });
      p.layers = [l];
      const [c] = match(p, 60, 70).layers;
      expect(c.burn, kind).toBeUndefined();
      expect(c.tape!.lengthMm, kind).toBeLessThan(40);
      expect(c.tape!.color, kind).not.toBe(l.color);
    }
  });
});
