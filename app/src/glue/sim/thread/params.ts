/**
 * Numbers of the thread experiment (exp/glue-thread), in millimetres, grams and seconds. In these units a pressure in Pa is
 * g/(mm s2) and a viscosity in Pa s is g/(mm s), so published values go in unchanged; forces come out in micronewtons.
 * Where each number comes from is in docs/research/GLUE_SIM_THREAD.md.
 */
export interface ThreadParams {
  /** Time step of the thread (s). The bench hand comes every 5 ms. */
  dt: number;
  /** Length of a piece of thread (mm). */
  ds: number;
  /** Radius of the hole in the nozzle (mm). */
  rNozzle: number;
  /** Radius of the flat face around the hole, which presses the glue when the gun is held low (mm). */
  rFace: number;
  /** Density (g/mm3). */
  rho: number;
  /** Gravity (mm/s2). */
  g: number;
  /** Surface tension (g/s2 = mN/m). */
  gamma: number;
  /** Viscosity at tHot (Pa s) and the Arrhenius temperature E/R (K). */
  mu0: number;
  arrhenius: number;
  /** Temperatures (C): in the nozzle, of the room, and where the glue sets. */
  tHot: number;
  tAir: number;
  tSet: number;
  /** Stiffest the set glue is treated as (Pa s): a hair longer than about a centimetre still flops over in a second. */
  muMax: number;
  /** Heat: rho c (J/(mm3 K)), conductivity of air (W/(mm K)), Nusselt number of a thin thread, radiation (W/(mm2 K)). */
  rhoC: number;
  kAir: number;
  nusselt: number;
  hRad: number;
  /** Heat diffusivity of the glue (mm2/s): how fast a bead on paper sets. */
  alpha: number;
  /** A thread thinner than this breaks (mm); set glue breaks above this stress (Pa). */
  rBreak: number;
  strength: number;
  /** Share of a splitting piece that stays at a wide wet end (nozzle, hot blob): the thread is drawn out of a cone there. */
  keep: number;
  /** Gun: most glue per second (mm3/s), how the flow follows the trigger, what always dribbles out. */
  qMax: number;
  tauUp: number;
  tauDown: number;
  flowPower: number;
  drool: number;
  /** Height over width of a bead that landed cool, and hot; the same for a dab. */
  beadCool: number;
  beadHot: number;
  dabCool: number;
  dabHot: number;
  /** Thread thinner than this lies on the paper as a hair instead of becoming part of the glue (mm). */
  rHair: number;
  /** Seconds simulated after the hand has finished: hairs fall over, tips sag. */
  settle: number;
}

export const THREAD: ThreadParams = {
  dt: 0.0025,
  ds: 0.9,
  rNozzle: 1.0,
  rFace: 2.2,
  rho: 0.95e-3,
  g: 9810,
  gamma: 30,
  mu0: 10,
  arrhenius: 6500,
  tHot: 180,
  tAir: 22,
  tSet: 80,
  muMax: 1e6,
  rhoC: 1.9e-3,
  kAir: 2.6e-5,
  nusselt: 0.6,
  hRad: 8e-6,
  alpha: 0.105,
  rBreak: 0.004,
  strength: 3e6,
  keep: 0.65,
  qMax: 260,
  tauUp: 0.12,
  tauDown: 0.3,
  flowPower: 1.4,
  drool: 0.6,
  beadCool: 0.5,
  beadHot: 0.36,
  dabCool: 0.4,
  dabHot: 0.27,
  rHair: 0.12,
  settle: 2.5,
};

/** Viscosity (Pa s) of the glue at a temperature (C): Arrhenius while molten, a steep rise where it sets. */
export function viscosity(P: ThreadParams, T: number): number {
  const a = P.mu0 * Math.exp(P.arrhenius * (1 / (T + 273.15) - 1 / (P.tHot + 273.15)));
  const set = T < P.tSet ? Math.exp(Math.min(14, (P.tSet - T) / 2.5)) : 1;
  return Math.min(P.muMax, a * set);
}

/** How fast a thread of radius a (mm) loses heat to the air (1/s). Thick thread: a minute. A hair: a tenth of a second. */
export function airCooling(P: ThreadParams, a: number): number {
  return (P.nusselt * P.kAir) / (P.rhoC * a * a) + (2 * P.hRad) / (P.rhoC * a);
}
