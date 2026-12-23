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
export type Bit = [number, number, number, number, number, number];

/** Print suffers from this bend on (rad, in the ball) and is broken all along at the second; bent inwards it is crushed: less to see. */
const FROM = 0.68, FULL = 2.45, INWARDS = 0.65;
export const harmOf = (bend: number): number => Math.min(1, Math.max(0, (Math.abs(bend) - FROM) / (FULL - FROM))) * (bend > 0 ? 1 : INWARDS);

/** Half widths (mm) of a crack in a crease that is hardly bent, and in the sharpest. Below 0: too fine for the map, it only shows as a paler line (`FAINT_MM`). */
const THIN = -0.05, WIDE = 0.085;
const halfOf = (harm: number): number => THIN + (WIDE - THIN) * harm ** 1.6;
/** From so far outside a crack to so far inside it the bare paper comes through, mm. */
export const FAINT_MM = 0.07;
/** The rim of a crack is chipped: so many mm in and out, over bits of 0.15 mm and of 0.6 mm. */
export const CHIPS = [0.08, 0.06];
const STEP_MM = 0.3;
/** Paper gives way along its long folds and spares the short sides of a facet: a crease shorter than the first (mm) breaks its print hardly at all, from the second on fully. */
const SHORT_MM = 3, LONG_MM = 22, SPARED = 0.3;
/** The more folds, the less each one has to give: with more harm than this on the sheet (mm of the sharpest crease on every mm2) only the worst still break fully. Without it
 *  thin paper that was crushed had 3.3 cm of white on every cm2; real print stays under 2. */
const LOAD = 0.21;
/** No two are alike: a crease has from so much to so much of what its bend would do. */
const LUCK = [0.45, 1.3];
/** How far a crack runs beside its crease, mm. */
const STRAY_MM = 0.05;
/** Where so much line runs already (mm in a square of so many mm), no more is added: the sheet gives way there along the folds it has. */
const CROWD = 3.4, CROWD_MM = 2.5;
/** Twigs per mm of the sharpest crease, and how long they are: long and faint, not thorns. */
const TWIGS = 0.045, TWIG_MM = [2, 9];
/** Half width of such a hair where it begins, mm (see THIN), and how much it loses to its end. */
const HAIR = [-0.04, 0.005], TAPER = 0.03;
/** Where folds meet the paper was bent every way at once and the print flaked off: at most such places next to nothing, at a few a ragged patch, drawn out along the sharpest fold.
 *  How far it reaches along that one (half, mm; the exponent makes the large ones rare), how wide it is against that, how many flakes per mm2, and half their size (mm). */
const SPLASH_MM = [0.12, 2.6], RARE = 5, SLIM = [0.16, 0.4], FLAKES = 17, FLAKE_MM = [0.02, 0.17];
/** Between the bold lines a web of hairs so faint that one hardly sees them: so many per mm of crease, so far beside it, how long, and half their width (mm: far too fine for the map). */
const WEB = 0.3, WEB_FAR_MM = 4, WEB_MM = [1.5, 9], WEB_HALF = [-0.058, -0.03];
/** Loose specks of bare paper beside a crack: so many per mm of the worst, so far from it, and half their size (mm): most a mere grain, a few a ragged flake. */
const SPECKS = 5, SPECK_FAR_MM = 1.8, SPECK_MM = [-0.045, 0.06];
/** And so many on every mm2 anywhere, all of them faint. Real blue print, at 4.4 texels per mm: 15 specks on a cm2 within 2 mm of a crack, 12 farther off; two in three of them send back less than
 *  a tenth of what bare paper does, and hardly any more than four tenths. */
const STREWN = 0.17, STREWN_MM = [-0.052, -0.005];

/** A slow and a quick wave along a line, -1..1. */
function waves(rnd: () => number): (s: number) => number {
  const p = [0, 1, 2].map(() => rnd() * 6.2832), f = [1.5 + rnd(), 4 + 2 * rnd(), 11 + 4 * rnd()];
  return (s) => 0.5 * Math.sin(s * f[0] + p[0]) + 0.32 * Math.sin(s * f[1] + p[1]) + 0.12 * Math.sin(s * f[2] + p[2]);
}

const lengthOf = (pts: Torn['pts']): number => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };

/** The cracks of these creases, on a sheet of so many mm2. The same creases give the same cracks. */
export function* cracksAlong(creases: readonly Torn[], seed = 1, area = Infinity): Generator<Bit> {
  const load = creases.reduce((s, { pts, harm }) => s + (lengthOf(pts) * Array.from(harm).reduce((a, b) => a + b, 0)) / Math.max(1, harm.length), 0) / area, spare = Math.max(1, load / LOAD) ** 1.4;
  const rnd = mulberry(seed);
  const mix = ([a, b]: readonly number[], t: number): number => a + (b - a) * t;
  /** A short hair from (x, y) that way: bent once or twice, thin to its end. */
  function* hair(x: number, y: number, a: number, long: number, half: number, turns = 1): Generator<Bit> {
    const n = Math.max(2, Math.round(long / 0.7));
    let turn = (rnd() - 0.5) * 0.5;
    for (let i = 0; i < n; i++) {
      if (rnd() < 0.12) turn = (rnd() - 0.5) * 0.8;
      a += turns * (turn * 0.2 + (rnd() - 0.5) * 0.16);
      const X = x + (Math.cos(a) * long) / n, Y = y + (Math.sin(a) * long) / n;
      yield [x, y, half - TAPER * (i / n), X, Y, half - TAPER * ((i + 1) / n)];
      x = X; y = Y;
    }
  }
  const speck = (x: number, y: number, size: readonly number[]): Bit => { const u = rnd() ** 2.6, half = mix(size, u), a = rnd() * 3.1416, l = 0.06 + 0.3 * u * rnd(); return [x, y, half, x + l * Math.cos(a), y + l * Math.sin(a), half - 0.03 * u]; };
  const crowd = new Map<number, number>();
  const cell = (x: number, y: number): number => Math.floor(x / CROWD_MM) * 8192 + Math.floor(y / CROWD_MM);
  const meet = new Map<string, { x: number; y: number; n: number; harm: number; to: [number, number][] }>(); // (`to`: which way every fold leaves it, and how bad it is)
  for (const { pts, harm: bent } of creases) {
    const m = pts.length;
    if (m < 2) continue;
    const long = lengthOf(pts), u0 = Math.min(1, Math.max(0, (long - SHORT_MM) / (LONG_MM - SHORT_MM))), by = (SPARED + (1 - SPARED) * u0 * (2 - u0)) * mix(LUCK, rnd()), harm = Array.from(bent, (v) => Math.min(1, v * by) ** spare);
    for (let i = 0; i < m; i++) {
      const id = `${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)}`, q = meet.get(id), arms = i && i < m - 1 ? 2 : 1;
      const to = [i - 1, i + 1].filter((k) => k >= 0 && k < m).map((k): [number, number] => [Math.atan2(pts[k][1] - pts[i][1], pts[k][0] - pts[i][0]), harm[i]]);
      if (q) (q.n += arms), (q.harm += harm[i] * arms), q.to.push(...to);
      else meet.set(id, { x: pts[i][0], y: pts[i][1], n: arms, harm: harm[i] * arms, to });
    }
    for (let i = Math.floor((WEB * long) / spare + rnd()); i > 0; i--) {
      const k = Math.floor(rnd() * m), a = rnd() * 6.2832, r = WEB_FAR_MM * Math.sqrt(rnd());
      yield* hair(pts[k][0] + r * Math.cos(a), pts[k][1] + r * Math.sin(a), rnd() * 6.2832, mix(WEB_MM, rnd() ** 2), mix(WEB_HALF, rnd() ** 1.5), 0.25);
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
        if (there && rnd() < SPECKS * STEP_MM * h) { const q = (rnd() < 0.5 ? -1 : 1) * SPECK_FAR_MM * rnd() ** 2; yield speck(x + nx * q, y + ny * q, SPECK_MM); }
        if (there && rnd() < TWIGS * STEP_MM * h * h) yield* hair(x, y, Math.atan2(dy, dx) + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() < 0.5 ? 1 : -1) * (0.45 + 0.8 * rnd()), mix(TWIG_MM, rnd() ** 1.7), mix(HAIR, h * rnd()));
      }
      s += l;
    }
  }
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, n, harm, to } of meet.values()) {
    (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
    if (n < 3) continue;
    const bad = Math.min(1, harm / 3);
    const far = mix(SPLASH_MM, bad * rnd() ** RARE), slim = mix(SLIM, rnd()), a = to.reduce((p, q) => (q[1] > p[1] ? q : p))[0], c = Math.cos(a), s = Math.sin(a), more = rnd() - 0.5;
    const flakes = Math.round(FLAKES * 3.1416 * far * far * slim * (0.7 + 0.6 * rnd())), worst = Math.min(1, 0.25 + 0.75 * far);
    if (flakes > 2) for (let i = flakes; i > 0; i--) {
      // (more to one end than to the other; ragged at its rim, with loose bits outside)
      const u = (rnd() + rnd() + rnd()) / 1.5 - 1 + 0.5 * more, v = ((rnd() + rnd() + rnd()) / 1.5 - 1) * slim, half = mix(FLAKE_MM, worst * rnd() ** 1.4) * (1.25 - 0.8 * Math.abs(u)), b = a + (rnd() - 0.5) * (rnd() < 0.5 ? 3.1 : 0.8), l = 0.05 + 0.4 * rnd() ** 1.5;
      const X = x + far * (u * c - v * s), Y = y + far * (u * s + v * c);
      yield [X, Y, half, X + l * Math.cos(b), Y + l * Math.sin(b), half * 0.4 - 0.01];
    }
  }
  if (meet.size) for (let i = Math.round(STREWN * (x1 - x0) * (y1 - y0)); i > 0; i--) yield speck(mix([x0, x1], rnd()), mix([y0, y1], rnd()), STREWN_MM);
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
