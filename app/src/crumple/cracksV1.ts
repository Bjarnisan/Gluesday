/**
 * How version 1.0.0 cracked the print of a crumpled sheet. Cracks are not saved, only the sheet is: a card that was crumpled then has to be
 * drawn with this for ever, or it would look different one day (format.ts `ruled`). Do not improve it; what is drawn today is in cracks.ts.
 */
import type { Bit, Torn } from './cracks';
import { mulberry } from './sim';

/** Half widths (mm) of a crack in a crease that is hardly bent, and in the sharpest. Below 0: too fine for the map, it only shows as a paler line (`FAINT_MM`). */
const THIN = -0.03, WIDE = 0.095;
const halfOf = (harm: number): number => THIN + (WIDE - THIN) * harm ** 1.6;
/** ... and back: how badly the print suffered where the nearest crack is `d` mm away (0: there is none). */
export const harmAt = (d: number): number => (d > -THIN + 0.03 ? 0 : Math.min(1, Math.max(0.08, (-d - THIN) / (WIDE - THIN)) ** (1 / 1.6)));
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
