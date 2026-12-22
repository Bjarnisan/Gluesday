/**
 * "Surprise me": the snips a keen snowflake cutter might make. Pure and seeded.
 *
 * The folded wedge is planned as two edges (the folds, side +1 and -1) and an end. A shape snipped out of a fold opens
 * into a whole shape (a half heart becomes a heart), a line across the end becomes the rim, a line across the point
 * becomes the middle. Every cut remembers how deep it went at each distance from the point, and no later one may take
 * the last bridge of paper there, so the sheet holds together unless the hands are bad.
 */
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { cutStroke, type Snip } from './geometry';

const TAN = Math.tan((15 * Math.PI) / 180);

export type Motif = 'diamonds' | 'hearts' | 'slits' | 'branches' | 'points' | 'moons';
export type Rim = 'arms' | 'twelve' | 'scallops' | 'fishtail' | 'six' | 'crown';
export type Middle = 'star6' | 'star12' | 'round' | 'flower';
const MOTIFS: readonly Motif[] = ['diamonds', 'hearts', 'slits', 'branches', 'points', 'moons'];
const RIMS: readonly Rim[] = ['arms', 'twelve', 'scallops', 'fishtail', 'six', 'crown'];
const MIDDLES: readonly Middle[] = ['star6', 'star12', 'round', 'flower'];

/** What the flake of this seed is made of: ten seeds in a row give ten different mixtures. */
export function surpriseKind(seed: number): { motif: Motif; second: Motif; rim: Rim; middle: Middle } {
  const n = seed >>> 0;
  const m = (n + Math.floor(n / 6) * 2) % MOTIFS.length;
  return {
    rim: RIMS[n % RIMS.length],
    motif: MOTIFS[m],
    second: MOTIFS[(m + 1 + (n % 4)) % MOTIFS.length],
    middle: MIDDLES[(n + Math.floor(n / 4)) % MIDDLES.length],
  };
}

/** By skill (Daycare .. God-like): how many snips, and how much paper is left standing between two of them (mm). */
const SNIPS = [3, 6, 11, 13, 14];
const BRIDGE = [4.6, 4, 1.7, 1.25, 0.9];
const at = (table: readonly number[], skill: number) => {
  const x = Math.max(0, Math.min(1, skill)) * 4;
  const i = Math.min(3, Math.floor(x));
  return table[i] + (table[i + 1] - table[i]) * (x - i);
};

/**
 * Half shapes, as (along the fold 0..1, depth 0..1); first and last point lie on the fold. A shape may leave the fold
 * only once: paper shut in between it and the fold would drop out as a chip.
 */
const SHAPES: Record<Motif, readonly Vec2[]> = {
  diamonds: [[0, 0], [0.5, 1], [1, 0]],
  hearts: [[0, 0], [0.42, 0.72], [0.62, 0.98], [0.82, 1], [0.97, 0.78], [0.98, 0.5], [0.8, 0]],
  slits: [[0, 0], [0.07, 1], [0.93, 1], [1, 0]],
  branches: [[0, 0], [0.72, 0.8], [1, 1], [0.95, 0.72], [0.42, 0]],
  points: [[0, 0], [0.86, 1], [1, 0]],
  moons: [[0, 0], [0.12, 0.62], [0.33, 0.95], [0.6, 0.98], [0.86, 0.66], [1, 0.3], [0.72, 0.52], [0.45, 0.38], [0.36, 0]],
};

/** The deepest the shape reaches at `u`. */
function reach(shape: readonly Vec2[], u: number): number {
  let out = 0;
  for (let i = 1; i < shape.length; i++) {
    const [au, av] = shape[i - 1], [bu, bv] = shape[i];
    if ((u - au) * (u - bu) > 0 || au === bu) continue;
    out = Math.max(out, av + ((bv - av) * (u - au)) / (bu - au));
  }
  return out;
}

const STEP = 0.25; // mm along the fold

export function surpriseStrokes(seed: number, sizeMm: number, skill: number): Vec2[][] {
  const rng = new Rng(hashSeed(seed, 'surprise'));
  const kind = surpriseKind(seed);
  const H = sizeMm / 2;
  const scale = Math.min(1.25, sizeMm / 90);
  const bridge = at(BRIDGE, skill) * scale;
  const want = Math.round(at(SNIPS, skill));
  const fine = skill > 0.6;
  const out: Vec2[][] = [];
  const edge = (x: number, side: number, outMm = 0): Vec2 => [x, side * (x * TAN + outMm)];
  /** A point `depth` mm in from the fold on `side`. */
  const inside = (x: number, side: number, depth: number): Vec2 => [x, side * (x * TAN - depth)];

  // how deep each fold has been cut already, every STEP mm
  const cells = Math.ceil((H * 1.1) / STEP);
  const used = [new Float32Array(cells), new Float32Array(cells)];
  const side01 = (s: number) => (s > 0 ? 0 : 1);
  const take = (s: number, x0: number, x1: number, depth: (x: number) => number) => {
    for (let c = Math.max(0, Math.floor(x0 / STEP)); c < Math.min(cells, Math.ceil(x1 / STEP)); c++) {
      const u = used[side01(s)];
      u[c] = Math.max(u[c], depth((c + 0.5) * STEP));
    }
  };

  const span = Math.round((bridge * 0.7) / STEP);

  // ---- the middle: a line across the point of the fold ----
  const r = H * (skill < 0.2 ? 0.1 : rng.range(0.085, 0.12));
  let middleOut = r;
  if (kind.middle === 'star6') {
    out.push([edge(r * 0.75, -1, 3), edge(r * 0.75, -1), edge(r * 1.9, 1), edge(r * 1.9, 1, 3)]);
    middleOut = r * 1.9;
  } else if (kind.middle === 'star12') {
    out.push([edge(r * 0.9, -1, 3), edge(r * 0.9, -1), [r * 1.75, 0], edge(r * 0.9, 1), edge(r * 0.9, 1, 3)]);
    middleOut = r * 1.75;
  } else if (kind.middle === 'round') {
    out.push([edge(r, -1, 3), [r * 1.02, -r * TAN * 0.5], [r * 1.04, 0], [r * 1.02, r * TAN * 0.5], edge(r, 1, 3)]);
  } else {
    out.push([edge(r * 1.5, -1, 3), edge(r * 1.5, -1), [r * 0.85, 0], edge(r * 1.5, 1), edge(r * 1.5, 1, 3)]);
    middleOut = r * 1.5;
  }

  // ---- the rim ----
  const end = H * rng.range(0.9, 0.98);
  /** A line across the end: at t (-1 one fold .. 1 the other) it passes at g(t) of the way out. */
  let line: readonly Vec2[] | null = null;
  const across = (g: readonly Vec2[]) => {
    line = g;
    const pts: Vec2[] = g.map(([t, k]) => [end * k, end * k * TAN * t]);
    const first = pts[0], last = pts[pts.length - 1];
    out.push([edge(first[0], -1, 3), ...pts, edge(last[0], 1, 3)]);
  };
  /** Where the features may reach on each fold. */
  const limit = [end, end];
  const within = (plus: number, minus: number) => ((limit[0] = end * plus), (limit[1] = end * minus));
  if (kind.rim === 'arms') {
    // one long cut from one fold to the end of the other leaves six arms with side twigs
    const arm = Math.max(bridge * 2.2, H * rng.range(0.085, 0.11));
    const from = end * rng.range(0.56, 0.66);
    const deep = (x: number) => Math.max(0.5, 2 * x * TAN - arm);
    const twig = arm * 0.55;
    const x1 = from + (end - from) * 0.34, x2 = from + (end - from) * 0.56, x3 = from + (end - from) * 0.76;
    out.push([
      edge(from, -1, 3),
      inside(from, -1, 0),
      inside(x1, -1, deep(x1)),
      inside(x2, -1, Math.max(0.5, deep(x2) - twig * 1.8)),
      inside(x2 + 0.4, -1, deep(x2 + 0.4)),
      inside(x3, -1, deep(x3)),
      inside(end * 0.985, -1, deep(end * 0.985) + arm * 0.45),
      edge(end * 1.02, 1, 3),
    ]);
    take(-1, from, end, (x) => (x < x1 ? (deep(x1) * (x - from)) / (x1 - from) : deep(x)));
    within(0.94, from / end);
  } else if (kind.rim === 'twelve') {
    across([[-1, 0.74], [-0.45, 0.82], [0, 1], [0.45, 0.82], [1, 0.74]]);
    within(0.72, 0.72);
  } else if (kind.rim === 'scallops') {
    const arc = (a: number, b: number, hi: number, lo: number): Vec2[] => [0, 0.2, 0.5, 0.8, 1].map((p) => [a + (b - a) * p, lo + (hi - lo) * Math.sin(Math.PI * p) ** 0.6]);
    across([...arc(-1, -0.34, 0.93, 0.8), ...arc(-0.34, 0.34, 1, 0.83).slice(1), ...arc(0.34, 1, 0.93, 0.8).slice(1)]);
    within(0.78, 0.78);
  } else if (kind.rim === 'fishtail') {
    across([[-1, 1], [-0.62, 0.99], [0, 0.76], [0.62, 0.99], [1, 1]]);
    within(0.8, 0.8);
  } else if (kind.rim === 'six') {
    across([[-1, 0.62], [-0.1, 0.77], [0.05, 0.68], [1, 1]]);
    within(0.82, 0.6);
  } else {
    across([[-1, 0.86], [-0.68, 0.99], [-0.36, 0.82], [0, 1], [0.36, 0.82], [0.68, 0.99], [1, 0.86]]);
    within(0.78, 0.78);
  }

  /** Is (x, y) still a bridge inside the rim line? (Else a shape there shuts a chip in between itself and the rim.) */
  const underRim = (x: number, y: number) => {
    if (!line) return true;
    // the cut runs straight from point to point: where is it at this height?
    const px = (i: number) => end * line![i][1];
    const py = (i: number) => px(i) * TAN * line![i][0];
    let i = 1;
    while (i < line.length - 1 && py(i) < y) i++;
    const f = Math.max(0, Math.min(1, (y - py(i - 1)) / (py(i) - py(i - 1) || 1)));
    return x <= px(i - 1) + (px(i) - px(i - 1)) * f - bridge;
  };

  // ---- shapes out of the folds, from the middle outwards, taking turns ----
  const start = middleOut + bridge;
  const room = Math.max(limit[0], limit[1]) - start;
  const left = want - out.length;
  const perSide = Math.max(1, Math.ceil(left / 2));
  let made = 0;
  // two goes: the planned size first, then smaller ones wherever there is still room
  for (let go = 0; go < 4 && made < left; go++) {
    const long = Math.max(1.6 * scale, (room / perSide - bridge) * [1.15, 0.85, 0.6, 0.45][go]);
    const x = [start + (go % 2 ? long * 0.5 : 0), start + (go % 2 ? 0 : (long + bridge) * 0.5)];
    for (let turn = 0; turn < 80 && made < left; turn++) {
      const i = x[0] <= x[1] ? 0 : 1;
      const s = i ? -1 : 1;
      if (x[i] + long * 0.8 > limit[i] - bridge) {
        x[i] = Infinity;
        if (x[0] === Infinity && x[1] === Infinity) break;
        continue;
      }
      const motif = made % 3 === 2 ? kind.second : kind.motif;
      const len = Math.min(limit[i] - bridge - x[i], long * rng.range(0.85, 1.15) * (motif === 'slits' ? 1.35 : motif === 'branches' ? 1.3 : 1));
      const shape = SHAPES[motif];
      // hearts and twigs point either way; the whole flake agrees
      const flip = (motif === 'hearts' || motif === 'branches' || motif === 'points') && kind.middle !== 'star6';
      const x0 = x[i];
      const u = (xx: number) => (flip ? 1 - (xx - x0) / len : (xx - x0) / len);
      // as deep as still leaves a bridge to whatever was cut from the other fold
      let depth = motif === 'slits' ? (fine ? 1.3 : 1.9) * scale : motif === 'hearts' ? len * 0.62 : len * 1.1;
      let clear = true;
      for (let xx = x0 - bridge * 0.5; xx <= x0 + len + bridge * 0.5; xx += STEP) {
        const c = Math.max(0, Math.min(cells - 1, Math.floor(xx / STEP)));
        // (a slanted edge comes nearer than it measures straight across: look a little up and down the other fold too)
        let other = 0;
        for (let k = Math.max(0, c - span); k <= Math.min(cells - 1, c + span); k++) other = Math.max(other, used[1 - i][k]);
        const free = 2 * xx * TAN - bridge - other;
        const f = reach(shape, u(Math.max(x0 + 0.01, Math.min(x0 + len - 0.01, xx))));
        if (f > 0.02) depth = Math.min(depth, free / f);
        if (used[i][c] > 0) clear = false;
      }
      const fits = () => {
        for (let xx = x0; xx <= x0 + len; xx += STEP) {
          const d = depth * reach(shape, u(xx));
          if (d > 0.1 && !underRim(xx, s * (xx * TAN - d))) return false;
        }
        return true;
      };
      while (clear && depth >= 0.75 * scale && !fits()) depth *= 0.85;
      if (!clear || depth < 0.75 * scale) {
        x[i] += Math.max(STEP * 4, long * 0.3);
        continue;
      }
      if (go === 0) depth *= rng.range(0.86, 1);
      const pts = shape.map(([p, d]) => inside(x0 + len * (flip ? 1 - p : p), s, d * depth));
      if (flip) pts.reverse();
      out.push([edge(pts[0][0], s, 3), ...pts, edge(pts[pts.length - 1][0], s, 3)]);
      take(s, x0, x0 + len, (xx) => depth * reach(shape, u(xx)));
      made++;
      x[i] = x0 + len + bridge;
    }
  }
  return out;
}

/**
 * Surprise me: the strokes, cut by this maker's hand. A keen cutter knows their own hands: where the scissors run on
 * past a corner they stop before the next bridge (the run-on still shows), so the surprise usually holds together.
 */
export function surpriseSnips(seed: number, sizeMm: number, skill: number): Snip[] {
  const most = at(BRIDGE, skill) * Math.min(1.25, sizeMm / 90) * 0.3;
  return surpriseStrokes(seed, sizeMm, skill).flatMap((stroke, i) => {
    const snip = cutStroke(stroke, skill, sizeMm / 2);
    if (!snip) return [];
    // (the first two are the middle and the rim: the tip of the fold and the end are offcuts, however small the sheet)
    if (i < 2) snip.trim = true;
    const s = snip.s?.map(([ax, ay, bx, by]) => {
      const k = Math.min(1, most / (Math.hypot(bx - ax, by - ay) || 1));
      return [ax, ay, Math.round((ax + (bx - ax) * k) * 100) / 100, Math.round((ay + (by - ay) * k) * 100) / 100];
    });
    return [s ? { ...snip, s } : snip];
  });
}
