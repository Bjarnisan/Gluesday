/**
 * EXPERIMENT (fold, snip, unfold). Own page: /src/exp/snowflake/index.html. Nothing in the app imports it.
 * window.__snowflake offers still(t), card(level), film().
 */
import '../../fonts/loadFonts';
import { engine } from '../../engine/Engine';
import { createProject } from '../../model/factory';
import type { Vec2 } from '../../model/types';
import { mulberry32 } from '../../util/random';
import { CLOSED, FLAT, HALF, SENSE, TAN15, fold, inBite, makeFlake, parts, wedgeOf, type Flake, type Folds, type V3 } from './geometry';
import { createRenderer, MODE, type Draw, type Scene } from './render';
import { writeWebm, type Chunk } from './webm';

const FPS = 24, SECONDS = 16, W = 1280, H = 720;
const DEG = Math.PI / 180, PI = Math.PI;
const CARD = { w: 330, h: 228, z: 0.3 };
const LAMP: V3 = [-170, 170, 330];
const YAW = 15 * DEG; // turns the folded wedge so that it points up

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (x: number) => x * x * (3 - 2 * x);
const span = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Paper opening by hand: it sticks, then lets go, overshoots a little and settles. */
const open = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a));
  const main = x < 0.45 ? 0.16 * ease(x / 0.45) : 0.16 + 0.84 * ease((x - 0.45) / 0.55);
  return PI * (1 - main);
};

// ---- meshes -------------------------------------------------------------------------------------------------------------

type P2 = [number, number];
/** Sector k of the square sheet as triangles (flat coordinates). */
function sectorTris(k: number): P2[][] {
  const rim: P2[] = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const a = (30 * k + (30 * i) / N) * DEG;
    const c = Math.cos(a), s = Math.sin(a), r = HALF / Math.max(Math.abs(c), Math.abs(s));
    rim.push([c * r, s * r]);
  }
  const M = 14;
  const tris: P2[][] = [];
  const at = (i: number, j: number): P2 => [(rim[i][0] * j) / M, (rim[i][1] * j) / M];
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      if (j) tris.push([at(i, j), at(i, j + 1), at(i + 1, j)]);
      tris.push([at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)]);
    }
  return tris;
}
const SECTORS = Array.from({ length: 12 }, (_, k) => sectorTris(k));

interface Pose {
  folds: Folds;
  /** Where the middle of the sheet is, its turn, its tilt, and how much it cups. */
  at: V3;
  yaw: number;
  tiltX?: number;
  tiltY?: number;
  cup?: number;
  /** A sheet never folded yet has no memory of folds. */
  virgin?: number;
}

const rot = (p: V3, pose: Pose): V3 => {
  let [x, y, z] = p;
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
  [x, y] = [x * c - y * s, x * s + y * c];
  const cx = Math.cos(pose.tiltX ?? 0), sx = Math.sin(pose.tiltX ?? 0);
  [y, z] = [y * cx - z * sx, y * sx + z * cx];
  const cy = Math.cos(pose.tiltY ?? 0), sy = Math.sin(pose.tiltY ?? 0);
  [x, z] = [x * cy + z * sy, -x * sy + z * cy];
  return [x + pose.at[0], y + pose.at[1], z + pose.at[2]];
};

/** The sheet in a given state of folding. */
function sheet(f: Flake, pose: Pose): Float32Array {
  const fo = pose.folds;
  const closed = [fo.half, fo.a, fo.b, fo.last].map((x) => x / PI);
  const shut = Math.max(...closed);
  const out: number[] = [];
  for (let k = 0; k < 12; k++) {
    const slip = f.slip[k];
    const place = (p: P2): V3 => {
      const r = Math.hypot(p[0], p[1]);
      // the opened sheet keeps a memory of its folds: every crease stays a little up or down
      const a = (((Math.atan2(p[1], p[0]) / DEG + 360) % 360) - 30 * k + 540) % 360 - 180;
      const t = clamp(a / 30);
      const h = lerp(SENSE[k] > 0 ? 1 : 0, SENSE[(k + 1) % 12] > 0 ? 1 : 0, t);
      let q = fold([p[0], p[1], 0], k, fo);
      // a layer that slipped lies off the others while folded
      q = [q[0] - (slip.dx * Math.cos(75 * DEG) - slip.dy * Math.sin(75 * DEG)) * closed[3], q[1] - (slip.dx * Math.sin(75 * DEG) + slip.dy * Math.cos(75 * DEG)) * closed[3], q[2]];
      q[2] += (1 - shut) * (1 - (pose.virgin ?? 0)) * (h * r * 0.085 + (pose.cup ?? 0) * r * r * 0.0011) + f.order[k] * 0.14 * shut + 0.1;
      return rot(q, pose);
    };
    for (const tri of SECTORS[k]) {
      const q = tri.map(place);
      const a = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], b = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
      let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      n = [n[0] / l, n[1] / l, n[2] / l];
      tri.forEach((p, i) => out.push(...q[i], ...n, ...wedgeOf(p[0], p[1], k, slip), ...p));
    }
  }
  return new Float32Array(out);
}

/** How strongly each crease line shows, from which folds have been made. */
function creasesFor(made: { half: boolean; thirds: boolean; last: boolean }): number[] {
  return Array.from({ length: 12 }, (_, k) => (k % 6 === 0 ? (made.half ? 1 : 0) : k % 2 === 0 ? (made.thirds ? 0.85 : 0) : made.last ? 0.65 : 0));
}

function paper(f: Flake, pose: Pose, bites: number, extra: Partial<Draw> = {}): Draw[] {
  const made = { half: true, thirds: true, last: true };
  const v = sheet(f, pose);
  const under = v.slice();
  for (let i = 2; i < under.length; i += 10) under[i] -= 0.32;
  return [{ v, mode: MODE.paper, keepA: bites, creases: creasesFor(made), ...extra }, { v: under, mode: MODE.paper, keepA: bites, dim: 0.62, ...extra }];
}

function quad(x0: number, y0: number, x1: number, y1: number, z: number, mode: number, uv = false): Draw {
  const p: P2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y0], [x1, y1], [x0, y1]];
  const v: number[] = [];
  for (const [x, y] of p) v.push(x, y, z, 0, 0, 1, 0, 0, uv ? (x - x0) / (x1 - x0) : 0, uv ? 1 - (y - y0) / (y1 - y0) : 0);
  return { v: new Float32Array(v), mode, noShadow: mode === MODE.table };
}
const room = (): Draw[] => [quad(-900, -700, 900, 700, 0, MODE.table), quad(-CARD.w / 2, -CARD.h / 2, CARD.w / 2, CARD.h / 2, CARD.z, MODE.card, true)];

// ---- scissors -----------------------------------------------------------------------------------------------------------

/** Scissors with the pivot at `at`, blades pointing along `dir`, open by `gape`. */
function scissors(at: V3, dir: number, gape: number): Draw[] {
  const steel: number[] = [], grip: number[] = [];
  for (const side of [1, -1]) {
    const c = Math.cos(dir + side * gape), s = Math.sin(dir + side * gape);
    const z = at[2] + (side > 0 ? 1.4 : 0);
    const P = (x: number, y: number, dz = 0, nx = 0, ny = 0): number[] => {
      const yy = y * side;
      const n = [nx * c - ny * side * s, nx * s + ny * side * c, 1];
      const l = Math.hypot(...n);
      return [at[0] + x * c - yy * s, at[1] + x * s + yy * c, z + dz, n[0] / l, n[1] / l, n[2] / l, 0, 0, 0, 0];
    };
    const fan = (out: number[], pts: number[][]) => {
      for (let i = 1; i < pts.length - 1; i++) out.push(...pts[0], ...pts[i], ...pts[i + 1]);
    };
    // blade: a flat with a ground bevel along the cutting edge
    fan(steel, [P(-4, -0.6), P(30, -0.3), P(44, 0.2), P(30, 2.4), P(4, 5), P(-4, 4)]);
    fan(steel, [P(-4, -0.6, 0.05, 0, -0.7), P(44, 0.2, 0.05, 0, -0.7), P(29, 1.2, 0.5, 0, -0.7), P(-2, 1.4, 0.5, 0, -0.7)]);
    // shank crosses to the other side and ends in the finger ring
    fan(steel, [P(3, 3), P(-5, 3.5), P(-23, -6), P(-18, -10), P(-3, -2)]);
    const cx = -31, cy = -13, N = 28;
    for (let i = 0; i < N; i++) {
      const q = (j: number, rx: number, ry: number, dz: number, lean: number): number[] => {
        const a = (j / N) * 2 * PI;
        return P(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, dz, Math.cos(a) * lean, Math.sin(a) * lean);
      };
      for (const [r0, r1, l0, l1] of [[[13, 10.5, 0.4], [10.8, 8.4, 2.6], 0.8, 0], [[10.8, 8.4, 2.6], [8.2, 6, 0.4], 0, -0.8]] as [number[], number[], number, number][]) {
        const a = q(i, r0[0], r0[1], r0[2], l0), b = q(i + 1, r0[0], r0[1], r0[2], l0), d = q(i, r1[0], r1[1], r1[2], l1), e = q(i + 1, r1[0], r1[1], r1[2], l1);
        grip.push(...a, ...b, ...d, ...b, ...e, ...d);
      }
    }
  }
  const screw: number[] = [];
  for (let i = 0; i < 16; i++) {
    const p = (j: number) => [at[0] + Math.cos((j / 16) * 2 * PI) * 2, at[1] + Math.sin((j / 16) * 2 * PI) * 2, at[2] + 2.2, Math.cos((j / 16) * 2 * PI) * 0.6, Math.sin((j / 16) * 2 * PI) * 0.6, 0.8, 0, 0, 0, 0];
    screw.push(at[0], at[1], at[2] + 3, 0, 0, 1, 0, 0, 0, 0, ...p(i), ...p(i + 1));
  }
  return [
    { v: new Float32Array(steel.concat(screw)), mode: MODE.steel },
    { v: new Float32Array(grip), mode: MODE.plastic },
  ];
}

// ---- snips and confetti -------------------------------------------------------------------------------------------------

/** Wedge coordinates -> world, on the folded packet. */
const onPacket = (p: Vec2, z: number): V3 => {
  const a = 75 * DEG + YAW;
  return [p[0] * Math.cos(a) - p[1] * Math.sin(a), PACKET_Y + p[0] * Math.sin(a) + p[1] * Math.cos(a), z];
};
const PACKET_Y = -30;
const PACKET_TOP = 2.2;

/** The part of a bite's outline that runs through the paper, in cutting order. */
function cutPath(got: Vec2[]): Vec2[] {
  const fine: Vec2[] = [];
  got.forEach((a, i) => {
    const b = got[(i + 1) % got.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.8));
    for (let j = 0; j < n; j++) fine.push([lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)]);
  });
  const inside = (p: Vec2) => p[0] > -0.5 && p[0] < 82 && Math.abs(p[1]) <= p[0] * TAN15 + 0.8;
  const start = Math.max(0, fine.findIndex((p) => !inside(p)));
  let best: Vec2[] = [], run: Vec2[] = [];
  for (let i = 0; i <= fine.length; i++) {
    const p = fine[(start + i) % fine.length];
    if (i < fine.length && inside(p)) run.push(p);
    else {
      if (run.length > best.length) best = run;
      run = [];
    }
  }
  return best.length > 1 ? best : fine;
}

/** Where each bite's stack of twelve comes to lie (the first, the big offcut, far out to the right). */
const SPOTS: Vec2[] = [[176, -4], [-40, 18], [46, -34], [-52, -18], [44, 34], [-38, -48], [46, 2]];

/** The twelve little pieces of one bite: still on the packet (fall 0) .. lying on the card (fall 1). */
function confetti(f: Flake, bite: number, t: number): Draw[] {
  const b = f.bites[bite];
  // its middle, from a sample of points inside bite and wedge
  let sx = 0, sy = 0, n = 0;
  for (let x = 1; x < 112; x += 1)
    for (let y = -30; y < 30; y += 1)
      if (Math.abs(y) <= x * TAN15 && x < 90 && inBite(b, x, y)) (sx += x), (sy += y), n++;
  if (!n) return [];
  const mid: Vec2 = [sx / n, sy / n];
  const big = bite === 0;
  const rnd = mulberry32(500 + bite);
  const v: number[] = [];
  const from = onPacket(mid, PACKET_TOP);
  for (let layer = 0; layer < 12; layer++) {
    const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
    const fall = clamp((t - 0.006 * layer) / ((big ? 0.4 : 0.55) + 0.06 * r4));
    const g = fall * fall * (3 - 2 * fall);
    const spot = SPOTS[bite % SPOTS.length];
    const to: V3 = [spot[0] + (r1 - 0.5) * 3 + layer * 0.55, spot[1] + (r2 - 0.5) * 3 - layer * 0.25, CARD.z + 0.2 + layer * 0.22];
    const pos = mix3([from[0] + layer * 0.05, from[1], from[2] - layer * 0.11], to, g);
    pos[2] += big ? 0 : Math.sin(fall * PI) * (9 + r3 * 4);
    const turn = 75 * DEG + YAW + g * (((bite * 2.4) % 3) - 1.5 + (r3 - 0.5) * 0.35) * (big ? 0.4 : 1);
    const tip = big ? 0 : Math.sin(fall * PI) * (r2 - 0.5) * 2.2;
    const c = Math.cos(turn), s = Math.sin(turn);
    const corner = (x: number, y: number) => {
      const dx = x - mid[0], dy = y - mid[1];
      return [pos[0] + dx * c - dy * s * Math.cos(tip), pos[1] + dx * s + dy * c * Math.cos(tip), pos[2] + dy * Math.sin(tip), -Math.sin(tip) * -s, -Math.sin(tip) * c, Math.cos(tip), x, y, 0, 0];
    };
    const R = 62;
    const qs = [[-R, -R], [R, -R], [R, R], [-R, -R], [R, R], [-R, R]].map(([x, y]) => corner(mid[0] + x, mid[1] + y));
    qs.forEach((q) => v.push(...q));
  }
  return [{ v: new Float32Array(v), mode: MODE.confetti, keepA: bite, keepB: bite + 1 }];
}

// ---- the film -----------------------------------------------------------------------------------------------------------

const CAM = {
  start: { eye: [0, -215, 420] as V3, at: [0, -6, 0] as V3 },
  cut: { eye: [6, -92, 205] as V3, at: [1, 6, 2] as V3 },
  flat: { eye: [0, -185, 430] as V3, at: [0, -4, 0] as V3 },
  lamp: { eye: [0, -150, 620] as V3, at: [0, 40, 0] as V3 },
  day: { eye: [0, -165, 410] as V3, at: [0, -2, 0] as V3 },
};
const cam = (a: keyof typeof CAM, b: keyof typeof CAM, t: number) => ({ eye: mix3(CAM[a].eye, CAM[b].eye, t), at: mix3(CAM[a].at, CAM[b].at, t), fov: 31 });

const T_CUT = 2.75, PER = 0.43;

interface Kit {
  weekend: Flake;
  daycare: Flake;
  day: ReturnType<typeof parts>;
}

function scene(kit: Kit, t: number): { s: Scene; flake: Flake; label: string } {
  const f = kit.weekend;
  const nb = f.bites.length;
  const draws: Draw[] = room();
  let c = cam('start', 'start', 0);
  let drama = 0;
  if (t < T_CUT) {
    // folding
    const folds: Folds = { half: PI * span(t, 0.35, 1.05), a: PI * span(t, 1.15, 1.65), b: PI * span(t, 1.65, 2.15), last: PI * span(t, 2.2, 2.7) };
    const made = { half: t > 0.8, thirds: t > 1.9, last: t > 2.5 };
    const move = span(t, 1.9, T_CUT);
    const d = paper(f, { folds, at: [0, lerp(-4, PACKET_Y, move), CARD.z + 0.2], yaw: YAW * move, virgin: 1 - span(t, 0.3, 1.0) }, 0);
    d[0].creases = creasesFor(made);
    draws.push(...d);
    c = cam('start', 'cut', span(t, 1.7, T_CUT));
  } else if (t < 6.5) {
    // snipping
    const i = Math.min(nb, Math.floor((t - T_CUT) / PER));
    const u = i < nb ? (t - T_CUT) / PER - i : 1;
    const path = i < nb ? cutPath(f.bites[i].got) : [];
    const cutting = clamp((u - 0.2) / 0.72);
    const upto = Math.max(0, Math.round(cutting * (path.length - 1)));
    const pose: Pose = { folds: CLOSED, at: [0, PACKET_Y, CARD.z + 0.2], yaw: YAW };
    const slit: number[] = [];
    const step = Math.max(1, Math.ceil(upto / 46));
    for (let j = 0; j <= upto && upto > 0; j += step) slit.push(path[j][0], path[j][1]);
    if (upto > 0) slit.push(path[upto][0], path[upto][1]);
    draws.push(...paper(f, pose, i, i < nb ? { slit } : {}));
    for (let k = 0; k < i; k++) draws.push(...confetti(f, k, t - (T_CUT + (k + 1) * PER) + 0.04));
    if (i < nb) {
      const at = path[upto], a = path[Math.max(0, upto - 5)], b = path[Math.min(path.length - 1, upto + 5)];
      const w = onPacket(at, 0), wa = onPacket(a, 0), wb = onPacket(b, 0);
      let dir = Math.atan2(wb[1] - wa[1], wb[0] - wa[0]);
      const chomp = cutting > 0 && cutting < 1 ? Math.abs(Math.sin(cutting * path.length * 0.8 * PI / 11)) : 1;
      const come = 1 - ease(clamp(u / 0.2));
      // the hand keeps the handles below the paper: never reach in from the far side
      if (Math.sin(dir) < -0.35) dir = Math.atan2(Math.sin(dir) * -0.4, Math.cos(dir));
      const reach = 17;
      const out: V3 = [w[0] >= 0 ? 1 : -1, -0.5, 0.6];
      draws.push(...scissors([w[0] - Math.cos(dir) * reach + out[0] * come * 16, w[1] - Math.sin(dir) * reach + out[1] * come * 16, 5 + come * 10], dir, 0.03 + 0.24 * chomp));
    } else {
      const leave = span(t, T_CUT + nb * PER, 6.5);
      draws.push(...scissors([30 + leave * 160, -50 - leave * 60, 8], 120 * DEG, 0.12));
    }
    c = cam('cut', 'cut', 0);
  } else if (t < 13) {
    // unfolding, then up to the lamp
    const folds: Folds = { last: open(t, 6.55, 7.45), b: open(t, 7.75, 8.45), a: open(t, 8.55, 9.15), half: open(t, 9.4, 10.3) };
    const back = span(t, 9.2, 10.6);
    const lift = span(t, 10.9, 12.3);
    const sway = lift * Math.sin((t - 11) * 2.1);
    const pose: Pose = {
      folds,
      at: mix3([0, lerp(PACKET_Y, -4, back), CARD.z + 0.2], [-76 + sway * 4, 78, 136], lift),
      yaw: lerp(YAW, 0, back) + lift * 0.35 + sway * 0.05,
      tiltX: -0.2 * lift + sway * 0.05,
      tiltY: 0.2 * lift,
      cup: -0.35 * lift,
    };
    draws.push(...paper(f, pose, nb));
    // the snippets are swept off once the flake needs the room
    if (t < 9.35) for (let k = 0; k < nb; k++) draws.push(...confetti(f, k, t - (T_CUT + (k + 1) * PER) + 0.04));
    drama = span(t, 10.9, 12.3);
    c = t < 10.8 ? cam('cut', 'flat', span(t, 7.6, 9.9)) : cam('flat', 'lamp', lift);
  } else {
    // the neighbour's turn
    const d = kit.daycare;
    const folds: Folds = { last: open(t, 13.25, 13.65), b: open(t, 13.6, 13.95), a: open(t, 13.9, 14.25), half: open(t, 14.15, 14.75) };
    const fall = clamp((t - 14.8) / 0.85);
    const pose: Pose = { folds, at: [0, -2, CARD.z + 0.2 + 26 * (1 - ease(fall))], yaw: 0.12, tiltX: 0 };
    draws.push(...fallen(d, kit.day, pose, fall));
    c = cam('day', 'day', 0);
    return { s: { ...c, lamp: LAMP, drama: 0, draws }, flake: d, label: t > 13.1 ? 'Daycare' : '' };
  }
  return { s: { ...c, lamp: LAMP, drama, draws }, flake: f, label: '' };
}

/** A flake that may be in pieces: whole until `fall` starts, then each piece goes its own way. */
function fallen(f: Flake, day: ReturnType<typeof parts>, pose: Pose, fall: number): Draw[] {
  const layers = paper(f, pose, f.bites.length);
  if (fall <= 0) return layers;
  const rnd = mulberry32(3);
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
  return day.centre.flatMap((m, i) => {
    const r1 = rnd(), r2 = rnd(), r3 = rnd();
    const x = m[0] * c - m[1] * s + pose.at[0], y = m[0] * s + m[1] * c + pose.at[1];
    const d = Math.hypot(m[0], m[1]) || 1;
    const g = 1 - (1 - fall) * (1 - fall);
    const out = i === 0 && d < 8 ? 0 : 9 + r1 * 20;
    const move: V3 = [((m[0] * c - m[1] * s) / d) * out * g, ((m[0] * s + m[1] * c) / d) * out * g - 22 * r2 * g, Math.sin(fall * PI) * r3 * 14 + i * 0.15 * g];
    return layers.map((base) => ({ ...base, part: { id: i + 1, c: [x, y] as [number, number], turn: (r3 - 0.5) * 1.3 * g, move } }));
  });
}

// ---- page ---------------------------------------------------------------------------------------------------------------

/** The card is a real card of the app: its paper, rendered by the engine. */
async function cardPicture(color: string): Promise<HTMLCanvasElement> {
  const p = createProject({ sizeMm: { w: CARD.w, h: CARD.h }, dpi: 150 });
  p.background = { ...p.background, color, edge: 'clean' };
  const glc = document.createElement('canvas');
  glc.width = glc.height = 16;
  engine.attach(glc);
  await engine.whenWarm();
  engine.setProject(p);
  await engine.whenIdle();
  const bmp = await createImageBitmap(await engine.exportPng(1));
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  return c;
}

function tag(g: CanvasRenderingContext2D, text: string, x: number, y: number, size = 34): void {
  g.save();
  g.translate(x, y);
  g.rotate(-0.025);
  g.font = `600 ${size}px Georgia, serif`;
  const w = g.measureText(text).width + size * 1.1;
  g.shadowColor = 'rgba(0,0,0,.45)';
  g.shadowBlur = 6;
  g.shadowOffsetX = 3;
  g.shadowOffsetY = 4;
  g.fillStyle = '#efe6d2';
  g.fillRect(-w / 2, -size * 0.85, w, size * 1.6);
  g.shadowColor = 'transparent';
  g.fillStyle = '#3a2b20';
  g.textAlign = 'center';
  g.fillText(text, 0, size * 0.3);
  g.restore();
}

async function main(): Promise<void> {
  const log = (m: string) => {
    document.getElementById('log')!.textContent += m + '\n';
    console.log(m);
  };
  const card = await cardPicture('#1e3a5c');
  const t0 = performance.now();
  const weekend = makeFlake('weekend'), daycare = makeFlake('daycare'), godlike = makeFlake('godlike');
  const kit: Kit = { weekend, daycare, day: parts(daycare) };
  log(`three cuts in ${Math.round(performance.now() - t0)} ms, ${kit.day.centre.length} Daycare pieces, ${parts(weekend).centre.length} Weekend, ${parts(godlike).centre.length} God-like`);
  const out = document.getElementById('view') as HTMLCanvasElement;
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d')!;
  const film = createRenderer(W * 1.5, H * 1.5, card);

  const draw = (t: number): void => {
    const { s, flake, label } = scene(kit, t);
    film.render(s, flake.keep, flake === kit.daycare ? kit.day.data : null);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(film.canvas, 0, 0, W, H);
    if (label) tag(ctx, label, 200, 640, 46);
  };

  const api = {
    still(t: number): string {
      draw(t);
      return out.toDataURL('image/png');
    },
    /** One finished flake on its card, seen nearly from above. */
    card(level: 'daycare' | 'weekend' | 'godlike', w: number, h: number, fov: number): string {
      const f = level === 'daycare' ? daycare : level === 'weekend' ? weekend : godlike;
      const r = createRenderer(w * 2, h * 2, card);
      const pose: Pose = { folds: FLAT, at: [0, 0, CARD.z + 0.5], yaw: level === 'daycare' ? 0.12 : 0.05, cup: level === 'daycare' ? 0 : 0.28 };
      const flakeDraws = level === 'daycare' ? fallen(f, kit.day, pose, 1) : paper(f, pose, f.bites.length);
      r.render({ eye: [0, -120, 440], at: [0, -2, 0], fov, lamp: [-200, 190, 260], drama: 0, draws: [...room(), ...flakeDraws] }, f.keep, level === 'daycare' ? kit.day.data : null);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(r.canvas, 0, 0, w, h);
      return c.toDataURL('image/png');
    },
    async pair(): Promise<string> {
      const c = document.createElement('canvas');
      c.width = 1600;
      c.height = 900;
      const g = c.getContext('2d')!;
      for (const [i, level] of (['daycare', 'godlike'] as const).entries()) {
        const img = new Image();
        img.src = api.card(level, 798, 900, 30);
        await img.decode();
        g.drawImage(img, i * 802, 0);
        tag(g, i ? 'God-like' : 'Daycare', i * 802 + 120, 848);
      }
      return c.toDataURL('image/png');
    },
    async sheet(times: number[]): Promise<string> {
      const c = document.createElement('canvas');
      c.width = 1600;
      c.height = Math.ceil(times.length / 4) * 225;
      const g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      times.forEach((t, i) => {
        draw(t);
        const x = (i % 4) * 400, y = Math.floor(i / 4) * 225;
        g.drawImage(out, x, y, 400, 225);
        g.fillStyle = '#fff';
        g.font = '13px sans-serif';
        g.fillText(`${t.toFixed(2)} s`, x + 6, y + 16);
      });
      return c.toDataURL('image/png');
    },
    async film(): Promise<{ b64: string; frames: number; msPerFrame: number; bytes: number; checkPlayed: string }> {
      const t0 = performance.now();
      const chunks: Chunk[] = [];
      const enc = new VideoEncoder({
        output: (c) => {
          const data = new Uint8Array(c.byteLength);
          c.copyTo(data);
          chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
        },
        error: (e) => console.error(e.message),
      });
      enc.configure({ codec: 'vp8', width: W, height: H, bitrate: 3_800_000, framerate: FPS, latencyMode: 'quality', hardwareAcceleration: 'prefer-software' });
      const frames = SECONDS * FPS;
      for (let f = 0; f < frames; f++) {
        draw(f / FPS);
        const frame = new VideoFrame(out, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
        enc.encode(frame, { keyFrame: f % (FPS * 2) === 0 });
        frame.close();
        while (enc.encodeQueueSize > 2) await new Promise((r) => setTimeout(r, 5));
        if (f % 48 === 0) log(`frame ${f}`);
      }
      await enc.flush();
      enc.close();
      const msPerFrame = (performance.now() - t0) / frames;
      const webm = writeWebm(chunks, { width: W, height: H, codec: 'V_VP8', durationMs: (frames / FPS) * 1000 });
      const video = document.createElement('video');
      video.muted = true;
      video.src = URL.createObjectURL(new Blob([webm as BlobPart], { type: 'video/webm' }));
      video.playbackRate = 4;
      const checkPlayed = await new Promise<string>((res) => {
        video.onended = () => res(`played to the end at ${video.currentTime.toFixed(2)} of ${video.duration.toFixed(2)} s, ${video.videoWidth}x${video.videoHeight}`);
        video.onerror = () => res(`video error ${video.error?.message}`);
        setTimeout(() => res(`stuck at ${video.currentTime.toFixed(2)} s`), 60000);
        video.play().catch((e) => res(String(e)));
      });
      const b64 = await new Promise<string>((res) => {
        const fr = new FileReader();
        fr.onload = () => res((fr.result as string).split(',')[1]);
        fr.readAsDataURL(new Blob([webm as BlobPart]));
      });
      return { b64, frames: chunks.length, msPerFrame, bytes: webm.length, checkPlayed };
    },
  };
  (window as unknown as { __snowflake: typeof api }).__snowflake = api;
  draw(0);
  log('ready');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack : String(e));
  (window as unknown as { __snowflakeError: string }).__snowflakeError = String(e);
});
