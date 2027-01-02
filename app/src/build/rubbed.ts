/**
 * Print that is gone from a worn piece (pieces made from now on, layer.coreV): at its corners, where it was knocked and held, and along a crease. At
 * a corner the pale core of the sheet lies open in grains, because ink stays in the hollows of the paper longest. Along a fold that was pressed most of the print is only rubbed paler; in
 * that zone runs a broken line of bare core with short cracks to the side and a few angular flakes off (sheet/coatCracks.ts). Painted into the picture of the piece: the ink is really gone, so every view
 * has it. (The cut side itself is no paint: cut/lean.ts.) Sizes by eye. Pure.
 */
import { cornersOf } from '../three/scene3d/corners';
import { fbm2D } from '../geometry/noise';
import { cutKinks } from '../raytrace/shape/kinks';
import type { Ring } from '../geometry/polygon';
import { CARD, crackedAt, pressedCracks, STEP_MM, TO_THE_CORE, type Flake } from '../sheet/coatCracks';
import { hashSeed, mulberry32 } from '../util/random';
import type { PaperParams } from '../model/types';
import type { CutResult } from './types';

/** Grains of the paper, mm, and how far in from the tip a corner is rubbed at the most, mm. */
const GRAIN_MM = 0.42, CORNER_MM = 2.6;
/** A flake of ink beside a crease, mm from its middle to its rim. */
const FLAKE_MM = 0.2;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How much of its print is gone, 0..1: by its age, its wrinkles, and a little if it was handled at all (PaperParams.rub 2), but never by a perfect hand. */
export function rubbedOff(paper: Pick<PaperParams, 'rub' | 'aging' | 'wrinkle'>, perfect: boolean): number {
  if (!paper.rub) return 0;
  const much = Math.min(1, (paper.rub === 2 && !perfect ? 0.12 : 0) + 0.9 * (paper.aging ?? 0) + 0.9 * Math.max(0, (paper.wrinkle ?? 0) - 0.08));
  return much < 0.1 ? 0 : much;
}

/** On a worn piece a fold was bent to and fro more often: it stands up more sharply, in every view. */
export const wornFold = (strength: number, much: number): number => (much > 0 ? Math.max(strength, Math.min(0.75, strength * (1 + 1.8 * much))) : strength);

export interface RubOptions { mm: number; /** 0..1, rubbedOff. */ much: number; seed: number; /** What its folds wander by (raytrace/shape/life.ts: hashSeed(seed, key, 'kept')). */ ridge: number; core: readonly [number, number, number]; /** PaperParams.splits: along a fold the print breaks in a line; before, it was a row of flakes. */ splits?: boolean; /** PaperParams.edged: its corners are worn.ts's business. */ edged?: boolean }

type Cut = Pick<CutResult, 'rings' | 'creases'>;
type Paint = (data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, cut: Cut, o: RubOptions) => void;
/** `data`: w x h px from ox, oy. Corners and folds know nothing of each other: another look of the corners takes the place of the first. */
export const paintRubbed: Paint = (...on) => {
  if (!(on[6].much > 0)) return;
  if (!on[6].edged) rubCorners(...on);
  rubFolds(...on);
};

/** What both work with: so much of the ink gone at a pixel, a box of pixels asked spot by spot (mm), and the grain it goes by. */
function ground(data: Uint8ClampedArray, w: number, h: number, ox: number, oy: number, { mm, core, seed: of }: RubOptions) {
  const seed = hashSeed(of, 'rubbed'), grain = (x: number, y: number): number => 0.5 + 0.5 * fbm2D(x, y, seed, GRAIN_MM, 2);
  /** So much of the ink is gone at a pixel, 0..1. */
  const off = (k: number, by: number): void => { if (by > 0) for (let q = 0; q < 3; q++) data[4 * k + q] += (core[q] - data[4 * k + q]) * by; };
  const box = (x0: number, y0: number, x1: number, y1: number, each: (x: number, y: number) => number): void => {
    for (let y = Math.max(0, Math.floor(y0 * mm - oy)); y <= Math.min(h - 1, Math.ceil(y1 * mm - oy)); y++) for (let x = Math.max(0, Math.floor(x0 * mm - ox)); x <= Math.min(w - 1, Math.ceil(x1 * mm - ox)); x++) off(y * w + x, each((x + 0.5 + ox) / mm, (y + 0.5 + oy) / mm));
  };
  return { seed, grain, off, box };
}

const rubCorners: Paint = (data, w, h, ox, oy, cut, o) => {
  const { mm } = o, much = Math.min(1, o.much), { seed, grain, box } = ground(data, w, h, ox, oy, o);
  cornersOf(cut.rings.map((r) => r.map(([x, y]): [number, number] => [x / mm, y / mm])) as Ring[]).forEach((c, i) => {
    const r = mulberry32(hashSeed(seed, 'corner', i));
    if (r() > 0.3 + 0.7 * much) return;
    // (one side of a tip more than the other)
    const far = CORNER_MM * (0.35 + 0.65 * much) * (0.45 + 0.55 * r()), lean = 0.7 * (r() - 0.5), ix = c.in[0] * Math.cos(lean) - c.in[1] * Math.sin(lean), iy = c.in[0] * Math.sin(lean) + c.in[1] * Math.cos(lean);
    box(c.at[0] - far, c.at[1] - far, c.at[0] + far, c.at[1] + far, (x, y) => {
      const dx = x - c.at[0], dy = y - c.at[1], d = (0.55 * Math.hypot(dx, dy) + 0.45 * Math.abs(dx * ix + dy * iy)) / far;
      return d < 1 ? 0.92 * smooth(0, 0.22, 0.98 - d - 0.75 * grain(x, y)) : 0;
    });
  });
};

const rubFolds: Paint = (data, w, h, ox, oy, cut, o) => {
  const { mm } = o, much = Math.min(1, o.much), { seed, grain, off, box } = ground(data, w, h, ox, oy, o);
  // along the very line where the sheet stands up (raytrace/shape/kinks.ts: no ruler was laid along it), not along a ruled one
  const folds = cut.creases.map(({ a, b, strength }) => ({ a: [a[0] / mm, -a[1] / mm] as const, b: [b[0] / mm, -b[1] / mm] as const, strength })).filter((f) => Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) >= 1.5);
  if (!o.splits) {
    for (const [i, { at, long }] of cutKinks(o.ridge, folds, { thicknessMm: 0.2, wear: 1, card: false }).entries()) {
      const r = mulberry32(hashSeed(seed, 'crease', i)), some = Math.min(1, 1.2 * folds[i].strength + 0.6 * much);
      // the fold itself is a fine paler line between them: there the ink is cracked but still holds
      for (let q = 1; q < at.length; q++) {
        const [ax, ay] = at[q - 1], [bx, by] = at[q], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9, s = (q - 1) / (at.length - 1), fade = smooth(0, 0.12, Math.min(s, 1 - s)) * (0.1 + 0.14 * some);
        if (fade > 0.01) box(Math.min(ax, bx) - 0.15, -Math.max(ay, by) - 0.15, Math.max(ax, bx) + 0.15, -Math.min(ay, by) + 0.15, (x, y) => {
          const t = ((x - ax) * dx + (-y - ay) * dy) / l2;
          // (each bit of it once)
          if (t < 0 || t >= 1) return 0;
          return fade * (1 - smooth(0.03, 0.12, Math.hypot(x - ax - t * dx, -y - ay - t * dy))) * smooth(0.2, 0.6, grain(x, y));
        });
      }
      // flakes of ink that came off one by one: close together and large where the fold was pinched, few and tiny between, none at its ends
      for (let s = 0.3 * r(); s < long; ) {
        const pinched = smooth(0.36, 0.64, 0.5 + 0.5 * fbm2D(s, 3.7 + 9 * i, seed ^ 0x3c5, 4.5, 2)) * smooth(0, 0.16, Math.min(s, long - s) / long) * (0.45 + 0.55 * some);
        const t = (s / long) * (at.length - 1), k = Math.min(at.length - 2, Math.floor(t)), [ax, ay] = at[k], [bx, by] = at[k + 1], ux = (bx - ax) * (t - k), uy = (by - ay) * (t - k), l = Math.hypot(bx - ax, by - ay) || 1;
        const size = FLAKE_MM * (0.35 + 1.1 * pinched) * Math.exp(0.55 * (r() + r() + r() - 1.5)), beside = (0.05 + 0.16 * pinched) * (r() + r() - 1) * 2, x0 = ax + ux - ((by - ay) / l) * beside, y0 = -(ay + uy + ((bx - ax) / l) * beside), way = Math.PI * r(), flat = 0.5 + 0.5 * r(), c = Math.cos(way), q = Math.sin(way);
        // (some down to the core; as many only half worn through: there the print is paler, and has no sharp rim)
        const bare = r() < 0.4, thin = bare ? 0.86 : 0.25 + 0.25 * r();
        if (r() < 0.3 * some + 0.9 * pinched) box(x0 - 1.5 * size, y0 - 1.5 * size, x0 + 1.5 * size, y0 + 1.5 * size, (x, y) => {
          const dx = x - x0, dy = y - y0, d = Math.hypot(dx * c + dy * q, (dy * c - dx * q) / flat) / size;
          return thin * smooth(0, bare ? 0.5 : 1.1, 1 - d + 1.9 * (grain(2.2 * x, 2.2 * y) - 0.5));
        });
        s += 0.1 + (0.1 + 0.9 * (1 - pinched) ** 2) * -Math.log(1 - 0.98 * r());
      }
    }
    return;
  }
  const bent: ReturnType<typeof bentOf>[] = [];
  for (const [i, { at, long }] of cutKinks(o.ridge, folds, { thicknessMm: 0.2, wear: 1, card: false }).entries()) {
    const some = Math.min(1, 1.2 * folds[i].strength + 0.6 * much);
    bent.push(bentOf(at, long, some, seed + i));
  }
  // (where two folds meet they break each other's print)
  for (const f of bent) for (let k = 0; k < f.x.length; k++) for (const g of bent) if (g !== f) for (let q = 0; q < g.x.length; q += 2) { const d = Math.hypot(g.x[q] - f.x[k], g.y[q] - f.y[k]); if (d < 2.2) { f.hard[k] = Math.max(f.hard[k], f.ends[k] * (1 - 0.4 * d)); f.meets[k] = Math.max(f.meets[k], 1 - d / 2.2); } }
  if (!bent.length) return;
  const flakes: Flake[] = [], split = crackedAt(pressedCracks(bent, seed, { ...CARD, rub: false }, flakes), (ox + w) / mm + 1, (oy + h) / mm + 1, flakes), pale = new Float32Array(w * h), near = new Uint8Array(w * h);
  /** Every dot within `far` mm of a spot. */
  const round = (x: number, y: number, far: number, each: (o: number, d: number) => void): void => {
    const u = x * mm - ox, v = y * mm - oy, r = far * mm;
    for (let b = Math.max(0, Math.ceil(v - r)); b <= Math.min(h - 1, v + r); b++) for (let a = Math.max(0, Math.ceil(u - r)); a <= Math.min(w - 1, u + r); a++) { const d = ((a - u) ** 2 + (b - v) ** 2) / (r * r); if (d < 1) each(b * w + a, Math.sqrt(d)); }
  };
  // beside the line the print is only rubbed: paler, soft, most where the fold is hard (the same as along the folds of a wrinkled sheet, sheet/foldLines.ts)
  for (const f of bent) for (let k = 0; k < f.x.length; k++) {
    // (how hard it is pressed changes slowly here, and the zone is nowhere as broad as beside it, nor quite in the middle of the fold)
    let hard = 0, c = 0;
    for (let g = Math.max(0, k - 12); g <= Math.min(f.x.length - 1, k + 12); g += 3) { hard += f.hard[g]; c++; }
    hard /= c;
    const s = k * STEP_MM, much = RUBBED * hard * f.ends[k] * (0.55 + 0.9 * (0.5 + 0.5 * fbm2D(s, 11, seed ^ 0x77, 2.2, 2))), aside = 0.5 * fbm2D(s, 23, seed ^ 0x79, 3.1, 1), b = Math.min(f.x.length - 1, k + 1), a = Math.max(0, b - 1), l = Math.hypot(f.x[b] - f.x[a], f.y[b] - f.y[a]) || 1;
    if (much > 0.01) round(f.x[k] - (aside * (f.y[b] - f.y[a])) / l, f.y[k] + (aside * (f.x[b] - f.x[a])) / l, (0.7 + 1.1 * hard) * (0.6 + 0.9 * (0.5 + 0.5 * fbm2D(s, 31, seed ^ 0x7b, 1.6, 2))), (o, d) => { const v = much * (1 - d) ** 1.7 * (1 + 0.7 * d); if (v > pale[o]) pale[o] = v; });
    if (k % 4 === 0) round(f.x[k], f.y[k], 3.4, (o) => (near[o] = 1));
  }
  for (let o = 0; o < pale.length; o++) if (near[o]) {
    const x = ((o % w) + 0.5 + ox) / mm, y = (Math.floor(o / w) + 0.5 + oy) / mm, soft = pale[o] && pale[o] * (0.3 + 1.4 * Math.min(1, Math.max(0, grain(2.2 * x + 0.9 * y, 2.2 * y - 0.9 * x)))) * (0.7 + 0.6 * (0.5 + 0.5 * fbm2D(x, y, seed ^ 0x7d, 0.9, 2)));
    off(o, 1 - (1 - soft) * (1 - TO_THE_CORE * (split?.(x, y, 1 / mm) ?? 0)));
  }
};

/** What shows of the core beside the line of a fold that was pressed hard, at the most. */
const RUBBED = 0.42;
/** A fold as points STEP_MM apart (`at`: mm, y up, evenly along it), and how hard the sheet was bent there: more where it was pinched, nothing at its ends. */
function bentOf(at: readonly (readonly [number, number])[], long: number, some: number, seed: number): { x: number[]; y: number[]; hard: number[]; ends: number[]; meets: number[] } {
  const f = { x: [] as number[], y: [] as number[], hard: [] as number[], ends: [] as number[], meets: [] as number[] };
  for (let s = 0; s <= long; s += STEP_MM) {
    const t = Math.min(at.length - 1.001, (s / long) * (at.length - 1)), k = Math.floor(t), [ax, ay] = at[k], [bx, by] = at[k + 1];
    const ends = smooth(0, 1, Math.min(s, long - s) / Math.min(3, 0.2 * long)), pinched = smooth(0.36, 0.64, 0.5 + 0.5 * fbm2D(s, 3.7, seed ^ 0x3c5, 4.5, 2));
    f.x.push(ax + (bx - ax) * (t - k)); f.y.push(-(ay + (by - ay) * (t - k)));
    f.ends.push(ends); f.meets.push(0);
    f.hard.push(ends * Math.min(1, (0.3 + 0.7 * pinched) * (0.42 + 0.75 * some)));
  }
  return f;
}
