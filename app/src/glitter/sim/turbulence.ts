/**
 * Turbulence of the blow (owner request, 19 Dec 2026: "the wind should have more turbulence so the glitter is not just blown
 * in a straight line, glitter gets everywhere").
 *
 * A real breath is not a steady stream: it swirls. Two things are modelled, both pure functions of the flake's place and
 * the station, so a blow stays exactly reproducible (docs/GLITTER.md 1.5, "Determinism"):
 *  - EDDIES: two smooth fields (feature size EDDY_MM) per station, one that pushes flakes sideways (a swirl) and one that
 *    speeds them up, slows them down or, now and then, turns them back. Flakes close together feel nearly the same push, so
 *    the glitter moves in swirls and streaks instead of every flake on its own.
 *  - GUSTS: a random extra sideways push and a random speed-up or slow-down for every single flake.
 *
 * The flight is `along * wind + side * across`, normalised for its heading, and its length scaled by the same vector's size.
 * No sin, cos, exp or atan2 is used anywhere (the determinism rule): the turn is a shear of the heading and one sqrt, which
 * is exactly rounded in every engine.
 *
 * turbulence 0 is the old straight blow and changes nothing at all (the caller skips this module); 1 is a rough breath.
 * Pure and DOM-free.
 */
import { draw, hash4 } from './rng';

/** How rough an ordinary breath is (0 = the old straight blow, 1 = very rough). */
export const DEFAULT_TURBULENCE = 0.7;
/** Feature size of the eddies (mm): a swirl is a few centimetres across. */
export const EDDY_MM = 16;
/** Sideways push at turbulence 1: of the eddy field, and of a single flake's gust (as a share of the wind speed). */
export const SIDE_EDDY = 0.8;
export const SIDE_GUST = 0.5;
/** Along-the-wind change at turbulence 1: of the eddy field (1 = stopped, -1 = blown back) and of a single flake's gust. */
export const ALONG_EDDY = 0.6;
export const ALONG_GUST = 0.4;
/**
 * A rough breath is also a wider one: the jet's half width and its spread downwind grow by these shares at turbulence 1, so
 * the flakes the swirls push sideways are still inside a later breath's reach instead of being left lying beside it.
 */
export const JET_WIDEN_HALF = 0.25;
export const JET_WIDEN_SPREAD = 0.5;
/** The clamped turbulence of a blow's parameters (missing = DEFAULT_TURBULENCE; NaN = 0). */
export function turbulenceOf(p: { turbulence?: number }): number {
  const t = p.turbulence ?? DEFAULT_TURBULENCE;
  return Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
}
/** A flake never flies shorter than this share of the plain hop, however the eddies cancel the wind. */
const MIN_FLIGHT = 0.25;

const smooth = (f: number): number => f * f * (3 - 2 * f);

/**
 * The eddy cell memo: the four corner values of both fields of the cell last asked for. A row of flakes of one station sits
 * in a few cells, so most asks hit it (a pure memo of a pure function: it never changes an answer, only how often the hashes run).
 */
const corner = new Float64Array(8); // [c00 f0, c10 f0, c01 f0, c11 f0, c00 f1, c10 f1, c01 f1, c11 f1]
let memoSeed = NaN;
let memoIx = NaN;
let memoIy = NaN;
let memoStation = NaN;

function loadCell(seed: number, ix: number, iy: number, station: number): void {
  if (seed === memoSeed && ix === memoIx && iy === memoIy && station === memoStation) return;
  memoSeed = seed;
  memoIx = ix;
  memoIy = iy;
  memoStation = station;
  const key = 7000 + station;
  for (let k = 0; k < 4; k++) {
    // one hash per corner gives both fields (draws 0 and 1)
    const h = hash4(seed, ix + (k & 1), iy + (k >> 1), key);
    corner[k] = draw(h, 0) * 2 - 1;
    corner[4 + k] = draw(h, 1) * 2 - 1;
  }
}

/** Smooth 2-D value noise in [-1, 1] for one eddy field (0 sideways, 1 along the wind) of one station. */
export function eddy(seed: number, x: number, y: number, station: number, field: number): number {
  const gx = x / EDDY_MM;
  const gy = y / EDDY_MM;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  loadCell(seed, ix, iy, station);
  const fx = smooth(gx - ix);
  const fy = smooth(gy - iy);
  const o = field === 0 ? 0 : 4;
  const top = corner[o] + (corner[o + 1] - corner[o]) * fx;
  const bot = corner[o + 2] + (corner[o + 3] - corner[o + 2]) * fx;
  return top + (bot - top) * fy;
}

export interface Flight {
  /** Unit heading (card mm, y down). */
  ux: number;
  uy: number;
  /** The hop length multiplier (about 0.25 to 2.5). */
  len: number;
}

/** The one result object `turbulentFlight` fills in and returns, so millions of hops allocate nothing: read it before the next call. */
const FLIGHT: Flight = { ux: 0, uy: 0, len: 1 };

/**
 * The flight of one flake that leaves (x, y) at station `station`, in the breath's own heading (ux, uy), roughly the wind
 * plus its lean. `fh` is the flake's base hash (draws 5 and 6 are this module's; the rest belong to the blow).
 * The returned object is reused by the next call: read it at once.
 */
export function turbulentFlight(seed: number, x: number, y: number, station: number, fh: number, ux: number, uy: number, turbulence: number): Flight {
  const t = Number.isFinite(turbulence) ? Math.min(1, Math.max(0, turbulence)) : 0;
  const side = t * (SIDE_EDDY * eddy(seed, x, y, station, 0) + SIDE_GUST * (draw(fh, 5) * 2 - 1));
  const along = 1 + t * (ALONG_EDDY * eddy(seed, x, y, station, 1) + ALONG_GUST * (draw(fh, 6) * 2 - 1));
  // across = the heading turned a quarter turn (y down card, so the same rotation as the blow's own "across")
  const vx = along * ux - side * uy;
  const vy = along * uy + side * ux;
  const size = Math.sqrt(vx * vx + vy * vy);
  if (size < 1e-9) {
    FLIGHT.ux = ux;
    FLIGHT.uy = uy;
    FLIGHT.len = MIN_FLIGHT;
  } else {
    FLIGHT.ux = vx / size;
    FLIGHT.uy = vy / size;
    FLIGHT.len = Math.max(MIN_FLIGHT, size);
  }
  return FLIGHT;
}
