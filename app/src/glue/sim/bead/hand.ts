/**
 * A hand for the glue gun that lives in TIME, not in distance along the line.
 *
 * It takes the intention (bench HandSample[], a steady hand with a clean trigger) and gives back what a person of some
 * skill did with it, in the same type. Position, height, speed and trigger come from one run of the clock, so they belong
 * together the way they do in a real hand:
 *
 *  - two clocks. The arm follows the intention on one, the trigger finger on another that runs LATE. A beginner squeezes
 *    and waits to see glue before the arm moves (a blob at the start), lets go after the line has ended and then stays
 *    there looking at it while the gun still oozes (a blob at the end). A practised hand has almost no lag;
 *  - the arm follows its target like a mass on a spring with a reaction time (corners are cut and overshot), while the
 *    target itself drifts (slow error that is noticed late) and the hand trembles at 8-10 Hz;
 *  - pace: hurrying and dawdling, and full stops to look, with the trigger still squeezed;
 *  - the trigger is a force and forces are noisy in proportion to their size; every squeeze also moves the gun: the tip
 *    dips and jerks forward as the fingers close;
 *  - one pull of the trigger is only a few millimetres of stick. When it is used up the hand must let go and take a new
 *    grip: a clumsy hand notices only when no more glue comes, takes long over it, either stops or runs on without glue,
 *    and squeezes too hard afterwards.
 *
 * God-like (skill 1) is the intention itself. The sizes per level are estimates (order: docs/SKILL_MODEL.md steadiness;
 * the kinds of error are those of the motor control literature: signal dependent noise, intermittent correction,
 * physiological tremor). Depends on nothing but the bench types: pure, repeatable from the seed.
 */
import type { HandSample } from '../bench';

/** Values at Daycare, Kindergarten, Weekend crafter, Master, God-like. */
type L5 = readonly [number, number, number, number, number];
const at = (v: L5, skill: number): number => {
  const q = Math.max(0, Math.min(1, skill)) * 4, i = Math.min(3, Math.floor(q));
  return v[i] + (v[i + 1] - v[i]) * (q - i);
};

/** Slow drift off the line (mm) and tremor (mm). */
const DRIFT: L5 = [2.6, 1.3, 0.5, 0.12, 0];
const TREMOR: L5 = [0.3, 0.18, 0.07, 0.025, 0];
/** How stiffly the arm follows (rad/s; reaction time is about 2 / this) and how well it is damped. */
const FOLLOW: L5 = [8, 11, 17, 32, 80];
const DAMP: L5 = [0.5, 0.6, 0.75, 0.95, 1];
/** Unevenness of pace (log), stops to look per 10 s. */
const PACE: L5 = [0.55, 0.34, 0.16, 0.05, 0];
const STOPS: L5 = [3.2, 1.6, 0.4, 0, 0];
/** Height: log spread around the intended gap. */
const HEIGHT: L5 = [0.75, 0.48, 0.22, 0.07, 0];
/** The trigger finger: seconds late, unevenness of force, waiting at the start and staying at the end (s). */
const LATE: L5 = [0.3, 0.18, 0.07, 0.015, 0];
const FORCE: L5 = [0.38, 0.24, 0.11, 0.04, 0];
const WAIT: L5 = [0.55, 0.3, 0.1, 0.02, 0];
const STAY: L5 = [0.7, 0.35, 0.12, 0.02, 0];
/** A new grip: how late it is noticed (s), how long it takes (s), how much too hard the next squeeze is. */
const NOTICE: L5 = [0.32, 0.2, 0.08, 0, 0];
const REGRIP: L5 = [0.5, 0.38, 0.26, 0.18, 0.12];
const BURST: L5 = [0.6, 0.35, 0.12, 0.03, 0];
/** How far the tip dips (mm) per unit of squeeze per second. */
const DIP: L5 = [0.16, 0.1, 0.04, 0.01, 0];

function hash(n: number, seed: number): number {
  let h = (Math.imul(n | 0, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth noise of x in 0..1, mean a half. */
function noise(x: number, seed: number): number {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return hash(i, seed) * (1 - u) + hash(i + 1, seed) * u;
}

/** Two octaves, -1..1. */
const wander = (x: number, seed: number): number => (noise(x, seed) - 0.5) * 1.5 + (noise(x * 2.7 + 9, seed + 1) - 0.5) * 0.5;

export interface HandOptions {
  /** Seconds of a full squeeze that one pull of the trigger lasts (gun.stroke / gun.full). Left out: the trigger never runs out. */
  strokeSeconds?: number;
}

export function humanHand(intent: readonly HandSample[], skill: number, seed: number, o: HandOptions = {}): HandSample[] {
  const n = intent.length;
  if (n < 2 || skill >= 0.999) return intent.map((s) => ({ ...s }));
  const dt = intent[1].t - intent[0].t, t0 = intent[0].t, end = intent[n - 1].t;
  const pick = (tau: number): { a: HandSample; b: HandSample; f: number } => {
    const q = Math.max(0, Math.min(n - 1, (tau - t0) / dt)), i = Math.min(n - 2, Math.floor(q));
    return { a: intent[i], b: intent[i + 1], f: q - i };
  };
  // where the intention starts and stops squeezing
  const on: number[] = [], off: number[] = [];
  for (let i = 1; i < n; i++) {
    if (intent[i].trigger > 0.02 && intent[i - 1].trigger <= 0.02) on.push(intent[i - 1].t);
    if (intent[i].trigger <= 0.02 && intent[i - 1].trigger > 0.02) off.push(intent[i].t);
  }
  const drift = at(DRIFT, skill), trem = at(TREMOR, skill), w = at(FOLLOW, skill), z = at(DAMP, skill);
  const pace = at(PACE, skill), stops = at(STOPS, skill), high = at(HEIGHT, skill);
  const late = at(LATE, skill), force = at(FORCE, skill), wait = at(WAIT, skill), stay = at(STAY, skill);
  const notice = at(NOTICE, skill), regrip = at(REGRIP, skill), burst = at(BURST, skill), dip = at(DIP, skill);

  const out: HandSample[] = [];
  let tm = t0, tg = t0, pause = 0, iOn = 0, iOff = 0, lag = late * (0.5 + hash(1, seed));
  const first = intent[0];
  // the hand does not start exactly on the mark either
  let px = first.x + drift * 0.4 * wander(0.3, seed + 20), py = first.y + drift * 0.4 * wander(0.3, seed + 21), vx = 0, vy = 0, pz = first.z;
  let travel = 0, grip = 1, gripTo = 1, gripWait = 0, gripFor = 0, runOn = 1, kick = 0, lastU = 0, squeezes = 0;
  const limit = Math.ceil((end - t0) / dt) * 3 + Math.ceil(8 / dt);
  for (let i = 0; i < limit && (tm < end || tg < end || pause > 0); i++) {
    const t = t0 + i * dt;
    // pace: hurry and dawdle, and stops to look (a few tenths of a second, at uneven intervals)
    let rate = Math.exp(pace * 1.6 * wander(t * 0.7, seed + 2));
    const slot = Math.floor(t / 1.1);
    if (hash(slot, seed + 3) < stops * 0.11) {
      const c = (slot + 0.25 + 0.5 * hash(slot, seed + 4)) * 1.1, len = 0.12 + 0.3 * hash(slot, seed + 5);
      const d = Math.abs(t - c) / len;
      if (d < 1) rate *= d * d;
    }
    rate *= runOn;
    if (pause > 0) {
      pause -= dt;
      rate = 0;
    }
    const before = tm;
    tm = Math.min(end, tm + rate * dt);
    // the arm reaches a place where the intention starts or stops squeezing
    if (iOn < on.length && before <= on[iOn] && tm >= on[iOn]) {
      pause = wait * (0.4 + 1.2 * hash(100 + iOn, seed));
      lag = late * (0.4 + 1.2 * hash(200 + iOn, seed));
      iOn++;
    }
    if (iOff < off.length && before <= off[iOff] + 0.05 && tm >= off[iOff] + 0.05) {
      pause = stay * (0.3 + 1.4 * hash(300 + iOff, seed));
      iOff++;
    }
    // the trigger clock: late, and it runs on while the arm waits
    const want = tm - lag;
    tg = Math.min(end, rate === 0 ? tg + dt : tg + Math.max(0.2 * rate * dt, rate * dt + ((want - tg) * dt) / 0.35));
    if (tm >= end && pause <= 0) tg = Math.min(end, tg + dt);
    const g = pick(tg);
    let u = g.a.trigger + (g.b.trigger - g.a.trigger) * g.f;
    // a force is as noisy as it is large
    u *= Math.max(0.15, 1 + force * 1.8 * wander(t * 1.3, seed + 6) + kick);
    kick *= Math.exp(-dt / 0.18);
    // the stroke of the trigger runs out: let go, take a new grip, squeeze again
    if (o.strokeSeconds) {
      if (gripTo === 1) {
        travel += (Math.min(1, u) * grip * dt) / o.strokeSeconds;
        const full = 1 - 0.12 * skill * hash(400 + squeezes, seed);
        if (u <= 0.03) travel = 0;
        else if (travel >= full) {
          gripWait += dt;
          if (gripWait >= notice * (0.5 + hash(500 + squeezes, seed))) {
            gripTo = 0;
            gripFor = regrip * (0.7 + 0.6 * hash(600 + squeezes, seed));
            // some stop the arm for it, some run on without glue; the practised only slow a little
            const keeps = hash(700 + squeezes, seed) < 0.35 + 0.65 * skill;
            runOn = keeps ? 0.55 + 0.45 * skill : 0.12;
          }
        }
      } else {
        gripFor -= dt;
        if (gripFor <= 0 && grip < 0.05) {
          gripTo = 1;
          travel = 0;
          gripWait = 0;
          squeezes++;
          kick = burst * (0.5 + hash(800 + squeezes, seed));
        }
      }
      grip += Math.max(-dt / 0.05, Math.min(dt / 0.09, gripTo - grip));
      if (gripTo === 1 && grip > 0.9) runOn = Math.min(1, runOn + dt / 0.25);
      u *= grip;
    }
    u = Math.max(0, Math.min(1, u));
    // the arm: a target that drifts, followed late
    const m = pick(tm);
    const mx = m.a.x + (m.b.x - m.a.x) * m.f, my = m.a.y + (m.b.y - m.a.y) * m.f, mz = m.a.z + (m.b.z - m.a.z) * m.f;
    // (slow drift, and the quicker corrections of an arm that notices it: a wavy line, about one wave per 15-25 mm)
    const tx = mx + drift * (wander(t * 0.45, seed + 7) + 0.8 * wander(t * 1.5, seed + 13)), ty = my + drift * (wander(t * 0.45, seed + 8) + 0.8 * wander(t * 1.5, seed + 14));
    for (let h = 0; h < 2; h++) {
      const hdt = dt / 2;
      vx += (w * w * (tx - px) - 2 * z * w * vx) * hdt;
      vy += (w * w * (ty - py) - 2 * z * w * vy) * hdt;
      px += vx * hdt;
      py += vy * hdt;
    }
    // squeezing moves the gun: the tip dips and is pushed on
    const du = (u - lastU) / dt;
    lastU = u;
    const sp = Math.hypot(vx, vy) || 1;
    const jx = (vx / sp) * dip * du * 0.6, jy = (vy / sp) * dip * du * 0.6;
    // height: nearer the paper or higher than meant, slowly changing; only while working close to the sheet
    const near = mz < 8 ? 1 : Math.max(0, 1 - (mz - 8) / 6);
    const zt = mz * Math.exp(high * near * 1.5 * wander(t * 0.6, seed + 9)) - dip * Math.max(0, du) * near;
    pz += (zt - pz) * Math.min(1, dt / 0.07);
    out.push({
      t,
      x: px + jx + trem * wander(t * 9, seed + 10),
      y: py + jy + trem * wander(t * 9, seed + 11),
      z: Math.max(0, pz + trem * 0.7 * wander(t * 8, seed + 12)),
      tilt: m.a.tilt + (m.b.tilt - m.a.tilt) * m.f,
      lean: m.a.lean + (m.b.lean - m.a.lean) * m.f,
      trigger: u,
      force: m.a.force + (m.b.force - m.a.force) * m.f,
    });
  }
  return out;
}
