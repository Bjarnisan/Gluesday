/**
 * Numbers of the joint hot glue (exp/glue-joint): mm, s, C, Pa. Where two studies disagreed the choice is named here.
 * (P) published, (F) measured with the slow film solver (exp/glue-film), (G) a GUESS that somebody must measure.
 */
import { FULL_GUN, type Gun } from '../bead/material';
import { THREAD, type ThreadParams } from '../thread/params';

/** (G) How long a new line still melts into an old one: seconds for glue 1.5 mm thick, grows with thickness squared. Disputed: 11-15 s against 25 s and more. */
export const MELT_IN_SECONDS = 20;
/** (G) How long 20 N of a hand can still press the glue flat: seconds for glue 1.5 mm thick, grows with thickness squared. A different time from the one above. */
export const PRESS_FLAT_SECONDS = 12;
/** (F) A bead is laid in its final width within about 2 s: the field is only worked out for glue younger than this (for 1.5 mm). */
export const SPREAD_SECONDS = 2.5;

export const JP = {
  /** (P) Viscosity 7.4 Pa s at 177 C, Arrhenius E/R 4100 K from two data sheet points, setting below about 90 C (film's numbers). */
  mu0: 7.4, muAt: 177, eOverR: 4100, setAt: 90, setOver: 5,
  /** (P) Surface tension (Pa mm) and weight (Pa per mm of glue). Their ratio is the square of the capillary length, 1.73 mm. */
  gamma: 28, weight: 9.32,
  /** (P) Nozzle and room temperature. */
  tHot: 175, tAir: 22,
  /** Glue colder than this neither melts in nor flows (film: still soft at 85 C). */
  tSoft: 85,
  /** (G, film's) The foot creeps while it stands steeper than this, at the speed of Cox and Voinov with this logarithm. */
  thetaE: (20 * Math.PI) / 180, coxLog: 5,
  /** (G) Steeper than this over its last cell the nose rolls over itself onto dry paper at once. */
  tanRoll: 1.0,
  /** (G) How fast molten glue takes its rest shape: a diffusion number (mm2/s) for the surface at nozzle temperature. A 5 mm bead: under a second. */
  relax: 3,
  /** Reach (mm) within which pressure evens out in one step (about a bead width). */
  reach: 2.5,
  /** (G) Most a hand presses a piece down with (N). */
  pressForce: 20,
};

export function viscosity(T: number): number {
  return JP.mu0 * Math.exp(JP.eOverR * (1 / (T + 273.15) - 1 / (JP.muAt + 273.15))) * (1 + Math.exp(Math.min(40, (JP.setAt - T) / JP.setOver)));
}

/** exp(-sqrt(age / (COOL H^2))): glue 1.5 mm thick is down to tSoft after MELT_IN_SECONDS. */
const COOL = MELT_IN_SECONDS / (Math.log((JP.tHot - JP.tAir) / (JP.tSoft - JP.tAir)) ** 2 * 1.5 * 1.5);

/** Temperature (C) of glue H mm thick that landed at T0, `age` seconds later (heat goes down into the card). */
export function tempAfter(T0: number, age: number, H: number): number {
  const h = H < 0.3 ? 0.3 : H;
  return JP.tAir + (T0 - JP.tAir) * Math.exp(-Math.sqrt(Math.max(0, age) / (COOL * h * h)));
}

/** (G: ooze 0.3 s and 0.4 of the pressure kept at release, so that what comes after the release is a thread and not a second bead.)
 * The gun: the shape of the bead study's (the heater limits it, the chamber gives the burst), with film's full flow of a 60 W gun. */
export const JOINT_GUN: Gun = { ...FULL_GUN, name: 'full 11 mm, 60 W', bore: 1.8, face: 3.2, hot: JP.tHot, full: 174, watt: 60, stroke: 700, ooze: 0.3, hold: 0.4 };

/** The thread in the air (exp/glue-thread) with the numbers above. */
export const JOINT_THREAD: ThreadParams = { ...THREAD, rNozzle: JOINT_GUN.bore / 2, rFace: JOINT_GUN.face / 2, mu0: JP.mu0, arrhenius: JP.eOverR, tHot: JP.tHot, tAir: JP.tAir, gamma: JP.gamma };
