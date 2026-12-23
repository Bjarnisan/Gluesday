/**
 * How print breaks along the creases of a crumpled sheet: a layer of its own, finer than the mesh of the simulation. Along nearly every
 * crease runs a hair of bare paper that wanders, swells and stops; the sharper the bend, the wider and the less broken. A twig
 * branches off it here and there, and where creases meet, where the sheet was bent both ways at once, flakes come off. Pure.
 *
 * Measured on a photo of crumpled dark blue print (some 110 cm2 of it): 1.8 cm of plainly white line on every cm2, 3.1 with the thinner
 * ones, 4.9 with the faintest; half of the lines are under 0.2 mm wide, one in ten over 0.3; they hang together in nets of 6 to 28 mm.
 */
import { mulberry } from './sim';

/** A crease on the sheet (mm, any axes), and how badly the print suffered at each of its points, 0..1. */
export interface Torn {
  pts: ArrayLike<number>[];
  harm: ArrayLike<number>;
}
/** A straight bit of a crack: x, y, half width at either end (mm). */
type Bit = [number, number, number, number, number, number];

/** Print suffers from this bend on (rad, in the ball) and is broken all along at the second; bent inwards it is crushed: less to see. */
const FROM = 0.68, FULL = 2.45, INWARDS = 0.65;
export const harmOf = (bend: number): number => Math.min(1, Math.max(0, (Math.abs(bend) - FROM) / (FULL - FROM))) * (bend > 0 ? 1 : INWARDS);

/** Half widths (mm) of a crack in a crease that is hardly bent, and in the sharpest. Below 0: too fine for the map, it only shows as a paler line (`FAINT_MM`). */
const THIN = -0.03, WIDE = 0.095;
const halfOf = (harm: number): number => THIN + (WIDE - THIN) * harm ** 1.6;
/** ... and back: how badly the print suffered where the nearest crack is `d` mm away (0: there is none). */
export const harmAt = (d: number): number => (d > -THIN + 0.03 ? 0 : Math.min(1, Math.max(0.08, (-d - THIN) / (WIDE - THIN)) ** (1 / 1.6)));
/** From so far outside a crack to so far inside it the bare paper comes through, mm. */
export const FAINT_MM = 0.07;
/** The rim of a crack is chipped: so many mm in and out, over bits of 0.15 mm and of 0.6 mm. */
export const CHIPS = [0.08, 0.06];
const STEP_MM = 0.3;
/** How far a crack runs beside its crease, mm. */
const STRAY_MM = 0.16;
/** Where so much line runs already (mm in a square of so many mm), no more is added: the sheet gives way there along the folds it has. */
const CROWD = 3.6, CROWD_MM = 2.5;
/** Twigs per mm of the sharpest crease, and how long they are: long and faint, not thorns. */
const TWIGS = 0.045, TWIG_MM = [2, 9];
/** Hairs of a star, and how long. */
const STAR = [0, 1.2], RAY_MM = [1, 5];
/** Half width of such a hair where it begins, mm (see THIN), and how much it loses to its end. */
const HAIR = [-0.04, 0.005], TAPER = 0.03;
/** Flakes that came off where creases meet: so many round a meeting point, so far from it, and half their size, mm. */
const FLAKES = 9, FLAKE_FAR_MM = 0.9, FLAKE_MM = [0.02, 0.24];

/** A slow and a quick wave along a line, -1..1. */
function waves(rnd: () => number): (s: number) => number {
  const p = [0, 1, 2].map(() => rnd() * 6.2832), f = [1.5 + rnd(), 4 + 2 * rnd(), 11 + 4 * rnd()];
  return (s) => 0.5 * Math.sin(s * f[0] + p[0]) + 0.32 * Math.sin(s * f[1] + p[1]) + 0.12 * Math.sin(s * f[2] + p[2]);
}

/** The cracks of these creases. The same creases give the same cracks. `hairs`: with what branches off them (not when a sheet that has them already is only folded straight). */
export function* cracksAlong(creases: readonly Torn[], seed = 1, hairs = true): Generator<Bit> {
  const rnd = mulberry(seed);
  const mix = ([a, b]: readonly number[], t: number): number => a + (b - a) * t;
  /** A short hair from (x, y) that way: bent once or twice, thin to its end. */
  function* hair(x: number, y: number, a: number, long: number, half: number): Generator<Bit> {
    const n = Math.max(2, Math.round(long / 0.7));
    let turn = (rnd() - 0.5) * 0.5;
    for (let i = 0; i < n; i++) {
      if (rnd() < 0.12) turn = (rnd() - 0.5) * 0.8;
      a += turn * 0.2 + (rnd() - 0.5) * 0.16;
      const X = x + (Math.cos(a) * long) / n, Y = y + (Math.sin(a) * long) / n;
      yield [x, y, half - TAPER * (i / n), X, Y, half - TAPER * ((i + 1) / n)];
      x = X; y = Y;
    }
  }
  const crowd = new Map<number, number>();
  const cell = (x: number, y: number): number => Math.floor(x / CROWD_MM) * 8192 + Math.floor(y / CROWD_MM);
  const meet = new Map<string, { x: number; y: number; n: number; harm: number }>();
  for (const { pts, harm } of creases) {
    const m = pts.length;
    if (m < 2) continue;
    for (const i of [0, m - 1]) {
      const id = `${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)}`, q = meet.get(id);
      if (q) q.n++, (q.harm = Math.max(q.harm, harm[i]));
      else meet.set(id, { x: pts[i][0], y: pts[i][1], n: 1, harm: harm[i] });
    }
    const side = waves(rnd), swell = waves(rnd), whole = waves(rnd), lost = 0.5 + 0.5 * rnd();
    let s = 0, last: [number, number, number] | null = null;
    for (let i = 0; i + 1 < m; i++) {
      const [ax, ay] = [pts[i][0], pts[i][1]], dx = pts[i + 1][0] - ax, dy = pts[i + 1][1] - ay, l = Math.hypot(dx, dy);
      if (!(l > 1e-6)) continue;
      const parts = Math.max(1, Math.round(l / STEP_MM)), nx = -dy / l, ny = dx / l;
      for (let k = i ? 1 : 0; k <= parts; k++) {
        const u = k / parts, h = harm[i] + (harm[i + 1] - harm[i]) * u, t = s + l * u;
        // (it is whole where the bend was sharp, and comes and goes where it was weak)
        const at = cell(ax + dx * u, ay + dy * u), there = h > 0.02 && 0.5 + 0.5 * whole(0.45 * t) < 0.3 + 1.5 * h * lost && (crowd.get(at) ?? 0) < CROWD * (0.6 + 0.8 * h);
        if (there) crowd.set(at, (crowd.get(at) ?? 0) + l / parts);
        const off = STRAY_MM * side(0.8 * t), x = ax + dx * u + nx * off, y = ay + dy * u + ny * off;
        const half = halfOf(h) + (0.02 + 0.05 * h) * swell(0.9 * t);
        if (there && last) yield [last[0], last[1], last[2], x, y, half];
        last = there ? [x, y, half] : null;
        if (hairs && there && rnd() < TWIGS * STEP_MM * h * h) yield* hair(x, y, Math.atan2(dy, dx) + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() < 0.5 ? 1 : -1) * (0.45 + 0.8 * rnd()), mix(TWIG_MM, rnd() ** 1.7), mix(HAIR, h * rnd()));
      }
      s += l;
    }
  }
  for (const { x, y, n, harm } of meet.values()) {
    if (n < 2 || harm < 0.25) continue;
    const rays = hairs ? Math.round(mix(STAR, rnd()) * harm) : 0, first = rnd() * 6.2832;
    for (let i = 0; i < rays; i++) yield* hair(x, y, first + (i * 6.2832) / rays + (rnd() - 0.5) * 0.9, mix(RAY_MM, rnd() ** 1.7), mix(HAIR, harm * rnd()));
    for (let i = Math.round(FLAKES * harm * harm * (0.3 + 1.1 * rnd())); i > 0; i--) {
      const a = rnd() * 6.2832, r = FLAKE_FAR_MM * (hairs ? 1 : 0.15) * rnd() ** 1.4, half = mix(FLAKE_MM, rnd() ** 3), X = x + r * Math.cos(a), Y = y + r * Math.sin(a), b = rnd() * 3.1416, l = half * (0.4 + 1.8 * rnd());
      yield [X, Y, half, X + l * Math.cos(b), Y + l * Math.sin(b), half * 0.4];
    }
  }
}

/** Distance to the nearest of `bits` (mm; below 0 inside it) for every texel within `reach`, `sx` and `sy` texels per mm. */
export function nearBits(bits: Iterable<Readonly<Bit>>, w: number, h: number, sx: number, sy: number, put: (at: number, d: number, x: number, y: number) => void, reach = 0.7): void {
  for (const [ax, ay, ha, bx, by, hb] of bits) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
    const x1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx) + reach) * sx)), y1 = Math.min(h - 1, Math.ceil((Math.max(ay, by) + reach) * sy));
    for (let y = Math.max(0, Math.floor((Math.min(ay, by) - reach) * sy)); y <= y1; y++)
      for (let x = Math.max(0, Math.floor((Math.min(ax, bx) - reach) * sx)); x <= x1; x++) {
        const px = (x + 0.5) / sx, py = (y + 0.5) / sy, u = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / l2)), d = Math.hypot(px - ax - dx * u, py - ay - dy * u);
        if (d < reach) put(y * w + x, d - (ha + (hb - ha) * u), px, py);
      }
  }
}
