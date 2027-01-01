/**
 * A pom-pom (pompom.ts) painted for the everyday view: its soft heart, fibre by fibre from the lowest up, and over it the strips of film
 * where they really stand, each as wide as it is seen from above. With the height of all of it, so that the view's own lamps light it and it
 * throws a round shadow with a spiky rim. In 3D paper and in a photo the same ball is a body (three/scene3d/pom.ts, raytrace/shape/pom.ts).
 */
import { Canvas, clamp, hexRgb, noise, rng, type Rgb, type Sprite } from './canvas';
import type { CraftSpec } from './model';
import { cross, pomFibres, pomFire, pomForm, pomStrips, singed, toneOf, unit, type PomLook, type V3 } from './pompom';

/** What a ball is made of, from the spec every craft thing is built by. */
export const pomLookOf = (it: Pick<CraftSpec, 'sizeMm' | 'seed' | 'skill' | 'pom' | 'fire'>): PomLook => ({ sizeMm: it.sizeMm, seed: it.seed, slop: 1 - it.skill, tinsel: it.pom !== 'fluffy', ...(it.fire ? { fire: pomFire(it.fire.map, it.fire.pxPerMm, it.sizeMm) } : {}) });

/** A thing glued on the ball sinks in among the strips: they hold it up no higher than this over the heart, share of the ball's size. */
const HOLDS = 0.02;
/** No more fibres than this are painted (a larger ball has them so much wider), and of a long one only so much, mm: the rest lies under others. */
const MOST = 17000, SHOWS = 2.4;

/** What a film of this colour flashes: its own dye, next to no white in a deep one (on the real red ball a handful of white sparks in all). */
export function flashOf(c: Rgb): Rgb {
  const most = Math.max(c[0], c[1], c[2], 0.01), dyed = (most - Math.min(c[0], c[1], c[2])) / most, white = 0.7 - 0.64 * dyed;
  return [0, 1, 2].map((k) => (c[k] / most) * (1 - white) + white) as Rgb;
}

export function pomSprite(it: CraftSpec, ppm: number, fine: number, glue: (cv: Canvas, x: number, y: number, r: number, slop: number, seed: number) => void): Sprite {
  const look = pomLookOf(it), form = pomForm(look), { R, core } = form, burnt = singed(look, form), mid = burnt?.mid ?? form.mid, base = hexRgb(it.color), strips = pomStrips(look, form);
  let reach = R * 1.12;
  for (const s of strips) for (const p of s.line) reach = Math.max(reach, Math.abs(p[0]), Math.abs(p[1]));
  const half = Math.ceil((reach + 1) * ppm), cv = new Canvas(-half, -half, 2 * half, 2 * half, ppm);
  cv.fine = fine;
  // (glue that came out from under it is mostly hidden by the ball: only a careless hand uses so much that it shows beside it)
  glue(cv, half + mid[0] * ppm * 0.4, half + mid[1] * ppm * 0.4, core * (0.6 + 0.42 * look.slop) * ppm, look.slop, it.seed + 90);

  // the heart: a ball with a soft dented skin, a little smaller than its fur: the rim one sees is made of fibres (it hides the film only where it is dense: its rim is thin, and strips come out through that)
  const skin = look.tinsel ? 0.96 : 0.9, wave = Math.max(2.6, core / 3);
  // (burnt: where on the whole ball a spot was that is now here, and how far all of it there has drawn in)
  const was = (x: number, y: number): readonly [number, number, number] => {
    if (!burnt) return [x, y, 1];
    let k = burnt.k(x, y);
    for (let i = 0; i < 4; i++) k = burnt.k(mid[0] + (x - mid[0]) / k, mid[1] + (y - mid[1]) / k);
    return [mid[0] + (x - mid[0]) / k, mid[1] + (y - mid[1]) / k, k];
  };
  const topAt = (X: number, Y: number): number => {
    const [x, y, k] = was(X, Y), q = Math.hypot(x - mid[0], y - mid[1]) / (skin * core - Math.min(0.8, 0.2 * core));
    return q >= 1 ? 0 : mid[2] + k * core * Math.sqrt(1 - q * q);
  };
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) {
    const [X, Y, k] = was((x + 0.5 - half) / ppm, (y + 0.5 - half) / ppm), dx = (X - mid[0]) / core, dy = (Y - mid[1]) / core, wob = 0.03 * noise(X / wave, Y / wave, it.seed + 3), q = Math.hypot(dx, dy) * (1 + wob);
    const a = clamp((skin - q) * core * 1.5);
    if (a <= 0) continue;
    const i = y * cv.w + x, up = Math.sqrt(Math.max(0, 1 - q * q)), deep = 0.72 + 0.16 * Math.min(...base) + 0.12 * noise(X / 1.7, Y / 1.7, it.seed + 5), left = burnt ? toneOf(1 - 0.54 * burnt.char(X, Y)) : 1;
    cv.put(i, a, base.map((c) => left * deep * c ** 1.12) as Rgb, mid[2] + k * core * up, { gloss: 0, rough: 0.9, occ: 0.6 + 0.4 * up, wrap: 0.75, op: 1, bot: Math.max(0, mid[2] - k * core * up) });
    cv.top[i] = mid[2] + k * core * up * 0.97;
    cv.nx[i] = cv.sx[i] = clamp(dx, -1, 1) * 0.86;
    cv.ny[i] = cv.sy[i] = clamp(dy, -1, 1) * 0.86;
    cv.nz[i] = Math.sqrt(Math.max(0.12, 1 - cv.nx[i] ** 2 - cv.ny[i] ** 2));
  }

  /** A straight bit from a to b (mm, z up), `w` px across at each end. */
  const bar = (a: V3, b: V3, wa: number, wb: number, paint: (i: number, cov: number, u: number) => void): void => {
    const ax = a[0] * ppm + half, ay = a[1] * ppm + half, bx = b[0] * ppm + half, by = b[1] * ppm + half, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-6, pad = Math.max(wa, wb) / 2 + 1;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - pad)); y <= Math.min(cv.h - 1, Math.max(ay, by) + pad); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - pad)); x <= Math.min(cv.w - 1, Math.max(ax, bx) + pad); x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, u = clamp((px * dx + py * dy) / l2), w = wa + (wb - wa) * u;
      // (thinner than a dot: a dot wide and as much fainter)
      const cov = clamp(Math.max(w, 1) / 2 + 0.5 - Math.hypot(px - dx * u, py - dy * u)) * Math.min(1, w);
      if (cov > 0.01) paint(y * cv.w + x, cov, u);
    }
  };

  // its fibres, the lowest first: those of the upper half are all one sees
  const dense = look.tinsel ? 11 : 15, fewer = Math.min(1, MOST / (4 * Math.PI * core * core * dense)), wider = 1 / Math.sqrt(fewer);
  const fibres = [...pomFibres(look, dense * fewer, form)].filter((f) => f.c[2] > mid[2] - 0.35 * core).sort((a, b) => a.c[2] - b.c[2]);
  for (const f of fibres) {
    const out = Math.hypot(f.c[0] - mid[0], f.c[1] - mid[1]) / core, tip = (f.c[2] - mid[2]) / core;
    const l = Math.hypot(f.a[0] - f.b[0], f.a[1] - f.b[1], f.a[2] - f.b[2]), s = Math.min(1, SHOWS / (l || 1)), a = f.b.map((v, k) => v + (f.a[k] - v) * s) as V3;
    for (const [p, q, wa, wb, from] of [[a, f.b, 0.085, 0.075, 0], [f.b, f.c, 0.075, 0.03, 0.5]] as const) bar(p, q, wa * wider * ppm, wb * wider * ppm, (i, cov, u) => {
      // (deep down among the others it is dark; its end is out in the light, and a little of that comes through it)
      const at = from + 0.5 * u, v = toneOf(f.tone) * (0.74 + 0.36 * at + 0.1 * Math.min(...base)), pale = 0.05 * at * at * (burnt ? Math.min(1, toneOf(f.tone)) : 1);
      cv.put(i, cov * (f.stray ? 0.45 : 0.75), base.map((c) => clamp(c * v + pale * (0.15 + 0.5 * c))) as Rgb, 0, { gloss: 0, rough: 0.9, occ: 0.62 + 0.3 * at + 0.08 * tip, wrap: 0.75, op: f.stray || out > 0.97 ? 0.5 : 1 });
      if (cv.top[i] === 0) { cv.top[i] = p[2] + (q[2] - p[2]) * u; cv.bot[i] = Math.max(0, cv.top[i] - 0.5); }
    });
  }

  // the film
  const glint = rng(it.seed + 73), flash = flashOf(base);
  const bits = strips.flatMap((s) => s.line.slice(1).map((b, k) => {
    const a = s.line[k], run = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), n = unit(cross(s.across[k], run)), flat = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, w = s.across[k];
    // (film is never quite edge-on for all its length: it winds a little)
    const seen = Math.max(0.45, Math.abs(w[0] * (b[1] - a[1]) - w[1] * (b[0] - a[0])) / flat) * s.wide;
    // (creased by the winding: what it mirrors has little to do with its neighbour)
    const r = 0.5 * Math.sqrt(glint()), q = 6.2832 * glint(), up = n[2] < 0 ? -1 : 1;
    return { a, b, seen, tone: s.tone, lot: glint(), sx: n[0] * up * 0.55 + r * Math.cos(q), sy: n[1] * up * 0.55 + r * Math.sin(q), z: (a[2] + b[2]) / 2 };
  })).filter((s) => s.b[2] > 0.3).sort((a, b) => a.z - b.z);
  for (const s of bits) {
    const l = Math.max(1, Math.hypot(s.sx, s.sy) / 0.94), sx = s.sx / l, sy = s.sy / l, high = clamp((s.z - 0.2 * R) / (1.4 * R)), dim = s.lot < 0.14 ? 1.1 : s.lot < 0.5 ? 0.84 : 0.62, c = s.lot < 0.14 ? flash : base;
    const col: Rgb = [0, 1, 2].map((k) => clamp(c[k] * dim * toneOf(s.tone))) as Rgb;
    bar(s.a, s.b, s.seen * ppm, s.seen * ppm, (i, cov, u) => {
      const z = s.a[2] + (s.b[2] - s.a[2]) * u, x = (i % cv.w) + 0.5 - half, y = Math.floor(i / cv.w) + 0.5 - half, heart = topAt(x / ppm, y / ppm);
      // (what is under the heart's skin is not seen)
      if (heart && z < heart - 0.02 * core) return;
      const was = cv.top[i];
      cv.put(i, cov, col, 0, { gloss: 0.56, rough: s.lot < 0.14 ? 0.12 : 0.2, occ: 0.55 + 0.45 * high, wrap: 0.6, op: 0.9 });
      if (cov < 0.35) return;
      if (heart) cv.top[i] = Math.max(was, Math.min(z, heart + HOLDS * look.sizeMm));
      else { cv.top[i] = Math.max(was, z); cv.bot[i] = was ? Math.min(cv.bot[i], Math.max(0, z - 0.5)) : Math.max(0, z - 0.5); }
      cv.nx[i] = sx * 0.55;
      cv.ny[i] = sy * 0.55;
      cv.nz[i] = Math.sqrt(Math.max(0.1, 1 - cv.nx[i] ** 2 - cv.ny[i] ** 2));
      cv.sx[i] = sx;
      cv.sy[i] = sy;
    });
  }
  return cv.sprite(false);
}
