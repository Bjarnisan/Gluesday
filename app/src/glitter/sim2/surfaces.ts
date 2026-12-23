/**
 * How firmly a glitter flake sits, by what it lies on (sim2, the wind experiment).
 *
 * A flake is a flat PET platelet. What holds it is counted as a PRESSURE over its face (Pa), so it compares directly with its
 * own weight per area (density x g x thickness, 0.34 Pa for a fine flake) and with the wall shear stress of the wind
 * (rho_air x u*^2: 0.05 Pa at u* = 0.2 m/s, 1.2 Pa at 1 m/s). The answer of this file is a THRESHOLD FRICTION VELOCITY
 * u*_t in m/s for one flake at one place, and how it lets go (slides, or lifts at the front edge and flips).
 *
 * Three ways to let go, the lowest wins:
 *   tilted   the flake leans on a fibre, a bump or another flake and sticks up into the wind: the wind-blown sand threshold
 *            of Shao & Lu (2000), u*_t^2 = A_N (sigma g d + gamma / (rho d)), with d the sphere of the same volume.
 *            PUBLISHED formula and constants; using it for platelets is an ESTIMATE.
 *   slide    the flake lies flat inside the viscous sublayer: shear on its face against friction,
 *            rho u*^2 = mu (W + P_static + P_contact).  ESTIMATE (a force balance, friction values guessed).
 *   lift     air gets under the curled front edge (gap about 4 % of the width): stagnation pressure of the sublayer speed at
 *            the edge height against W + P.  u* = (2 (W + P) / rho)^(1/4) sqrt(nu / z_edge).  ESTIMATE. Because the edge
 *            height grows with the width, big flakes lift and flip while small ones can only slide.
 * Roughness: a flake that is small against the paper's texture sits down in it and is sheltered (x 1 + 1.5 depth / width).
 * Static: P = k x sigma^2 / (2 eps0) x q^2 x dryAir with sigma = 3 uC/m2 (0.5 Pa; tribocharged polymer films reach 1-10
 * uC/m2), q log-normal per flake, k by the surface (paper leaks charge away, plastic films hold their own). ESTIMATE.
 *
 * No measured detachment data for craft glitter was found; every number below says where it comes from. Pure and DOM-free.
 */
import * as det from './det';
import * as rng from '../sim/rng';

// Local names for helpers called per flake (as in blow2.ts): vitest's module runner reaches imports through getters,
// which would keep them from being inlined. In the app and in plain Node this changes nothing.
const { expish, gauss } = det;
const { draw } = rng;

/** Air: density kg/m3 and kinematic viscosity m2/s (20 C). */
export const RHO_AIR = 1.2;
export const NU_AIR = 1.5e-5;
/** PET flake density kg/m3 (published for PET film: 1380-1400). */
export const RHO_FLAKE = 1380;
const G = 9.81;
/** Shao & Lu (2000): A_N = 0.0123, gamma between 1.65e-4 and 5e-4 N/m for loose grains. */
export const A_N = 0.0123;
export const GAMMA_LOOSE = 3e-4;
/** Static pressure of a flake at the reference charge 3 uC/m2 against a conductor: sigma^2 / (2 eps0). */
export const P_STATIC_REF = (3e-6 * 3e-6) / (2 * 8.854e-12);
/** u* = CF x layer speed: wall jets at Re_m of a few hundred have cf about 0.011 (Bradshaw & Gee 1960: 0.0315 Re_m^-0.182). */
export const CF_USTAR = 0.074;

export interface FlakeKind {
  /** Width across (mm) = the lattice pitch, and thickness (mm). */
  d: number;
  t: number;
  /** Weight per face area (Pa). */
  w: number;
  /** Diameter of the sphere of the same volume (mm). */
  de: number;
  /** Fall speed lying flat (m/s) and the response time w/g (ms): estimated from Cd about 4 at Re about 5. */
  fall: number;
  tau: number;
}

/** A hexagon of width d and thickness t (mm). */
export function flakeKind(d: number): FlakeKind {
  const t = d <= 0.12 ? 0.02 : d <= 0.25 ? 0.025 : d <= 0.6 ? 0.035 : 0.05;
  const w = RHO_FLAKE * G * t * 1e-3;
  const vol = 0.866 * d * d * t;
  // cube root by Newton (no Math.cbrt / pow)
  let de = d;
  for (let k = 0; k < 30; k++) de = de - (de * de * de - (6 * vol) / 3.141592653589793) / (3 * de * de);
  const fall = Math.sqrt((2 * w) / (RHO_AIR * 4));
  return { d, t, w, de, fall, tau: (fall / G) * 1000 };
}

export interface Surface2 {
  id: string;
  name: string;
  /** Sliding friction of a PET flake on it (estimated). */
  mu: number;
  /** Depth of the texture a small flake can sink into, mm (estimated from typical paper profiles). */
  pit: number;
  /** Share of flakes that lie tilted and exposed (estimated: on paper nearly all, a flake rests on fibres 10-30 um high; on a film few). */
  tilt: number;
  /** Static: multiplier of P_STATIC_REF (estimated: paper leaks, films hold charge). */
  kStatic: number;
  /** Close-contact cling on a smooth face (Pa; van der Waals and moisture; estimated). */
  contact: number;
  /** Tack of the surface itself (Pa): wax, an oozing tape edge, glue that is not quite dry. */
  tack: number;
  /** Log-normal spread of the threshold (sigma of ln u*). */
  spread: number;
  /** How much of its speed a flake keeps when it bounces. */
  bounce: number;
  /** Colour for the test pictures (sRGB). */
  rgb: [number, number, number];
}

export const SURFACES: readonly Surface2[] = [
  { id: 'copy', name: 'Copy paper', mu: 0.45, pit: 0.012, tilt: 0.94, kStatic: 0.3, contact: 0, tack: 0, spread: 0.35, bounce: 0.3, rgb: [246, 245, 240] },
  { id: 'card', name: 'White card', mu: 0.4, pit: 0.008, tilt: 0.92, kStatic: 0.3, contact: 0, tack: 0, spread: 0.35, bounce: 0.35, rgb: [238, 236, 228] },
  { id: 'watercolor', name: 'Watercolour paper', mu: 0.6, pit: 0.15, tilt: 0.85, kStatic: 0.25, contact: 0, tack: 0, spread: 0.5, bounce: 0.2, rgb: [240, 234, 218] },
  { id: 'glossy', name: 'Glossy photo paper', mu: 0.25, pit: 0, tilt: 0.12, kStatic: 3, contact: 0.25, tack: 0, spread: 0.3, bounce: 0.5, rgb: [70, 96, 128] },
  { id: 'foil', name: 'Foil', mu: 0.22, pit: 0, tilt: 0.12, kStatic: 2, contact: 0.2, tack: 0, spread: 0.3, bounce: 0.5, rgb: [176, 180, 186] },
  { id: 'tape', name: 'Tape', mu: 0.2, pit: 0, tilt: 0.1, kStatic: 5, contact: 0.3, tack: 0, spread: 0.3, bounce: 0.45, rgb: [224, 218, 190] },
  { id: 'sticker', name: 'Sticker', mu: 0.25, pit: 0, tilt: 0.12, kStatic: 3, contact: 0.25, tack: 0, spread: 0.3, bounce: 0.45, rgb: [214, 92, 84] },
  { id: 'dryglue', name: 'Dry glue', mu: 0.35, pit: 0, tilt: 0.3, kStatic: 1, contact: 0.5, tack: 0, spread: 0.4, bounce: 0.4, rgb: [226, 224, 210] },
  { id: 'tapeedge', name: 'Tape edge', mu: 0.8, pit: 0, tilt: 0.2, kStatic: 5, contact: 0.3, tack: 40, spread: 0.6, bounce: 0.1, rgb: [206, 200, 170] },
  { id: 'wax', name: 'Crayon wax', mu: 0.6, pit: 0.01, tilt: 0.3, kStatic: 1.5, contact: 0.3, tack: 1.2, spread: 0.5, bounce: 0.2, rgb: [120, 170, 96] },
  { id: 'tissue', name: 'Tissue paper', mu: 0.55, pit: 0.05, tilt: 0.92, kStatic: 0.4, contact: 0, tack: 0, spread: 0.45, bounce: 0.15, rgb: [244, 228, 232] },
  { id: 'cardboard', name: 'Cardboard', mu: 0.55, pit: 0.06, tilt: 0.92, kStatic: 0.3, contact: 0, tack: 0, spread: 0.45, bounce: 0.25, rgb: [188, 160, 120] },
];
export const SURF = Object.fromEntries(SURFACES.map((s, i) => [s.id, i])) as Record<string, number>;

/** The program's paper ids (model/papers.ts) as surfaces. */
export function surfaceOfPaper(paperId: string): number {
  switch (paperId) {
    case 'printer':
    case 'newspaper':
    case 'construction':
    case 'kraft':
    case 'parchment':
      return SURF.copy;
    case 'watercolor':
    case 'handmade':
      return SURF.watercolor;
    case 'glossy-photo':
    case 'magazine':
    case 'wrapping':
    case 'vellum':
      return SURF.glossy;
    case 'foil':
    case 'glitter':
      return SURF.foil;
    case 'tissue':
      return SURF.tissue;
    case 'cardboard':
      return SURF.cardboard;
    default:
      return SURF.card;
  }
}
/** The old cling classes of sim/field.ts `mat` (skill.ts CLING_MULT) as surfaces. */
export const SURFACE_OF_CLING: readonly number[] = [SURF.card, SURF.tissue, SURF.watercolor, SURF.cardboard, SURF.glossy, SURF.tape];

export interface Hold {
  /** Threshold friction velocity (m/s). */
  ust: number;
  /** 0 = tilted (takes off), 1 = slides, 2 = lifts at the front edge and flips. */
  mode: 0 | 1 | 2;
}

const HOLD: Hold = { ust: 0, mode: 0 };

/**
 * The hold of the flake at one site. `h` is the site's hash (the place decides: a fibre pit stays a fibre pit), `layer` is 0
 * for the flake that touches the surface and 1.. for flakes lying on other flakes. `dryAir` 0 (humid) .. 1 (heated winter
 * room). Returns a shared object (read it at once).
 */
export function holdOf(s: Surface2, fk: FlakeKind, h: number, layer: number, dryAir: number): Hold {
  const dm = fk.de * 1e-3;
  const sigmaP = RHO_FLAKE / RHO_AIR;
  const spread = expish(s.spread * gauss(h, 0));
  if (layer > 0) {
    // on other flakes: always tilted, no paper under it; flakes cling to each other a little by static
    const g = GAMMA_LOOSE * (0.6 + 0.8 * dryAir);
    HOLD.ust = Math.sqrt(A_N * (sigmaP * G * dm + g / (RHO_AIR * dm))) * expish(0.3 * gauss(h, 0));
    HOLD.mode = 0;
    return HOLD;
  }
  const rough = 1 + (1.5 * s.pit) / fk.d;
  const q = expish(0.7 * gauss(h, 3));
  const pHold = s.kStatic * P_STATIC_REF * q * q * dryAir + s.contact + s.tack;
  const tiltP = Math.min(0.9, s.tilt + (fk.d >= 0.9 ? 0.12 : fk.d >= 0.45 ? 0.05 : 0));
  if (draw(h, 6) < tiltP) {
    // leaning on something: only its contact line clings (a fifth of the face)
    const gamma = GAMMA_LOOSE + 0.2 * pHold * fk.d * 1e-3;
    HOLD.ust = Math.sqrt(A_N * (sigmaP * G * dm + gamma / (RHO_AIR * dm))) * rough * spread;
    HOLD.mode = 0;
    return HOLD;
  }
  const slide = Math.sqrt((s.mu * (fk.w + pHold)) / RHO_AIR);
  const zEdge = (fk.t + 0.04 * fk.d) * 1e-3;
  const lift = Math.sqrt(Math.sqrt((2 * (fk.w + pHold)) / RHO_AIR)) * Math.sqrt(NU_AIR / zEdge);
  if (lift < slide) {
    HOLD.ust = lift * rough * spread;
    HOLD.mode = 2;
  } else {
    HOLD.ust = slide * rough * spread;
    HOLD.mode = 1;
  }
  return HOLD;
}

/**
 * A flake held in glue. Wet white glue wets the whole face (surface tension about 0.04 N/m round the rim of a 0.2 mm flake is
 * thousands of Pa): only flakes that barely touch it can go, and those come in patches. `luck` 0..1 is the patch field (0 = a
 * poorly wetted patch). ESTIMATE, set so that Gentle and Normal strip nothing and Hard strips the weak spots only: below
 * WEAK_LUCK (about a sixth of the glue) the hold is low, above it it rises so fast that no breath takes the flake, however
 * near the mouth is.
 */
const WEAK_LUCK = 0.27;
export function glueHold(h: number, luck: number): number {
  const firm = luck > WEAK_LUCK ? luck - WEAK_LUCK : 0;
  return (0.42 + 1.0 * luck * luck + 600 * firm * firm) * expish(0.25 * gauss(h, 9));
}
