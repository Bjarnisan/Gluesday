/**
 * A pipe cleaner that stands up as a handle (handle.ts), painted for the everyday view as it is seen from straight above: every hair where it
 * really stands, the lowest first, with its height, so that the view's own lamps throw its shadow, which parts from it the higher it goes.
 */
import { Canvas, clamp, hexRgb, rng, type Rgb, type Sprite } from './canvas';
import { handleForm, placeOn, settled, STEP, type HandleLook } from './handle';
import type { CraftSpec } from './model';
import { PITCH_CRISP, squashed, tufted } from './pipe';
import { flashOf } from './pomSprite';
import { add, cross, unit, type V3 } from './pompom';
import { tinselStrips } from './tinsel';

/** Hairs for a mm of wire. */
const HAIRS = 430;

interface Bit { a: V3; b: V3; w: number; w1: number; c: Rgb; c1: Rgb; n: V3; z: number; low: number; gloss: number; rough: number; occ: number; cover: number }

export function handleSprite(it: Pick<CraftSpec, 'color' | 'yarn'>, look: HandleLook, ppm: number, fine: number): Sprite {
  const form = handleForm(look), { sizeMm, slop } = look, R = sizeMm / 2, all = form.strands.flatMap((s) => s.at), pad = 1.3 * R + 2.5;
  const low = (i: 0 | 1): number => Math.floor((Math.min(...all.map((p) => p[i])) - pad) * ppm), high = (i: 0 | 1): number => Math.ceil((Math.max(...all.map((p) => p[i])) + pad) * ppm);
  const x0 = low(0), y0 = low(1), cv = new Canvas(x0, y0, high(0) - x0, high(1) - y0, ppm);
  cv.fine = fine;
  const base = hexRgb(it.color), tinsel = it.yarn === 'tinsel', bits: Bit[] = [], side = look.lean < 0 ? -1 : 1;
  /** Under the card? (what comes out from behind it is seen from its edge on) */
  const hidden = (p: V3): boolean => {
    if (p[2] > 0) return false;
    const h = Math.hypot(p[0] - look.a[0], p[1] - look.a[1]) < Math.hypot(p[0] - look.b[0], p[1] - look.b[1]) ? 0 : 1, e = look.edge[h], [hx, hy] = h ? look.b : look.a;
    return p[2] < -0.8 * R || e === null || ((p[0] - hx) * form.v[0] + (p[1] - hy) * form.v[1]) * side < e;
  };
  // (the coarse first look, fine below 1: a share of the hairs, each as much thicker, so that they cover the wire as all of them do)
  const keep = Math.min(1, fine), thick = 1 / keep;
  const shade = (k: number, pale = 0): Rgb => base.map((c) => clamp(c * k * (1 - pale) + pale)) as Rgb;
  form.strands.forEach((s, i) => {
    const seed = (look.seed + 7919 * i) >>> 0, rand = rng(seed + 3), total = (s.at.length - 1) * STEP, pitch = PITCH_CRISP * sizeMm;
    // (what stands between two strands pressed together, or down in its hole, gets little light)
    const under = s.at.map((p, k) => (s.near[k]?.some((q) => q[2] > p[2] + 0.3 * R && Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.3 * R) ? 0.68 : s.near[k] ? 0.93 : 1));
    const dark = (k: number, z: number): number => under[k] * (0.55 + 0.45 * clamp((z + 0.3) / (0.8 * R)));
    if (tinsel) {
      const flash = flashOf(base);
      for (const q of tinselStrips(total, sizeMm, seed, slop)) {
        const f = placeOn(s, q.d), world = (v: readonly number[]): V3 => add(add([f.along[0] * v[0], f.along[1] * v[0], f.along[2] * v[0]], f.side, v[1]), f.up, v[2]);
        const line = q.line.map((v) => settled(form, s, f.k, f.from, add(f.from, world([v[0] - q.d, v[1], v[2]])))), c = (q.lot === 2 ? flash : base).map((v) => clamp(v * (q.lot === 0 ? 0.5 : q.lot === 1 ? 0.95 : 1) * q.tone)) as Rgb;
        for (let k = 0; k < 3; k++) {
          const a = line[k], b = line[k + 1], w = world(q.across[k]), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, g = world(q.face[k]), r = 0.75 * Math.sqrt(rand()), t = 6.2832 * rand(), flip = g[2] < 0 ? -1 : 1, sx = g[0] * flip * 0.3 + r * Math.cos(t), sy = g[1] * flip * 0.3 + r * Math.sin(t), long = Math.max(1, Math.hypot(sx, sy) / 0.92), wide = Math.max(0.11, (q.wide * Math.abs(w[0] * dy - w[1] * dx)) / l);
          if (!hidden(b)) bits.push({ a, b, w: wide, w1: wide, c, c1: c, n: [sx / long, sy / long, 0], z: (a[2] + b[2]) / 2, low: f.from[2] - 0.5 * R, gloss: 0.56, rough: q.lot === 2 ? 0.12 : 0.2, occ: dark(f.k, a[2]), cover: 1 });
        }
      }
    } else for (let n = 0, count = Math.round(total * HAIRS); n < count; n++) {
      // (a hair left out still draws its 7 random numbers, as many as one drawn takes: those drawn are hairs of the full picture, and so is all after them)
      if (keep < 1 && Math.floor((n + 1) * keep) === Math.floor(n * keep)) {
        for (let j = 0; j < 7; j++) rand();
        continue;
      }
      const t = tufted(rand() * total, rand() * 2 * Math.PI, pitch, seed, true), d = Math.min(total, Math.max(0, t.d)), { from, along, side: u, up, k } = placeOn(s, d), end = Math.max(0, 1 - Math.min(d, total - d) / 0.9), stray = rand() < 0.004;
      const flat = 1 - squashed(d, seed, slop), out = add([u[0] * Math.cos(t.turn), u[1] * Math.cos(t.turn), u[2] * Math.cos(t.turn)], up, Math.sin(t.turn) * flat), way = add(out, along, (rand() - 0.5) * (0.34 + 0.3 * slop) + (d < total / 2 ? -0.4 : 0.4) * end * end), long = R * (stray ? 1.06 + 0.1 * rand() : 0.93 + 0.1 * rand());
      const wave = (rand() - 0.5) * 0.24, mid = settled(form, s, k, from, add(add(from, way, 0.5 * long), along, wave)), tip = settled(form, s, k, from, add(from, way, long)), v = (0.92 + 0.16 * rand()) * (1 + 0.08 * out[2] - 0.035 * (out[0] + out[1]));
      if (hidden(tip) || hidden(from)) continue;
      const occ = 0.9 * dark(k, from[2]), cover = stray ? 0.5 : 0.8, normal = (q: number): V3 => [out[0] * q, out[1] * q, 0];
      bits.push({ a: from, b: mid, w: 0.085 * thick, w1: 0.07 * thick, c: shade(v * 0.7), c1: shade(v * 0.92, 0.012), n: normal(0.14), z: (from[2] + mid[2]) / 2, low: from[2] - 0.6 * R, gloss: 0.02, rough: 0.85, occ, cover });
      bits.push({ a: mid, b: tip, w: 0.07 * thick, w1: 0.05 * thick, c: shade(v * 0.94, 0.012), c1: shade(v * 1.06, 0.05), n: normal(0.36), z: (mid[2] + tip[2]) / 2, low: from[2] - 0.6 * R, gloss: 0.02, rough: 0.85, occ, cover: 0.85 * cover });
    }
    // the bare wire at its cut ends
    const bare = 0.15 + 1.2 * slop * slop * (0.6 + 0.8 * rand()), last = s.at.length - 1;
    for (const [is, k, to] of [[s.cut[0], 0, -1], [s.cut[1], last, 1]] as const) if (is) for (const phase of [0, Math.PI]) for (let j = 0; j < 8; j++) {
      const at = (q: number): V3 => add(add(add(s.at[k], s.way[k], to * bare * q), s.side[k], 0.17 * Math.sin(5 * bare * q + phase)), s.up[k], 0.17 * Math.cos(5 * bare * q + phase)), a = at(j / 8), b = at((j + 1) / 8), g = 0.55 + 0.2 * Math.cos(5 * bare * (j / 8) + phase), n = unit(cross(s.way[k], [0, 0, 1]));
      bits.push({ a, b, w: 0.3, w1: 0.3, c: [g, g, g * 1.03], c1: [g, g, g * 1.03], n: [n[0] * 0.4, n[1] * 0.4, 0], z: a[2], low: Math.max(0, a[2] - 0.3), gloss: 0.7, rough: 0.3, occ: 0.95, cover: 1 });
    }
  });
  for (const q of bits.sort((a, b) => a.z - b.z)) {
    const ax = q.a[0] * ppm - x0, ay = q.a[1] * ppm - y0, dx = q.b[0] * ppm - x0 - ax, dy = q.b[1] * ppm - y0 - ay, l2 = dx * dx + dy * dy || 1e-6, wa = q.w * ppm, wb = q.w1 * ppm, r = Math.max(wa, wb, 1) / 2 + 0.6;
    const left = Math.max(0, Math.floor(Math.min(ax, ax + dx) - r)), right = Math.min(cv.w - 1, Math.max(ax, ax + dx) + r), reach = Math.abs(dy) < 1e-6 ? Infinity : (r * Math.sqrt(l2)) / Math.abs(dy);
    // (in each row only the pixels by the hair, not those of its whole box)
    for (let y = Math.max(0, Math.floor(Math.min(ay, ay + dy) - r)); y <= Math.min(cv.h - 1, Math.max(ay, ay + dy) + r); y++) for (let on = reach === Infinity ? 0 : ax + ((y + 0.5 - ay) * dx) / dy, x = Math.max(left, reach === Infinity ? left : Math.floor(on - reach - 1)), to = Math.min(right, reach === Infinity ? right : on + reach); x <= to; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, u = clamp((px * dx + py * dy) / l2), w = wa + (wb - wa) * u, ox = px - dx * u, oy = py - dy * u, off = Math.max(w, 1) / 2 + 0.5;
      if (ox * ox + oy * oy >= off * off) continue;
      const cov = Math.min(1, off - Math.sqrt(ox * ox + oy * oy)) * Math.min(1, w) * q.cover;
      if (cov < 0.02) continue;
      const i = y * cv.w + x, z = Math.max(0.05, q.a[2] + (q.b[2] - q.a[2]) * u), c: Rgb = [q.c[0] + (q.c1[0] - q.c[0]) * u, q.c[1] + (q.c1[1] - q.c[1]) * u, q.c[2] + (q.c1[2] - q.c[2]) * u];
      cv.put(i, cov, c, z, { gloss: q.gloss, rough: q.rough, occ: q.occ, wrap: 0.6, op: 0.9 });
      cv.top[i] = Math.max(cv.top[i], z * 0.999);
      cv.bot[i] = Math.max(0, q.low);
      cv.nx[i] = cv.sx[i] = q.n[0];
      cv.ny[i] = cv.sy[i] = q.n[1];
      cv.nz[i] = Math.sqrt(Math.max(0.1, 1 - q.n[0] ** 2 - q.n[1] ** 2));
    }
  }
  return cv.sprite(true);
}
