/**
 * How a hot-glue bead starts and ends (owner, 22 Dec: "the start is too evenly round and the tip is a bit too perfect as it's
 * difficult to end the glue line properly").
 *
 * Start: the glue pools before the hand moves, so the first blob is lopsided, and the nozzle leaves a small dimple with a pip.
 * End: seldom a clean point. Seeded per bead: a blunt stub, a curled tail, a small second blob, a thin string pulled off to one
 * side, and now and then a neat taper. A better hand gets the neat ones more often but is still not perfect.
 *
 * Pure and DOM-free.
 */
import type { GlueField } from './field';
import { hash1 } from './noise';
import type { BeadHand } from './strokeHand';
import type { HotLobe, HotTail } from './hotGlue';

export type EndKind = 'neat' | 'stub' | 'curl' | 'blob' | 'string';

/** Share of neat tapers at Daycare, Kindergarten, Weekend crafter, Master, God-like. */
export const END_NEAT = [0.04, 0.08, 0.14, 0.34, 0.55] as const;

const knot = (v: readonly number[], s: number): number => {
  const t = Math.max(0, Math.min(1, s)) * 4;
  const i = Math.min(3, Math.floor(t));
  return v[i] + (v[i + 1] - v[i]) * (t - i);
};

/** The ending of the bead with this seed. A flawless hand pulls no curls, blobs or strings. */
export function endKind(hand: BeadHand, seed: number): EndKind {
  const neat = knot(END_NEAT, hand.skill);
  const u = hash1(101, seed);
  if (u < neat) return 'neat';
  if (hand.perfect) return 'stub';
  const rest = (u - neat) / (1 - neat);
  return rest < 0.34 ? 'stub' : rest < 0.56 ? 'curl' : rest < 0.76 ? 'blob' : 'string';
}

/** Narrowest the bead itself gets at its end (fraction of its width), before the ending's own shape. */
export const endWidth: Record<EndKind, number> = { neat: 0.22, stub: 0.92, curl: 0.6, blob: 0.55, string: 0.72 };

/** How strong the start's lopsidedness and the ending's sideways pull are. */
const unsteady = (hand: BeadHand): number => knot([1.35, 1.15, 1, 0.7, 0.45], hand.skill);

/** Unit direction of the bead at its start (from = 0) or its end (from = 1), in the direction of travel. */
function heading(pts: readonly (readonly [number, number])[], from: 0 | 1): [number, number] {
  const n = pts.length, k = Math.min(n - 1, 4);
  const a = from ? pts[n - 1 - k] : pts[0], b = from ? pts[n - 1] : pts[k];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

export interface EndShapes {
  lobes: HotLobe[];
  tails: HotTail[];
}

/** The extra glue of both ends, plus the string of a 'string' ending (pushed to the field's stamps). */
export function beadEnds(f: GlueField, pts: readonly (readonly [number, number])[], halfW: number, total: number, Tm: number, hand: BeadHand, seed: number): EndShapes {
  const lobes: HotLobe[] = [];
  const tails: HotTail[] = [];
  const r01 = (i: number) => hash1(i, seed);
  const k = unsteady(hand);

  // ---- the start: two uneven lumps off the centre line, one to each side
  const [sx, sy] = pts[0];
  const [hx, hy] = heading(pts, 0);
  const side = r01(102) < 0.5 ? -1 : 1;
  const off = (along: number, across: number): [number, number] => [sx + hx * along * halfW - hy * across * side * halfW, sy + hy * along * halfW + hx * across * side * halfW];
  const [ax, ay] = off(-0.35 * r01(103) * k, (0.55 + 0.4 * r01(104)) * k);
  lobes.push({ x: ax, y: ay, a: halfW * (1.25 + 0.55 * r01(105) * k), b: halfW * (0.95 + 0.25 * r01(106)), ang: r01(107) * Math.PI, T: Tm * 1.05 });
  const [bx, by] = off(0.7 + 0.6 * r01(108), -(0.35 + 0.35 * r01(109)) * k);
  lobes.push({ x: bx, y: by, a: halfW * (0.85 + 0.4 * r01(110) * k), b: halfW * 0.75, ang: r01(111) * Math.PI, T: Tm * 0.85 });

  // ---- the end
  if (total < halfW * 3) return { lobes, tails };
  const kind = endKind(hand, seed);
  const [ex, ey] = pts[pts.length - 1];
  const [dx, dy] = heading(pts, 1);
  const es = r01(112) < 0.5 ? -1 : 1;
  const base = Math.atan2(dy, dx);
  const w = halfW * endWidth[kind];
  if (kind === 'neat') {
    // the point is pulled a little aside as the nozzle lifts
    const a = base + es * 0.35 * r01(113) * k;
    tails.push({ x0: ex, y0: ey, x1: ex + Math.cos(a) * halfW * 1.6, y1: ey + Math.sin(a) * halfW * 1.6, r0: w, r1: 0.1, T: Tm * 0.4 });
  } else if (kind === 'stub') {
    const a = base + es * (0.5 + r01(113)) * k;
    lobes.push({ x: ex + Math.cos(a) * halfW * 0.35, y: ey + Math.sin(a) * halfW * 0.35, a: halfW * (0.95 + 0.3 * r01(114)), b: halfW * (0.7 + 0.2 * r01(115)), ang: a + 1.1, T: Tm * (0.85 + 0.35 * r01(116)) });
  } else if (kind === 'curl') {
    let x = ex, y = ey, a = base, rad = Math.max(0.3, halfW * 0.5);
    const step = halfW * (0.24 + 0.16 * r01(113));
    for (let i = 0; i < 15; i++) {
      a += es * (0.08 + 0.022 * i) * k;
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step, nr = Math.max(0.16, rad * 0.91);
      tails.push({ x0: x, y0: y, x1: nx, y1: ny, r0: rad, r1: nr, T: Tm * 0.5 * (1 - i * 0.04) });
      x = nx;
      y = ny;
      rad = nr;
    }
  } else if (kind === 'blob') {
    const a = base + es * (0.2 + 0.7 * r01(113)) * k;
    const d = halfW * (1.7 + 0.9 * r01(114));
    const cx = ex + Math.cos(a) * d, cy = ey + Math.sin(a) * d;
    tails.push({ x0: ex, y0: ey, x1: cx, y1: cy, r0: w, r1: 0.25, T: Tm * 0.35 });
    lobes.push({ x: cx, y: cy, a: halfW * (0.6 + 0.35 * r01(115)), b: halfW * 0.58, ang: a + r01(116), T: Tm * 0.75 });
  } else {
    const a0 = base + es * (0.6 + 0.9 * r01(113));
    tails.push({ x0: ex, y0: ey, x1: ex + Math.cos(a0) * halfW * 1.5, y1: ey + Math.sin(a0) * halfW * 1.5, r0: w * 0.6, r1: 0.14, T: Tm * 0.4 });
    const path: [number, number][] = [[ex + Math.cos(a0) * halfW * 1.2, ey + Math.sin(a0) * halfW * 1.2]];
    let a = a0;
    const n = Math.round((5 + 12 * r01(114) * k) / 0.5);
    for (let i = 0; i < n; i++) {
      a += es * (0.015 + 0.05 * (hash1(200 + i, seed) - 0.35));
      const [px, py] = path[path.length - 1];
      path.push([px + Math.cos(a) * 0.5, py + Math.sin(a) * 0.5]);
    }
    f.stamps.push({ kind: 'hotstring', pts: path, widthMm: 0.1 + 0.08 * r01(115) });
  }
  return { lobes, tails };
}

/** The dimple the nozzle left in the start pool, with the small pip it pulled up in the middle. Call after the bead is in the field. */
export function nozzleDimple(f: GlueField, pts: readonly (readonly [number, number])[], halfW: number, hand: BeadHand, seed: number): void {
  const [hx, hy] = heading(pts, 0);
  const x0 = pts[0][0] - hx * halfW * 0.15 + (hash1(120, seed) - 0.5) * halfW * 0.6;
  const y0 = pts[0][1] - hy * halfW * 0.15 + (hash1(121, seed) - 0.5) * halfW * 0.6;
  const R = Math.max(0.5, halfW * 0.5);
  const depth = 0.2 + 0.18 * Math.min(1, unsteady(hand));
  f.box(x0 - R * 2, y0 - R * 2, x0 + R * 2, y0 + R * 2, (k, x, y) => {
    const r2 = ((x - x0) ** 2 + (y - y0) ** 2) / (R * R);
    const pip = Math.exp(-r2 / 0.07);
    f.height[k] = Math.max(0, f.height[k] * (1 - depth * Math.exp(-r2 * 1.6) + depth * 1.1 * pip));
  });
}
