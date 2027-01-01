/** A piece pressed onto hot glue that runs over the edges of other pieces (GLU-168): pressOver.ts. */
import { describe, expect, it, vi } from 'vitest';
import type { PressPiece } from '../../hotPress';
import { buildHotLayerMap } from '../../strokes';
import { overGroup, type OverJob } from '../over';
import { solveStrokeQuick, solveStrokeSlow, strokeJob } from '../stroke';

// (whole strokes are laid and pressed here: seconds on a machine that is busy)
vi.setConfig({ testTimeout: 400_000, hookTimeout: 400_000 });

const rect = (x0: number, y0: number, x1: number, y1: number, thick = 0.3, raise = 0, pads = 0): PressPiece => ({ rings: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], pressing: 0.5, mm: thick + raise + pads, thick, raise });

const PTS: [number, number][] = [[10, 15], [70, 15]];
/** The glue of that line before it is laid over or under anything: once for each hand, quick and slow. */
const shapes = new Map<string, ReturnType<typeof solveStrokeQuick>>();
/** A line of 60 mm along y = 15 over the pieces `below`, with the pieces `above` laid on it. */
function lay(below: PressPiece[], above: PressPiece[] = [], skill = 0.5, by: 'quick' | 'slow' = 'quick') {
  const { job, ox, oy } = strokeJob(PTS, 4, skill, 7), key = `${by} ${skill}`, shape = shapes.get(key) ?? (by === 'slow' ? solveStrokeSlow(job) : solveStrokeQuick(job));
  shapes.set(key, shape);
  const j: OverJob = { over: true, parts: [{ shape, x: ox + shape.x0, y: oy + shape.y0 }], strokes: [{ pts: PTS, widthMm: 4, skill }], pieces: below, ox: 0, oy: 0, wMm: 84, hMm: 30, ...(above.length ? { above: { pieces: above, skill, seed: 3, slow: by === 'slow' } } : {}) };
  const g = overGroup(j), o = g.over!, T = g.part.shape.height, n = T.length;
  const k = (x: number, y = 15): number => Math.floor(y / o.cell) * o.w + Math.floor(x / o.cell);
  return { g, o, T, n, k };
}
type Laid = ReturnType<typeof lay>;
/** mm3 of glue outside the pieces on it that was not there before them. */
function rolled(bare: Laid, now: Laid): number {
  let s = 0;
  for (let k = 0; k < now.n; k++) if (!now.g.under.mask[k]) s += now.T[k] - bare.T[k];
  return s * now.o.cell * now.o.cell;
}

const STEP = [rect(30, 0, 50, 30)], ACROSS = rect(26, 10, 36, 22);

describe('a piece laid on glue that runs over an edge', () => {
  const bare = lay(STEP), on = lay(STEP, [ACROSS]);

  it('keeps the glue: under the piece, beside it, in the roll or not laid', () => {
    const cases: [PressPiece[], PressPiece[], number][] = [
      [STEP, [ACROSS], 0.5], [STEP, [ACROSS], 0], [STEP, [ACROSS], 1],
      [[rect(30, 0, 50, 30, 0.3, 0, 1.5)], [rect(45, 9, 56, 22)], 0.5],
      [STEP, [rect(20, 10, 28, 22), rect(45, 9, 55, 21)], 0.5],
      [STEP, [rect(26, 10, 36, 22, 0.3, 0, 1.5)], 0.5],
      [STEP, [rect(62, 8, 90, 22)], 0.5],
    ];
    for (const [below, above, skill] of cases) {
      const { g } = lay(below, above, skill);
      expect(Math.abs((g.volumeOut + g.spared) / g.volumeIn - 1), `${skill} ${JSON.stringify(above[0].rings)}`).toBeLessThan(1e-4);
    }
  });

  it('presses the glue under it: nothing higher than the piece, which lies on the higher side', () => {
    const { under } = on.g;
    let low = 0, high = 0;
    for (let k = 0; k < on.n; k++) {
      if (!under.mask[k]) continue;
      expect(on.T[k]).toBeLessThanOrEqual(under.gap[k] + 1e-3);
      // (it lies on what is under it)
      if (on.T[k] > 0) expect(on.o.base[k]).toBeCloseTo(on.o.ground[k], 6);
      const x = ((k % on.o.w) + 0.5) * on.o.cell;
      if (x < 29) low = Math.max(low, under.gap[k]); else if (x > 31) high = Math.max(high, under.gap[k]);
    }
    // (over the card it is further from what is under it than over the piece below)
    expect(low).toBeGreaterThan(high);
  });

  it('leaves the bead beside it as it was, but for the roll along its sides', () => {
    // (more than 4 mm from the piece nothing has changed at all)
    for (let k = 0; k < on.n; k++) {
      const x = ((k % on.o.w) + 0.5) * on.o.cell, y = (Math.floor(k / on.o.w) + 0.5) * on.o.cell;
      if (x < 22 || x > 40 || y < 6 || y > 26) expect(on.T[k]).toBe(bare.T[k]);
      // (and nowhere outside the piece is there less than before, or a step: the roll only adds)
      if (!on.g.under.mask[k]) expect(on.T[k]).toBeGreaterThanOrEqual(bare.T[k] - 1e-6);
    }
    // at the piece's two sides, along the middle of the bead: no jump in height; 2.5 mm out the bead is as wide as before
    for (const x of [25.6, 36.4]) expect(Math.abs(on.T[on.k(x)] - bare.T[bare.k(x)])).toBeLessThan(0.3);
    for (const x of [23.4, 38.6]) {
      const width = (r: Laid): number => { let c = 0; for (let y = 7; y < 23; y += 0.25) if (r.T[r.k(x, y)] > 0.1) c++; return c * 0.25; };
      expect(Math.abs(width(on) - width(bare))).toBeLessThanOrEqual(0.5);
    }
  });

  it('squeezes out more the worse the hand, next to nothing at God-like', () => {
    const out = [0, 0.25, 0.5, 0.75, 1].map((skill) => rolled(lay(STEP, [], skill), lay(STEP, [ACROSS], skill)));
    for (let i = 1; i < out.length; i++) expect(out[i], out.join(' ')).toBeLessThanOrEqual(out[i - 1] * 1.05);
    expect(out[0], out.join(' ')).toBeGreaterThan(3 * out[4]);
    expect(out[4], out.join(' ')).toBeLessThan(0.6);
  });

  it('bridges a high step: air where the gap is higher than the glue', () => {
    // (a piece on foam pads and the bare card beside it, the piece above laid from one to the other)
    const r = lay([rect(30, 0, 50, 30, 0.3, 2)], [rect(44, 9, 58, 22)], 0.5);
    // (over the lowest ground under it the piece is higher than any glue there: gapHigh is its underside there)
    let thickest = 0;
    for (let k = 0; k < r.n; k++) if (r.g.under.mask[k] && r.o.ground[k] === 0) thickest = Math.max(thickest, r.T[k]);
    expect(r.g.rests[0]!.gapHigh - thickest).toBeGreaterThan(0.5);
    expect(Math.abs((r.g.volumeOut + r.g.spared) / r.g.volumeIn - 1)).toBeLessThan(1e-4);
  });

  it('is nearly the same glue quick and slow', () => {
    for (const skill of [0.5, 1]) {
      const share = (above: PressPiece[]): number => {
        const q = lay(STEP, above, skill, 'quick'), s = lay(STEP, above, skill, 'slow');
        let both = 0, either = 0;
        for (let k = 0; k < q.n; k++) {
          if (q.g.under.mask[k]) continue;
          const a = q.T[k] > 0.1, b = s.T[k] > 0.1;
          if (a && b) both++;
          if (a || b) either++;
        }
        return both / either;
      };
      // (as well as without a piece on it, or nearly: GLU-164)
      expect(share([ACROSS]), `skill ${skill}`).toBeGreaterThan(share([]) - 0.04);
    }
  });

  it('gives the same bytes again', () => {
    expect(Array.from(lay(STEP, [ACROSS]).T)).toEqual(Array.from(on.T));
  });
});

describe('the map of such a layer', () => {
  const PPM = 8, line = { points: PTS.map(([x, y]) => [x * PPM, y * PPM] as [number, number]), widthMm: 4 };
  const below = STEP, above = [ACROSS];
  const build = (press: Parameters<typeof buildHotLayerMap>[4]) => buildHotLayerMap([line], PPM, 7, 0.5, press, { sim: 'wait' })!;

  it('is the pressed glue over the edge with the mark, today’s drawing without it', () => {
    const old = build({ above, below, over: true }), now = build({ above, below, over: true, bridge: true });
    expect(old.sim).toBeUndefined();
    expect(Array.from(old.data)).toEqual(Array.from(build({ above, below }).data));
    expect(now.steps).toBeDefined();
    expect(now.sim?.under).toBeDefined();
  });

  it('gives back the old bead when the piece on it is moved away or removed', () => {
    const before = build({ above: [], below, over: true, bridge: true });
    build({ above, below, over: true, bridge: true });
    build({ above: [rect(40, 10, 48, 22)], below, over: true, bridge: true });
    for (const gone of [[], [rect(26, 24, 36, 29)]]) {
      const after = build({ above: gone, below, over: true, bridge: true });
      expect(Array.from(after.data)).toEqual(Array.from(before.data));
      expect(Array.from(after.steps!)).toEqual(Array.from(before.steps!));
    }
  });
});
