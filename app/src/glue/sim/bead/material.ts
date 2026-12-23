/**
 * Hot melt glue as a material, and the guns that push it out. Every number says where it is from:
 * (P) published (data sheets and papers, links in docs/research/GLUE_SIM_BEAD.md), (C) computed from published ones,
 * (E) estimated by me. Pure: no DOM, no clock, no randomness.
 *
 * Units: mm, s, degrees C, mm3; viscosity in Pa s, surface tension in N/m.
 */

export const GLUE = {
  /** Density (g/mm3). (P) EVA sticks 0.92-0.95 g/cm3. */
  rho: 0.95e-3,
  /** Viscosity (Pa s) at `muAt` degrees. (P) craft EVA sticks 2 200-10 600 cP at 177 C (350 F); 7 400 for a general stick. */
  mu: 7,
  muAt: 177,
  /** Arrhenius slope E/R (K): the viscosity doubles for every 20 K colder near 170 C. (E) from flow energies of about 55 kJ/mol for EVA melts. */
  eOverR: 6600,
  /** Ring and ball softening point: (P) 79-88 C. Below `set` nothing flows any more (E). */
  soft: 84,
  set: 70,
  /** Surface tension of the melt (N/m). (E) polyolefin and EVA melts 0.025-0.03. */
  gamma: 0.028,
  /** Specific heat (J/g/K) and heat to melt (J/g). (P) EVA 2.3; (E) 60 for the wax and the crystalline part. */
  cp: 2.3,
  melt: 60,
  /** Heat diffusion in the glue (mm2/s). (C) k 0.3 W/m/K over rho cp. */
  alpha: 0.14,
  /** Room. */
  air: 22,
  /**
   * Cooling of a bead on card (s per mm2 of mean thickness): T = air + (T0 - air) exp(-sqrt(t / (cool H^2))).
   * (C) heat goes into the card as into a half space (effusivity card 310, glue 810 W s^0.5/m2/K), air takes almost nothing
   * (Biot 0.1); the factor is set so that a 3.2 mm bead is still open after about 45 s, which is what the data sheets say (P).
   */
  cool: 20,
  /** The swelling of the thread as it leaves the nozzle. (E) 1.1-1.3 for polymer melts at these rates. */
  swell: 1.15,
} as const;

/** sqrt(gamma / (rho g)) in mm: beads lower than this are shaped by surface tension, higher ones are flattened by weight. */
export const CAPILLARY_MM = Math.sqrt(GLUE.gamma / (GLUE.rho * 1e6 * 9.81)) * 1000;

/** Viscosity (Pa s) at a temperature: Arrhenius, and a steep rise as it sets below the softening point. */
export function viscosity(T: number): number {
  const a = Math.exp(GLUE.eOverR * (1 / (T + 273.15) - 1 / (GLUE.muAt + 273.15)));
  const setting = Math.exp(Math.min(30, (GLUE.soft + 12 - T) / 6));
  return GLUE.mu * a * (1 + setting);
}

/** Temperature of glue that landed at T0 after `t` seconds, mean thickness H (mm). */
export function cooled(T0: number, t: number, H: number): number {
  const tau = GLUE.cool * Math.max(0.02, H) ** 2;
  return GLUE.air + (T0 - GLUE.air) * Math.exp(-Math.sqrt(Math.max(0, t) / tau));
}

/**
 * How much a piece of glue can still flow in all the time it has left: the integral of dt / viscosity while it cools from T0,
 * per second of its cooling time (so: dose = cool * H^2 * fluidity(T0), in s/Pa). A table, because it is asked for every slice.
 */
const F_LO = 40, F_STEP = 2, F_N = 100;
const F_TABLE = /* @__PURE__ */ (() => {
  const out = new Float64Array(F_N + 1);
  for (let i = 0; i <= F_N; i++) {
    const T0 = F_LO + i * F_STEP;
    let sum = 0;
    // x = sqrt(t / tau): dt = 2 x dx
    const dx = 0.01;
    for (let x = dx / 2; x < 6; x += dx) {
      const T = GLUE.air + (T0 - GLUE.air) * Math.exp(-x);
      if (T < GLUE.set) break;
      sum += (2 * x * dx) / viscosity(T);
    }
    out[i] = sum;
  }
  return out;
})();

export function fluidity(T0: number): number {
  const q = Math.max(0, Math.min(F_N - 1e-6, (T0 - F_LO) / F_STEP)), i = Math.floor(q);
  return F_TABLE[i] + (F_TABLE[i + 1] - F_TABLE[i]) * (q - i);
}

export interface Gun {
  name: string;
  /** Bore of the nozzle and width of its flat tip (mm). (E) measured off pictures of common guns. */
  bore: number;
  face: number;
  /** Temperature of the melt when the gun has rested (C). (P) low temperature guns about 120-130, high 165-195. */
  hot: number;
  /** Flow at a full squeeze with hot glue (mm3/s). (E) */
  full: number;
  /** Heater (W). (P) from the type plates. What it can melt for ever is heater / (cp dT + melt): (C). */
  watt: number;
  /** Molten glue in the chamber (mm3) and heat capacity of the metal around it (J/K). (E) */
  chamber: number;
  metal: number;
  /** Radius of the stick (mm): its core needs r^2 / (5.8 alpha) seconds in the chamber to get hot. (P) 7 and 11.2 mm sticks. */
  stickR: number;
  /** Glue pushed by one full pull of the trigger (mm3). (E) 7 mm of a 7 mm stick, 12 mm of an 11 mm stick. */
  stroke: number;
  /** Seconds for the flow to follow a squeeze, and to die away after letting go (the printer people's pressure advance). (E) */
  rise: number;
  ooze: number;
  /** Part of the pressure that stays in the chamber when the trigger lets go of the stick (the rest springs back). (E) */
  hold: number;
  /** Pressure (part of a full squeeze) below which the valve in the nozzle shuts, and the drip that still comes (mm3/s). (E) */
  crack: number;
  drip: number;
}

/** The small craft gun for 7 mm sticks: no valve to speak of, a weak heater, a short stroke. */
export const MINI_GUN: Gun = { name: 'mini 7 mm, 15 W', bore: 1.8, face: 3.6, hot: 165, full: 160, watt: 15, chamber: 1200, metal: 9, stickR: 3.5, stroke: 270, rise: 0.16, ooze: 0.5, hold: 0.7, crack: 0.02, drip: 0.5 };
/** The full size gun for 11 mm sticks. (P) one 40 W gun is sold as 10 g/min; the heat balance gives 5 g/min for ever (C). */
export const FULL_GUN: Gun = { name: 'full 11 mm, 40 W', bore: 2.6, face: 5.5, hot: 190, full: 420, watt: 40, chamber: 3800, metal: 22, stickR: 5.6, stroke: 1180, rise: 0.2, ooze: 0.6, hold: 0.6, crack: 0.06, drip: 0.25 };
