/**
 * Needle and thread as a craft box sprite (sprites.ts): pricked holes, twisted cotton thread with its stray hairs, and
 * on the reverse the knots, the jumps and the tape that lies over them. A sprite like yarn or a button, so every renderer,
 * the export, the films, fire and the candle treat it as they treat those.
 */
import { Canvas, hexRgb, noise, rng, type Sprite } from './canvas';
import { holeOver, needleShape, paintHole, paintNeedleHole, paintPressed, type NeedleShape } from './holes';
import { paintLacedHole } from './lacedHole';
import { lacedPokes } from './lacedPoke';
import { sew, type Sewing, type Thread } from './stitches';
import type { StitchKind } from '../model/types';

type Rgb = [number, number, number];

export interface ThreadSpec {
  /** Build px around the layer's origin. */
  strokes: [number, number][][];
  stitch: StitchKind;
  color: string;
  /** Thread thickness, mm. */
  sizeMm: number;
  skill: number;
  seed: number;
  /** Stitch length (mm). */
  len: number;
  /** How big the smallest thing that must stay readable is (mm). */
  room: number;
  seam?: boolean;
  /** 2: flat, with small crisp holes (stitches.ts). Absent: as in 1.0.0. */
  v?: 2;
  /** 2 (with v 2): a careless hand's holes are laced holes with torn fibres, as the Holes tool pokes them (lacedPoke.ts). */
  holeV?: 2;
  /** 1 (with v 2): a hole the thread fills, pressed in round its edge; the two stitches at a corner share it. */
  fitV?: 1;
  /** 'holes': the thread was taken out. 'back': what the reverse of the paper shows, mirrored ('backHoles': thread out). */
  show?: 'front' | 'holes' | 'back' | 'backHoles';
}

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Version 2: a hole is little wider than what goes through it, mm across. */
const holeWide = (spec: ThreadSpec): number => spec.sizeMm * (fitted(spec) ? fitOver(spec.skill) : holeOver(spec.skill));
const fitted = (spec: ThreadSpec): boolean => spec.v === 2 && spec.fitV === 1;
/** (fitV) Narrower than the thread from Weekend crafter up, so that the thread fills it; a careless hand works it wider, as wide as the thread at Daycare. */
const fitOver = (skill: number): number => (skill >= 0.5 ? 0.72 : 1 - 0.56 * skill);

/** The way the thread leaves a hole (radians): along the stitch that has it for an end. */
function pull(sewing: Sewing, x: number, y: number): number {
  for (const s of sewing.stitches)
    for (const [a, b] of [[s.a, s.b], [s.b, s.a]]) if (Math.hypot(a[0] - x, a[1] - y) < 0.3) return Math.atan2(b[1] - a[1], b[0] - a[0]);
  return 0;
}

function outlines(spec: ThreadSpec, sewing: Sewing): NeedleShape[] {
  return sewing.holes.map((h, i) => {
    if (!h.to) {
      const s = needleShape(holeWide(spec), spec.skill, spec.seed + 101 * i, pull(sewing, h.x, h.y));
      return { ...s, ring: s.ring.map(([x, y]): [number, number] => [h.x + x, h.y + y]) };
    }
    // (a slit torn from one hole into the other: a half ring round each end)
    const [bx, by] = h.to, along = Math.atan2(by - h.y, bx - h.x), R = 0.28 * holeWide(spec);
    const ring = Array.from({ length: 24 }, (_, k): [number, number] => {
      const far = k < 12, a = along + (far ? -0.5 : 0.5) * Math.PI + ((k % 12) / 11) * Math.PI, q = R * (1 + 0.22 * Math.sin(5.3 * k + i));
      return [(far ? bx : h.x) + Math.cos(a) * q, (far ? by : h.y) + Math.sin(a) * q];
    });
    return { ring, lipMm: 0.2, lip: 0.8 };
  });
}

/** The outlines of the needle holes of version 2 sewing as seen from the front, mm around the layer's origin: a photo makes them of real dark and torn paper. */
export const needleHoles = (spec: ThreadSpec, ppm: number): NeedleShape[] => outlines(spec, sewingOf(spec, ppm));

/** The holes and thread of a spec, in mm around the layer's origin (also what the needle's animation follows). */
export function sewingOf(spec: ThreadSpec, ppm: number): Sewing {
  return sew({
    stitch: spec.stitch,
    lines: spec.strokes.map((l) => l.map(([x, y]) => [x / ppm, y / ppm] as [number, number])),
    skill: spec.skill,
    seed: spec.seed,
    len: spec.len,
    room: spec.room,
    r: spec.sizeMm / 2,
    ...(spec.seam ? { seam: true } : {}),
    ...(spec.v === 2 ? { flat: true } : {}),
    ...(fitted(spec) ? { fit: true } : {}),
  });
}

/** What is sewn with: two plies of cotton, or since version 2 wool in a small child's hand. */
type Stuff = 'cotton' | 'wool';
/** One run of thread (mm, around (x0, y0) px of the canvas). */
function paintThread(cv: Canvas, t: Thread, rMm: number, colour: Rgb, zbuf: Float32Array, bot: Float32Array, stuff: Stuff, full = 0.58): void {
  const ppm = cv.ppm;
  const R = rMm * ppm;
  const pts = t.pts;
  const last = pts.length - 1;
  // (laced wool is three loose plies with a fold between them, cotton two that lie close)
  const woolly = stuff === 'wool', pitch = rMm * (woolly ? 2 : 3.1) * ppm, slant = woolly ? 1.9 : 1.25;
  let s = 0;
  for (let k = 0; k < last; k++) {
    const ax = pts[k][0] * ppm - cv.x0, ay = pts[k][1] * ppm - cv.y0, bx = pts[k + 1][0] * ppm - cv.x0, by = pts[k + 1][1] * ppm - cv.y0;
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-6;
    const tx = dx / len, ty = dy / len;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R - 1)), x1 = Math.min(cv.w - 1, Math.ceil(Math.max(ax, bx) + R + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - R - 1)), y1 = Math.min(cv.h - 1, Math.ceil(Math.max(ay, by) + R + 1));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        let u = (px * tx + py * ty) / len;
        if (u < 0 && k > 0 && u * len < -1.2) continue;
        if (u > 1 && k < last - 1 && (u - 1) * len > 1.2) continue;
        u = clamp(u);
        const ex = px - dx * u, ey = py - dy * u;
        const d = Math.hypot(ex, ey);
        // narrower where it goes down a hole (not at a cut end)
        const near = Math.min(k + u, t.fray ? last : last - k - u);
        const r = R * (full + (1 - full) * clamp(near / 3));
        if (d > r + 1) continue;
        const v = clamp((tx * py - ty * px) / r, -1, 1);
        const bend = Math.asin(v);
        const ph = (s + u * len + bend * R * slant) / pitch + t.seed;
        const f = ph - Math.floor(ph);
        const ply = Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
        const lim = woolly ? 0.86 + 0.14 * ply : 0.84 + 0.16 * ply;
        const cover = clamp((lim * r - d) + 0.5);
        if (cover <= 0) continue;
        const q = clamp(d / (lim * r));
        const z = lerp(pts[k][2], pts[k + 1][2], u);
        const h = Math.sqrt(Math.max(0, 1 - q * q)) * rMm * (woolly ? 0.9 + 0.1 * ply : 0.72 + 0.28 * ply);
        const top = z + h;
        if (top < 0.02) continue;
        const i = y * cv.w + x;
        if (top < zbuf[i] - 0.06) continue;
        zbuf[i] = Math.max(zbuf[i], top);
        const fibre = noise(ph * 19, bend * 2.2 + Math.floor(ph) * 13, 3);
        const fine = noise(((s + u * len) - bend * R) * (16 / ppm), bend * 9 + t.seed, 4);
        const groove = woolly ? 0.76 + 0.26 * smooth(0, 0.75, ply) : 0.66 + 0.34 * smooth(0, 0.8, ply);
        const shade = (0.99 + (woolly ? 0.09 : 0.2) * fibre + 0.08 * fine) * groove * (0.8 + 0.2 * (1 - q * q)) * (0.55 + 0.45 * smooth(0, rMm * 2.4, top));
        const c: Rgb = [colour[0] * shade, colour[1] * shade, colour[2] * shade];
        cv.put(i, cover, c, top, { gloss: stuff === 'wool' ? 0.04 : 0.24, rough: stuff === 'wool' ? 0.9 : 0.42, occ: woolly ? 0.74 + 0.26 * ply : 0.55 + 0.45 * ply, op: 0.85 });
        cv.top[i] = top;
        bot[i] = Math.max(0, z - h);
      }
    s += len;
  }
}

/** Thin stray fibres, and the unravelled end where it was cut. */
function paintHairs(cv: Canvas, t: Thread, rMm: number, colour: Rgb, stuff: Stuff): void {
  const ppm = cv.ppm;
  const rand = rng(Math.floor(t.seed * 977) + 1);
  // (`bow`: how far it turns back towards the thread on its way; wool only)
  const hair = (x: number, y: number, dir: number, len: number, z: number, strong: number, bow = 0) => {
    const bend = (rand() - 0.5) * 1.4 - bow;
    const n = Math.max(3, Math.round(len * ppm));
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const fx = (x + Math.cos(dir + bend * u) * len * u) * ppm - cv.x0, fy = (y + Math.sin(dir + bend * u) * len * u) * ppm - cv.y0;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      if (ix < 0 || iy < 0 || ix >= cv.w || iy >= cv.h) continue;
      const k = iy * cv.w + ix;
      cv.put(k, strong * (1 - 0.6 * u), colour, z * (1 - 0.6 * u), { gloss: 0.1, rough: 0.6, op: 0.25 });
    }
  };
  const woolly = stuff === 'wool';
  for (let i = 1; woolly && i < t.pts.length - 1; i++) {
    const [x, y, z] = t.pts[i], a = t.pts[i - 1], b = t.pts[i + 1];
    if (z <= 0) continue;
    const tan = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let q = 0; q < 5; q++) {
      const off = rand() * 2 - 1, side = off < 0 ? -1 : 1, back = rand() < 0.5 ? Math.PI : 0, away = side * (back ? -1 : 1), out = 0.45 + 0.8 * rand() * Math.abs(off);
      hair(x - Math.sin(tan) * rMm * 0.9 * off, y + Math.cos(tan) * rMm * 0.9 * off, tan + back + away * out, 0.5 + rand() ** 2 * 1.3, z + rMm * (0.8 + 0.6 * rand()), 0.25 + 0.3 * rand(), away * out * 1.4);
    }
  }
  for (let i = 2; !woolly && i < t.pts.length - 2; i += 3) {
    if (rand() > 0.35) continue;
    const [x, y, z] = t.pts[i];
    if (z <= 0) continue;
    const a = t.pts[i - 1], b = t.pts[i + 1];
    const tan = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const side = rand() < 0.5 ? 1 : -1;
    hair(x - Math.sin(tan) * rMm * 0.8 * side, y + Math.cos(tan) * rMm * 0.8 * side, tan + side * (0.2 + rand() * 0.6), 0.3 + rand() * 0.6, z + rMm * 0.5, 0.5);
  }
  // (where laced wool was cut, three soft tufts: its plies parting)
  if (t.fray && woolly && t.pts.length > 2) {
    const [x, y, z] = t.pts[t.pts.length - 1], [ax, ay] = t.pts[t.pts.length - 3], way = Math.atan2(y - ay, x - ax);
    for (let q = 0; q < 3; q++) {
      const to = way + (q - 1) * 0.45 + (rand() - 0.5) * 0.3, long = rMm * (1.2 + 1.6 * rand());
      for (let i = 0; i < 13; i++) hair(x - Math.sin(way) * (q - 1) * rMm * 0.4 + (rand() - 0.5) * rMm * 0.3, y + Math.cos(way) * (q - 1) * rMm * 0.4 + (rand() - 0.5) * rMm * 0.3, to + (rand() - 0.5) * 0.4, long * (0.6 + 0.5 * rand()), z + rMm * 0.3, 0.35 + 0.3 * rand(), (rand() - 0.5) * 2.4);
    }
  }
  if (t.fray && !woolly) {
    const n = t.pts.length;
    const [x, y, z] = t.pts[n - 1];
    const tan = Math.atan2(y - t.pts[n - 2][1], x - t.pts[n - 2][0]);
    for (let i = 0; i < 12; i++) hair(x + (rand() - 0.5) * rMm, y + (rand() - 0.5) * rMm, tan + (rand() - 0.5) * 1.1, 0.3 + rand(), z + rMm * 0.4, 0.75);
  }
}

/** A strip of masking tape laid over what is already there: it follows the thread under it and bulges with it. */
function paintTape(cv: Canvas, tp: Sewing['tapes'][number], seed: number): void {
  const ppm = cv.ppm;
  const cx = tp.x * ppm - cv.x0, cy = tp.y * ppm - cv.y0;
  const c = Math.cos(tp.angle), s = Math.sin(tp.angle);
  const hw = (tp.w / 2) * ppm, hh = (tp.h / 2) * ppm;
  const reach = Math.ceil(Math.hypot(hw, hh)) + 2;
  const x0 = Math.max(0, Math.floor(cx - reach)), x1 = Math.min(cv.w - 1, Math.ceil(cx + reach));
  const y0 = Math.max(0, Math.floor(cy - reach)), y1 = Math.min(cv.h - 1, Math.ceil(cy + reach));
  if (x1 <= x0 || y1 <= y0) return;
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  // the tape is stiff: it spans from thread to thread, never as sharp as what it covers (a dilation, then a blur)
  let drape: Float32Array = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) drape[y * w + x] = cv.top[(y + y0) * cv.w + x + x0];
  const rad = Math.max(1, Math.round(0.45 * ppm));
  for (const [sx, sy] of [[1, 0], [0, 1]]) {
    const next: Float32Array = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let m = 0;
        for (let k = -rad; k <= rad; k++) {
          const u = clamp(x + k * sx, 0, w - 1), v = clamp(y + k * sy, 0, h - 1);
          m = Math.max(m, drape[v * w + u] * (1 - 0.35 * (k / rad) ** 2));
        }
        next[y * w + x] = m;
      }
    drape = next;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const px = x + x0 + 0.5 - cx, py = y + y0 + 0.5 - cy;
      const u = px * c + py * s, v = -px * s + py * c;
      // torn ends, straight long edges
      const torn = noise(v / (ppm * 0.45), seed, 17) * 0.55 * ppm;
      const cover = Math.min(clamp(hw + torn - Math.abs(u) + 0.5), clamp(hh - Math.abs(v) + 0.5));
      if (cover <= 0) continue;
      const i = (y + y0) * cv.w + x + x0;
      const under = cv.top[i];
      const top = drape[y * w + x] + 0.09 + 0.012 * noise(u / (ppm * 1.4), v / (ppm * 0.35), 19);
      const crinkle = 0.93 + 0.1 * noise(u / (ppm * 2), v / (ppm * 0.4), 23) + 0.05 * noise(u / 2, v / 2, 29);
      // thinner and clearer where it is pressed tight over the thread
      const tight = smooth(0.05, 0.5, under);
      cv.put(i, cover * (0.78 - 0.3 * tight), [0.84 * crinkle, 0.73 * crinkle, 0.5 * crinkle], top, { gloss: 0.34, rough: 0.34, occ: 1, op: 0.5 });
      cv.top[i] = Math.max(cv.top[i], top);
    }
}

/** The sprite of one piece of sewing. */
export function threadSprite(spec: ThreadSpec, ppm: number, fine = 1): Sprite {
  const sewing = sewingOf(spec, ppm);
  const back = spec.show === 'back' || spec.show === 'backHoles';
  const bare = spec.show === 'holes' || spec.show === 'backHoles';
  const mirror = <T extends Thread>(t: T): Thread => ({ ...t, pts: t.pts.map(([x, y, z]) => [-x, y, z] as [number, number, number]) });
  const runs: Thread[] = bare ? [] : back ? sewing.back.map(mirror) : [...sewing.stitches, ...sewing.extras];
  const holes = sewing.holes.map((h) => (back ? { ...h, x: -h.x, ...(h.to ? { to: [-h.to[0], h.to[1]] as [number, number] } : {}) } : h));
  const tapes = back && !bare ? sewing.tapes.map((t) => ({ ...t, x: -t.x, angle: -t.angle })) : [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number, m: number) => {
    x0 = Math.min(x0, x - m), y0 = Math.min(y0, y - m), x1 = Math.max(x1, x + m), y1 = Math.max(y1, y + m);
  };
  // (torn holes are wider than needle holes)
  const torn = spec.v === 2 && spec.holeV === 2;
  for (const h of holes) grow(h.x, h.y, torn && spec.skill < 0.5 ? 1.5 + 1.4 * holeWide(spec) : 1.5);
  for (const t of runs) for (const [x, y] of t.pts) grow(x, y, 2);
  for (const t of tapes) grow(t.x, t.y, t.w);
  if (!(x1 > x0)) (x0 = y0 = -1), (x1 = y1 = 1);
  const px0 = Math.floor(x0 * ppm), py0 = Math.floor(y0 * ppm);
  const cv = new Canvas(px0, py0, Math.max(2, Math.ceil(x1 * ppm) - px0), Math.max(2, Math.ceil(y1 * ppm) - py0), ppm);
  cv.fine = fine;
  const wide = holeWide(spec);
  if (spec.v === 2) {
    const made = outlines(spec, sewing).map((h) => (back ? { ...h, ring: h.ring.map(([x, y]): [number, number] => [-x, y]) } : h));
    if (fitted(spec)) for (const h of made) if (h.lip <= 0) paintPressed(cv, h);
    for (const h of made) if (!torn || h.lip <= 0) paintNeedleHole(cv, h);
    if (torn) for (const h of lacedPokes(made, Math.max(0, 1 - 2 * spec.skill), spec.seed)) paintLacedHole(cv, h);
  } else holes.forEach((h, i) => paintHole(cv, h.x, h.y, h.r, h.to, (i % 61) + 1, back ? 1.5 : 1));
  const zbuf = new Float32Array(cv.n);
  const bot = new Float32Array(cv.n);
  const colour = hexRgb(spec.color) as Rgb;
  const stuff: Stuff = spec.v === 2 && spec.sizeMm > 1.3 ? 'wool' : 'cotton';
  for (const t of runs) paintThread(cv, t, spec.sizeMm / 2, colour, zbuf, bot, stuff, fitted(spec) ? 0.85 : undefined);
  for (const t of runs) paintHairs(cv, t, spec.sizeMm / 2, colour, stuff);
  tapes.forEach((t, i) => paintTape(cv, t, spec.seed + i));
  cv.bot.set(bot);
  cv.normals(0, 0.8);
  const out = cv.sprite(true);
  if (holes.length) out.holes = Float32Array.from(holes.flatMap((h) => [h.x * ppm, h.y * ppm, (spec.v === 2 ? wide / 2 : 0.45) * ppm]));
  return out;
}
