/**
 * The numbers of the film solver (exp/glue-film), each with where it comes from:
 *   [P] published (a data sheet, a paper, a table), [E] estimated by me from published ranges or by reasoning,
 *   [N] numerical: belongs to the method, not to the glue.
 * Sources with links: docs/research/GLUE_SIM_FILM.md.
 *
 * Units everywhere in this folder: mm, s, Pa, degrees C, and for heat W/(mm K) and J/(mm3 K).
 * So: surface tension in Pa mm (1 N/m = 1000 Pa mm), weight in Pa/mm, mobility in mm3/(Pa s), force in Pa mm2 = 1e-6 N.
 */

export interface SubstrateLayer {
  /** Thickness (mm), conductivity W/(mm K), heat capacity J/(mm3 K). */
  d: number;
  k: number;
  rc: number;
}

export interface FilmParams {
  /** rho g (Pa/mm). [P] EVA hot melt 0.95 g/cm3. */
  weight: number;
  /** Surface tension (Pa mm). [P] polymer melts at 150-200 C: 0.025-0.032 N/m; 0.028 taken. */
  gamma: number;
  /** Angle (degrees) under which hot glue no longer creeps forward over dry paper. [E] hot melt wets paper well. */
  thetaE: number;
  /**
   * The logarithm in Cox-Voinov's law for the speed of a contact line, U = (gamma/mu) (theta^3 - thetaE^3) / (9 ln(L/lambda)):
   * the ratio of the size of the drop to the length where the liquid slips. [E] 5: 1 mm over 7 um of paper roughness.
   */
  slipLog: number;

  /** Viscosity (Pa s) at tRef (C). [P] a craft EVA stick: 7.4 Pa s at 177 C, 27 Pa s at 121 C (data sheet). */
  muRef: number;
  tRef: number;
  /** Arrhenius slope E/R (K) from those two points: ln(27/7.4) / (1/394 - 1/450) = 4100. [P, derived] */
  eOverR: number;
  /** Setting: the viscosity is multiplied by 1 + exp((tSet - T) / setWidth). Softening point 83 C [P]; the curve's shape [E]. */
  tSet: number;
  setWidth: number;

  /** Glue: conductivity, heat capacity. [P] EVA 0.24 W/(m K), 950 kg/m3 x 2100 J/(kg K). */
  kGlue: number;
  rcGlue: number;
  /** Heat sideways through the glue: 1 = as conduction says, 0 = columns do not know of each other. [N] */
  kSide: number;
  /** To the air from the top: free convection plus radiation. [E] 15 W/(m2 K). */
  hAir: number;
  /** Contact resistance glue to paper (K mm2/W). [E] 2e-4 m2 K/W: rough paper, glue that wets it. */
  rContact: number;
  /** What lies under the glue, from the top down: the card, then the cutting mat or table. [P] typical values. */
  substrate: SubstrateLayer[];
  tAmbient: number;
  /** Temperature of the glue as it leaves the nozzle. [P] high-temperature craft guns run at 170-195 C. */
  tNozzle: number;

  /** Temperature layers through the glue. [N] */
  layers: number;
  /** Below this a cell counts as dry (mm). [N] */
  dry: number;
}

export const DEFAULT_PARAMS: FilmParams = {
  weight: 9.32,
  gamma: 28,
  thetaE: 20,
  slipLog: 5,
  muRef: 7.4,
  tRef: 177,
  eOverR: 4100,
  tSet: 90,
  setWidth: 5,
  kGlue: 0.24e-3,
  rcGlue: 950 * 2100 * 1e-9,
  kSide: 1,
  hAir: 15e-6,
  rContact: 200,
  substrate: [
    // card 0.25 mm in two nodes
    { d: 0.1, k: 0.12e-3, rc: 800 * 1340 * 1e-9 },
    { d: 0.15, k: 0.12e-3, rc: 800 * 1340 * 1e-9 },
    // cutting mat (soft PVC) on a table, lumped
    { d: 0.3, k: 0.17e-3, rc: 1300 * 1000 * 1e-9 },
    { d: 0.6, k: 0.17e-3, rc: 1300 * 1000 * 1e-9 },
    { d: 1.2, k: 0.17e-3, rc: 1300 * 1000 * 1e-9 },
    { d: 2.4, k: 0.17e-3, rc: 1300 * 1000 * 1e-9 },
  ],
  tAmbient: 22,
  tNozzle: 175,
  layers: 6,
  dry: 1e-5,
};

/** Viscosity (Pa s) at a temperature (C), capped: beyond 1e8 nothing moves in the seconds simulated. */
export function viscosity(p: FilmParams, T: number): number {
  const arr = p.muRef * Math.exp(p.eOverR * (1 / (T + 273.15) - 1 / (p.tRef + 273.15)));
  const set = 1 + Math.exp(Math.min(40, (p.tSet - T) / p.setWidth));
  return Math.min(1e8, arr * set);
}

/** 1 / viscosity for T = 0 .. 260 C in steps of 0.5 C. */
export function fluidityTable(p: FilmParams): Float64Array {
  const t = new Float64Array(521);
  for (let i = 0; i < t.length; i++) t[i] = 1 / viscosity(p, i * 0.5);
  return t;
}
