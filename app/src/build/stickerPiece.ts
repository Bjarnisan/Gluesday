/**
 * A sticker pressed on by hand (StickerAttr.v 2): its die-cut rim lifts a hair, and a clumsy hand leaves some air under it
 * (GLU-034, GLU-037): a few low, uneven bubbles of 1 to 6 mm, near the middle or along one line of the rub, and now and
 * then a short pleat that runs in from the edge. All of it is one height over the sheet, seeded by the piece, so every view
 * has the same ones: Standard reads it from the lift field and the light painted on the print, 3D paper, Ray traced and the
 * photos bend the paper by it (BuiltPiece.worn, G in mm) and light it themselves.
 */
import { hashSeed, mulberry32 } from '../util/random';
import type { BuiltPiece } from './types';

export interface Bubble {
  x: number;
  y: number;
  /** Mean radius, mm. */
  r: number;
  /** Length over width, and the way it is long (radians). */
  long: number;
  turn: number;
  /** How its outline wanders: two phases. */
  a: number;
  b: number;
  /** Height of the middle, mm. */
  high: number;
}

/** A pleat: from the edge (`x0`, `y0`) in to where it dies out. */
export interface Pleat {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bow: number;
  high: number;
  half: number;
}

export interface Air {
  bubbles: Bubble[];
  pleats: Pleat[];
}

/** From this rubbing on nothing is left under it. */
const CLEAN = 0.85;

/** How many bubbles a sticker of `areaMm2` gets on average when rubbed down as well as `rub` (0..1). */
export function bubbleMean(rub: number, areaMm2: number): number {
  if (!(rub < CLEAN)) return 0;
  return 8 * ((CLEAN - Math.max(0, rub)) / CLEAN) ** 2 * Math.min(1.5, Math.max(0.35, Math.sqrt(areaMm2 / 3000)));
}

/**
 * The air under one sticker. `depth(x, y)`: mm inside its die-cut edge (negative outside), over `w` x `h` mm.
 */
export function airUnder(seed: number, rub: number, w: number, h: number, depth: (x: number, y: number) => number): Air {
  const none: Air = { bubbles: [], pleats: [] };
  if (!(rub < CLEAN)) return none;
  const r = mulberry32(hashSeed(seed, 'air'));
  // where the sticker is, and its area
  let n = 0, mx = 0, my = 0;
  const step = Math.max(0.5, Math.max(w, h) / 90);
  for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) if (depth(x, y) > 0) (n++, (mx += x), (my += y));
  if (!n) return none;
  (mx /= n), (my /= n);
  const area = n * step * step, size = Math.sqrt(area);
  const mean = bubbleMean(rub, area), count = Math.floor(mean + r());
  // one line of the rub, off the middle: most of the air is left along it
  const way = r() * Math.PI, ux = Math.cos(way), uy = Math.sin(way), off = (r() - 0.5) * 0.35 * size;
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const bubbles: Bubble[] = [];
  for (let tries = 0; bubbles.length < count && tries < 60 * count; tries++) {
    const inLine = r() < 0.6;
    const along = (r() - 0.5) * 0.75 * size, side = off + gauss() * 0.05 * size;
    const x = inLine ? mx + ux * along - uy * side : mx + gauss() * 0.2 * size;
    const y = inLine ? my + uy * along + ux * side : my + gauss() * 0.2 * size;
    // (mostly small; one now and then is large)
    const rad = 0.5 + 2.5 * r() ** 2.2 * (rub < 0.4 ? 1 : 0.7);
    const long = 1 + (inLine ? 0.9 : 0.45) * r();
    if (depth(x, y) < rad * long + 0.8) continue;
    if (bubbles.some((q) => Math.hypot(q.x - x, q.y - y) < 1.15 * (q.r + rad))) continue;
    bubbles.push({ x, y, r: rad, long, turn: inLine ? way + (r() - 0.5) * 0.4 : r() * Math.PI, a: r() * 2 * Math.PI, b: r() * 2 * Math.PI, high: (0.08 + 0.06 * rad) * (0.75 + 0.5 * r()) });
  }
  const pleats: Pleat[] = [];
  // (rare: half of the clumsiest stickers, hardly any from Weekend crafter up)
  if (r() < 0.6 * Math.max(0, (0.55 - rub) / 0.55)) {
    for (let tries = 0; !pleats.length && tries < 20; tries++) {
      const a = r() * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
      let far = 0;
      while (far < w + h && depth(mx + dx * (far + 0.5), my + dy * (far + 0.5)) > 0) far += 0.5;
      const long = Math.min(5 + 7 * r(), 0.7 * far), slant = (r() - 0.5) * 0.9;
      if (long < 3) continue;
      const x0 = mx + dx * far, y0 = my + dy * far, c = Math.cos(slant), s = Math.sin(slant);
      const x1 = x0 - (dx * c - dy * s) * long, y1 = y0 - (dx * s + dy * c) * long;
      if (depth(x1, y1) < 1) continue;
      pleats.push({ x0, y0, x1, y1, bow: (r() - 0.5) * 0.22 * long, high: 0.13 + 0.09 * r(), half: 0.55 + 0.35 * r() });
    }
  }
  return { bubbles, pleats };
}

/** How high the vinyl stands off the sheet at (x, y), mm. */
export function airHeight(air: Air, x: number, y: number): number {
  let h = 0;
  for (const q of air.bubbles) {
    const dx = x - q.x, dy = y - q.y, reach = 1.4 * q.r * q.long;
    if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
    const c = Math.cos(q.turn), s = Math.sin(q.turn);
    const u = (dx * c + dy * s) / Math.sqrt(q.long), v = (dy * c - dx * s) * Math.sqrt(q.long);
    const th = Math.atan2(v, u);
    const t = Math.hypot(u, v) / (q.r * (1 + 0.16 * Math.sin(2 * th + q.a) + 0.09 * Math.sin(3 * th + q.b)));
    if (t < 1) h = Math.max(h, q.high * (1 - t * t) ** 1.25);
  }
  for (const p of air.pleats) {
    const ax = p.x1 - p.x0, ay = p.y1 - p.y0, long = Math.hypot(ax, ay) || 1;
    const t = Math.min(1, Math.max(0, ((x - p.x0) * ax + (y - p.y0) * ay) / (long * long)));
    const bow = p.bow * 4 * t * (1 - t);
    const d = Math.hypot(x - (p.x0 + ax * t - (ay / long) * bow), y - (p.y0 + ay * t + (ax / long) * bow));
    const half = p.half * (1 - 0.75 * t);
    if (d < 2 * half) h = Math.max(h, p.high * (1 - t) ** 0.7 * Math.exp(-((d / half) ** 2) * 1.6));
  }
  return h;
}

/** How high the die-cut rim stands, mm, and how far in it lies down again. */
const RIM_MM = 0.09, RIM_IN_MM = 1.4;

/** How much of a bubble's height the Standard view is told. */
const STANDARD = 0.3;

/** Fields A = 1 is this high, mm (rasterize.ts, the renderers' LIFT_MM times their stiffness term). */
const unitMm = (stiffness: number): number => 3 * (0.7 + 0.3 * (1 - Math.max(0, Math.min(1, stiffness))));

/** The sticker pieces of a layer as they lie once pressed on; other pieces untouched. */
export function pressedStickers(pieces: BuiltPiece[], pxPerMm: number): BuiltPiece[] {
  return pieces.map((p) => (p.look.paper.vinyl === undefined || p.ink ? p : pressed(p, pxPerMm)));
}

function pressed(p: BuiltPiece, k: number): BuiltPiece {
  const rub = p.look.paper.vinyl!, w = p.width, h = p.height;
  const F = new Float32Array(p.fields);
  const depth = (x: number, y: number): number => {
    const i = Math.floor(x * k), j = Math.floor(y * k);
    return i >= 0 && j >= 0 && i < w && j < h ? p.fields[4 * (j * w + i)] / k : -1;
  };
  const seed = hashSeed(p.seed, p.key);
  const air = airUnder(seed, rub, w / k, h / k, depth);
  const any = air.bubbles.length + air.pleats.length > 0;
  const unit = unitMm(p.paper.stiffness);
  // the rim: stuck down less well than the middle, unevenly round (not at all by the best hands)
  const rim = RIM_MM * (rub >= 1 ? 0.5 : 1);
  const phase = (seed % 628) / 100;
  const worn = any ? new Float32Array(F.length) : null;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const q = 4 * (y * w + x), d = F[q] / k;
      let lift = 0;
      if (d > -0.5 && d < RIM_IN_MM) {
        const around = 0.65 + 0.35 * Math.sin((x / k) * 0.21 + phase) * Math.sin((y / k) * 0.17 + 2 * phase);
        lift = (rim * around * (1 - Math.max(0, d) / RIM_IN_MM) ** 2) / unit;
      }
      F[q + 3] = lift;
      if (worn) worn[q] = lift;
    }
  const version = `${p.version}:vinyl:${rub.toFixed(2)}`;
  if (!worn) return { ...p, fields: F, version };
  const albedo = new Uint8ClampedArray(p.albedo.data), plain = new Uint8ClampedArray(p.plain?.data ?? p.albedo.data), soft = new Uint8ClampedArray(plain);
  const gloss = p.look.paper.gloss ?? 0.7;
  // the height over a coarser grid would show its cells: every texel
  const high = new Float32Array(w * h);
  const box = (x0: number, y0: number, x1: number, y1: number, pad: number) => {
    for (let y = Math.max(0, Math.floor((Math.min(y0, y1) - pad) * k)); y < Math.min(h, Math.ceil((Math.max(y0, y1) + pad) * k)); y++)
      for (let x = Math.max(0, Math.floor((Math.min(x0, x1) - pad) * k)); x < Math.min(w, Math.ceil((Math.max(x0, x1) + pad) * k)); x++) {
        if (F[4 * (y * w + x)] > 0) high[y * w + x] = airHeight(air, (x + 0.5) / k, (y + 0.5) / k);
      }
  };
  for (const b of air.bubbles) box(b.x, b.y, b.x, b.y, 1.4 * b.r * b.long);
  for (const c of air.pleats) box(c.x0, c.y0, c.x1, c.y1, Math.abs(c.bow) + 2 * c.half);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, q = 4 * i, z = high[i];
      const sx = ((high[i + 1] - high[i - 1]) * k) / 2, sy = ((high[i + w] - high[i - w]) * k) / 2;
      if (!(z > 0) && !sx && !sy) continue;
      worn[q + 1] = z;
      // (Standard lights and shadows a lifted part strongly: told all of the height, a bubble was a drop of glue on top)
      F[q + 3] = Math.min(1, F[q + 3] + (STANDARD * z) / unit);
      // the lamp is up to the left: a side that rises toward the lower right is turned to it
      const towards = Math.max(-0.5, Math.min(0.5, (sx + sy) * Math.SQRT1_2));
      const light = Math.max(0.94, Math.min(1.04, 1 + 0.25 * towards * (towards > 0 ? 0.6 : 1)));
      // the gloss: a small soft spot where the dome is turned half way to the lamp, on the vinyl's own colour
      const spot = gloss * 0.14 * Math.exp(-(((towards - 0.12) / 0.05) ** 2));
      for (let c = 0; c < 3; c++) {
        const lit = albedo[q + c] * light;
        albedo[q + c] = lit + (255 - lit) * spot;
        soft[q + c] *= 1 + 0.7 * (light - 1);
      }
    }
  return {
    ...p, fields: F, worn,
    albedo: { width: w, height: h, data: albedo }, plain: { width: w, height: h, data: plain }, soft: { width: w, height: h, data: soft },
    version: `${version}:${air.bubbles.length}+${air.pleats.length}`,
  };
}
