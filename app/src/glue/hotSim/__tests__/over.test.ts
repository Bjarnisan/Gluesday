/** Hot glue over cut-outs of different height (GLU-162): over.ts, and the map the views and the photo read. */
import { describe, expect, it, vi } from 'vitest';
import type { PressPiece } from '../../hotPress';
import { buildHotLayerMap } from '../../strokes';
import { crossesEdge, groundOf, overGroup, underPieces, type OverJob } from '../over';
import { solveStrokeQuick, strokeJob } from '../stroke';

// (whole strokes are laid here: seconds on a machine that is busy)
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const rect = (x0: number, y0: number, x1: number, y1: number, thick: number, raise = 0): PressPiece => ({ rings: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], pressing: 0.5, mm: thick + raise, thick, raise });

/** The glue of a stroke as it leaves the gun, before it is laid over anything: once for each hand and width. */
const shapes = new Map<string, ReturnType<typeof solveStrokeQuick>>();
/** A line of 60 mm along y = 15 over these pieces. */
function lay(pieces: PressPiece[], skill = 0.75, widthMm = 4) {
  const pts: [number, number][] = [[10, 15], [70, 15]], { job, ox, oy } = strokeJob(pts, widthMm, skill, 7), key = `${skill} ${widthMm}`, shape = shapes.get(key) ?? solveStrokeQuick(job);
  shapes.set(key, shape);
  const j: OverJob = { over: true, parts: [{ shape, x: ox + shape.x0, y: oy + shape.y0 }], strokes: [{ pts, widthMm, skill }], pieces, ox: 0, oy: 0, wMm: 84, hMm: 30 };
  const g = overGroup(j), o = g.over!, at = (a: Float32Array, x: number, y = 15): number => a[Math.floor(y / o.cell) * o.w + Math.floor(x / o.cell)];
  return { g, o, T: g.part.shape.height, at };
}
/** The steepest bend (mm per cell) of the surface along the middle of the bead between two places. */
function kink(o: ReturnType<typeof lay>['o'], x0: number, x1: number, y = 15): number {
  const row = Math.floor(y / o.cell) * o.w;
  let worst = 0;
  for (let i = Math.floor(x0 / o.cell); i < x1 / o.cell; i++) worst = Math.max(worst, Math.abs(o.top[row + i - 1] - 2 * o.top[row + i] + o.top[row + i + 1]));
  return worst;
}
const flat = lay([]);

describe('glue over the edges of pieces', () => {
  const card = lay([rect(30, 0, 50, 30, 0.3)]), pads = lay([rect(30, 0, 50, 30, 0.3, 2)]);

  it('neither makes nor loses glue', () => {
    for (const r of [card, pads, lay([rect(30, 0, 50, 30, 1.2)], 0), lay([rect(20, 14.6, 60, 30, 0.3, 2)], 0.5)]) expect(Math.abs(r.g.volumeOut / r.g.volumeIn - 1)).toBeLessThan(1e-4);
  });

  it('is on a level card exactly the bead as it was laid, and so it is far from an edge', () => {
    for (let k = 0; k < flat.T.length; k += 7) expect(flat.o.top[k]).toBe(flat.T[k]);
    for (let y = 11; y < 19; y += 0.25) for (const x of [14, 16, 66]) expect(card.at(card.T, x, y)).toBeCloseTo(flat.at(flat.T, x, y), 2);
  });

  it('runs over the edge of a card as one bead: thinner on the edge, thicker in the corner under it, no step in its surface', () => {
    const was = flat.at(flat.T, 40);
    // (the surface as it was laid has a step of 0.3 mm here: a bend of 0.3)
    expect(kink(card.o, 27, 33)).toBeLessThan(0.05);
    expect(card.at(card.T, 30.4)).toBeLessThan(flat.at(flat.T, 30.4) - 0.05);
    expect(card.at(card.T, 29.6)).toBeGreaterThan(flat.at(flat.T, 29.6) + 0.05);
    // it lies on the paper all along
    for (let x = 14; x < 66; x += 0.5) { expect(card.at(card.o.base, x)).toBeCloseTo(card.at(card.o.ground, x), 5); expect(card.at(card.T, x)).toBeGreaterThan(0.5 * was); }
  });

  it('leaves the edge of a raised piece and comes down further out, with air under it', () => {
    const pocket = (x: number): number => pads.at(pads.o.base, x) - pads.at(pads.o.ground, x);
    expect(pocket(50.6)).toBeGreaterThan(0.8);
    expect(pocket(56)).toBeLessThan(0.02);
    expect(pocket(40)).toBeLessThan(0.02);
    // (the climb's own curve bends 6 x step x cell^2 / length^2 = 0.155 mm per cell; the step itself would be 2.3)
    expect(kink(pads.o, 26, 58)).toBeLessThan(0.16);
    // (never through the paper, and glue all the way)
    for (let x = 26; x < 58; x += 0.25) { expect(pads.at(pads.o.base, x)).toBeGreaterThanOrEqual(pads.at(pads.o.ground, x) - 1e-6); expect(pads.at(pads.T, x)).toBeGreaterThan(0.3); }
  });

  it('a clumsy hand leaves a lump against a high edge, the best one does not', () => {
    const lump = (skill: number): number => {
      const step = lay([rect(30, 0, 50, 30, 1.2)], skill), level = lay([], skill);
      let a = 0, b = 0;
      for (let x = 27; x < 30; x += 0.25) for (let y = 9; y < 21; y += 0.25) { a += step.at(step.T, x, y); b += level.at(level.T, x, y); }
      return a / b;
    };
    expect(lump(0)).toBeGreaterThan(lump(1) + 0.15);
  });

  it('a piece over the edge of another comes down over some millimetres; an edge is only where paper ends', () => {
    const { top } = groundOf([rect(0, 0, 20, 10, 0.3), rect(15, 0, 40, 10, 0.3)], 0, 0, 200, 40, 0.25), at = (x: number): number => top[20 * 200 + Math.floor(x / 0.25)];
    expect(at(10)).toBeCloseTo(0.3, 5);
    expect(at(17)).toBeCloseTo(0.6, 5);
    expect(at(20.4)).toBeGreaterThan(0.5);
    expect(at(30)).toBeCloseTo(0.3, 5);
    expect(at(45)).toBe(0);
  });

  it('knows a crossing from glue that stays on one level, and a piece on the glue from one beside it', () => {
    const line = [{ pts: [[10, 15], [70, 15]] as [number, number][], widthMm: 4 }];
    expect(crossesEdge(line, [rect(30, 0, 50, 30, 0.3)])).toBe(true);
    expect(crossesEdge(line, [rect(0, 0, 90, 30, 0.3)])).toBe(false);
    expect(crossesEdge(line, [rect(30, 20, 50, 30, 0.3)])).toBe(false);
    expect(crossesEdge(line, [rect(30, 16, 50, 30, 0.3)])).toBe(true);
    expect(underPieces(line, [rect(30, 16, 50, 30, 0.3)])).toBe(true);
    expect(underPieces(line, [rect(30, 20, 50, 30, 0.3)])).toBe(false);
  });
});

describe('the map of such a layer', () => {
  const PPM = 8, line = { points: [[80, 120], [560, 120]] as [number, number][], widthMm: 4 }, below = [rect(30, 0, 50, 30, 0.3)];
  const build = (press: Parameters<typeof buildHotLayerMap>[4], skill = 0.5) => buildHotLayerMap([line], PPM, 7, skill, press, { sim: 'wait' })!;
  const wide = [rect(-20, -20, 120, 60, 0.3)], foam = [rect(-20, -20, 120, 60, 0.3, 2)];
  it('is that of a bare card for a bead and a dot wholly on one piece, flat or on foam; without the mark the drawing it had', () => {
    const dot = { points: [[320, 120]] as [number, number][], widthMm: 4 };
    for (const stroke of [line, dot]) for (const skill of [0, 0.5, 1]) {
      const on = (press: Parameters<typeof buildHotLayerMap>[4]) => buildHotLayerMap([stroke], PPM, 7, skill, press, { sim: 'wait' })!;
      const bare = on(undefined), was = on({ above: [], below: wide });
      for (const under of [wide, foam]) {
        const now = on({ above: [], below: under, over: true });
        expect(Array.from(now.data)).toEqual(Array.from(bare.data));
        expect(now.steps).toBeUndefined();
        expect(now.hairs).toEqual(bare.hairs);
      }
      expect(was.sim).toBeUndefined();
      expect(Array.from(was.data)).not.toEqual(Array.from(bare.data));
    }
  });
  it('is that of pressed glue on a bare card when a piece lies on it too, on level ground', () => {
    const top = [rect(38, 13, 52, 26, 0.3)], photo = (press: Parameters<typeof buildHotLayerMap>[4]) => buildHotLayerMap([line], PPM, 7, 0.5, press, { sim: 'photo' })!;
    const now = photo({ above: top, below: wide, over: true });
    expect(now.sim?.under).toBeDefined();
    expect(Array.from(now.data)).toEqual(Array.from(photo({ above: top, below: [] }).data));
    expect(photo({ above: top, below: wide }).sim).toBeUndefined();
  });
  it('is new only for glue with the mark; with a piece on glue that crosses an edge it is the drawing it had', () => {
    const old = build({ above: [], below }), now = build({ above: [], below, over: true });
    expect(old.steps).toBeUndefined();
    expect(now.steps).toBeDefined();
    expect(now.sim?.over).toBeDefined();
    expect(Array.from(build({ above: below, below, over: true }).data)).toEqual(Array.from(build({ above: below, below }).data));
  });
  it('is another one when the piece moves, and that of a bare card when it is gone', () => {
    const a = build({ above: [], below, over: true }), b = build({ above: [], below: [rect(34, 0, 54, 30, 0.3)], over: true });
    expect(Array.from(a.data)).not.toEqual(Array.from(b.data));
    expect(build({ above: [], below: [] }).steps).toBeUndefined();
    expect(build({ above: [], below: [] }).sim).toBeDefined();
  });
});
