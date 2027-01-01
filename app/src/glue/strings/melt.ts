/**
 * What a hot-glue stick is made of, for the threads that are drawn out of it (draw.ts, fall.ts): numbers in SI units.
 *
 * FROM PUBLISHED SHEETS
 *  - viscosity 6 Pa s at 190 C, softening (ball and ring) at 88 C: 3M Hot Melt Adhesive 3764, technical data, July 2016. (Other sticks:
 *    Bostik Thermogrip HM2109 2.7 and HM0130 11.2 Pa s at 177 C.)
 *  - density 946 kg/m3, melting point 69 C, stress at break 3 MPa at 680 % of stretch: Primeva P28800, EVA with 28 % vinyl acetate for hot melts.
 *    (3 MPa over the first section are 23 MPa over the drawn one.)
 *  - flow activation energy 20.7 to 44.6 kJ/mol: melts of EVA with poly(ethylene acrylic acid), "Studies on miscibility of blends ... by melt rheology".
 * NOT LOOKED UP, usual values for melts of this family: surface tension, heat capacity, stiffness when cold, how long the melt remembers a
 * stretch, the stress at which hot melt tears. How much hangs on them, measured with draw.ts (a neck 1.6 mm across, drawn until it snaps):
 *
 *     pulled at                         100 mm/s         500 mm/s         2000 mm/s
 *     as here                       13.1 s, 1.33 m    3.6 s, 1.81 m    0.44 s, 0.89 m
 *     it does not cool              0.46 s, 0.05 m   0.40 s, 0.21 m    0.36 s, 0.74 m
 *     surface tension half         12.7 s, 1.28 m    3.3 s, 1.68 m    0.44 s, 0.89 m
 *     surface tension double        8.5 s, 0.87 m    2.4 s, 1.23 m    0.45 s, 0.90 m
 *     cools 1.3 times as fast      10.6 s, 1.07 m    3.0 s, 1.51 m    0.37 s, 0.74 m
 *     remembers 3 times as long     8.6 s, 0.87 m    0.9 s, 0.47 m    0.40 s, 0.81 m
 *     remembers a third as long    17.8 s, 1.79 m    5.7 s, 2.89 m    1.65 s, 3.35 m
 *     tears at half the stress     11.0 s, 1.11 m    3.6 s, 1.81 m    0.44 s, 0.88 m   (at double: as here)
 *
 * The hair is 0.03 to 0.18 mm across in all of them that cool. So where it snaps is known to a factor of two at a slow pull and of six at a
 * quick one, how thick it is much better; and a card only has threads of 40 mm and less, which never come near snapping: the hand ends them.
 * Heat goes into still air as it does from a thin wire: by conduction through the air round it, Nu = 2 / ln(D_far / d), and a little more when it moves.
 */
export const HOT_C = 190, ROOM_C = 21, SOFT_C = 88, MELT_C = 69;
export const RHO = 946, GAMMA = 0.028, CP = 2300, AIR_K = 0.029, GRAVITY = 9.81;
const MU_HOT = 6, E_FLOW = 40e3, GAS = 8.314;
/** Of the viscosity, what is there at once; the rest is the springy part (Oldroyd-B), which forgets in LAMBDA_HOT seconds at 190 C. */
export const AT_ONCE = 0.5, LAMBDA_HOT = 0.02;
/** True stress at which it tears, hot and cold; and the thinnest neck that still holds, m. */
const TEARS_HOT = 1e6, TEARS_COLD = 23e6;
export const LEAST_R = 4e-6;
/** Young's modulus when cold, Pa. */
export const STIFF = 15e6;

/** How much stiffer than at 190 C it flows: Arrhenius, and from its softening point down ten times for every 4 degrees, until it is solid. */
export function thicker(c: number): number {
  const a = Math.exp((E_FLOW / GAS) * (1 / (c + 273.15) - 1 / (HOT_C + 273.15)));
  return a * (c < SOFT_C ? 10 ** Math.min(6, (SOFT_C - c) / 4) : 1);
}
export const viscosity = (c: number): number => MU_HOT * thicker(c);
export function tearsAt(c: number): number {
  const t = Math.min(1, Math.max(0, (SOFT_C - c) / (SOFT_C - MELT_C)));
  return TEARS_HOT * (TEARS_COLD / TEARS_HOT) ** t;
}
/** How much of its cold stiffness is there: next to none while it is soft, all of it once it is solid. */
export const firm = (c: number): number => 0.002 + 0.998 * Math.min(1, Math.max(0, (SOFT_C - c) / (SOFT_C - MELT_C))) ** 2;
/** Kelvin a second that a thread of radius r (m) loses at c degrees; `speed`: how fast it moves through the air, m/s. */
export function cooling(c: number, r: number, speed = 0): number {
  const still = 2 / Math.log(0.02 / Math.min(0.004, 2 * r)), re = (speed * 2 * r) / 2.2e-5, nu = still + 0.4 * re ** 0.385;
  return (2 * ((nu * AIR_K) / (2 * r)) * (c - ROOM_C)) / (RHO * CP * r);
}
