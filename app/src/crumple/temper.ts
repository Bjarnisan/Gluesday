/**
 * What makes one crumpled sheet unlike another. Real ones differ in how hard they were pressed, where they were taken hold of, whether they had been
 * folded or pinched before, and how well they were smoothed: from small facets all over to a few folds in broad soft waves. All of it by the seed. Pure.
 */
import { mulberry, type Fold } from './sim';

/** Pressed once, lightly: a few long folds and broad soft waves. The usual ball. Crushed hard, again and again: small facets all over. (bends sharper than 0.68 rad: 1.6, 3.5 and 7 cm on every cm2) */
export const KINDS = ['light', 'usual', 'crushed'] as const;
/** How often each comes up. */
export const SHARE = [0.3, 0.4, 0.3];
export interface Temper {
  kind: (typeof KINDS)[number];
  /** How soon the paper gives way (share of the angle that it stands), how fast (sim.ts plastic), how deep the first grab digs, and the size of its folds (share of the mesh's step). */
  stands: number;
  gives: number;
  grab: number;
  size: number;
  /** Where the sheet bulges most at the first grab, as a share of its half sides: the folds run together there. */
  bulge: [number, number];
  /** How uneven the insides of the hands are, how many finger tips dig into the ball at every later press, and how far in a step (mm). */
  rough: number;
  nips: number;
  dig: number;
  /** How much room the hands leave the ball at the last two presses, as a share of the usual: with this many folds it would end far smaller than the others. */
  room: number;
  /** How much of a crease the paper keeps once it is opened, and how soft a bend it forgets altogether (rad): hardly smoothed, or well. */
  keep: number;
  dead: number;
  /** Broad waves that stay: how high about, and how long (mm). */
  wave: number;
  long: number;
  /** Long folds, sharper than the rest: towards the printed side (1) or away from it (-1), and how sharply they are pressed (rad). */
  folds: (Fold & { up: number; bend: number })[];
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function temperOf(seed: number, w: number, h: number): Temper {
  const r = mulberry((seed ^ 0x9e3779) >>> 0), big = Math.sqrt((w * h) / (127 * 177.8));
  const pick = r(), kind = pick < SHARE[0] ? 0 : pick < SHARE[0] + SHARE[1] ? 1 : 2;
  const bulge: [number, number] = [(r() - 0.5) * 0.7, (r() - 0.5) * 0.7];
  const count = kind ? Math.floor(r() ** 1.3 * 4) : 2 + Math.floor(r() * 3), folds: Temper['folds'] = [];
  for (let tries = 0; folds.length < count && tries < 40; tries++) {
    // (mostly along the sheet or across it, as one folds paper, and never quite; not always all the way)
    const a = (Math.floor(r() * 2) * Math.PI) / 2 + (r() - 0.5) * (r() < 0.6 ? 0.25 : 1.5), dx = Math.cos(a), dy = Math.sin(a);
    const x = (r() - 0.5) * 0.75 * w, y = (r() - 0.5) * 0.75 * h, reach = Math.hypot(w, h), short = r() < 0.6;
    const f = { x, y, dx, dy, bow: ((r() - 0.5) * 5e-4) / big, from: short && r() < 0.5 ? -(12 + 30 * r()) * big : -reach, to: short ? (18 + 40 * r()) * big : reach, up: r() < 0.5 ? 1 : -1, bend: 2 + 0.6 * r() };
    // (two that ran side by side made a pleat like a strip of tape)
    const apart = (g: Fold) => Math.min(Math.abs((x - g.x) * g.dy - (y - g.y) * g.dx), Math.abs((x - g.x) * dy - (y - g.y) * dx));
    if (folds.every((g) => Math.abs(g.dx * dy - g.dy * dx) > 0.5 || apart(g) > 26 * big)) folds.push(f);
  }
  const s = Math.sqrt(big), some = r(), more = r();
  const long = (34 + 40 * r()) * s;
  // (set by eye beside four real sheets: brown packing paper, white paper, blue print, orange tissue)
  const by: Omit<Temper, 'kind' | 'bulge' | 'long' | 'folds'>[] = [
    { stands: 2, gives: 0.05, grab: 0.8, size: 1.1, rough: 0.2, nips: 0, dig: 0, room: 1, keep: 0.5, dead: 0.35, wave: mix(2, 4.5, some) * s },
    { stands: 1, gives: 0.07, grab: 1, size: 1, rough: mix(0.2, 0.5, some), nips: Math.round(mix(1, 7, more)), dig: 0.4, room: 1, keep: mix(0.72, 0.56, more), dead: mix(0.08, 0.2, some), wave: mix(0.3, 2.5, r()) * s },
    { stands: 0.65, gives: 0.1, grab: 1.2, size: 0.93, rough: mix(0.4, 0.65, some), nips: Math.round(mix(8, 12, more)), dig: 0.42, room: 1.12, keep: 0.8, dead: 0.04, wave: mix(0, 0.8, r()) * s },
  ];
  return { kind: KINDS[kind], bulge, long, folds, ...by[kind] };
}
/**
 * The same hands on another paper (feel.ts). Thick paper gives later and in fewer places, has wide facets, and keeps standing in broad
 * waves; thin paper lies flatter and is pinched less.
 */
export function temperFor(t: Temper, feel: number | undefined): Temper {
  if (!feel) return t;
  const thin = Math.max(0, feel), thick = Math.max(0, -feel);
  return {
    ...t,
    stands: t.stands * (1 + 0.8 * thick),
    size: t.size * (1 + 0.55 * thick),
    nips: Math.round(t.nips * (1 - 0.6 * thin) * (1 - 0.8 * thick)),
    grab: t.grab * (1 - 0.2 * thick),
    wave: t.wave * (1 - 0.3 * thin) + (2.5 + 1.2 * t.wave) * thick,
    long: t.long * (1 + 0.5 * thick),
  };
}
/** How high the broad waves lift every point of a sheet (mm, from 0): three of them, each its own way. */
export function wavesOf({ wave, long }: Temper, seed: number, mat: ArrayLike<number>): Float32Array {
  const r = mulberry(seed + 77), z = new Float32Array(mat.length / 2);
  for (let k = 0; k < 3; k++) {
    const a = r() * Math.PI, q = (2 * Math.PI) / (long * (0.75 + 0.6 * r())), at = 6.2832 * r();
    for (let i = 0; i < z.length; i++) z[i] += 0.36 * wave * Math.sin(q * (Math.cos(a) * mat[i * 2] + Math.sin(a) * mat[i * 2 + 1]) + at);
  }
  const low = z.reduce((p, v) => Math.min(p, v), Infinity);
  return z.map((v) => v - low);
}