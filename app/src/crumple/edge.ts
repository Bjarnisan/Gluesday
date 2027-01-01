/**
 * The outline of a crumpled card. A card with folds in it takes less room than a flat one: its edges run in waves and its corners have
 * come in and up. This says where the paper near the edge really is, once, for everybody who draws the card: the Standard renderer
 * moves its finished picture (render/edgeWarp.ts), 3D paper and Ray traced move the points of their sheets (three/scene3d/build.ts).
 * The same numbers also end the film (show/stage.ts), so nothing jumps.
 *
 * Only the paper near the edge is moved; the middle of the card stays where it is, dot for dot. Pure.
 */
import type { Project } from '../model/types';
import { finish } from '../util/steps';
import type { CreaseRim } from './bake';
import { creaseRim } from './maps';
import { creaseView } from './record';

/**
 * Thick paper's corner can go farther in than the outline may follow (`most`). Cut off there, everything beyond had one and the same
 * shift and lay flat and square behind the fold. Instead all that moves with such a corner goes the same part of its way: in full within
 * `WITH_MM` of where it went too far, less and less of it over `EASES_MM` more.
 */
const WITH_MM = 6, EASES_MM = 30, LOOK_MM = 1.5;

/** The film is seen from this high above the table (mm): what stands up looks a little larger. */
export const EYE_MM = 620;
/** The paper is moved in full up to this far from the edge, and not at all from there on (mm). */
const NEAR_MM = 3;
const DEEP_MM = 26;
/** Beyond the card the shift runs out (what is around the card moves with its edge, render/shaders/creaseEdge.ts). */
export const OUT_MM = 18;
const MAP_PX_PER_MM = 2;

export interface CreaseEdge {
  key: string;
  widthMm: number;
  heightMm: number;
  /** Where the paper at x, y (card mm, y down) has gone to: how far along x and y. */
  shift(x: number, y: number): [number, number];
  /**
   * The way back, for whoever has a flat picture: from a place on the table to the place in the picture (dx, dy), and how high the
   * paper stands there (mm). RGBA; covers the card and OUT_MM around it.
   */
  back: { width: number; height: number; data: Float32Array };
  /** The furthest the picture is moved within this part of the card (mm). */
  reach(x0: number, y0: number, x1: number, y1: number): number;
}

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Linear between the texels of `d` (n values each), held at its rim. */
function sampler(width: number, height: number, d: Float32Array, n: number) {
  return (a: number, b: number, c: number): number => {
    const x = Math.min(width - 1, Math.max(0, a)), y = Math.min(height - 1, Math.max(0, b));
    const i = Math.min(width - 2, Math.floor(x)), j = Math.min(height - 2, Math.floor(y)), s = x - i, t = y - j;
    const o = (j * width + i) * n + c, r = width * n;
    return (d[o] * (1 - s) + d[o + n] * s) * (1 - t) + (d[o + r] * (1 - s) + d[o + r + n] * s) * t;
  };
}

export interface RimSheet {
  rim: CreaseRim;
  /** How much of its height is left, 0..1. */
  relief: number;
}

/**
 * A little smoother (0.7 mm), and more so where the paper is folded so steeply that two places of it would lie on one: a picture cannot
 * show the one under the other, its edge would look chewed.
 */
function* unfold(d: Float32Array, w: number, h: number, mx: number, my: number): Generator<void> {
  const R = 3, tmp = new Float32Array(d.length), old = new Float32Array(d.length);
  const moved: number[] = [];
  for (let j = R; j < h - R; j++) for (let i = R; i < w - R; i++) if (d[(j * w + i) * 2] || d[(j * w + i) * 2 + 1]) moved.push(j * w + i);
  // (along, then across; the second needs the first a little further out)
  for (let c = 0; c < 2; c++) {
    for (let j = 0; j < h; j++) for (let i = 2; i < w - 2; i++) {
      const o = (j * w + i) * 2 + c;
      tmp[o] = (3 * d[o] + 2 * (d[o - 2] + d[o + 2]) + d[o - 4] + d[o + 4]) / 9;
    }
    const r = 2 * w;
    for (const t of moved) {
      const o = t * 2 + c;
      d[o] = (3 * tmp[o] + 2 * (tmp[o - r] + tmp[o + r]) + tmp[o - 2 * r] + tmp[o + 2 * r]) / 9;
    }
  }
  const mark = new Uint8Array(w * h);
  for (let pass = 1; pass < 14; pass++) {
    if (pass % 3 === 1) yield;
    const steep: number[] = [];
    for (const t of moved) {
      const o = t * 2;
      const xx = (d[o + 2] - d[o - 2]) / (2 * mx), yy = (d[o + 2 * w + 1] - d[o - 2 * w + 1]) / (2 * my);
      const xy = (d[o + 2 * w] - d[o - 2 * w]) / (2 * my), yx = (d[o + 3] - d[o - 1]) / (2 * mx);
      if (Math.min(xx, yy) > -0.45 && Math.max(Math.abs(xy), Math.abs(yx)) < 0.6) continue;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
        const q = t + b * w + a, x = q % w, y = (q / w) | 0;
        if (mark[q] === pass || x < R || y < R || x >= w - R || y >= h - R) continue;
        mark[q] = pass;
        steep.push(q);
      }
    }
    if (!steep.length) return;
    old.set(d);
    for (const t of steep)
      for (let c = 0; c < 2; c++) {
        let s = 0;
        for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) s += (R + 1 - Math.abs(a)) * (R + 1 - Math.abs(b)) * old[(t + b * w + a) * 2 + c];
        d[t * 2 + c] = s / 256;
      }
  }
}

/** A card with an outline of its own (a shape): how far a place is in from it, card mm, y down (+ on the paper). */
export interface CutOutline {
  key: string;
  inside(x: number, y: number): number;
}

export const edgeOf = (...a: Parameters<typeof edgeSteps>): CreaseEdge => finish(edgeSteps(...a));
/** In small pieces, a few ms each. `cut`: the paper near this outline is moved, not near the card's rectangle. */
function* edgeSteps(key: string, W: number, H: number, sheets: readonly RimSheet[], fx = false, fy = false, up: 1 | -1 = 1, cut?: CutOutline): Generator<void, CreaseEdge> {
  const deep = Math.min(DEEP_MM, 0.42 * Math.min(W, H)), most = Math.min(12, 0.1 * Math.min(W, H));
  const rims = sheets.map(({ rim, relief }) => ({ at: sampler(rim.width, rim.height, rim.data, 3), rim, relief }));
  const sum = (x: number, y: number): [number, number, number] => {
    let dx = 0, dy = 0, z = 0;
    for (const { at, rim, relief: r } of rims) {
      const a = (fx ? 1 - x / W : x / W) * (rim.width - 1), b = (fy ? 1 - y / H : y / H) * (rim.height - 1);
      // (what a slope saves in length goes with its square)
      dx += (fx ? -1 : 1) * r * r * at(a, b, 0);
      dy += (fy ? -1 : 1) * r * r * at(a, b, 1);
      z += r * at(a, b, 2);
    }
    return [dx, dy, z];
  };
  /** How far in from the edge, and how far out beyond it, mm. */
  const depth = (px: number, py: number): [number, number] => {
    if (cut) {
      const d = cut.inside(px, py);
      return [Math.max(0, d), Math.max(0, -d)];
    }
    const x = Math.min(W, Math.max(0, px)), y = Math.min(H, Math.max(0, py));
    return [Math.min(x, y, W - x, H - y), Math.hypot(Math.max(0, -px, px - W), Math.max(0, -py, py - H))];
  };
  /** Where the paper at a place of the card would go, however far. */
  const way = (x: number, y: number): [number, number] => {
    const [dx, dy, z] = sum(x, y);
    const big = z / (EYE_MM - z);
    let ax = dx + (x + dx - W / 2) * big, ay = dy + (y + dy - H / 2) * big;
    // (the card never reaches further than a flat one: a picture without a table ends there)
    ax = Math.min(W - x, Math.max(-x, ax));
    ay = Math.min(H - y, Math.max(-y, ay));
    return [ax, ay];
  };
  // where the edge of a sheet of thick paper would go farther than it may: place, and how far
  const beyond: [number, number, number][] = [];
  if (rims.some(({ rim }) => rim.felt))
    for (let y = 0; ; y = Math.min(H, y + LOOK_MM)) {
      for (let x = 0; ; x = Math.min(W, x + LOOK_MM)) {
        const [inn, out] = depth(x, y);
        if (inn <= NEAR_MM && out <= LOOK_MM) {
          const far = Math.hypot(...way(x, y));
          if (far > most) beyond.push([x, y, far]);
        }
        if (x >= W) break;
      }
      if (y >= H) break;
    }
  const moved = (px: number, py: number): [number, number] => {
    const [inn, out] = depth(px, py);
    if (out >= OUT_MM) return [0, 0];
    const x = Math.min(W, Math.max(0, px)), y = Math.min(H, Math.max(0, py));
    const k = (1 - ease((inn - NEAR_MM) / (deep - NEAR_MM))) * (1 - ease(out / OUT_MM));
    if (k <= 0) return [0, 0];
    const [ax, ay] = way(x, y);
    let all = most;
    for (const [bx, by, far] of beyond)
      if (far > all) all = Math.max(all, most + (far - most) * (1 - ease((Math.hypot(x - bx, y - by) - WITH_MM) / EASES_MM)));
    const far = Math.hypot(ax, ay), s = k * Math.min(most / all, far > most ? most / far : 1);
    return [ax * s, ay * s];
  };

  const w = Math.round((W + 2 * OUT_MM) * MAP_PX_PER_MM), h = Math.round((H + 2 * OUT_MM) * MAP_PX_PER_MM);
  const mx = (W + 2 * OUT_MM) / w, my = (H + 2 * OUT_MM) / h;
  let top = 0;
  if (up < 0) for (const { rim, relief } of rims) for (let i = 2; i < rim.data.length; i += 3) top = Math.max(top, relief * rim.data[i]);
  const data = new Float32Array(w * h * 4);
  // the shift on the same grid, so that all the rest only looks things up
  const fwd = new Float32Array(w * h * 2);
  for (let j = 0; j < h; j++) {
    if (j % 60 === 59) yield;
    for (let i = 0; i < w; i++) fwd.set(moved((i + 0.5) * mx - OUT_MM, (j + 0.5) * my - OUT_MM), (j * w + i) * 2);
  }
  yield* unfold(fwd, w, h, mx, my);
  const at = sampler(w, h, fwd, 2);
  const shift = (x: number, y: number): [number, number] => {
    const a = (x + OUT_MM) / mx - 0.5, b = (y + OUT_MM) / my - 0.5;
    const ax = at(a, b, 0), ay = at(a, b, 1);
    return x < 0 || y < 0 || x > W || y > H ? [ax, ay] : [Math.min(W - x, Math.max(-x, ax)), Math.min(H - y, Math.max(-y, ay))];
  };
  for (let j = 0; j < h; j++) {
    if (j % 60 === 0) yield;
    for (let i = 0; i < w; i++) {
      const o = (j * w + i) * 4;
      const x = (i + 0.5) * mx - OUT_MM, y = (j + 0.5) * my - OUT_MM;
      // the place that has come here: x = q + shift(q)
      let qx = x, qy = y;
      if (depth(x, y)[0] < deep + most)
        for (let n = 0; n < 20; n++) {
          const a = (qx + OUT_MM) / mx - 0.5, b = (qy + OUT_MM) / my - 0.5;
          const ex = x - at(a, b, 0) - qx, ey = y - at(a, b, 1) - qy;
          // (shorter steps later on: at a steeply folded corner whole ones would swing)
          const go = n < 3 ? 1 : 0.6;
          qx += ex * go;
          qy += ey * go;
          if (Math.abs(ex) + Math.abs(ey) < 1e-3) break;
        }
      data[o] = qx - x;
      data[o + 1] = qy - y;
      const z = sum(Math.min(W, Math.max(0, qx)), Math.min(H, Math.max(0, qy)))[2];
      data[o + 2] = Math.max(0, up > 0 ? z : top - z);
    }
  }
  const reach = (x0: number, y0: number, x1: number, y1: number): number => {
    let m = 0;
    for (let j = Math.max(0, Math.floor((y0 + OUT_MM) / my)); j < Math.min(h, (y1 + OUT_MM) / my); j++)
      for (let i = Math.max(0, Math.floor((x0 + OUT_MM) / mx)); i < Math.min(w, (x1 + OUT_MM) / mx); i++) {
        const o = (j * w + i) * 4;
        m = Math.max(m, Math.abs(data[o]), Math.abs(data[o + 1]));
      }
    return m;
  };
  return { key, widthMm: W, heightMm: H, shift, back: { width: w, height: h, data }, reach };
}

/** The last few: the pages of a card, a step of undo. */
const made: CreaseEdge[] = [];

/** Null: the outline is straight (no creases, a picture for paper, creases that are still being read). `cut`: a shape's own outline. */
export const creaseEdge = (p: Creased, cut?: CutOutline): CreaseEdge | null => finish(creaseEdgeSteps(p, cut));
/** creaseEdge() in small parts. */
export function* creaseEdgeSteps(p: Creased, cut?: CutOutline): Generator<void, CreaseEdge | null> {
  const e = wanted(p, cut);
  if (!e) return null;
  return 'next' in e.edge ? keep(yield* e.edge) : e.edge;
}
/** Works it out ahead, without holding up the page: `pause` between the pieces. */
export async function creaseEdgeSoon(p: Creased, pause: () => Promise<unknown>): Promise<void> {
  const e = wanted(p);
  if (!e || !('next' in e.edge)) return;
  let r = e.edge.next();
  for (; !r.done; r = e.edge.next()) await pause();
  if (!made.some((q) => q.key === e.key)) keep(r.value);
}

type Creased = Pick<Project, 'crease' | 'canvas' | 'opening'>;
function keep(e: CreaseEdge): CreaseEdge {
  made.unshift(e);
  made.length = Math.min(made.length, 5);
  return e;
}
/** The one that is there already, or the work that makes it. */
function wanted(p: Creased, cut?: CutOutline): { key: string; edge: CreaseEdge | Generator<void, CreaseEdge> } | null {
  const c = p.crease;
  if (!c || c.edge === 'straight') return null;
  // (the rim alone is enough, and comes long before the maps: crumple/maps.ts creaseRim)
  const rims = c.sheets.map((id) => creaseRim(id));
  if (rims.some((r) => r === undefined)) return null;
  const sheets = rims.flatMap((rim, i) => (rim ? [{ rim, relief: c.relief * 0.65 ** (rims.length - 1 - i) }] : []));
  if (!sheets.length) return null;
  const { fx, fy, up } = creaseView(c, p.opening?.open, p.opening?.fold);
  const W = (p.canvas.widthPx * 25.4) / p.canvas.dpi, H = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  const key = [c.sheets.join(), c.relief, fx, fy, up, W, H, cut?.key ?? ''].join('|');
  return { key, edge: made.find((q) => q.key === key) ?? edgeSteps(key, W, H, sheets, fx, fy, up, cut) };
}
