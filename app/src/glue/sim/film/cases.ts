/**
 * Extra cases of the film experiment, NOT part of the shared bench (bench.ts is left as it is): things the bench has no
 * case for and that this approach is asked to show.
 */
import { handFrom, type GlueCase } from '../bench';

/** One dab: a squeeze without moving. The real photos are mostly of these (9-12 mm across, 2-4 mm high). */
export const DAB: GlueCase = {
  name: 'dab',
  what: 'One squeeze without moving, then the gun is lifted away',
  w: 24, h: 24,
  hand: handFrom([{ t: 0, x: 12, y: 12, z: 2, trigger: 0 }, { t: 0.1, trigger: 0.7 }, { t: 0.7, trigger: 0.7 }, { t: 0.76, trigger: 0 }, { t: 1.6, z: 2 }, { t: 2, z: 20 }]),
};

/** A bead 3 mm inside the edge of a piece that is then pressed on: the glue comes out along the edge. */
export const PRESS_EDGE: GlueCase & { pressArea: (x: number, y: number) => boolean } = {
  name: 'press-edge',
  what: 'A line 3 mm inside the edge of a piece (the piece covers y < 17), pressed on two seconds later: squeeze-out',
  w: 56, h: 30,
  hand: handFrom([{ t: 0, x: 10, y: 14 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 10 }, { t: 2.2, x: 44, trigger: 0.6 }, { t: 2.25, trigger: 0 }, { t: 2.6, x: 46, z: 20 }]),
  press: { t: 4.6, over: 0.8, gap: 0.3 },
  pressArea: (_x, y) => y < 17,
};

/** A second line across a first one that has had 25 seconds to set: does it join, or lie on top? */
export const CROSS_COLD: GlueCase = {
  name: 'cross-cold',
  what: 'A line, 25 s wait, then a second line across it',
  w: 50, h: 40,
  hand: handFrom([
    { t: 0, x: 8, y: 20 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 8 }, { t: 2, x: 40, trigger: 0.6 }, { t: 2.05, trigger: 0 }, { t: 2.4, x: 42, z: 20 },
    { t: 27, x: 25, y: 6, z: 20 }, { t: 27.3, z: 1.5 }, { t: 27.4, trigger: 0.6 }, { t: 27.7, y: 6 }, { t: 29, y: 33, trigger: 0.6 }, { t: 29.05, trigger: 0 }, { t: 29.4, y: 35, z: 20 },
  ]),
};

/** The same, the second line straight after the first: both still molten. */
export const CROSS_HOT: GlueCase = {
  name: 'cross-hot',
  what: 'A line and at once a second line across it',
  w: 50, h: 40,
  hand: handFrom([
    { t: 0, x: 8, y: 20 }, { t: 0.1, trigger: 0.6 }, { t: 0.4, x: 8 }, { t: 2, x: 40, trigger: 0.6 }, { t: 2.05, trigger: 0 }, { t: 2.4, x: 42, z: 20 },
    { t: 3, x: 25, y: 6, z: 20 }, { t: 3.3, z: 1.5 }, { t: 3.4, trigger: 0.6 }, { t: 3.7, y: 6 }, { t: 5, y: 33, trigger: 0.6 }, { t: 5.05, trigger: 0 }, { t: 5.4, y: 35, z: 20 },
  ]),
};

export const EXTRA_CASES: GlueCase[] = [DAB, PRESS_EDGE, CROSS_COLD, CROSS_HOT];
