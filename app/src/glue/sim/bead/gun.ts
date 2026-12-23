/**
 * The glue gun as a machine: trigger -> the stick is pushed -> pressure in the soft melt chamber -> flow through the nozzle,
 * late. This is the problem printer firmware calls pressure advance (Klipper) or linear advance (Marlin): the feeder is a
 * spring (Hooke), the nozzle a resistance (Poiseuille), so the flow follows the push with a first order delay and keeps
 * oozing after the push has stopped. A hand gun is the same thing with worse numbers and three things of its own:
 *
 *  - the trigger is a FORCE, not a feed rate, and it works through a ratchet: one pull moves the stick a few millimetres
 *    and then the trigger is at its end, however hard the hand squeezes. Letting go frees the stick (part of the pressure
 *    springs back out of the rear, the rest oozes out of the front);
 *  - the chamber holds only a few seconds of molten glue. Squeeze faster than the heater melts and what comes out has
 *    not been in the chamber long enough: colder, thicker, slower for the same squeeze, and it sets sooner on the paper;
 *  - the nozzle has a weak valve or none, so a little glue keeps dripping.
 *
 * Pure: the same hand gives the same flow.
 */
import type { HandSample } from '../bench';
import { GLUE, viscosity, type Gun } from './material';

export interface GunOptions {
  /** A feeder that never runs out of stroke (God-like, beyond what a trigger can do). */
  endless?: boolean;
  /** Start temperature of the melt, if the gun has not rested (C). */
  start?: number;
}

export interface GunRun {
  /** Per hand sample: glue leaving the nozzle (mm3/s) and its temperature (C). */
  q: Float32Array;
  temp: Float32Array;
  /** Pressure in the chamber (1 = a full squeeze held for ever) and where the trigger is in its stroke (0..1). */
  pressure: Float32Array;
  stroke: Float32Array;
  /** Everything that left (mm3). */
  volume: number;
}

/** Tanks in a row between the stick and the nozzle: glue is pushed through, not stirred. */
const TANKS = 6;

export function runGun(hand: readonly HandSample[], gun: Gun, o: GunOptions = {}): GunRun {
  const n = hand.length;
  const out: GunRun = { q: new Float32Array(n), temp: new Float32Array(n), pressure: new Float32Array(n), stroke: new Float32Array(n), volume: 0 };
  const hot = o.start ?? gun.hot;
  const tank = new Float64Array(TANKS).fill(hot);
  const tankV = gun.chamber / TANKS;
  // seconds for the middle of the stick to warm up once it is in the chamber
  const warm = (gun.stickR * gun.stickR) / (5.8 * GLUE.alpha);
  let wall = hot;
  // conductances at the reference viscosity, so that a full squeeze held gives `full`
  const k = gun.ooze / gun.rise;
  const gn = (gun.full * (1 + k)) / (k * (1 - gun.crack));
  const gf = k * gn;
  const cap = gun.ooze * gn;
  const muHot = viscosity(gun.hot);
  let p = 0, travel = 0, gripped = false, shut = 0, primed = false;
  for (let i = 0; i < n; i++) {
    const dt = i ? hand[i].t - hand[i - 1].t : hand.length > 1 ? hand[1].t - hand[0].t : 0.005;
    const u = Math.max(0, Math.min(1, hand[i].trigger));
    // the ratchet
    if (u > 0.03 && !gripped) gripped = true;
    if (u <= 0.03 && gripped) {
      gripped = false;
      travel = 0;
      p *= gun.hold;
    }
    const exitT = tank[TANKS - 1];
    // colder glue is thicker everywhere: in the nozzle and in the film the stick is pushed through
    const thick = viscosity(exitT) / muHot;
    const push = gripped && (o.endless || travel < 1) ? u : gripped ? Math.min(u, p) : 0;
    // two half steps keep it steady at 5 ms even with the short rise time
    let qIn = 0, qOut = 0;
    for (let h = 0; h < 2; h++) {
      const a = gripped ? (gf * (push - p)) / thick : 0;
      const b = (gn * Math.max(0, p - gun.crack)) / thick;
      p = Math.max(0, p + ((a - b) * dt * 0.5) / cap);
      qIn += a * 0.5;
      qOut += b * 0.5;
    }
    if (qOut <= 0) {
      // the valve is shut: what expands in the heat still drips for a few seconds
      shut += dt;
      qOut = primed && shut < 8 ? gun.drip * Math.exp(-shut / 2.5) : 0;
    } else {
      shut = 0;
      primed = true;
    }
    if (gripped && !o.endless) travel = Math.max(0, travel + (qIn * dt) / gun.stroke);
    // the chamber: what leaves at the front comes in cold at the back
    const moved = Math.min(1, (qOut * dt) / tankV);
    for (let j = TANKS - 1; j >= 0; j--) {
      const from = j ? tank[j - 1] : GLUE.air;
      tank[j] += moved * (from - tank[j]);
      tank[j] += (wall - tank[j]) * Math.min(1, dt / warm);
    }
    // the heater regulates itself: full power 25 K below the mark, none at it
    const heat = gun.watt * Math.max(0, Math.min(1, (gun.hot + 2 - wall) / 25));
    let need = 0;
    for (let j = 0; j < TANKS; j++) need += (wall - tank[j]) * (tankV * GLUE.rho * GLUE.cp) / warm;
    wall += ((heat - need - qOut * GLUE.rho * GLUE.melt) * dt) / gun.metal;
    out.q[i] = qOut;
    out.temp[i] = exitT;
    out.pressure[i] = p;
    out.stroke[i] = travel;
    out.volume += qOut * dt;
  }
  return out;
}

/**
 * What printer firmware does, for a hand: move the trigger earlier by the gun's delay, so that the FLOW follows the
 * intention instead of the squeeze. u' = u + rise * du/dt while squeezing, and letting go `ooze` seconds early.
 * A person learns exactly this with practice; God-like may do it perfectly.
 */
export function advanceTrigger(hand: readonly HandSample[], gun: Gun): HandSample[] {
  const n = hand.length, out = hand.map((s) => ({ ...s }));
  const dt = n > 1 ? hand[1].t - hand[0].t : 0.005;
  const lead = Math.round((gun.ooze * 0.7) / dt);
  for (let i = 0; i < n; i++) {
    const now = hand[i].trigger, soon = hand[Math.min(n - 1, i + lead)].trigger;
    const slope = (hand[Math.min(n - 1, i + 1)].trigger - hand[Math.max(0, i - 1)].trigger) / (2 * dt);
    // letting go is planned ahead; squeezing gets a kick
    const u = soon < now ? soon : now + gun.rise * Math.max(0, slope);
    out[i].trigger = Math.max(0, Math.min(1, u));
  }
  return out;
}
