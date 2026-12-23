/**
 * STAGE 1, the good and slow joint hot glue: the same chain as solve.ts, but the glue on the card is the film study's real
 * solver (../film/film.ts: temperature in layers, full curvature, contact line, squeeze film under nozzle and piece).
 *
 *   hand ../bead/hand.ts -> gun ../bead/gun.ts -> thread in the air ../thread/chain.ts -> Film
 *
 * Minutes per case. Its results are what a quick version is to be taught by (see __tests__/good.run.test.ts, which saves them).
 * PURE: no clock, no randomness.
 */
import { handMarks, seeded } from './marks';
import type { GlueCase, HandSample, Strand } from '../bench';
import { runGun } from '../bead/gun';
import { humanHand } from '../bead/hand';
import type { Gun } from '../bead/material';
import { Film } from '../film/film';
import type { FilmParams } from '../film/params';
import { DEFAULT_GUN, nozzleCeiling } from '../film/gun';
import { leftovers, maintain, segRadius, stepChain, type Chain, type Nozzle, type World } from '../thread/chain';
import { JOINT_GUN, JOINT_THREAD, JP } from './params';
import type { JointResult } from './solve';

export interface GoodOptions {
  skill?: number;
  seed?: number;
  gun?: Gun;
  drop?: number;
  pressArea?: (x: number, y: number) => boolean;
  /** Other numbers for the film (default: the film study's own). */
  film?: Partial<FilmParams>;
  /** Longest time (s) to let the glue come to rest after the hand (default 60). */
  settle?: number;
  /** Called about once per simulated second with the time: for a progress line. */
  progress?: (t: number) => void;
}

export interface GoodResult extends JointResult {
  /** Simulated seconds and steps of the film. */
  seconds: number;
  steps: number;
  /** Mean temperature (C) of the glue in each cell at the end. */
  endTemp: Float32Array;
  /** Air bubbles in thick glue: x, y, height of the middle above the sheet, radius (mm). */
  bubbles: number[][];
}

const smooth = (a: number, b: number, x: number): number => {
  const q = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return q * q * (3 - 2 * q);
};

/**
 * The hand's own skill scale is steep near the top: at 0.5 it strays a fifth of what it does at 0. The owner's levels are to
 * lie evenly to the eye (Weekend crafter a third of the way from God-like to Daycare), so the level is bent before the hand gets it.
 */
export const handSkill = (skill: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, skill)), 0.7);
/**
 * How often the holder breaks the thread with a twist of the wrist when lifting off (a habit that is learnt). GUESS:
 * Daycare hardly ever, Weekend crafter two times out of three.
 */
export const wipeChance = (skill: number): number => 0.15 + skill;
const LIFT_LOW = 2.5, LIFT_HIGH = 4, LAND_MIN = 0.25;
/** GUESS: how warm a lump still is that hung on the thread for a second or two (C): soft, well below the nozzle's heat. */
const LUMP_TEMP = 105;
/** Most glue a pulled tip holds (mm3); more than that sinks into the dab. GUESS from the photos' tips of 1 to 4 mm. */
export const TIP_MAX = 0.6;
/** How often a lift ends in a pulled tip that falls over. Owner's wish: at least one in five at Weekend, half at Daycare. */
export const tipChance = (skill: number): number => (skill >= 0.999 ? 0 : 0.55 * (1 - skill));
/**
 * The gun of the slow solver. CALIBRATED GUESS: the glue leaves the nozzle at 140 C, not at the 175 C of the data sheet's
 * hot end. Measured on a dab of 74 mm3 (0.25 mm cells): at 175 C it relaxes to a flat cap before its rim sets (height 0.24 of
 * the width), at 150 C 0.29, at 130 C 0.35. Real dabs stand at about a third with steep sides; small craft guns do run cooler
 * at the tip than in the chamber. The nozzle's height, the rest angle (20..60 degrees), the speed of the contact line and the
 * contact to the paper were tried too and change the dab by less than 3 %.
 */
export const GOOD_GUN: Gun = { ...JOINT_GUN, hot: 140 };

export function solveGood(c: GlueCase, cell: number, o: GoodOptions = {}): GoodResult {
  const gun = o.gun ?? GOOD_GUN, P = { ...JOINT_THREAD, tHot: gun.hot };
  const skill = o.skill ?? 1, clean = skill >= 0.999;
  const hand: HandSample[] = clean ? c.hand.map((s) => ({ ...s })) : humanHand(c.hand, handSkill(skill), o.seed ?? 1, { strokeSeconds: gun.stroke / gun.full });
  const g = runGun(hand, gun, { endless: clean });
  const nx = Math.round(c.w / cell), ny = Math.round(c.h / cell);
  const film = new Film(nx, ny, cell, c.ground, o.film);
  const ground = c.ground ?? (() => 0);
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < c.w && y < c.h;
  const at = (x: number, y: number): number => Math.min(ny - 1, Math.max(0, Math.floor(y / cell))) * nx + Math.min(nx - 1, Math.max(0, Math.floor(x / cell)));
  // where the glue landed and how hot (it flows on afterwards: this map is of the landing, it is not carried along)
  const landSum = new Float32Array(film.n), landVol = new Float32Array(film.n);
  const strands: Strand[] = [];
  let strandVol = 0, lost = 0, now = hand[0].t, seq = 12345, dT = 0, top = 0;
  let lying: { s: Strand; x: number; y: number } | null = null;
  const put = (x: number, y: number, r: number, vol: number, T: number): void => {
    if (vol <= 0) return;
    if (!inside(x, y)) { lost += vol; return; }
    // (never on less than half a millimetre across, whatever the cells: a spike on one fine cell is not glue but a stiff problem)
    film.deposit(x, y, Math.max(r, LAND_MIN), vol, T);
    const k = at(x, y);
    landSum[k] += T * vol; landVol[k] += vol;
    const s = film.surfaceAt(x, y);
    if (s > top) top = s;
  };
  const hot = (x: number, y: number): number => {
    if (!inside(x, y)) return 0;
    const k = at(x, y);
    return film.h[k] > 0.02 ? smooth(JP.tSoft, JP.tSoft + 40, film.meanT(k)) : 0;
  };
  const world: World = {
    surface: (x, y) => (inside(x, y) ? film.surfaceAt(x, y) - 0.3 * hot(x, y) * film.h[at(x, y)] : ground(x, y)),
    ceiling: () => top + 1,
    hotAt: hot,
    land: (x0, y0, x1, y1, vol, T, a) => {
      if (a < P.rHair) {
        const z0 = (inside(x0, y0) ? film.surfaceAt(x0, y0) : 0) + a, z1 = (inside(x1, y1) ? film.surfaceAt(x1, y1) : 0) + a;
        if (lying && Math.hypot(lying.x - x0, lying.y - y0) < 1e-6) { lying.s.pts.push([x1, y1, z1, a]); lying.x = x1; lying.y = y1; }
        else strands.push((lying = { s: { pts: [[x0, y0, z0, a], [x1, y1, z1, a]] }, x: x1, y: y1 }).s);
        strandVol += vol;
        return;
      }
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (0.6 * cell)));
      for (let k = 0; k < n; k++) put(x0 + ((x1 - x0) * (k + 0.5)) / n, y0 + ((y1 - y0) * (k + 0.5)) / n, a, vol / n, T + dT);
    },
    dab: (x, y, vol, T) => put(x, y, P.rNozzle, vol, T + dT),
    strand: (s, vol) => {
      // A piece that is fatter than it is long is no thread but a lump of glue on the dab: it goes into the film, where it
      // sinks in as far as its heat lets it and stays as the foot of the tail.
      const p = s.pts, a = p[0], b = p[p.length - 1];
      let len = 0, fat = 0;
      for (let i = 0; i < p.length; i++) {
        if (i > 0) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]);
        if (p[i][3] > fat) fat = p[i][3];
      }
      if (len < 2 * fat) { put((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, fat, vol, LUMP_TEMP); return; }
      strands.push(s); strandVol += vol;
    },
    lost: (vol) => { lost += vol; },
    jitter: () => {
      seq = (Math.imul(seq, 1664525) + 1013904223) | 0;
      return seq / 2147483648;
    },
  };
  let chains: Chain[] = [], noz: Chain | null = null;
  let volumeIn = 0, carried = o.drop ?? 0, steps = 0, said = now;
  let armed = false, lifts = 0;
  /** Break the thread at the nozzle where it is thinnest: what hangs above stays on the nozzle, the rest is free. */
  /** A fixed row of numbers in 0..1 from the seed (not random). */
  const rnd = seeded(o.seed ?? 1);
  const dents: number[][] = [];
  const cutAtNozzle = (tip = false): void => {
    if (!noz) return;
    const ch: Chain = noz, m = ch.segs.length;
    let cut = m - 1, thin = 1e9;
    for (let j = 0; j < m; j++) {
      if (ch.segs[j].dead) continue;
      const r = segRadius(ch, j);
      if (r < thin) { thin = r; cut = j; }
    }
    for (let j = cut; j < m; j++) carried += ch.segs[j].vol;
    chains = chains.filter((k) => k !== ch);
    noz = null;
    if (cut < 1) return;
    if (!tip) { chains.push({ nodes: ch.nodes.slice(0, cut + 1), segs: ch.segs.slice(0, cut) }); return; }
    // The pulled tip. What hangs below the break is thin and sets in under a second: it falls over as it is and stays a
    // rod with its own thickness on the glue (a cone, four times as long as its foot is wide), not glue for the film.
    let v = 0;
    for (let j = 0; j < cut; j++) if (!ch.segs[j].dead) v += ch.segs[j].vol;
    if (v <= 0) return;
    const base = ch.nodes[0], keep = Math.min(v, TIP_MAX);
    const r0 = Math.cbrt((3 * keep) / (4 * Math.PI)), len = 4 * r0;
    let ux = nz.x - base.x, uy = nz.y - base.y;
    const ul = Math.hypot(ux, uy);
    if (ul < 0.05) { const ang = 6.2832 * rnd(5000 + lifts); ux = Math.cos(ang); uy = Math.sin(ang); } else { ux /= ul; uy /= ul; }
    const pts: [number, number, number, number][] = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4, x = base.x + ux * len * t, y = base.y + uy * len * t, rad = r0 * (1 - t) + 0.02 * t;
      pts.push([x, y, (inside(x, y) ? film.surfaceAt(x, y) : 0) + rad * (1 - 0.6 * (1 - t)), rad]);
    }
    strands.push({ pts });
    strandVol += keep;
    // (the rest of what hung there sinks into the dab; laid down wide, after the tip has found its place)
    if (v > keep) put(base.x, base.y, 1.5, v - keep, LUMP_TEMP);
  };
  const nz: Nozzle = { x: hand[0].x, y: hand[0].y, z: hand[0].z, dx: 0, dy: 0, dz: -1, q: 0 };
  const after = (): void => {
    const next: Chain[] = [];
    for (const ch of chains) for (const k of maintain(P, ch, world)) next.push(k);
    chains = next;
    noz = null;
    for (const ch of chains) if (ch.nodes[ch.nodes.length - 1].fix === 2) noz = ch;
  };
  // the piece pressed on (as in ../film/solve.ts: a hand of pressForce newtons that slows down when the glue pushes back)
  const press = c.press;
  let gap = 1e30, speed = 0, pressTop = 0, slow = 1;
  film.pressMax = JP.pressForce;
  const pressStep = (dt: number): void => {
    if (!press || now < press.t) return;
    if (gap >= 1e29) {
      let hi = 0;
      for (let k = 0; k < film.n; k++) if (film.h[k] + film.b[k] > hi) hi = film.h[k] + film.b[k];
      gap = Math.max(press.gap, hi + 0.1);
      speed = (gap - press.gap) / Math.max(press.over, 1e-3);
      if (o.pressArea) film.setPlateArea(o.pressArea);
    }
    slow = film.force > JP.pressForce ? Math.max(0.01, (slow * 0.8 * JP.pressForce) / film.force) : Math.min(1, slow * 1.25);
    gap = Math.max(press.gap, gap - speed * slow * dt);
    film.plate = gap;
    if (film.force > pressTop) pressTop = film.force;
  };
  const stepFilm = (dt: number): void => {
    pressStep(dt);
    film.step(dt);
    if (gap < 1e29) gap = film.plate;
    steps++;
    if (o.progress && now - said >= 1) { said = now; o.progress(now); }
  };
  for (let i = 1; i < hand.length; i++) {
    const a = hand[i - 1], b = hand[i], span = b.t - a.t;
    if (span <= 0) continue;
    const sub = Math.max(1, Math.ceil(span / P.dt - 1e-9)), dt = span / sub;
    dT = g.temp[i] - P.tHot;
    for (let s = 1; s <= sub; s++) {
      const q = s / sub;
      now = a.t + span * q;
      nz.x = a.x + (b.x - a.x) * q; nz.y = a.y + (b.y - a.y) * q;
      nz.z = Math.max(a.z + (b.z - a.z) * q, ground(nz.x, nz.y) + 0.05);
      const tilt = a.tilt + (b.tilt - a.tilt) * q, lean = a.lean + (b.lean - a.lean) * q;
      nz.dx = -Math.sin(tilt) * Math.cos(lean); nz.dy = -Math.sin(tilt) * Math.sin(lean); nz.dz = -Math.cos(tilt);
      nz.q = g.q[i - 1] + (g.q[i] - g.q[i - 1]) * q;
      // God-like: the gun stops clean. Nothing leaves it once the trigger is let go (no droplet after a line, no thread).
      if (clean && b.trigger <= 0 && a.trigger <= 0) {
        carried += nz.q * dt; volumeIn += nz.q * dt; nz.q = 0;
        if (noz) {
          const ch: Chain = noz;
          for (let j = 0; j < ch.segs.length; j++) if (!ch.segs[j].dead) carried += ch.segs[j].vol;
          chains = chains.filter((k) => k !== ch);
          noz = null;
        }
        continue;
      }
      volumeIn += nz.q * dt;
      // the twist of the wrist on lifting off
      const up = nz.z - world.surface(nz.x, nz.y);
      if (up < LIFT_LOW && nz.q > 1) armed = true;
      else if (armed && up > LIFT_HIGH && b.trigger <= 0) {
        armed = false;
        lifts++;
        if (!clean) dents.push([nz.x, nz.y]);
        if (rnd(3000 + lifts) < tipChance(skill)) cutAtNozzle(true);
        else if (rnd(lifts) < wipeChance(skill)) cutAtNozzle();
      }
      if (!noz && (nz.q > 1e-3 || (carried > 0 && up < LIFT_LOW))) {
        const u = nz.q / (Math.PI * P.rNozzle * P.rNozzle);
        noz = {
          nodes: [
            { x: nz.x + nz.dx * 0.3, y: nz.y + nz.dy * 0.3, z: nz.z + nz.dz * 0.3, vx: nz.dx * u, vy: nz.dy * u, vz: nz.dz * u, fix: 0 },
            { x: nz.x, y: nz.y, z: nz.z, vx: 0, vy: 0, vz: 0, fix: 2 },
          ],
          segs: [{ vol: 0.02 + carried, T: P.tHot, dead: false, pull: 0 }],
        };
        volumeIn += 0.02;
        carried = 0;
        chains.push(noz);
      }
      for (const ch of chains) stepChain(P, ch, ch === noz ? nz : null, world, dt);
      after();
    }
    if (b.z < 8) film.setCeil(b.x - 4.5, b.y - 4.5, b.x + 4.5, b.y + 4.5, (x, y) => nozzleCeiling(DEFAULT_GUN, b, x, y));
    else film.clearCeil();
    stepFilm(span);
  }
  film.clearCeil();
  lifts++;
  cutAtNozzle(!clean && rnd(3000 + lifts) < tipChance(skill));
  const onNozzle = carried;
  const endThread = now + P.settle;
  while (now < endThread - 1e-9 && chains.length) {
    now += 2 * P.dt;
    for (const ch of chains) stepChain(P, ch, null, world, 2 * P.dt);
    after();
    stepFilm(2 * P.dt);
  }
  for (const ch of chains) leftovers(ch, world);
  // let it set
  const end = now + (o.settle ?? 60);
  let dt = 0.005, still = 0;
  while (now < end) {
    const busy = press !== undefined && (now < press.t || (gap > press.gap + 1e-6 && now < press.t + press.over + 4));
    dt = busy ? 0.005 : Math.min(0.1, dt * 1.1);
    now += dt;
    stepFilm(dt);
    still = film.rate < 1e-3 && !busy ? still + 1 : 0;
    if (still >= 3) break;
  }
  const height = new Float32Array(film.n), landTemp = new Float32Array(film.n), endTemp = new Float32Array(film.n);
  for (let k = 0; k < film.n; k++) {
    height[k] = film.h[k];
    landTemp[k] = landVol[k] > 0 ? landSum[k] / landVol[k] : 0;
    endTemp[k] = film.h[k] > 0 ? film.meanT(k) : 0;
  }
  // What a hand that is not God-like leaves behind, more of it with less skill (./marks.ts). None of it is noise on the width.
  const bubbles = !clean && !press ? handMarks(height, nx, ny, cell, skill, rnd, dents) : [];
  let rest: Float32Array | null = null;
  if (press) {
    rest = new Float32Array(film.n);
    const mask = film.plateMask;
    for (let k = 0; k < film.n; k++) rest[k] = mask && !mask[k] ? -1 : film.b[k] + film.h[k] >= gap - 0.02 ? film.h[k] : 0;
  }
  return {
    w: nx, h: ny, cell, height, strands, ms: 0, volumeIn, volumeOut: film.volume() + strandVol,
    landTemp, rest, pressGap: press ? gap : 0, pressForce: pressTop, pressHeld: press ? gap > press.gap + 0.02 : false,
    onNozzle, lost: lost + film.lost, mended: film.made, hand, msThread: 0, msField: 0, seconds: now, steps, endTemp, bubbles,
  };
}
