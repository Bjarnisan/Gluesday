/**
 * The life in a sheet of paper, for the final picture: how the parts of a piece that no glue holds curl up, how wet
 * glue cockles it and how the scissors leave its rim wavy. The scene builder (three/scene3d/build.ts, SceneOptions.photo) adds these
 * heights to the shape a piece takes on what lies under it, so everything that is laid on it later follows.
 *
 * All of it comes from what the card already knows: the adhesive map, the paper, the skill, the seeds. The same card, the same shape.
 * HEIGHTS are ESTIMATED BY EYE from shadows in photos, not measured (no scale and no lamp height is known there; references 06 ransom-letters, 16 scattered-white-cards, 06
 * cut-torn-collage): a glued 20 mm letter stands 0.2-0.6 mm off at its loose edges and up to about 1 mm at a corner; stiff loose card
 * 1-3 mm. Nothing here goes past that by itself.
 */
import type { BuiltPiece } from '../../build/types';
import { fbm2D } from '../../geometry/noise';
import { glueCockleFactor } from '../../glue/glueMap';
import type { PhotoShape } from '../../three/scene3d/photo';
import { cardSheet } from '../../sheet/card';
import { bentTip, cardOutline, wearOf } from './outline';
import { foldsOf } from './creases';
import { tearOf } from './tear';
import { hashSeed, mulberry32 } from '../../util/random';

/** By level: Daycare, Kindergarten, Weekend crafter, Master, God-like. God-like is laid by a perfect hand, but it is still paper. */
const MESSY = [1.8, 1.4, 1, 0.45, 0.1];
export function messOf(skill: number): number {
  const s = Math.min(4, Math.max(0, skill * 4)), i = Math.min(3, Math.floor(s));
  return MESSY[i] + (MESSY[i + 1] - MESSY[i]) * (s - i);
}
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const unit = (...p: (string | number)[]): number => hashSeed(...p) / 4294967296;

/** A coarse grid over a piece, mm of the flat sheet. */
interface Coarse { w: number; h: number; mm: number; free: Float32Array; bond: Float32Array }
const COARSE_MM = 0.6;
const coarse = new WeakMap<BuiltPiece, Coarse>();

function blur(a: Float32Array, w: number, h: number, r: number, passes: number): void {
  const n = Math.max(w, h), l = new Float32Array(n);
  const run = (at: number, step: number, len: number): void => {
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[at + step * Math.min(len - 1, Math.max(0, i))];
    for (let i = 0; i < len; i++) {
      l[i] = s / (2 * r + 1);
      s += a[at + step * Math.min(len - 1, i + r + 1)] - a[at + step * Math.max(0, i - r)];
    }
    for (let i = 0; i < len; i++) a[at + step * i] = l[i];
  };
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) run(y * w, 1, w);
    for (let x = 0; x < w; x++) run(x, w, h);
  }
}

/** How far each spot is from the nearest one that is stuck down (mm), and how well it is stuck. `mm`: per texel. */
function coarseOf(p: BuiltPiece, mm: number): Coarse {
  const old = coarse.get(p);
  if (old && Math.abs(old.mm - COARSE_MM) < 1e-9) return old;
  const f = COARSE_MM / mm, w = Math.max(2, Math.ceil(p.width / f)), h = Math.max(2, Math.ceil(p.height / f));
  const bond = new Float32Array(w * h), far = new Float32Array(w * h).fill(1e6);
  let most = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let s = 0, n = 0;
    for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
      const x = Math.min(p.width - 1, Math.floor((i + (a + 0.5) / 3) * f)), y = Math.min(p.height - 1, Math.floor((j + (b + 0.5) / 3) * f)), k = 4 * (y * p.width + x);
      if (p.fields[k] <= 0) continue;
      n++;
      // (no map: spray, or a glue that leaves none: held everywhere but at the very rim)
      s += p.glue ? p.glue[k] / 255 : smooth(0.3, 1.5, p.fields[k] * mm);
    }
    bond[j * w + i] = n ? s / n : 0;
    most = Math.max(most, bond[j * w + i]);
  }
  // held where the glue is at least half as strong as at its best; two chamfer passes give the way there
  const hold = Math.max(0.15, 0.5 * most);
  for (let k = 0; k < far.length; k++) if (bond[k] >= hold) far[k] = 0;
  const D = COARSE_MM, Q = COARSE_MM * Math.SQRT2;
  const see = (k: number, x: number, y: number, d: number): void => { if (x >= 0 && y >= 0 && x < w && y < h) far[k] = Math.min(far[k], far[y * w + x] + d); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; see(k, x - 1, y, D); see(k, x, y - 1, D); see(k, x - 1, y - 1, Q); see(k, x + 1, y - 1, Q); }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const k = y * w + x; see(k, x + 1, y, D); see(k, x, y + 1, D); see(k, x + 1, y + 1, Q); see(k, x - 1, y + 1, Q); }
  for (let k = 0; k < far.length; k++) far[k] = Math.min(far[k], 14);
  const free = far;
  blur(free, w, h, 1, 2);
  blur(bond, w, h, 2, 2);
  const made = { w, h, mm: COARSE_MM, free, bond };
  coarse.set(p, made);
  return made;
}
function at(a: Float32Array, c: Coarse, x: number, y: number): number {
  const fx = Math.min(c.w - 1.001, Math.max(0, x / c.mm - 0.5)), fy = Math.min(c.h - 1.001, Math.max(0, y / c.mm - 0.5));
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * c.w + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + c.w] * (1 - u) + a[k + c.w + 1] * u) * v;
}

/** The loose part of a sheet rises at this angle from the glue (rise / run), and bends on up with this radius, mm. */
const PEEL = 0.075, CURL_MM = 48;
/** No loose edge stands higher than this by itself, mm. */
const HIGHEST_MM = 1.1;

export const LIFE: PhotoShape = {
  key: 'life11',
  cellMm: 0.2,
  // (the one sheet of all render modes; it takes the place of the scene's own small bow)
  bow(project, W, H) {
    const s = cardSheet(project), wear = s ? wearOf(project) : 0, tip = bentTip(project.id, W, H, wear);
    return { key: `${s?.key ?? 'flat'}|${wear}`, z: s ? (x, y) => s.sheet.height(x, -y) + tip(x, -y) : () => 0, outline: cardOutline(project.id, W, H, wear) };
  },
  folds: foldsOf,
  foldMm: 0.32,
  rimMm: 0.22,
  rim: (skill, d) => 1 - (0.12 + 0.12 * Math.min(1, messOf(skill))) * Math.max(0, 1 - d / 0.22),
  tear: tearOf,
  // (office paper: twelve layers of 0.3 mm card go into no pair of scissors)
  snow: { thicknessMm: 0.11, stiffness: 0.25, lift: 0.4 },
  tape(l) {
    const seed = hashSeed(l.seed, 'tape-life'), rnd = mulberry32(seed), messy = messOf(l.laid?.skill ?? 0.5), half = l.lengthMm / 2, wide = l.widthMm / 2;
    // a hand lays a strip with a few pinched wrinkles across it and some trapped air; its ends do not lie down quite
    const folds = Array.from({ length: Math.round((1 + 0.09 * l.lengthMm) * messy) }, () => ({ u: (rnd() * 2 - 1) * half, v: (rnd() * 2 - 1) * wide, a: (rnd() - 0.5) * 1.1, w: 0.22 + 0.3 * rnd(), l: wide * (0.35 + 0.9 * rnd()), h: (0.07 + 0.14 * rnd()) * Math.min(1.2, 0.4 + 0.6 * messy) }));
    const air = Array.from({ length: Math.round(0.012 * l.lengthMm * l.widthMm * messy) }, () => ({ u: (rnd() * 2 - 1) * half, v: (rnd() * 2 - 1) * wide, r: 0.7 + 1.9 * rnd() ** 2, h: 0.05 + 0.1 * rnd(), q: 0.6 + 0.8 * rnd() }));
    const ends = [0, 1].map(() => (0.08 + 0.4 * rnd()) * messy);
    return (u, v) => {
      let z = 0.02 + 0.05 * messy * Math.max(0, 0.3 + fbm2D(u, v, seed, 6, 2));
      for (const f of folds) {
        const c = Math.cos(f.a), s = Math.sin(f.a), x = (u - f.u) * c + (v - f.v) * s + 0.25 * f.w * fbm2D(v, u, seed ^ 9, 2, 1), y = (v - f.v) * c - (u - f.u) * s;
        if (Math.abs(x) < 4 * f.w && Math.abs(y) < f.l) z += f.h * Math.exp(-((x / f.w) ** 2)) * (1 - (y / f.l) ** 2);
      }
      for (const b of air) {
        const d = ((u - b.u) / b.r) ** 2 + ((v - b.v) / (b.r * b.q)) ** 2;
        if (d < 1) z += b.h * (1 - d) ** 2;
      }
      const e = half - Math.abs(u);
      if (e < 4) z += ends[u > 0 ? 1 : 0] * ((4 - Math.max(-1, e)) / 5) ** 2 * (0.6 + 0.6 * fbm2D(v, u > 0 ? 40 : 0, seed ^ 5, 9, 1));
      return Math.max(0, z);
    };
  },
  piece(p, { mm, skill, grain }) {
    const paper = p.paper, look = p.look, messy = messOf(skill), foam = look.glue.type === 'foam-pads';
    const c = coarseOf(p, mm), seed = hashSeed(p.seed, p.key, 'life'), soft = 1 - paper.stiffness;
    // (a small piece is stiff for its size: a glued letter lies nearly flat, ref 06 ransom-letters)
    const big = 0.35 + 0.65 * smooth(8, 50, Math.min(p.width, p.height) * mm);
    // no two are stuck down alike: most letters lie nearly flat, some do not, and here and there one corner stands up
    const small = 1 - smooth(14, 45, Math.min(p.width, p.height) * mm), luck = unit(p.seed, p.key, 'luck'), corner = unit(p.seed, p.key, 'corner');
    const loose = (0.55 + 0.9 * look.glue.lift) * messy * big * (1 - small * (0.75 - 0.9 * luck ** 2));
    const pops = foam || corner > 0.28 * Math.min(1.6, messy) ? 0 : small * messy * (0.25 + 0.4 * luck), way = Math.PI * (0.25 + 0.5 * Math.floor(4 * unit(p.seed, p.key, 'way'))) + 0.5 * (luck - 0.5);
    const W = p.width * mm, H = p.height * mm, pc = Math.cos(way), ps = Math.sin(way), tip = (Math.abs(pc) * W + Math.abs(ps) * H) / 2;
    const curl = (1 / CURL_MM) * (0.5 + 0.9 * soft);
    // wet glue: ridges along the grain, narrower in thin paper
    const wet = Math.min(1, 1.4 * glueCockleFactor(look, paper)), ridge = 7 + 7 * paper.stiffness;
    const wide = smooth(35, 100, Math.min(p.width, p.height) * mm), swell = foam ? 0.05 : (0.16 + 0.3 * soft) * big * (1 + 1.6 * wide) * (0.25 + 0.75 * messy), long = (15 + 20 * paper.stiffness) * (1 + 0.7 * wide);
    const gc = Math.cos(grain), gs = Math.sin(grain);
    const blade = look.cut.tool === 'knife' || look.cut.tool === 'laser' || look.cut.punched ? 0.3 : look.cut.tool === 'torn' ? 0.8 : 1;
    return (u, v, edgeMm) => {
      const x = u, y = -v; // (texel axes, mm)
      const free = foam ? 0 : Math.max(0, at(c.free, c, x, y) - 0.4), bond = foam ? 1 : at(c.bond, c, x, y);
      // one side of a piece lets go more than another, and two or three spots of it most
      const will = 0.25 + 1.5 * smooth(-0.45, 0.6, fbm2D(u, v, seed, 24, 2));
      let z = loose * will * (PEEL * free + 0.5 * curl * free * free);
      z /= 1 + z / HIGHEST_MM;
      // no hand smooths a sheet down everywhere: soft swells some centimetres long, shorter and higher in thin paper
      z += swell * Math.max(0, 0.5 + 0.62 * fbm2D(u, v, seed ^ 0x1f7, long, 2));
      if (pops > 0) z += pops * smooth(0.35, 1.05, ((u - W / 2) * pc + (v + H / 2) * ps) / tip) ** 1.4;
      if (wet > 0.01) {
        const a = u * gc + v * gs, b = -u * gs + v * gc;
        z += 0.4 * wet * messy ** 0.5 * (0.35 + 0.65 * Math.min(1, bond * 1.5)) * Math.max(0, 0.5 + 0.75 * fbm2D(a / 2.8, b, seed ^ 0x3c1, ridge, 2));
      }
      // the bite of the blades: the rim waves a little, a few mm long, gone 2 mm in
      if (edgeMm < 4) {
        const q = Math.exp(-Math.max(0, edgeMm) / 1.3);
        z += 0.17 * blade * messy * q * (0.4 + 0.6 * Math.min(1, free / 2)) * Math.max(0, 0.45 + fbm2D(u, v, seed ^ 0x77, 5.5, 2));
      }
      return z;
    };
  },
};
