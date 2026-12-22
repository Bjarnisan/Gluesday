/**
 * EXPERIMENT (fold, snip, unfold): the six-fold snowflake. The square sheet is folded in half, in thirds and in half
 * again into a 30 degree wedge; the snips are made ONCE in wedge coordinates (with the app's scissors, so they carry
 * a hand's mistakes) and every one of the twelve layers gets them through its own fold, plus its own small slip.
 * Units: mm. Wedge coordinates: x along the middle of the wedge from the tip of the fold, y across.
 */
import { cutPiece } from '../../cut';
import type { PieceSource } from '../../build/types';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { pointInRing } from '../../geometry/polygon';
import type { Vec2 } from '../../model/types';
import { mulberry32 } from '../../util/random';

export type V3 = [number, number, number];
export type Level = 'daycare' | 'weekend' | 'godlike';

export const HALF = 80; // half side of the sheet
export const TAN15 = Math.tan(Math.PI / 12);
const DEG = Math.PI / 180;
export const WEDGE = { x0: -12, y0: -48, w: 140, h: 96, ppm: 16 };

export interface Bite {
  /** The line the scissors are meant to take (closed; reaches outside the wedge). */
  want: Vec2[];
  /** What the hand cut. */
  got: Vec2[];
}

const arc = (pts: number[][]): Vec2[] => pts.map((p) => [p[0], p[1]] as Vec2);

function plan(level: Level): Vec2[][] {
  // one cut across the end, from a deep valley on one fold to a sharp point on the other: six arms
  const tip = arc([[42, -16], [54, -6], [50, -1], [62, 0.5], [60, 5.5], [78, 15], [79, 24], [130, 45], [130, -45], [55, -35]]);
  const vee = arc([[43, 16], [51, 2], [57, 19], [50, 30]]);
  const heart = arc([[30, -12], [33, -4], [36, 0], [40, 1.5], [43, 0.5], [45.5, -3], [46.5, -8], [47.5, -17], [38, -30]]);
  const small = arc([[21, 9], [28, 0], [32, 12], [27, 18]]);
  const barb = arc([[63.5, 22], [66.5, 13], [70.5, 22]]);
  const centre = arc([[-8, -12], [9, -3], [9, 3], [-8, 12]]);
  const dot = arc([[14, -8], [17, -2.5], [21, -0.5], [23.5, -3], [24.5, -11]]);
  if (level === 'weekend') return [tip, vee, heart, small, barb, dot, centre];
  if (level === 'daycare') {
    // two good ideas and two snips straight through the folds
    const across = arc([[33, -34], [35, 34], [39.5, 34], [37.5, -34]]);
    const edge = arc([[13, 1.2], [42, 8.4], [70, 15.5], [74, 40], [8, 40]]);
    const stub = arc([[60, -18], [76, 2], [65, 19], [75, 40], [130, 45], [130, -45], [70, -40]]);
    return [stub, vee, heart, small, across, edge];
  }
  // God-like: a fern of slits with webs under a millimetre, diamonds in the rib, a needle tip
  const out: Vec2[][] = [];
  out.push(arc([[55, -16], [66, -5.5], [70, -6.5], [77.5, 0], [70, 6.5], [66, 5.5], [55, 16], [70, 45], [130, 45], [130, -45], [70, -45]]));
  const slit = (x: number, side: 1 | -1, w: number, stop: number): void => {
    const e = x * TAN15;
    const t = Math.tan(30 * DEG); // branches lean out towards the tip, as ice does
    const at = (xx: number, yy: number): Vec2 => [xx, side * yy];
    const run = (e - stop) * (1 / Math.tan(60 * DEG));
    const out2 = 3;
    out.push([at(x - out2 * t, e + out2), at(x + run, stop), at(x + run + 0.25, stop - 0.05), at(x + w - out2 * t, e + out2)]);
  };
  for (let i = 0; i < 10; i++) slit(13 + i * 5, 1, 2.6, 2.1);
  for (let i = 0; i < 10; i++) slit(15.2 + i * 5, -1, 2.6, 2.1);
  for (let x = 15; x <= 60; x += 5) {
    out.push(arc([[x - 1.8, 0], [x, -1.05], [x + 1.8, 0], [x, 1.05]]));
    // notches in the branches themselves
    for (const s of [1, -1]) {
      const bx = x + (s > 0 ? 2.8 : 5), by = s * (bx * TAN15 * 0.62);
      if (bx > 20 && bx < 58) out.push(arc([[bx - 0.9, by], [bx, by - 0.9], [bx + 0.9, by], [bx, by + 0.9]]));
    }
  }
  out.push(arc([[62, -2.6], [66, 0], [62, 2.6], [64, 0]]));
  out.push(arc([[-8, -12], [6.5, -2.2], [5, 0], [6.5, 2.2], [-8, 12]]));
  out.push(arc([[8, 0], [10, -1.2], [12.6, 0], [10, 1.2]]));
  return out;
}

/** The app's scissors run on one bite (margin 0): the outline the hand actually made. */
function scissorsLine(want: Vec2[], skill: number, seed: number): Vec2[] {
  const ppm = 10;
  const inside = want.filter((p) => p[0] < 90);
  const minX = Math.min(...inside.map((p) => p[0]), ...want.map((p) => Math.min(p[0], 90))) - 4;
  const minY = Math.min(...want.map((p) => p[1])) - 4;
  const pts = want.map((p) => [(p[0] - minX) * ppm, (p[1] - minY) * ppm] as Vec2);
  const w = Math.ceil(Math.max(...pts.map((p) => p[0]))) + 40, h = Math.ceil(Math.max(...pts.map((p) => p[1]))) + 40;
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  g.closePath();
  g.fill();
  const rgba = g.getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) data[i] = rgba[i * 4 + 3];
  const proj = createProject({});
  const look = structuredClone(resolveLook(proj, createShapeLayer(proj, 'star')));
  look.cut = { ...look.cut, tool: 'scissors', skill, marginMm: 0, fillHoles: false };
  // twelve layers in one go: a stiff packet, so the hand has a harder time
  look.paper = { ...look.paper, thicknessMm: 1.0 };
  const src: PieceSource = { key: 'bite', mask: { width: w, height: h, data }, outline: [pts], originX: 0, originY: 0, fill: { kind: 'color', color: '#ffffff' }, look, elevationMm: 0, marginMm: 0, seed };
  const rings = cutPiece(src, ppm).rings;
  if (!rings.length) return want;
  const size = (r: Vec2[]) => Math.abs(r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0));
  const best = rings.reduce((a, b) => (size(b) > size(a) ? b : a));
  return best.map((p) => [p[0] / ppm + minX, p[1] / ppm + minY] as Vec2);
}

export interface Slip {
  dx: number;
  dy: number;
  turn: number;
}

export interface Flake {
  level: Level;
  bites: Bite[];
  /** Per sector (0..11, 30 degrees each, anticlockwise from +x): how its layer slipped, and its place in the stack. */
  slip: Slip[];
  order: number[];
  /** keep[n]: what is left of the wedge after n bites (white = paper). */
  keep: HTMLCanvasElement[];
}

export function makeFlake(level: Level, seed = 7): Flake {
  const rnd = mulberry32(seed + (level === 'daycare' ? 11 : level === 'godlike' ? 29 : 0));
  const skill = level === 'daycare' ? 0 : level === 'weekend' ? 0.5 : 1;
  const bites = plan(level).map((want, i) => ({ want, got: level === 'godlike' ? want : scissorsLine(want, skill, seed * 100 + i) }));
  const slipR = level === 'daycare' ? 4.5 : level === 'weekend' ? 1.5 : 0;
  const slipT = level === 'daycare' ? 0.1 : level === 'weekend' ? 0.008 : 0;
  const order = [5, 9, 3, 1, 7, 11, 10, 6, 0, 2, 8, 4];
  // outer layers go further round the fold, so their cuts sit further out: the slip grows with the depth in the stack
  const slip = order.map((o) => ({ dx: (o / 11 - 0.5) * 2 * slipR + (rnd() - 0.5) * slipR * 0.5, dy: (rnd() - 0.5) * slipR, turn: (rnd() - 0.5) * 2 * slipT }));
  const keep: HTMLCanvasElement[] = [];
  for (let n = 0; n <= bites.length; n++) {
    const c = document.createElement('canvas');
    c.width = WEDGE.w * WEDGE.ppm;
    c.height = WEDGE.h * WEDGE.ppm;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#000';
    for (let b = 0; b < n; b++) {
      g.beginPath();
      bites[b].got.forEach((p, i) => {
        const x = (p[0] - WEDGE.x0) * WEDGE.ppm, y = (p[1] - WEDGE.y0) * WEDGE.ppm;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      });
      g.closePath();
      g.fill();
    }
    keep.push(c);
  }
  return { level, bites, slip, order, keep };
}

// ---- folding ------------------------------------------------------------------------------------------------------------

/** Fold angles: PI = closed, 0 = flat. half = the first fold, a / b = the two thirds, last = the last half. */
export interface Folds {
  half: number;
  a: number;
  b: number;
  last: number;
}
export const CLOSED: Folds = { half: Math.PI, a: Math.PI, b: Math.PI, last: Math.PI };
export const FLAT: Folds = { half: 0, a: 0, b: 0, last: 0 };

function turn(p: V3, axisDeg: number, th: number): V3 {
  if (!th) return p;
  const dx = Math.cos(axisDeg * DEG), dy = Math.sin(axisDeg * DEG);
  const c = Math.cos(th), s = Math.sin(th);
  const cr: V3 = [dy * p[2], -dx * p[2], dx * p[1] - dy * p[0]];
  const d = (dx * p[0] + dy * p[1]) * (1 - c);
  return [p[0] * c + cr[0] * s + dx * d, p[1] * c + cr[1] * s + dy * d, p[2] * c + cr[2] * s];
}

/** A point of sector k of the flat sheet, moved by the folds. */
export function fold(p: V3, k: number, f: Folds): V3 {
  let mid = 30 * k + 15;
  let q = p;
  if (mid > 180) (q = turn(q, 0, -f.half)), (mid = 360 - mid);
  if (mid < 60) (q = turn(q, 60, -f.a)), (mid = 120 - mid);
  else if (mid > 120) (q = turn(q, 120, f.b)), (mid = 240 - mid);
  if (mid > 90) q = turn(q, 90, f.last);
  return q;
}

/** Where a point of the sheet lies on the folded packet = which spot of the one cut it gets. */
export function wedgeOf(x: number, y: number, k: number, slip: Slip): Vec2 {
  const q = fold([x, y, 0], k, CLOSED);
  const c = Math.cos(75 * DEG), s = Math.sin(75 * DEG);
  const u = q[0] * c + q[1] * s, v = -q[0] * s + q[1] * c;
  const ct = Math.cos(slip.turn), st = Math.sin(slip.turn);
  return [u * ct - v * st + slip.dx, u * st + v * ct + slip.dy];
}

/** +1 / -1: which way each of the twelve crease lines was folded (a flat-foldable vertex: seven one way, five the other). */
export const SENSE = [1, -1, 1, 1, 1, -1, 1, 1, -1, -1, -1, 1];

// ---- falling apart ------------------------------------------------------------------------------------------------------

export interface Parts {
  /** RGBA, label in red (0 = none), over the square [-HALF, HALF]. */
  data: ImageData;
  centre: Vec2[];
}

export function parts(f: Flake): Parts {
  const N = 640;
  const keep = f.keep[f.keep.length - 1].getContext('2d')!.getImageData(0, 0, WEDGE.w * WEDGE.ppm, WEDGE.h * WEDGE.ppm);
  const solid = new Uint8Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N) * 2 * HALF - HALF, y = ((j + 0.5) / N) * 2 * HALF - HALF;
      const k = Math.floor(((Math.atan2(y, x) / DEG + 360) % 360) / 30) % 12;
      const w = wedgeOf(x, y, k, f.slip[k]);
      const px = Math.floor((w[0] - WEDGE.x0) * WEDGE.ppm), py = Math.floor((w[1] - WEDGE.y0) * WEDGE.ppm);
      if (px >= 0 && py >= 0 && px < keep.width && py < keep.height && keep.data[(py * keep.width + px) * 4] > 127) solid[j * N + i] = 1;
    }
  const lab = new Int32Array(N * N);
  const found: { id: number; n: number; x: number; y: number }[] = [];
  const stack: number[] = [];
  let id = 0;
  for (let s = 0; s < N * N; s++) {
    if (!solid[s] || lab[s]) continue;
    id++;
    const c = { id, n: 0, x: 0, y: 0 };
    stack.push(s);
    lab[s] = id;
    while (stack.length) {
      const at = stack.pop()!;
      const i = at % N, j = (at / N) | 0;
      c.n++;
      c.x += i;
      c.y += j;
      for (const t of [i > 0 ? at - 1 : -1, i < N - 1 ? at + 1 : -1, j > 0 ? at - N : -1, j < N - 1 ? at + N : -1])
        if (t >= 0 && solid[t] && !lab[t]) (lab[t] = id), stack.push(t);
    }
    found.push(c);
  }
  const big = found.filter((c) => c.n > 60).sort((a, b) => b.n - a.n).slice(0, 40);
  const rank = new Map(big.map((c, i) => [c.id, i + 1]));
  // grow every label by two texels so the soft edge of a piece is not cut away with its label
  let out = new Uint8Array(N * N);
  for (let s = 0; s < N * N; s++) out[s] = rank.get(lab[s]) ?? 0;
  for (let pass = 0; pass < 3; pass++) {
    const next = out.slice();
    for (let s = 0; s < N * N; s++)
      if (!out[s]) next[s] = out[s - 1] || out[s + 1] || out[s - N] || out[s + N] || 0;
    out = next;
  }
  const data = new ImageData(N, N);
  for (let s = 0; s < N * N; s++) (data.data[s * 4] = out[s]), (data.data[s * 4 + 3] = 255);
  return { data, centre: big.map((c) => [(c.x / c.n / N) * 2 * HALF - HALF, (c.y / c.n / N) * 2 * HALF - HALF] as Vec2) };
}

export const inBite = (b: Bite, x: number, y: number): boolean => pointInRing(x, y, b.got);
