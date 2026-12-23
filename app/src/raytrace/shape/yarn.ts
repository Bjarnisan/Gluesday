/**
 * Yarn in a final picture: three or four plies wound round each other, each a bundle of strands that turns the other way, in a haze of loose
 * hairs on all sides. In every other view it is a picture on a relief (craftbox/sprites.ts); from there comes the line it lies along.
 * Measured in real photos (references 07, 11, 12): the ridges are 0.6 to 0.8 of its width apart, knitting yarn on a card is about 3.4 mm thick and dull, and from
 * where one looks at a card hardly a hair of it is seen; string has few, but up to several widths long.
 */
import type { YarnLine } from '../../craftbox/sprites';
import { mulberry32 } from '../../util/random';
import type { V3 } from '../../ui/pages/card3d/book';
import type { RtMesh } from '../scene';

export interface YarnLook {
  sizeMm: number;
  /** Knitting yarn, else cord: a hard twist with fewer hairs. */
  soft: boolean;
  seed: number;
}

/** How a kind of yarn is made. `ridge`: from one ply to the next, in widths; `mid`, `ply`: where the middle of a ply is and how thick it is, in half widths.
 *  `hairs`, `nap`: per mm of it, those that stand off and the short ones that lie on it. */
const WOOL = { plies: 4, strands: 10, ridge: 0.62, mid: 0.47, ply: 0.57, groove: 0.13, wavers: 0.06, hairs: 6, nap: 44, hairMm: [1, 5], off: 0.8 } as const;
const CORD = { plies: 3, strands: 8, ridge: 0.62, mid: 0.52, ply: 0.53, groove: 0.1, wavers: 0.03, hairs: 3.5, nap: 22, hairMm: [0.6, 3], off: 0.6 } as const;
/** Between two rings of a ply, mm; corners per strand; so much of the yarn is pressed flat where it lies. */
const STEP_MM = 0.3, PER_STRAND = 5, SUNK = 0.1;
/** It is too stiff for a bend tighter than about its own width, and for following a step of what lies under it more steeply than this. */
const STIFF = 0.9, STEEP = 0.35;
/** At a cut end the plies come apart over so many widths. */
const LOOSE_END = 1.3;
const HAIR_R = 0.011, HAIR_PARTS = 12;

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

/** Smooth chance along a line, -1..1, one swing in about `mm`. */
function waver(rnd: () => number, long: number, mm: number): (s: number) => number {
  const v = Array.from({ length: Math.ceil(long / mm) + 3 }, () => 2 * rnd() - 1);
  return (s) => { const f = Math.min(v.length - 1.001, Math.max(0, s / mm)), i = Math.floor(f), t = f - i, u = t * t * (3 - 2 * t); return v[i] * (1 - u) + v[i + 1] * u; };
}

/** The lines on the card, mm (`to` puts a point there), in the calm curves a stiff thing lies in; the ends stay where they are. Its bows are tied, not laid. */
export function laidLines(lines: readonly YarnLine[], sizeMm: number, to: (x: number, y: number) => [number, number]): YarnLine[] {
  return lines.map((l, q) => {
    const P = l.pts.map(([x, y]) => to(x, y)), n = P.length;
    const glue = l.glue?.map((g) => { const [x, y] = l.pts[g.at], a = to(x + Math.cos(g.way), y + Math.sin(g.way)); return { ...g, way: Math.atan2(a[1] - P[g.at][1], a[0] - P[g.at][0]) }; });
    if (q || n < 4) return { ...l, pts: P, glue };
    const step = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) || 0.5, wide = (STIFF * sizeMm) / step, far = Math.min(n - 1, Math.ceil(3 * wide)), w = Array.from({ length: far + 1 }, (_, k) => Math.exp(-0.5 * (k / wide) ** 2)), all = 2 * w.reduce((a, v) => a + v, 0) - 1;
    const smooth = (A: readonly [number, number][]): [number, number][] => A.map((_, i) => [0, 1].map((c) => {
      let sum = 0;
      for (let k = -far; k <= far; k++) { const j = i + k, e = j < 0 ? 0 : n - 1; sum += w[Math.abs(k)] * (j < 0 || j >= n ? 2 * A[e][c] - A[2 * e - j][c] : A[j][c]); }
      return sum / all;
    }) as [number, number]);
    // (twice, so that a wide bend the user drew keeps its size: only what is tight goes)
    const once = smooth(P), rest = smooth(P.map(([x, y], i): [number, number] => [x - once[i][0], y - once[i][1]]));
    return { ...l, pts: once.map(([x, y], i): [number, number] => [x + rest[i][0], y + rest[i][1]]), glue };
  });
}

interface Axis { at: V3[]; long: V3[]; side: V3[]; up: V3[]; s: number[]; r: number[] }

/** The middle of the yarn, every STEP_MM: `to` puts a point of the line on the card, `ground` says how high that is. */
function axisOf(l: YarnLine, R: number, wavers: number, to: (x: number, y: number) => [number, number], ground: (x: number, y: number) => number, rnd: () => number): Axis {
  const flat = l.pts.map(([x, y]) => to(x, y)), at: V3[] = [], s: number[] = [], r: number[] = [];
  let total = 0;
  for (let i = 1; i < flat.length; i++) total += Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1]);
  const thick = waver(rnd, total, 2.6), fine = waver(rnd, total, 0.9), n = Math.max(6, Math.round(total / STEP_MM)), step = total / n;
  for (let i = 1, k = 0, done = 0; i < flat.length; i++) {
    const [ax, ay] = flat[i - 1], [bx, by] = flat[i], d = Math.hypot(bx - ax, by - ay);
    for (; k <= n && (k * step <= done + d || i === flat.length - 1); k++) {
      const t = d ? Math.min(1, (k * step - done) / d) : 0, x = ax + (bx - ax) * t, y = ay + (by - ay) * t, rr = R * l.thin * (1 + wavers * thick(k * step) + 0.5 * wavers * fine(k * step));
      at.push([x, y, ground(x, y) + l.lift[i - 1] + (l.lift[i] - l.lift[i - 1]) * t + rr * (1 - SUNK)]);
      s.push(k * step);
      r.push(rr);
    }
    done += d;
  }
  // (yarn is stiffer than the steps of what lies under it)
  for (let i = 1; i < at.length; i++) at[i][2] = Math.max(at[i][2], at[i - 1][2] - STEEP * step);
  for (let i = at.length - 2; i >= 0; i--) at[i][2] = Math.max(at[i][2], at[i + 1][2] - STEEP * step);
  for (let q = 0; q < 6; q++) for (let i = 1, was = at[0][2]; i + 1 < at.length; i++) { const z = at[i][2]; at[i][2] = Math.max(z, (was + z + at[i + 1][2]) / 3); was = z; }
  const long = at.map((_, i) => unit(add(at[Math.min(at.length - 1, i + 1)], at[Math.max(0, i - 1)], -1))), side = long.map((t) => unit(cross([0, 0, 1], t))), up = long.map((t, i) => cross(t, side[i]));
  return { at, long, side, up, s, r };
}

/** A round thing along a line of points: three-sided, thin. */
function hairs(p: number[], n: number[], index: number[], line: readonly V3[], r: number): void {
  const first = p.length / 3;
  line.forEach((at, i) => {
    const way = unit(add(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)], -1)), a = unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), b = cross(a, way), thin = r * (i + 1 === line.length ? 0.3 : 1);
    for (let k = 0; k < 3; k++) {
      const q = (k * 2 * Math.PI) / 3, d = add(mul(a, Math.cos(q)), b, Math.sin(q)), v = add(at, d, thin);
      p.push(...v);
      n.push(...d);
      if (i) { const c = first + 3 * i, j = (k + 1) % 3; index.push(c - 3 + k, c - 3 + j, c + j, c - 3 + k, c + j, c + k); }
    }
  });
}

/** Its plies as one body, and its hairs as another. The same every time for a seed. */
export function yarnMeshes(lines: readonly YarnLine[], look: YarnLook, to: (x: number, y: number) => [number, number], ground: (x: number, y: number) => number, material: number): { body: RtMesh; hairs: RtMesh } {
  const Y = look.soft ? WOOL : CORD, R = (look.sizeMm / 2) * (look.soft ? 1.12 : 1), rnd = mulberry32(look.seed);
  const pos: number[] = [], nor: number[] = [], index: number[] = [], hp: number[] = [], hn: number[] = [], hi: number[] = [];
  const M = Y.strands * PER_STRAND, turns = (2 * Math.PI) / (Y.plies * Y.ridge * look.sizeMm);
  for (const l of lines) {
    if (l.pts.length < 2) continue;
    const ax = axisOf(l, R, Y.wavers, to, ground, rnd), n = ax.at.length, long = ax.s[n - 1], phase = waver(rnd, long, 7), start = rnd() * 2 * Math.PI, loose = LOOSE_END * look.sizeMm;
    const mids: V3[][] = [];
    const coming = (s: number): number => Math.max(0, 1 - Math.min(s, long - s) / loose) ** 2;
    for (let q = 0; q < Y.plies; q++) {
      // (each ply gives way in its own direction where the yarn was cut)
      const lean = 0.5 + rnd();
      mids.push(ax.at.map((c, i) => { const f = start + (q * 2 * Math.PI) / Y.plies + turns * ax.s[i] + 0.35 * phase(ax.s[i]), off = Y.mid * ax.r[i] * (1 + 0.9 * lean * coming(ax.s[i])); return add(add(c, ax.side[i], off * Math.cos(f)), ax.up[i], off * Math.sin(f)); }));
    }
    for (let q = 0; q < Y.plies; q++) {
      const mid = mids[q], own = Array.from({ length: Y.strands }, () => ({ big: 1 + 0.5 * (rnd() - 0.5), at: 0.35 * (rnd() - 0.5), w: waver(rnd, long, 3.5) })), first = pos.length / 3;
      // the height of the strands at a place round the ply, 0 in the groove between two of them
      const bulge = (a: number, s: number): number => {
        const f = ((a / (2 * Math.PI)) * Y.strands + 1000 * Y.strands), i = Math.floor(f), o = own[i % Y.strands], t = f - i;
        return Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * o.big * (1 + 0.3 * o.w(s)) + o.at * Math.sin(Math.PI * t) ** 2;
      };
      let turned = 0;
      const turns: number[] = [];
      for (let i = 0; i < n; i++) {
        const t = unit(add(mid[Math.min(n - 1, i + 1)], mid[Math.max(0, i - 1)], -1)), away = add(mid[i], ax.at[i], -1), e1 = unit(add(away, t, -dot(away, t))), e2 = cross(t, e1), s = ax.s[i], end = coming(s);
        const b = Y.ply * ax.r[i] * (1 - 0.25 * end) * (i === 0 || i === n - 1 ? 0.35 : 1);
        // (the strands turn against the plies: on the outside they run along the yarn)
        if (i) turned += ((dot(ax.long[i], e2) / Math.max(0.3, dot(ax.long[i], t)) / (Y.ply * ax.r[i])) * Math.hypot(...add(mid[i], mid[i - 1], -1)));
        turns.push(turned);
        for (let k = 0; k < M; k++) {
          const a = (k * 2 * Math.PI) / M, e = 0.03, g = (x: number): number => b * (1 + Y.groove * (bulge(x - turned, s) - 1)), r = g(a), dr = (g(a + e) - g(a - e)) / (2 * e);
          const out = add(mul(e1, Math.cos(a)), e2, Math.sin(a)), round = add(mul(e2, Math.cos(a)), e1, -Math.sin(a)), v = add(mid[i], out, r), low = ground(v[0], v[1]) + 0.005;
          pos.push(v[0], v[1], Math.max(low, v[2]));
          nor.push(...unit(add(mul(out, r), round, -dr)));
        }
        if (!i) continue;
        // (what lies deep in the next ply is never seen)
        const hid = (j: number): boolean => { const v: V3 = [pos[3 * j], pos[3 * j + 1], pos[3 * j + 2]], at = Math.floor((j - first) / M); return mids.some((m, o) => { if (o === q) return false; const d = add(v, m[at], -1); return Math.hypot(...add(d, ax.long[at], -dot(d, ax.long[at]))) < 0.7 * Y.ply * ax.r[at]; }); };
        for (let k = 0; k < M; k++) {
          const c = first + i * M + k, d = first + i * M + ((k + 1) % M), u = c - M, w = d - M;
          if (end < 0.01 && hid(c) && hid(d) && hid(u) && hid(w)) continue;
          index.push(u, w, d, u, d, c);
        }
      }
      // the nap: short fibres that lie along the strands and come off at one end
      for (let owed = (long * Y.nap * l.thin) / Y.plies; owed > 1 && n > 12; owed--) {
        const parts = 3 + Math.floor(rnd() * 4), i = Math.floor(rnd() * (n - parts)), k = rnd() * M, drift = (rnd() - 0.5) * 3.2, tall = 0.015 + 0.2 * rnd() ** 3, line: V3[] = [];
        for (let j = 0; j <= parts; j++) {
          const v = first + (i + j) * M + ((Math.round(k + ((turns[i + j] - turns[i]) * M) / (2 * Math.PI) + drift * j) % M) + M) % M, p: V3 = [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]];
          const [x, y, z] = add(p, [nor[3 * v], nor[3 * v + 1], nor[3 * v + 2]], HAIR_R + tall * (j / parts) ** 2);
          line.push([x, y, Math.max(ground(x, y) + 1.4 * HAIR_R, z)]);
        }
        // (none where it lies against the next ply)
        const c = ax.at[i], d = add(line[0], c, -1);
        if (Math.hypot(...add(d, ax.long[i], -dot(d, ax.long[i]))) > 0.72 * ax.r[i]) hairs(hp, hn, hi, line, HAIR_R * (0.7 + 0.7 * rnd()));
      }
    }
    // hairs: they start in the yarn, run along it for a while, come off it and turn back
    const strew = (i: number, way: V3, from: V3, up: V3, mm: number, off: number): void => {
      const onCard = (p: V3): V3 => [p[0], p[1], Math.max(ground(p[0], p[1]) + 1.3 * HAIR_R, p[2])];
      let at = onCard(from), w = way, bend: V3 = [0, 0, 0];
      const line: V3[] = [at], step = mm / HAIR_PARTS;
      for (let k = 0; k < HAIR_PARTS; k++) {
        bend = add(mul(bend, 0.75), [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], 0.75);
        // (what is far from the yarn is held back by where it is stuck)
        const gone = Math.hypot(...add(at, ax.at[i], -1)) - ax.r[i];
        w = unit(add(add(w, bend, 0.6), up, (k < 4 ? 0.22 : -0.1) * off - 0.12 * Math.max(0, gone)));
        at = onCard(add(at, w, step));
        line.push(at);
      }
      hairs(hp, hn, hi, line, HAIR_R * (0.7 + 0.6 * rnd()));
    };
    const mix = ([a, b]: readonly [number, number] | readonly number[], t: number): number => a + (b - a) * t;
    for (let owed = long * Y.hairs * l.thin; owed > 1; owed--) {
      const i = Math.min(n - 1, Math.floor(rnd() * n)), a = rnd() * 2 * Math.PI, up = unit(add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a))), back = rnd() < 0.5 ? -1 : 1;
      strew(i, unit(add(add(mul(ax.long[i], back), up, 0.5 * rnd()), cross(ax.long[i], up), rnd() - 0.5)), add(ax.at[i], up, ax.r[i] * (0.86 + 0.1 * rnd())), up, mix(Y.hairMm, rnd() ** 2.2), Y.off * (0.3 + 1.4 * rnd()));
    }
    for (const [i, back] of [[0, -1], [n - 1, 1]] as const) for (const mid of mids) for (let k = 0; k < (look.soft ? 26 : 14); k++) {
      const a = rnd() * 2 * Math.PI, up = unit(add(mul(ax.side[i], Math.cos(a)), ax.up[i], Math.sin(a)));
      strew(i, unit(add(mul(ax.long[i], back), up, 0.6 * rnd())), add(mid[i], up, 0.8 * Y.ply * ax.r[i] * Math.sqrt(rnd())), up, look.sizeMm * (0.4 + 0.9 * rnd()), 0.3 * rnd());
    }
  }
  const mesh = (p: number[], q: number[], i: number[], m: number): RtMesh => ({ positions: Float32Array.from(p), normals: Float32Array.from(q), uvs: new Float32Array((p.length / 3) * 2), indices: Uint32Array.from(i), material: m });
  return { body: mesh(pos, nor, index, material), hairs: mesh(hp, hn, hi, material + 1) };
}
