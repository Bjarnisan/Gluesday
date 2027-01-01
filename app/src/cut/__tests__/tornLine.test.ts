/** The second line of a tear (cut/tornLine.ts): references/research/EDGE_SIMULATION.md. Set TORN_STATS=1 to print the numbers. */
import { describe, expect, it } from 'vitest';
import { area, signedArea, type Ring } from '../../geometry/polygon';
import { Rng } from '../../util/random';
import { getPaperType } from '../../model/papers';
import type { PaperTypeId } from '../../model/types';
import { rasterizePiece, TORN_LINE_BIAS } from '../../build/rasterize';
import { burnPieces } from '../../build/burnPiece';
import { emptyGrid, encodeBurn } from '../../model/burn';
import { cutPiece } from '..';
import { TORN, tornCut } from '../torn';
import { BAND_WIDTH_SHARE, coreGap, fibreSkips, outOfCourse, raggedness, tornKinds, WIDE_MAX_MM, type CoreGapInput } from '../tornLine';
import type { ToolContext } from '../context';
import { skillScales } from '../scale';
import { circleRing, lookFor, maskFromRings, MM, source, treeSource } from './fixtures';

const env: Record<string, string | undefined> = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

const rect = (w: number, h: number): Ring => {
  const out: Ring = [];
  const P: [number, number][] = [[0, 0], [w, 0], [w, h], [0, h]];
  P.forEach((p, i) => {
    const q = P[(i + 1) % 4], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) * 2);
    for (let k = 0; k < n; k++) out.push([200 + (p[0] + ((q[0] - p[0]) * k) / n) * MM, 200 + (p[1] + ((q[1] - p[1]) * k) / n) * MM]);
  });
  return out;
};
function ctxOf(paper: PaperTypeId, extra: Partial<ToolContext> = {}, ladder = 0.5): ToolContext {
  const sk = skillScales(ladder);
  const seed = extra.seed ?? 1234;
  return {
    pxPerMm: MM, skill: sk.r, ladder, human: sk.human, physics: sk.physics, anisotropy: 0.5, sizeMm: 80, bladeSharpness: 0.9,
    rough: 0.2, marginMm: 0, seed, rng: new Rng(seed), paper: getPaperType(paper), look: lookFor('torn', ladder), featureMm: 30, grainAngle: 0, ...extra,
  };
}

/** Distance (mm) from each point of `a` (every `step`th) to the polyline `b`. */
function dists(a: Ring, b: Ring, step = 4): number[] {
  const out: number[] = [];
  for (let i = 0; i < a.length; i += step) {
    let m = Infinity;
    for (let j = 0; j < b.length; j++) {
      const p = b[j], q = b[(j + 1) % b.length], ex = q[0] - p[0], ey = q[1] - p[1], L2 = ex * ex + ey * ey;
      const t = L2 > 0 ? Math.min(1, Math.max(0, ((a[i][0] - p[0]) * ex + (a[i][1] - p[1]) * ey) / L2)) : 0;
      const dx = a[i][0] - p[0] - ex * t, dy = a[i][1] - p[1] - ey * t;
      m = Math.min(m, dx * dx + dy * dy);
    }
    out.push(Math.sqrt(m) / MM);
  }
  return out;
}
/** SD (mm) of a closed line about its own smoothed course (moving average over `win` mm). */
function fineSd(r: Ring, win = 3): number {
  let L = 0;
  for (let i = 0; i < r.length; i++) L += Math.hypot(r[(i + 1) % r.length][0] - r[i][0], r[(i + 1) % r.length][1] - r[i][1]);
  const h = Math.max(1, Math.round((win * MM) / (L / r.length) / 2));
  let s = 0;
  const n = r.length;
  for (let i = 0; i < n; i += 3) {
    let x = 0, y = 0;
    for (let k = -h; k <= h; k++) {
      const p = r[(((i + k) % n) + n) % n];
      x += p[0];
      y += p[1];
    }
    s += ((r[i][0] - x / (2 * h + 1)) ** 2 + (r[i][1] - y / (2 * h + 1)) ** 2) / 2;
  }
  return Math.sqrt(s / Math.ceil(n / 3)) / MM;
}
const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const sd = (v: readonly number[]) => {
  const m = mean(v); // (once: worked out for every value anew it took most of this file's time)
  return Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
};
const quant = (v: readonly number[], q: number) => [...v].sort((a, b) => a - b)[Math.floor(q * (v.length - 1))];

/** A circle of `rMm` (a curve that nobody can crease). */
const disc = (rMm: number): Ring =>
  Array.from({ length: 720 }, (_v, i) => [900 + rMm * MM * Math.cos((i * Math.PI) / 360), 900 + rMm * MM * Math.sin((i * Math.PI) / 360)] as [number, number]);

describe('how far a tear wanders', () => {
  /** RMS distance (mm) of the outline from the drawn line, over some seeds. */
  const rms = (ring: Ring, ladder: number): number => {
    const v: number[] = [];
    for (let seed = 1; seed <= 5; seed++) {
      const cut = tornCut([ring], ctxOf('cardstock', { seed, sizeMm: 100, featureMm: 50 }, ladder));
      v.push(...dists(cut.rings[0], ring, 12));
    }
    return Math.sqrt(mean(v.map((d) => d * d)));
  };
  it('is twice the old amount at Weekend crafter, a little over the old one at Master, and falls with every level', () => {
    expect([TORN.wanderMm[4], TORN.wanderMm[6]]).toEqual([3.2, 0.33]);
    for (const t of [TORN.wanderMm, TORN.driftMm, TORN.errMm, TORN.bowMm]) for (let i = 1; i < t.length; i++) expect(t[i]).toBeLessThan(t[i - 1]);
    const c = disc(35);
    const [day, kid, week, master, god] = [0, 0.25, 0.5, 0.75, 1].map((s) => rms(c, s));
    if (env.TORN_STATS) console.log('wander RMS mm on a curve', [day, kid, week, master, god].map((v) => v.toFixed(2)).join(' '));
    expect(day).toBeGreaterThan(kid);
    expect(kid).toBeGreaterThan(1.25 * week);
    expect(week).toBeGreaterThan(1.25 * master);
    expect(master).toBeGreaterThan(god);
    // before (radial RMS on this circle, 12 seeds): .36 at Weekend crafter, .20 at Master, .03 at God-like
    expect(week).toBeGreaterThan(0.6);
    expect(week).toBeLessThan(0.9);
    expect(master).toBeGreaterThan(0.18);
    expect(master).toBeLessThan(0.33);
    expect(god).toBeLessThan(0.08);
  });
  it('a Master folds a straight run first: neater there than on a curve', () => {
    const straight = rms(rect(90, 70), 0.75), curve = rms(disc(35), 0.75);
    if (env.TORN_STATS) console.log('Master straight', straight.toFixed(2), 'curve', curve.toFixed(2));
    expect(straight).toBeLessThan(0.85 * curve);
  });
});

describe('the second line of a tear', () => {
  it('runs inside the outline, one ring per ring, with the same winding, and is deterministic', () => {
    const hole = rect(8, 8).map(([x, y]) => [x + 20 * MM, y + 12 * MM] as [number, number]).reverse();
    const cut = tornCut([rect(80, 40), hole], ctxOf('cardstock'));
    const again = tornCut([rect(80, 40), hole], ctxOf('cardstock'));
    expect(cut.front).toBeDefined();
    expect(cut.front!.length).toBe(cut.rings.length);
    expect(again.front).toEqual(cut.front);
    cut.rings.forEach((r, i) => expect(Math.sign(signedArea(cut.front![i]))).toBe(Math.sign(signedArea(r))));
    // the skin is smaller than the outline, the hole in the skin is bigger than the hole in the sheet
    expect(area(cut.front![0])).toBeLessThan(area(cut.rings[0]));
    expect(area(cut.front![1])).toBeGreaterThan(area(cut.rings[1]));
  });

  it('band statistics like the real tears: varied, one-sided, hardly ever gone', () => {
    const all: number[] = [], cv: number[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const cut = tornCut([rect(80, 40)], ctxOf('cardstock', { seed }));
      const d = dists(cut.rings[0], cut.front![0]);
      all.push(...d);
      cv.push(sd(d) / mean(d));
      if (env.TORN_STATS) console.log(seed, 'band mean', mean(d).toFixed(2), 'cv', (sd(d) / mean(d)).toFixed(2), 'q05', quant(d, 0.05).toFixed(3), 'q50', quant(d, 0.5).toFixed(2), 'max', Math.max(...d).toFixed(2), 'fine SD outline', fineSd(cut.rings[0]).toFixed(3), 'front', fineSd(cut.front![0]).toFixed(3));
    }
    expect(mean(all)).toBeGreaterThan(0.35);
    expect(mean(all)).toBeLessThan(1.1);
    expect(mean(cv)).toBeGreaterThan(0.4);
    expect(mean(cv)).toBeLessThan(0.95);
    // rarely vanishes: under 6 % of the edge shows less than 0.04 mm of core
    expect(all.filter((v) => v < 0.04).length / all.length).toBeLessThan(0.06);
  });

  it('wide in places and nearly gone in others, at every level (owner, 22 Dec: wider everywhere)', () => {
    const at = (ladder: number): number[] => {
      const v: number[] = [];
      for (let seed = 1; seed <= 5; seed++) {
        const cut = tornCut([rect(80, 50)], ctxOf('printer', { seed, featureMm: 50 }, ladder));
        v.push(...dists(cut.rings[0], cut.front![0], 8));
      }
      return v;
    };
    const [kid, week, master, god] = [0.25, 0.5, 0.75, 1].map(at);
    if (env.TORN_STATS) for (const v of [kid, week, master, god]) console.log('wide', mean(v).toFixed(2), 'q10', quant(v, 0.1).toFixed(2), 'q90', quant(v, 0.9).toFixed(2), 'q99', quant(v, 0.99).toFixed(2));
    for (const v of [kid, week, master, god]) {
      expect(quant(v, 0.99)).toBeGreaterThan(1.6); // (the narrow tear: 1.2 to 1.6)
      expect(quant(v, 0.99)).toBeLessThan(WIDE_MAX_MM);
      expect(quant(v, 0.1)).toBeLessThan(0.2);
    }
    // a Master tears neater; how paper splits is no mistake, so God-like has the band too
    expect(mean(master)).toBeLessThan(mean(week));
    expect(mean(week)).toBeLessThan(mean(kid));
  });

  const gapOf = (more: Partial<CoreGapInput>): number[] => {
    const v: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const g = coreGap({ seed: seed * 7919, n: 3000, ds: 0.05, coreMm: 1, skipMm: 0.08, pulls: [0, 400, 900, 1300, 1800, 2300, 2700], normal: (i) => [Math.cos((i * Math.PI) / 1500), Math.sin((i * Math.PI) / 1500)], side: 0, widthMm: () => 40, ...more });
      for (let i = 0; i < 3000; i++) if (!g.back[i]) v.push(g.gap[i]);
    }
    return v;
  };

  it('a wide band is broader across the fibres and where the tear turns; a stroke of a letter hardly changes', () => {
    const wide = 2.4, plain = mean(gapOf({ wide }));
    expect(mean(gapOf({ wide, across: () => 1 })) / mean(gapOf({ wide, across: () => 0 }))).toBeGreaterThan(1.5);
    expect(mean(gapOf({ wide, turn: () => 1 }))).toBeGreaterThan(1.2 * plain);
    expect(mean(gapOf({ wide, turn: () => -1 }))).toBeLessThan(mean(gapOf({ wide, turn: () => 1 })));
    // a stroke of 4.5 mm keeps the old limit: its band can never be wider than it could be before
    const stroke = { widthMm: () => 4.5, coreMm: 0.6 };
    expect(Math.max(...gapOf({ ...stroke, wide }))).toBeLessThanOrEqual(1.5 * BAND_WIDTH_SHARE * 4.5 + 1e-9);
    expect(mean(gapOf({ ...stroke, wide })) - mean(gapOf(stroke))).toBeLessThan(0.12); // mm
  });

  it('the line where the print ends is as rough as on real sheets, from a quarter of a mm to 4 mm', () => {
    // three photos of torn printed sheets, each at three guesses of its scale: how far (mm) the line is off the mean of the points this far to both sides
    const REAL: [number, number, number][] = [[0.25, 0.05, 0.076], [0.5, 0.097, 0.17], [1, 0.167, 0.301], [2, 0.3, 0.516], [4, 0.597, 1.14]];
    for (const level of [0.5, 1]) {
      const sum = REAL.map(() => 0), N = 10;
      for (let seed = 1; seed <= N; seed++) {
        const look = lookFor('torn', level), f = tornCut([rect(65, 32)], ctxOf('printer', { seed: seed * 7919, sizeMm: 65, featureMm: 32, look: { ...look, paper: { ...look.paper, type: 'printer', printMode: 'photo' } } }, level)).front![0], n = f.length;
        const L = f.reduce((l, p, i) => l + Math.hypot(f[(i + 1) % n][0] - p[0], f[(i + 1) % n][1] - p[1]), 0);
        REAL.forEach(([far], z) => {
          const h = Math.max(1, Math.round((far * MM) / (L / n)));
          for (let i = 0; i < n; i++) sum[z] += ((f[i][0] - (f[(i + h) % n][0] + f[(i - h + n) % n][0]) / 2) ** 2 + (f[i][1] - (f[(i + h) % n][1] + f[(i - h + n) % n][1]) / 2) ** 2) / (n * N * MM ** 2);
        });
      }
      if (env.TORN_STATS) console.log('level', level, sum.map((v) => Math.sqrt(v).toFixed(3)).join(' '));
      // (a photo is a little softer than the line in numbers: a sixth more is allowed)
      REAL.forEach(([, least, most], z) => { expect(Math.sqrt(sum[z])).toBeGreaterThan(least); expect(Math.sqrt(sum[z])).toBeLessThan(1.17 * most); });
    }
  });

  it('a wide band runs out where the back skin takes over, and is not chopped off', () => {
    const n = 6000, ds = 0.05, pulls = Array.from({ length: 20 }, (_, i) => i * 300);
    let steepest = 0, swaps = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const a = tornKinds(seed * 7919, n, ds, pulls), b = tornKinds(seed * 7919, n, ds, pulls, 5);
      expect(b.back).toEqual(a.back); // the same stretches as ever
      for (let i = 0; i < n; i++) {
        if (b.back[i]) continue;
        if (b.back[(i + 1) % n]) { swaps++; expect(b.open[i]).toBeLessThan(0.02); }
        steepest = Math.max(steepest, Math.abs(b.open[(i + 1) % n] - b.open[i]) / ds);
      }
    }
    expect(swaps).toBeGreaterThan(20);
    expect(steepest).toBeLessThan(1.5 / 3 + 0.01); // per mm (0.9 with the short one): at least 3 mm to close
  });

  it('fire takes the strip where it burns, and leaves it alone everywhere else', () => {
    const src = { ...treeSource(40, lookFor('torn', 0.5)), seed: 5 };
    src.look = { ...src.look, paper: { ...src.look.paper, type: 'printer', printMode: 'inkjet' } };
    const p = rasterizePiece(src, cutPiece(src, MM), MM);
    // a hole over the lower right quarter of the piece (cells of 1 mm)
    const w = Math.ceil(p.width / MM), h = Math.ceil(p.height / MM), g = emptyGrid(p.x, p.y, MM, w, h), far = 6;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (i > w / 2 && j > h / 2) g.gone[j * w + i] = g.scorch[j * w + i] = 255;
    const [b] = burnPieces([p], { map: encodeBurn(g), buildScale: 1, pxPerMm: MM, tag: 'x' });
    expect(b.paper.coreColor).toBe(p.paper.coreColor); // (it went to char, and with it the strip all the way round)
    let kept = 0, near = 0;
    for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
      const q = 4 * (y * p.width + x), i = x / MM - w / 2, j = y / MM - h / 2;
      if (p.fields[q] <= 0 || p.fields[q + 1] + TORN_LINE_BIAS > -1) continue; // (not in the strip)
      if (i < -far || j < -far) { kept++; expect(b.fields[q + 1]).toBe(p.fields[q + 1]); }
      else if (i > 2 && j > 2) { near++; expect(b.fields[q + 1]).toBe(-1); }
    }
    expect(kept).toBeGreaterThan(500);
    expect(near).toBeGreaterThan(100);
  });

  it('a barb the hand made keeps its print: the band is made to fit it', () => {
    const src = { ...treeSource(80, lookFor('torn', 0)), seed: 7919 };
    src.look = { ...src.look, cut: { ...src.look.cut, seed: 1 }, paper: { ...src.look.paper, type: 'printer', printMode: 'inkjet' } };
    const cut = cutPiece(src, MM);
    // (8.7 mm of bare core before, on a thin barb under the tree; what is left is a curl of 1 mm)
    expect(Math.max(...cut.rings.flatMap((r, i) => dists(r, cut.front![i], 6)))).toBeLessThan(6);
  });

  it('without `wide` it is the band it always was (the tear of the envelope page)', () => {
    const v = gapOf({});
    expect(gapOf({ wide: 1, across: () => 1, turn: () => 1 })).toEqual(v);
    expect(mean(v)).toBeCloseTo(0.5286038674794651, 9);
  });

  it('which skin is missing: about a third back-side, in long stretches that swap at a pull and meet in a closed gap', () => {
    const n = 2400, ds = 0.12, pulls = Array.from({ length: 14 }, (_, i) => i * 170);
    let share = 0, runs = 0, atPull = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { back, open } = tornKinds(seed * 7919, n, ds, pulls);
      for (let i = 0; i < n; i++) {
        share += back[i] / n / 200;
        if (back[i] === back[(i + n - 1) % n]) continue;
        runs++;
        expect(Math.min(open[i], open[(i + n - 1) % n])).toBeLessThan(0.02);
        if (pulls.some((p) => Math.abs(p - i) < 1.5)) atPull++;
      }
    }
    expect(share).toBeGreaterThan(0.27);
    expect(share).toBeLessThan(0.4);
    expect((n * ds * 200) / runs).toBeGreaterThan(35); // mm per stretch, both kinds
    expect(atPull / runs).toBeGreaterThan(0.35);
    // a small letter is of one kind all the way round
    const small = Array.from({ length: 60 }, (_, i) => tornKinds(i * 104729, 300, ds, [0, 100, 200]).back);
    for (const b of small) expect(b.every((v) => v === b[0])).toBe(true);
    expect(small.filter((b) => b[0]).length / 60).toBeGreaterThan(0.15);
  });

  it('back-side stretches reach the rasterizer as discs along the edge', () => {
    let seen = 0;
    for (let seed = 1; seed < 6; seed++) {
      const thin = tornCut([rect(60, 40)], ctxOf('printer', { seed })).thin!;
      expect(thin.length % 3).toBe(0);
      for (let i = 0; i < thin.length; i += 3) {
        expect(thin[i + 2]).toBeLessThan(3.5 * MM);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(200);
  });

  it('does not run along with the bumps of the outline: wide behind a bump, thin behind a bay', () => {
    const n = 4000, ds = 0.05, bump = (i: number): number => 0.25 * Math.sin((2 * Math.PI * i * ds) / 4), turn = (i: number): number => (2 * Math.PI * i) / n;
    const more: number[] = [], less: number[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const given = { seed, n, ds, coreMm: 1.2, skipMm: 0.07, pulls: [0, 500, 1000, 1500, 2000, 2500, 3000, 3500], normal: (i: number): [number, number] => [Math.cos(turn(i)), Math.sin(turn(i))], side: 0, widthMm: () => 40 };
      const { gap: plain, back } = coreGap(given), own = coreGap({ ...given, bump }).gap;
      expect(Math.min(...own)).toBeGreaterThanOrEqual(0);
      // (where the front skin came away and the band is open)
      for (let i = 0; i < n; i++) if (!back[i] && plain[i] > 0.8 && Math.abs(bump(i)) > 0.15) (bump(i) > 0 ? more : less).push(own[i] - plain[i]);
    }
    expect(Math.min(more.length, less.length)).toBeGreaterThan(500);
    if (env.TORN_STATS) console.log('STAT bump', mean(more) - mean(less), more.length, less.length);
    // (.42 mm between the tops and the bottoms of these bumps; the soft limit of the width takes some of it: .29)
    expect(mean(more) - mean(less)).toBeGreaterThan(0.2);
  });

  it('measures those bumps against the course of the line: none on a straight or gently bent one', () => {
    const n = 2000, step = 0.05, at = (f: (x: number) => number) => outOfCourse(Float64Array.from({ length: n }, (_, i) => i * step), Float64Array.from({ length: n }, (_, i) => f(i * step)), () => [0, 1], step, false);
    const most = (b: (i: number) => number) => Math.max(...Array.from({ length: n }, (_, i) => Math.abs(b(i))));
    expect(most(at((x) => 0.3 * x))).toBeLessThan(1e-9);
    expect(most(at((x) => 2 * Math.sin(x / 16)))).toBeLessThan(0.1);
    expect(most(at((x) => 0.25 * Math.sin((2 * Math.PI * x) / 4)))).toBeGreaterThan(0.15);
    // single teeth are the outline's own
    expect(most(at((x) => 0.1 * Math.sin((2 * Math.PI * x) / 0.4)))).toBeLessThan(0.05);
  });

  it('takes at most its share of a narrow part: a small letter stroke keeps its print', () => {
    const cut = tornCut([rect(20, 3)], ctxOf('printer', { featureMm: 3, sizeMm: 20 }));
    expect(area(cut.front![0]) / area(cut.rings[0])).toBeGreaterThan(0.6);
    const g = coreGap({ seed: 5, n: 2000, ds: 0.04, coreMm: 1.2, skipMm: 0.07, pulls: [0, 500, 1300], normal: () => [1, 0], side: 0, widthMm: () => 2 });
    // (a tongue sticks out of the outline: it may add half a share)
    expect(Math.max(...g.gap)).toBeLessThanOrEqual(1.5 * BAND_WIDTH_SHARE * 2 + 1e-9);
    expect(Math.min(...g.gap)).toBeGreaterThanOrEqual(0);
  });

  it('with a white border the strip stays outside the picture: a person tears round it and stops before it', () => {
    // a ball of 28 mm with a 4 mm border -> how deep (mm) the end of the print, and the outline, come into it at worst
    const R = 14 * MM, W = Math.round(2 * R + 30 * MM), mask = maskFromRings([circleRing(W / 2, W / 2, R)], W, W);
    const into = (ladder: number, marginFill: 'white' | 'source'): number => {
      let worst = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const cut = cutPiece(source(mask, lookFor('torn', ladder, { marginMm: 4, marginFill, seed }), { seed }), MM);
        const deep = (rs: readonly Ring[]) => Math.max(0, ...rs.flatMap((r) => r.map(([x, y]) => (R - Math.hypot(x - W / 2, y - W / 2)) / MM)));
        worst = Math.max(worst, deep(cut.front!) - deep(cut.rings));
      }
      return worst;
    };
    const v = [0, 0.25, 0.5, 0.75, 1].map((s) => into(s, 'white'));
    if (env.TORN_STATS) console.log('into the picture, mm', v.map((x) => x.toFixed(2)).join(' '), 'photo running on', into(0.5, 'source').toFixed(2));
    expect(v[0]).toBeLessThan(0.45);
    expect(v[1]).toBeLessThan(0.3);
    // (0.05 mm is the thinnest strip there is: what is left where the hand itself tore as far in as the picture)
    for (const x of v.slice(2)) expect(x).toBeLessThan(0.06);
  }, 60_000);

  it('fibre skips close around the ring and have fat tails', () => {
    const s = fibreSkips(9, 6000, 0.04, 0.075);
    expect(Math.abs(s[0] - s[5999])).toBeLessThan(0.35);
    const v = Array.from(s), m = mean(v), q = sd(v);
    expect(q).toBeGreaterThan(0.08);
    expect(q).toBeLessThan(0.35);
    expect(mean(v.map((x) => ((x - m) / q) ** 4))).toBeGreaterThan(2.2);
  });

  it('fibre skips lean: hardly any stands upright as the wall of a square step', () => {
    // (a jump within one sample of 0.04 mm is a wall; before, every skip was one)
    const count = (lean: boolean): { walls: number; spread: number } => {
      let walls = 0, spread = 0;
      for (let seed = 1; seed <= 20; seed++) {
        const s = fibreSkips(seed, 6000, 0.04, 0.11, lean);
        for (let i = 1; i < s.length; i++) if (Math.abs(s[i] - s[i - 1]) > 0.12) walls++;
        spread += sd(Array.from(s)) / 20;
      }
      return { walls, spread };
    };
    const was = count(false), is = count(true);
    expect(is.walls / was.walls).toBeLessThan(0.2);
    expect(Math.abs(is.spread / was.spread - 1)).toBeLessThan(0.05); // (as ragged as ever)
  });

  it('grain: across the fibres the edge is more ragged, by the root of the tear ratio', () => {
    expect(raggedness(1, 2.6) / raggedness(0, 2.6)).toBeCloseTo(Math.sqrt(2.6), 6);
    expect(raggedness(0.5, 1)).toBe(1);
  });

  it('is carried in the G field below 0, as deep as the band is wide, and never where a flap would be read', () => {
    const src = treeSource(30, lookFor('torn', 0.5));
    const cut = cutPiece(src, MM);
    const p = rasterizePiece(src, cut, MM);
    // the numbers a half-float texture can hold (that is what the card gets, render/resources.ts): 1/32 px apart from 32 to 64
    const half = (v: number) => { const q = 2 ** (Math.floor(Math.log2(Math.abs(v))) - 10); return Math.round(v / q) * q; };
    let lo = Infinity, hi = -Infinity, seen = 0, inField = 0, rounding = 0;
    for (let i = 0; i < p.width * p.height; i++) {
      const R = p.fields[i * 4], G = p.fields[i * 4 + 1];
      lo = Math.min(lo, G);
      hi = Math.max(hi, G);
      if (R > 2 && G + TORN_LINE_BIAS < -1) seen++;
      if (R > 0) rounding = Math.max(rounding, Math.abs(half(G) - G) / MM);
      if (R > 0 && R < 1) inField = Math.max(inField, (R - G - TORN_LINE_BIAS) / MM);
    }
    expect(hi).toBeLessThanOrEqual(-1);
    // Until 22 Dec: not below -31. That was only the old clamp, 7 px (0.6 mm) under the bias of 24, and protected nothing: the readers
    // take the width of the band from R - G, so a wide band would come out 0.6 mm wide. Now G stops where R does, at the padding
    expect(lo).toBeGreaterThanOrEqual(-(p.pad + TORN_LINE_BIAS));
    // ... and what it has to be good for: the widest band in the field is the widest one between the two lines, to a pixel
    const between = Math.max(...cut.rings.flatMap((r, i) => dists(r, cut.front![i], 1)));
    expect(between).toBeGreaterThan(1.2);
    expect(Math.abs(inField - between)).toBeLessThan(1.5 / MM);
    expect(rounding).toBeLessThan(0.003); // mm
    expect(seen).toBeGreaterThan(50); // core: inside the outline, outside the printed skin
  });

  it.skipIf(!env.TORN_STATS)('time for a 280 mm outline', () => {
    const t: number[] = [];
    for (let i = 0; i < 12; i++) {
      const t0 = performance.now();
      tornCut([rect(90, 50)], ctxOf('cardstock', { seed: i + 1 }));
      t.push(performance.now() - t0);
    }
    console.log('tornCut 280 mm: median', quant(t, 0.5).toFixed(0), 'ms, best', Math.min(...t).toFixed(0), 'ms');
  });
});
