/**
 * What the fold of a card leaves in the board for good, seen when it is opened again. In this order it is what one sees:
 *   the turn    board does not bend in a line: from one half to the other it goes round over more than its own thickness
 *   the bend    beside that both halves stay a little bent over the first centimetre or two, here more, there less, and each half in its own way
 *   the line    inside, where the board was squeezed together, it sinks into a shallow groove, which wanders slowly to and fro
 *   the knots   the squeezed fibres stand up in low, short swellings beside it, one here, two there, never a bead all along
 *   the wear    where it was pressed and at its ends fibres tore: small tufts and short cracks, more in thick board and from clumsy hands
 *
 * SIZES by eye from photos of real sheets (references 05-folds-creases: radius of a fold in heavy card 0.5 to 1 mm, in copy paper 0.1 to 0.3; hand
 * folds wander 0.5 to 2 mm over 100 mm; pinched knots of 1 to 2.5 mm lie 6 to 12 mm apart). Heights are ESTIMATES, no more than a third of the board deep.
 */
import { fbm2D, hash2 } from '../../geometry/noise';
import type { FoldKind, PageId } from '../../model/pages';
import type { Creases } from '../../three/scene3d/photo';
import { alongFold, bookSize, fromFold, runOut, type Book, type FoldMark } from '../../ui/pages/card3d/book';
import type { FoldShape } from '../../ui/pages/foldLine';
import { FAR_MM, RED_MM, TEXEL_MM } from './kinks';
import { YIELD } from './yields';

/** How fast the slope of either half comes up from nothing at the crease, mm, for no thickness at all and per mm of it. */
const TURN_MM = 0.25, TURN_PER_MM = 2.1;
/** The bend that stays beside the fold: its slope at the crease (radians, thick board), and how far it reaches. */
const BOW = 0.058, BOW_MM = 9;
/** How much more or less that is from place to place: height, how far off the crease it is most, and the length of the wave along the fold; mm. */
const UNEVEN = [[0.2, 7, 34], [0.05, 2.6, 12]] as const;
/** The groove, and how far to either side of the crease it goes, slowly. */
const GROOVE = 0.024, GROOVE_MM = 0.55, WANDER_MM = 0.35;
/** How high the knots beside it stand, against the thickness of the board, and where they are highest, mm from the crease. */
const SWELL = 0.22, SWELL_MM = 0.6;
/** They are worked out every so many mm along the fold, and how softly each of them begins and ends, mm (1 SD). */
const KNOT_STEP = 0.1, KNOT_SOFT = 0.5;
/** One tuft and one crack at the most in so many mm of the fold. */
const TUFT_MM = 0.8, CRACK_MM = 2.1;
/** A tuft stands up here and there only: as many as may be, in a row down a standing card, they were a string of pale beads. */
const TUFTS = 0.45;
/** How much of the fold shows its broken fibres, at the least and more where it is worn: a faint trace that comes and goes (matter/crease.ts shows little of it
 *  near a half), no line from end to end. */
const TRACE = 0.49, TRACE_WORN = 0.24;
/** Inside a fold the fibres are only crushed (matter/crease.ts: 0), outside they are torn (1). Opened again the inside is pulled apart too. */
const PULLED = 0.8;

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
/** Card of 0.35 mm and more: 1; the thinnest paper: 0. Thick board breaks in few crude places, thin paper hardly at all. */
const board = (t: number): number => clamp((t - 0.08) / 0.27);

/**
 * How worn the fold is at `y` mm along it (0 down to -`long`), 0..1: most at its two ends, which open first and are bumped, and where it was pressed;
 * a stretch nobody pressed broke few fibres.
 */
export function wornAt(shape: FoldShape, fold: FoldKind, long: number): (y: number) => number {
  // (foldLine.ts counts down the fold of a card that opens at the side, and to the right along one at the top)
  const way = fold === 'side' ? -1 : 1;
  return (y) => {
    const end = Math.exp(-Math.max(0, Math.min(-y, long + y)) / 5), slow = 0.5 + 0.9 * fbm2D(y, 0.5, shape.seed ^ 77, 13, 2);
    return clamp((0.12 + 0.62 * clamp(slow) + 0.5 * end) * Math.max(0.15, Math.min(1, 2 - shape.soft(way * (y + long / 2)))));
  };
}

/**
 * How far a card that was opened and laid down stays from flat, radians: 1.3 to 4.3 degrees. The fold wants to keep more (yields.ts), the weight of the
 * board and the hand that smoothed it leave a small part of that; more in thick board, and no two cards the same. On photos of real opened cards in
 * ordinary light one half is 3 to 10 % darker than the other; here a degree makes about 2.4 % by a window.
 */
export const staysOpen = (shape: FoldShape, t: number): number => (0.05 + 0.115 * (0.55 * hash2(shape.seed & 0xffff, 5, 9091) + 0.45 * board(t))) * YIELD.stays(Math.PI);

/** The real height of it, for the pages of a card `t` mm thick whose fold is `long` mm. */
export function foldMark(shape: FoldShape, fold: FoldKind, long: number, t: number, soft = false): FoldMark {
  const worn = wornAt(shape, fold, long), deep = Math.min(GROOVE, 0.3 * t), { seed } = shape, less = 0.35 + 0.65 * shape.wear, crude = less * (0.3 + 0.7 * board(t));
  const turn = (TURN_MM + TURN_PER_MM * t) * shape.width, bow = BOW * (0.5 + 0.5 * board(t));
  const line = (y: number): number => WANDER_MM * less * 2 * (fbm2D(y, 0, seed ^ 19, 24, 1) + 0.35 * fbm2D(y, 0, seed ^ 23, 8, 1));
  /** What tore, one after the other along the fold: `x` mm across it, + on the resting half. */
  const torn = (y: number, x: number): number => {
    let z = 0;
    for (let k = Math.floor(y / TUFT_MM) - 1, e = k + 2; k <= e; k++) {
      const h = (n: number): number => hash2(k, n, seed ^ 401), y0 = (k + h(1)) * TUFT_MM;
      if (h(0) > (soft ? TUFTS : 1.3) * crude * worn(y0)) continue;
      const r = 0.08 + 0.08 * h(2), dx = (x - line(y0) - 0.9 * (h(3) - 0.5)) / r, dy = (y - y0) / (r * (1 + 1.6 * h(4)));
      z += (0.035 + 0.055 * h(5)) * Math.exp(-dx * dx - dy * dy);
    }
    for (let k = Math.floor(y / CRACK_MM) - 1, e = k + 2; k <= e; k++) {
      const h = (n: number): number => hash2(k, n, seed ^ 607), y0 = (k + h(1)) * CRACK_MM;
      if (h(0) > 1.1 * crude * worn(y0)) continue;
      // (a little askew to the fold, as the fibres lie. No knife made it: it runs from fibre to fibre, wide where they gave way and closed where one still
      //  bridges it, and its ends fray)
      const far = y - y0, dy = far / ((0.14 + 0.3 * h(2)) * (0.65 + 0.5 * shape.wear)), end = Math.min(1, Math.abs(dy)) ** 2;
      if (Math.abs(dy) > 2.2) continue;
      const gave = Math.min(1, Math.max(0, 0.62 + 1.5 * fbm2D(y, k, seed ^ 617, 0.3, 1))), way = x - line(y0) - 0.25 * (h(3) - 0.5) - 0.6 * (h(4) - 0.5) * far - 0.2 * fbm2D(y, k, seed ^ 613, 0.45, 2);
      for (const side of [-1, 1]) z -= 0.12 * t * gave * Math.exp(-(((way - side * 0.07 * end) / (0.045 + 0.05 * gave)) ** 2) - dy * dy);
    }
    return z;
  };
  // How high the knots are along either half (0..1), and how far off the crease. Each comes up and goes down over a mm or so and is level nowhere: cut off
  // within a quarter of a mm they stood along the fold of an opened card as a row of small square blocks.
  const knots = ([0, 1] as const).map((side) => {
    const n = Math.ceil(long / KNOT_STEP) + 2, pad = Math.ceil((2.5 * KNOT_SOFT) / KNOT_STEP), raw = Float32Array.from({ length: n + 2 * pad }, (_, i) => {
      const y = (pad - i) * KNOT_STEP, one = fbm2D(y, 7 * side, seed ^ 31, 2.3, 2) + 0.6 * fbm2D(y, 7 * side, seed ^ 47, 9, 1) - 0.12;
      return one > 0 ? Math.min(1, 4 * one) * (0.75 + 0.7 * fbm2D(y, 5 + 7 * side, seed ^ 61, 1.9, 1)) : 0;
    });
    const share = Array.from({ length: 2 * pad + 1 }, (_, i) => Math.exp(-((((i - pad) * KNOT_STEP) / KNOT_SOFT) ** 2) / 2)), all = share.reduce((a, b) => a + b, 0);
    const up = Float32Array.from({ length: n }, (_, i) => share.reduce((v, w, k) => v + w * raw[i + k], 0) / all);
    // (narrow where it begins)
    return { up, off: Float32Array.from(up, (v, i) => SWELL_MM * (0.7 + 0.35 * Math.min(1, v)) * (1 + 0.5 * fbm2D(-i * KNOT_STEP, 3 + 7 * side, seed ^ 53, 4, 1))) };
  });
  return {
    turn,
    soft,
    inside(side, y, s) {
      if (s > 4 * SWELL_MM) return 0;
      const x = side ? s : -s;
      // (deep where it was pressed, hardly there in between: there one sees the round of the board)
      let z = -deep * Math.max(0.1, 0.3 + 0.6 * worn(y) + 0.6 * fbm2D(y, 0, seed ^ 11, 9, 2)) * Math.exp(-(((x - line(y)) / GROOVE_MM) ** 2));
      if (s < 0.9) z += torn(y, x);
      // (each half has its own, and it is not everywhere equally near; on the crease itself there is none, so both halves agree there)
      const k = (Math.min(long, Math.max(0, -y)) / KNOT_STEP), i = Math.min(Math.floor(k), knots[0].up.length - 2), { up, off } = knots[side], high = up[i] + (up[i + 1] - up[i]) * (k - i);
      if (high > 1e-3) {
        const q = s / (off[i] + (off[i + 1] - off[i]) * (k - i));
        z += SWELL * t * less * high * q * q * Math.exp(1 - q * q);
      }
      return Math.max(-0.33 * t, z);
    },
    valley(half, y, s) {
      const come = 1 - Math.exp(-s / turn);
      let z = bow * (BOW_MM * (1 - Math.exp(-s / BOW_MM)) - turn * come);
      for (const [high, off, wave] of UNEVEN) if (s < 9 * off) {
        const q = s / off;
        z += high * less * 2 * fbm2D(y, 40 * half, seed ^ 91 ^ wave, wave, 2) * q * Math.exp(1 - q) * come;
      }
      return z;
    },
  };
}

/** Over so many mm from the fold the picture of a page is drawn out to the crease. */
const PULL_MM = 12;
/** How far the crease lies beyond the page's own edge there, mm (it is scored by hand: up to 2 mm beside the middle, and askew). */
const beyond = (b: Book, page: PageId, x: number, y: number): number => Math.max(0, runOut(b, page, x, y, b.crease) - fromFold(b, page, x, y));
const shifted = (b: Book, page: PageId, x: number, y: number, by: number): [number, number] =>
  b.fold === 'side' ? [page === 'inside-left' || page === 'back' ? x - by : x + by, y] : [x, page === 'inside-left' ? y + by : y - by];
/**
 * The spot of its picture that a page shows at x, y (page mm, y up). Where the crease lies beyond the edge of the page there was no picture left for
 * the last 2 mm: its last dots were smeared to the crease, and the line of broken fibres never got there.
 */
export function onPicture(b: Book, page: PageId, x: number, y: number): [number, number] {
  const s = fromFold(b, page, x, y), more = beyond(b, page, x, y);
  return s >= PULL_MM || !more ? [x, y] : shifted(b, page, x, y, Math.max(0, ((s + more) * PULL_MM) / (PULL_MM + more)) - s);
}
/** The other way round: where the paper is that shows this spot of the picture. */
export function onPaper(b: Book, page: PageId, x: number, y: number): [number, number] {
  const s = fromFold(b, page, x, y), more = beyond(b, page, x, y);
  return s >= PULL_MM || !more ? [x, y] : shifted(b, page, x, y, (s * (PULL_MM + more)) / PULL_MM - more - s);
}

/** Where the fold broke the fibres of an inside page, in the form of kinks.ts creasesOf: this side is the inside of the bend. `more`: of them in a dark sheet, creases.ts moreOpened. */
export function foldCreases(b: Book, page: PageId, shape: FoldShape, more = 1): Creases {
  const { W, H } = b, width = Math.max(2, Math.ceil(W / TEXEL_MM)), height = Math.max(2, Math.ceil(H / TEXEL_MM)), data = new Uint8Array(4 * width * height), worn = wornAt(shape, b.fold, bookSize(b).Hc), broken = YIELD.broken(Math.PI);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const [x, y] = onPaper(b, page, ((i + 0.5) * W) / width, (-(j + 0.5) * H) / height), d = runOut(b, page, x, y, b.crease), o = 4 * (j * width + i), red = clamp((RED_MM[1] - Math.abs(d)) / (RED_MM[1] - RED_MM[0]));
    data[o] = red ? Math.round(255 * red * Math.min(1, more * broken * ((b.mark?.soft ? TRACE : 0.62) + (b.mark?.soft ? TRACE_WORN : 0.38) * worn(alongFold(b, page, x, y))))) : 0;
    data[o + 1] = Math.round(255 * PULLED);
    data[o + 3] = Math.min(255, Math.max(0, Math.round(127.5 + (127.5 * d) / FAR_MM)));
  }
  return { width, height, data, opened: true };
}
