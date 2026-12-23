/**
 * The breath (sim2): where the mouth is, where it aims and how hard it blows at every millisecond of a blow, and the jet
 * that this gives where it meets the card.
 *
 * The jet is a round turbulent free jet (PUBLISHED: centreline speed U0 x 6.2 d / x beyond the potential core of about
 * 6 d, Gaussian profile with e-fold radius 0.107 x; turbulence intensity on the axis about 25 %). The lips are an opening
 * of d = 12 mm, 150 mm from the aim point, 30 degrees above the card (ESTIMATES of how people blow glitter off a card).
 * Lip speed: Gentle 6, Normal 12, Hard 25 m/s (the program's own figures; measured coughs peak at 6-22 m/s, mean about
 * 11 m/s, Chao et al. 2009, so Hard is a real effort and Normal is a cough's worth).
 *
 * A blow is a few breaths side by side (lanes across the wind); in each the aim point travels down the wind from the near
 * edge to the far edge, the strength rises fast, sags as the lungs empty and falls. Hand and head: every breath leans a
 * little (the skill's aim error), the aim trembles and the strength wavers; God-like does none of that.
 * Pure and DOM-free; arithmetic only.
 */
import { windOf, type Strength } from '../sim/blowDir';
import { glitterSkillEffects } from '../skill';
import { beyondHumanScale } from '../../model/skill';
import * as rng from '../sim/rng';
import * as det from './det';

// Local names for helpers called per flake (as in blow2.ts): vitest's module runner reaches imports through getters,
// which would keep them from being inlined. In the app and in plain Node this changes nothing.
const { hash4, rnd } = rng;
const { bell, gauss, noise1u, noise3 } = det;

export const LIP_SPEED: Record<Strength, number> = { gentle: 6, normal: 16.5, hard: 25 };
/** Lip opening (mm), distance from the lips to the aim point (mm), sin and cos of the angle above the card (30 degrees). */
export const LIP_D = 12;
export const MOUTH_DIST = 150;
export const SIN_A = 0.5;
export const COS_A = 0.8660254037844386;
/** Lane width across the wind (mm), speed of the aim point along the wind (mm/ms), pause to breathe in (ms). */
export const LANE_MM = 34;
export const SWEEP = 0.2;
export const PAUSE_MS = 160;
/** Turbulence intensity on the jet axis at turbulence 1, and the size of the energy-carrying swirls (mm). */
export const JET_TI = 0.32;
export const EDDY_MM = 11;

export interface Blow2Params {
  seed: number;
  strength: Strength;
  /** Degrees clockwise from the top of the card (the program's blow direction); missing = 0. */
  dirDeg?: number;
  /** Ladder value 0 (Daycare) .. 1 (God-like). */
  skill: number;
  /** 0 = a perfectly smooth jet, 1 = a rough breath; missing = 0.7. */
  turbulence?: number;
  /** 0 = humid air (no static), 1 = dry heated room; missing = 0.6. */
  dryAir?: number;
  /**
   * One breath for the whole card, as the program plays it: the head swings from side to side while the aim moves down the
   * wind, for 1.0 s (Gentle), 1.5 s (Normal) or 2.0 s (Hard), longer on a large card (at most 2.5 s). Missing = several breaths in lanes with pauses (the round-1 bench).
   */
  oneBreath?: boolean;
  /** Lips to aim point in mm; missing = MOUTH_DIST. */
  mouthMm?: number;
}

export interface Breath2 {
  t0: number;
  t1: number;
  /** Lane centre across the wind (mm), lean (sideways per mm along), start and end of the aim point along the wind (mm). */
  s: number;
  lean: number;
  /** Share of the full strength this breath reaches (a careless breath is often a weak one). */
  power: number;
  a0: number;
  a1: number;
  /** One breath: the aim swings across the wind between s0 and s1 this many times (0 = it stays on its lane). */
  swings: number;
  s0: number;
  s1: number;
}

export interface BlowPlan {
  p: Blow2Params;
  wx: number;
  wy: number;
  u0: number;
  turb: number;
  human: number;
  breaths: Breath2[];
  totalMs: number;
  /** Lips to aim point (mm). */
  dist: number;
  spit: { x: number; y: number; r: number }[];
}

/**
 * How much of the strength a breath has by skill: a small child has small lungs and lets half the air go past the card
 * (0.75), a weekend crafter blows as hard as the setting says (1), and a God-like one gets more out of the same breath than
 * anybody could (1.4: beyond what is physical, like the rest of that level).
 */
export function breathPower(skill: number): number {
  const s = Math.max(0, Math.min(1, skill));
  return s <= 0.5 ? 0.75 + 0.5 * s : 1 + 0.8 * (s - 0.5);
}

export function planBlow(wMm: number, hMm: number, p: Blow2Params): BlowPlan {
  const [wx, wy] = windOf(p.dirDeg ?? 0);
  const nx = -wy;
  const ny = wx;
  let sMin = Infinity;
  let sMax = -Infinity;
  let tMin = Infinity;
  let tMax = -Infinity;
  for (const [x, y] of [[0, 0], [wMm, 0], [0, hMm], [wMm, hMm]]) {
    const s = x * nx + y * ny;
    const t = x * wx + y * wy;
    sMin = Math.min(sMin, s);
    sMax = Math.max(sMax, s);
    tMin = Math.min(tMin, t);
    tMax = Math.max(tMax, t);
  }
  const fx = glitterSkillEffects(p.skill);
  const human = beyondHumanScale(fx.skill);
  const lanes = Math.max(1, Math.min(6, Math.ceil((sMax - sMin) / LANE_MM)));
  const laneW = (sMax - sMin) / lanes;
  const breaths: Breath2[] = [];
  let t = 0;
  const dist = p.mouthMm ?? MOUTH_DIST;
  const u0 = LIP_SPEED[p.strength] ?? LIP_SPEED.normal;
  if (p.oneBreath) {
    const h = hash4(p.seed, 7700, 0, 0);
    // 1.0, 1.5 or 2.0 s on a small card; a larger card takes a longer breath (up to 2.5 s: a lungful)
    const big = Math.sqrt((wMm * hMm) / 9000);
    const dur = Math.round(Math.min(2500, (p.strength === 'gentle' ? 1000 : p.strength === 'hard' ? 2000 : 1500) * Math.max(1, Math.min(1.6, big))) / 4) * 4;
    const half = Math.min(5, (sMax - sMin) / 4);
    // a careless breath does not reach the far edge; the swings are about 30 mm apart down the wind, as many as the time allows
    const a0 = tMin - 14;
    const a1 = tMax + 10 - (1 - fx.puffCoverage) * 60 * rnd(h, 2, 0, 0);
    const swings = Math.max(1, Math.min(Math.round(dur / 270), Math.round((a1 - a0) / 24)));
    breaths.push({ t0: 0, t1: dur, s: (sMin + sMax) / 2, lean: (rnd(h, 4, 0, 0) * 2 - 1) * fx.aimTan * 0.5, power: breathPower(p.skill), a0, a1, swings: sMax - sMin > 44 ? swings : 0, s0: sMin + half, s1: sMax - half });
    const plan: BlowPlan = { p, wx, wy, u0, turb: Math.max(0, Math.min(1, p.turbulence ?? 0.7)), human, breaths, totalMs: dur, dist, spit: [] };
    spitOf(plan, wMm, hMm);
    return plan;
  }
  for (let b = 0; b < lanes; b++) {
    const h = hash4(p.seed, 7700 + b, 0, 0);
    // a careless breath stops short of the far edge and starts late (puffCoverage), and leans (aimTan)
    const cover = fx.puffCoverage;
    const a0 = tMin - 4 + (1 - cover) * 30 * rnd(h, 1, 0, 0);
    const a1 = tMax + 12 - (1 - cover) * 60 * rnd(h, 2, 0, 0);
    const dur = Math.max(500, Math.min(2000, (a1 - a0) / SWEEP));
    breaths.push({ t0: t, t1: t + dur, s: sMin + (b + 0.5) * laneW + (rnd(h, 3, 0, 0) * 2 - 1) * fx.aimTan * 15, lean: (rnd(h, 4, 0, 0) * 2 - 1) * fx.aimTan, power: 1 - 0.5 * (1 - fx.skill) * human * rnd(h, 5, 0, 0), a0, a1, swings: 0, s0: 0, s1: 0 });
    t += dur + PAUSE_MS;
  }
  return { p, wx, wy, u0, turb: Math.max(0, Math.min(1, p.turbulence ?? 0.7)), human, breaths, totalMs: t, dist, spit: [] };
}

export interface Pose {
  /** Aim point on the card (mm), unit vector of the jet along the card, the mouth's point over the card plane (mm). */
  ax: number;
  ay: number;
  wx: number;
  wy: number;
  mx: number;
  my: number;
  /** Speed at the lips now (m/s). */
  u0: number;
  /** Index of the breath. */
  b: number;
  /** Lips to aim point (mm). */
  dist: number;
}

/** Drops of spit of a small child's blow (card mm): the paper is damp there and holds its glitter. */
function spitOf(plan: BlowPlan, w: number, h: number): void {
  const p = plan.p;
  const n = Math.round(9 * (1 - p.skill) * (1 - p.skill) * plan.human - 1.2);
  for (let i = 0; i < n; i++) {
    const hh = hash4(p.seed, 7711, i, 0);
    const pose = poseAt(plan, plan.totalMs * (0.1 + 0.7 * rnd(hh, 1, 0, 0)));
    if (!pose) continue;
    const x = pose.ax + 14 * gauss(hh, 2);
    const y = pose.ay + 14 * gauss(hh, 5);
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    plan.spit.push({ x, y, r: 1 + 2.2 * rnd(hh, 8, 0, 0) });
  }
}

const POSE: Pose = { ax: 0, ay: 0, wx: 0, wy: -1, mx: 0, my: 0, u0: 0, b: 0, dist: MOUTH_DIST };

/** The pose at a time (ms), or null between breaths. Returns a shared object. */
export function poseAt(plan: BlowPlan, tMs: number): Pose | null {
  for (let b = 0; b < plan.breaths.length; b++) {
    const br = plan.breaths[b];
    if (tMs < br.t0 || tMs >= br.t1) continue;
    const f = (tMs - br.t0) / (br.t1 - br.t0);
    const rise = Math.min(1, (tMs - br.t0) / 70);
    const fall = Math.min(1, (br.t1 - tMs) / (br.swings ? 320 : 180));
    let env = rise * rise * (3 - 2 * rise) * fall * fall * (3 - 2 * fall) * (1 - 0.2 * f);
    if (plan.p.oneBreath) {
      // a child blows in puffs (about four a second, each nearly stopping); a master in one even stream
      const un = 1 - plan.p.skill;
      const depth = 0.9 * un * un * plan.human;
      const ph = tMs / 250 + 0.25;
      const tri = Math.abs(2 * (ph - Math.floor(ph)) - 1);
      env *= 1 - depth * tri * tri * (3 - 2 * tri);
    }
    const sk = plan.p.skill;
    const seed = (plan.p.seed ^ Math.imul(b + 1, 0x632be5ab)) >>> 0;
    // hand and head: tremor of the aim (mm) and a strength that wavers; the breath's own slow gusts are physics, not skill
    const trem = (1 + 4 * (1 - sk)) * plan.human;
    const along = br.a0 + (br.a1 - br.a0) * f + trem * noise1u(seed ^ 0x11, tMs / 170);
    let lane = br.s;
    if (br.swings) {
      const ph = f * br.swings;
      const tri = Math.abs(2 * (ph * 0.5 - Math.floor(ph * 0.5)) - 1);
      // (eased at the turns, where a head slows down)
      lane = br.s0 + (br.s1 - br.s0) * (1 - tri * tri * (3 - 2 * tri));
    }
    const across = lane + br.lean * (along - br.a0) + (plan.p.oneBreath ? 2.5 : 1) * trem * noise1u(seed ^ 0x22, tMs / 210);
    const waver = 1 + (0.05 + 0.25 * (1 - sk)) * plan.human * noise1u(seed ^ 0x33, tMs / 300);
    const gust = 1 + 0.12 * plan.turb * noise1u(seed ^ 0x44, tMs / 90);
    // the lean turns the jet itself (normalised without trig)
    const inv = 1 / Math.sqrt(1 + br.lean * br.lean);
    const nx = -plan.wy;
    const ny = plan.wx;
    POSE.wx = (plan.wx + nx * br.lean) * inv;
    POSE.wy = (plan.wy + ny * br.lean) * inv;
    POSE.ax = along * plan.wx + across * nx;
    POSE.ay = along * plan.wy + across * ny;
    POSE.dist = plan.dist;
    POSE.mx = POSE.ax - POSE.wx * plan.dist * COS_A;
    POSE.my = POSE.ay - POSE.wy * plan.dist * COS_A;
    POSE.u0 = plan.u0 * env * waver * gust * br.power;
    POSE.b = b;
    return POSE;
  }
  return null;
}

/** What the jet brings to a point of the card: the flux into the surface layer (m/s) and the velocity along the card (m/s). */
export interface JetHit {
  s: number;
  tx: number;
  ty: number;
}
const HIT: JetHit = { s: 0, tx: 0, ty: 0 };

/** The smooth (mean) jet at card point (x, y). Returns a shared object. */
export function jetAt(pose: Pose, x: number, y: number): JetHit {
  const px = x - pose.mx;
  const py = y - pose.my;
  const HM = pose.dist * SIN_A;
  const s3 = Math.sqrt(px * px + py * py + HM * HM);
  const xa = (px * pose.wx + py * pose.wy) * COS_A + HM * SIN_A;
  if (xa < 20) {
    HIT.s = HIT.tx = HIT.ty = 0;
    return HIT;
  }
  const r2 = Math.max(0, s3 * s3 - xa * xa);
  const b = 0.107 * xa + 0.3 * LIP_D;
  const u = pose.u0 * Math.min(1, (6.2 * LIP_D) / xa) * bell(r2 / (b * b));
  HIT.s = (u * HM) / s3;
  HIT.tx = (u * px) / s3;
  HIT.ty = (u * py) / s3;
  return HIT;
}

/**
 * The swirls the jet carries: two smooth fields (a speed-up or slow-down, and a sideways turn), fixed in a frame that moves
 * down the jet at 0.6 of the speed on its axis (PUBLISHED convection speed of jet structures), two sizes. `out[0]` multiplies
 * the jet's speed, `out[1]` is the sideways share. Evaluated on a coarse lattice by the callers.
 */
export function jetGust(seed: number, pose: Pose, turb: number, x: number, y: number, tMs: number, out: Float32Array): void {
  if (turb <= 0) {
    out[0] = 1;
    out[1] = 0;
    return;
  }
  const along = (x - pose.ax) * pose.wx + (y - pose.ay) * pose.wy;
  const across = -(x - pose.ax) * pose.wy + (y - pose.ay) * pose.wx;
  const uc = pose.u0 * ((6.2 * LIP_D) / pose.dist) * 0.6 * COS_A;
  const a = (along - uc * tMs) / EDDY_MM;
  const c = across / EDDY_MM;
  const tt = tMs / 40;
  const ti = JET_TI * turb;
  const n1 = noise3(seed ^ 0x5a17, a, c, tt) + 0.5 * noise3(seed ^ 0x5a18, a * 2.6, c * 2.6, tt * 2);
  const n2 = noise3(seed ^ 0x5a19, a, c, tt) + 0.5 * noise3(seed ^ 0x5a1a, a * 2.6, c * 2.6, tt * 2);
  // value noise has an rms of about 0.3 per octave: x 2.4 brings the sum to an rms of about 1
  out[0] = Math.max(0.15, 1 + ti * 2.4 * n1);
  out[1] = ti * 2.4 * n2;
}
