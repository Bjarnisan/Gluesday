/**
 * What a sheet of paper is like (model/pulp.ts) and what happened to it since: a smudge, faded corners (photo quality). Dents and creases are real height: shape/kinks.ts. Those belong
 * to the piece. Same card, same seeds: same picture.
 */
import { fbm2D } from '../../geometry/noise';
import { CLUMP_STRETCH, type Nature, type White } from '../../model/pulp';
import type { Project } from '../../model/types';
import { effectiveDefault } from '../../state/pieceDefaults';
import { hashSeed, mulberry32 } from '../../util/random';
import { wearOf } from '../shape/outline';

/** What a card says about its sheets. perfect: made by the best hands there are, from paper without a flaw. bent: the corner that shape/outline.ts bends (x + 2 y, y up), no second fold there. aged, wrinkled: the card's own sheet, 0..1. */
export function handled(p: Project): { card: string; wear: number; perfect: boolean; bent: number; aged: number; wrinkled: number; fibred: boolean; measured: boolean; flecksFull: boolean; dyed: boolean; drawnRemains: boolean } {
  return { card: p.id, wear: wearOf(p), perfect: effectiveDefault(p, 'skill') >= 0.99, bent: bentCorner(p.id), aged: p.background.paper.aging, wrinkled: p.background.paper.wrinkle, fibred: p.fibredAs === 1, measured: !!p.measuredAs, flecksFull: (p.measuredAs ?? 0) >= 3, dyed: p.measuredAs === 4, drawnRemains: p.tracedAs === 1 };
}
export function bentCorner(id: string): number { const k = Math.floor(4 * mulberry32(hashSeed(id, 'tip'))()); return (k & 1) + 2 * (1 - (k >> 1)); }

/** What happened to a sheet. smudge: a finger that was not clean. faded: lay in the sun, or was rubbed. */
export type MarkKind = 'smudge' | 'faded';
export interface Mark { kind: MarkKind; x: number; y: number;
  /** How far it reaches, mm. */
  r: number;
  /** 0..1 */
  strong: number }
export const MOST_MARKS = 5;
/** scene3d has y up, the tracer y down. */
export const yDown = (m: Mark): Mark => ({ ...m, y: -m.y });

/**
 * box: x0, y0, x1, y1 of the sheet, mm. wear: 0 = never touched (skill at its best), 1 = as usual. cards get more than pieces: they are
 * larger and lie at the bottom of the work. `skipCorner`: this corner is bent in earnest (shape/outline.ts bentTip): 0 to 3, x + 2 y.
 */
export function marksOf(seed: number, box: readonly [number, number, number, number], wear: number, card: boolean, dyed: number, skipCorner = -1): Mark[] {
  if (!(wear > 0)) return [];
  const r = mulberry32(hashSeed(seed, 'marks')), [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, small = Math.min(w, h), out: Mark[] = [];
  const most = Math.min(1, 0.55 + 0.45 * wear), luck = (p: number): boolean => r() < p * Math.min(1.4, wear);
  if (small < 12) return [];
  // (what a dent took of the dice before it became height, so that the smudges stay where they were)
  if (luck(card ? 0.85 : small > 25 ? 0.4 : 0)) for (let k = 0; k < 4; k++) r();
  if (card && luck(0.7)) {
    // a finger holds a card by its edge
    const side = Math.floor(4 * r()), t = 0.15 + 0.7 * r(), d = 3 + 4 * r();
    out.push({ kind: 'smudge', x: side === 0 ? x0 + d : side === 1 ? x1 - d : x0 + w * t, y: side === 2 ? y0 + d : side === 3 ? y1 - d : y0 + h * t, r: 5 + 3 * r(), strong: most * (0.5 + 0.5 * r()) });
  }
  if (card && luck(0.2)) for (let k = 0; k < (Math.floor(4 * r()) === skipCorner ? 2 : 3); k++) r();
  if (dyed > 0.2 && small > 18 && luck(card ? 0.6 : 0.45)) {
    const side = r() < 0.5, t = r();
    out.push({ kind: 'faded', x: side ? (r() < 0.5 ? x0 : x1) : x0 + w * t, y: side ? y0 + h * t : r() < 0.5 ? y0 : y1, r: small * (0.35 + 0.35 * r()), strong: most * (0.4 + 0.6 * r()) });
  }
  return out.slice(0, MOST_MARKS);
}

/** A pencil line that was cut along, and not quite: is there one on this piece? */
export const traced = (seed: number, wear: number): boolean => wear > 0 && mulberry32(hashSeed(seed, 'traced'))() < 0.25 * Math.min(1.5, wear);
/** How dark it is at a point: e = mm in from the cut. It comes and goes, as the scissors ran nearer or further. */
export function pencilAt(x: number, y: number, e: number, seed: number): number {
  if (e > 2) return 0;
  const there = Math.min(1, Math.max(0, (fbm2D(x, y, seed, 13, 1) - 0.22) * 5)), at = 0.4 + 0.6 * fbm2D(x, y, seed + 7, 14, 1), off = Math.abs(e - at) / 0.16;
  return there * Math.exp(-off * off) * (0.75 + 0.5 * fbm2D(x, y, seed + 13, 0.4, 1));
}

/** Glue under thin paper fills the air between fibres and lets the darker thing below through: how much at most. ESTIMATE. */
const DABS = 0.032;
/** Spots of glue that show through: thin white paper that was stuck with something wet. thick: mm. */
export function dabsOf(glue: string | undefined, thick: number, seed: number): number {
  const wet = glue === 'pva' ? 1 : glue === 'glue-stick' ? 0.45 : 0;
  return wet > 0 && thick < 0.14 ? wet * Math.min(1, (0.14 - thick) / 0.04) * (0.6 + 0.4 * mulberry32(hashSeed(seed, 'dabs'))()) : 0;
}
/** In a material's row (table.ts): nature 4 floats (the second is how old it is: age.ts), pulp 4, white 4, felt 4, then 4 per mark: x, y, r, kind + how strong. */
export const NATURE_FLOATS = 16 + 4 * MOST_MARKS;
/** What relief shows of a white sheet needs no paint: these shares of its clouds and of their yellow and blue are left (model/pulp.ts WHITES was measured before there was any). */
const WHITE_CLOUDS = 0.5, WHITE_TINT = 0.6;
/** Relief and single fibres add to what pulp does here, more than in the other views: this share of its clumps is left, and dyed sheets are as uneven as the real ones (measured per
 *  colour of light, 1 to 3 mm: red paper 2 % in red light and 6 in green, green 3 in green and 4 in blue, orange 0.5, 3 and 5, blue 2 in blue, 5 in green, 7 in red). */
const PHOTO_CLUMPS = 0.85, DYED_CLUMPS = 0.45;
/** felt: slope of the felt's pattern, its size mm, 1 = a smooth sheet, 1 = dyed construction paper (felt.ts). */
export function natureRow(n: Nature | undefined, marks: readonly Mark[] | undefined, w?: White & { dabs: number }, felt: readonly [number, number, number, number] = [0, 1, 0, 0]): number[] {
  // (below -0.5 the fourth number says: a card with the mark fibredAs, and how many loose fibres lie on this sheet, as -1 - loose)
  const out = n ? [n.size, 0, n.turn, n.loose === undefined ? n.hairs : -1 - n.loose, n.floc * (felt[3] ? DYED_CLUMPS : PHOTO_CLUMPS), n.flocMm] : [1, 0, 0, 0, 0, 1];
  out.push(...(w ? [w.mm, DABS * w.dabs, w.share * WHITE_CLOUDS, w.drift * WHITE_TINT, w.shade, 1] : [1, 0, 0, 0, 0, 0]), ...felt);
  for (let k = 0; k < MOST_MARKS; k++) { const m = marks?.[k]; out.push(...(m ? [m.x, m.y, m.r, { smudge: 2, faded: 4 }[m.kind] + Math.min(0.99, m.strong)] : [0, 0, 0, 0])); }
  return out;
}

const GREEN_LESS = 0.55, LIGHT_MORE = 0.5;
/** The rule of dyedUneven below, for a test. c: the colour, linear. */
export function dyedUneven(c: readonly [number, number, number]): number {
  const step = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const own = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], green = step(0.1, 0.5, (c[1] - Math.max(c[0], c[2])) / Math.max(c[1], 1e-3));
  return (1 - GREEN_LESS * green) * (1 + LIGHT_MORE * step(0.3, 0.5, own));
}
export const NATURE_WGSL = /* wgsl */ `
const SLOW_CLOUD = 0.3; const LUMP_GAIN = 2.9; const WHITE_FIBRE = 0.03;
/** x: how much darker, y: how much paler it made the sheet. */
fn markTone(M: Matter, p: vec2f) -> vec2f {
  var o = vec2f(0.0);
  for (var k = 0; k < ${MOST_MARKS}; k++) {
    let q = M.marks[k]; if (q.w < 1.0) { break; }
    let kind = floor(q.w); let a = fract(q.w); let d = p - q.xy; let g = dot(d, d) / (q.z * q.z);
    if (kind == 2.0) {
      // (the ridges of the finger are only a hint, and it slid)
      if (g < 4.0) { let v = vec2f(0.8 * d.x + 0.6 * d.y, 0.8 * d.y - 0.6 * d.x); o.x += 0.075 * a * exp(-1.6 * g) * (0.35 + 0.65 * smoothstep(0.25, 0.7, vnoise(v * vec2f(0.5, 0.9)))) * (0.85 + 0.15 * sin(length(d + vec2f(3.0, 1.0)) * 11.0)); }
    } else if (kind == 3.0) {
      let t = dot(d, vec2f(cos(q.z), sin(q.z))) + 1.1 * (vnoise(p * 0.17 + q.xy) - 0.5) + 0.35 * (vnoise(p * 0.5) - 0.5); let e = 0.5 * a * exp(-t * t / 0.03) * smoothstep(0.35, 0.8, vnoise(p * 1.9)); o += vec2f(0.05, 0.5) * e;
    } else if (kind == 4.0) { o.y += 0.08 * a * exp(-g) * (0.75 + 0.5 * vnoise(p * 0.13 + q.xy)); }
  }
  return o;
}
/** Clumps of pulp, longer along the way of the machine: about 1 (standard deviation) in each octave, less in the largest (model/pulp.ts). */
fn flocs(M: Matter, p: vec2f, mm: f32) -> f32 {
  let c = cos(M.nature.z); let s = sin(M.nature.z); var q = vec2f((c * p.x + s * p.y) / ${CLUMP_STRETCH.toFixed(2)}, c * p.y - s * p.x) + 61.0 * fract(M.seed * 3.31); var o = 0.0;
  // (their outlines wander: the squares of the noise showed as a weave)
  q += mm * 0.9 * (vec2f(vnoise(q / (0.8 * mm) + 3.0), vnoise(q / (0.8 * mm) + 83.0)) - 0.5);
  for (var k = 0; k < 4; k++) { let n = f32(k); o += vec4f(0.34, 0.7, 1.15, 1.35)[k] * (vnoise((q * mat2x2f(cos(n), sin(n), -sin(n), cos(n))) / (mm * vec4f(2.2, 1.03, 0.49, 0.235)[k]) + 17.0 * n) - 0.5); }
  return 4.7 * o;
}
/** Dyed construction paper has slow clouds too, some 5 to 10 mm (same reference as DYED_FELT in table.ts). */
fn slowCloud(M: Matter, p: vec2f) -> f32 { let q = (p + 47.0 * fract(M.seed * vec2f(2.93, 6.17))) / M.pulp.y; return 4.7 * SLOW_CLOUD * (0.6 * vnoise(q / 5.6) + 0.4 * vnoise(q / 3.4 + 19.0) - 0.5); }
/** Of dyed construction paper, how uneven its dye is, by its colour: beside real sheets (references 03, 08, 18, 24; four of each and more) green ones of ours were 1.8 times as rough
 *  from 0.35 to 1.4 mm and yellow ones 0.7 times. Other colours stay: there are too few real sheets of them to say. */
fn dyedUneven(c: vec3f, own: f32) -> f32 { let green = smoothstep(0.1, 0.5, (c.g - max(c.r, c.b)) / max(c.g, 1e-3)); return (1.0 - ${GREEN_LESS} * green) * (1.0 + ${LIGHT_MORE} * smoothstep(0.3, 0.5, own)); }
/** White paper at a point, times its colour: its own shade, lighter and darker and yellower clouds, and glue that shows through from below. */
fn whiteAt(M: Matter, p: vec2f, px: f32) -> vec3f {
  if (M.white.w < 0.5) { return vec3f(1.0); }
  let q = p + 71.0 * fract(M.seed * vec2f(5.77, 9.31));
  let slow = 3.4 * (0.62 * vnoise(q / 24.0) + 0.38 * vnoise(q / 9.5 + 9.0) - 0.5);
  let mid = 3.4 * (0.6 * vnoise(q / 3.4 + 27.0) + 0.4 * vnoise(q / 1.5 + 41.0) - 0.5);
  let warm = M.white.z + M.white.y * (slow + 0.7 * mid);
  var o = vec3f(1.0 + 0.34 * warm, 1.0, 1.0 - warm) * (1.0 + M.white.x * flocs(M, p, M.pulp.z) - 0.35 * M.white.y * slow) * (1.0 - fleckAt(M, p));
  // (watercolour paper shows the fibres that lie on top, long ones and short, a little paler or a little in shade)
  if (M.felt.z < -0.5) { o *= 1.0 + WHITE_FIBRE * (hairs(M, p, px) + hairs(M, 2.3 * p + 7.0, 2.3 * px)); }
  if (M.pulp.w > 0.0) {
    // (each spot lies whole in its own square. It dried from its rim in, so the rim is a little darker)
    let g = p / 19.0 + 31.0 * fract(M.seed * 2.39); let id = floor(g); let h = hash4(id + 7.0);
    if (h.w < 0.55) {
      let r = 0.13 + 0.12 * h.z; let d = length((g - id - 0.4 - 0.2 * h.xy) * vec2f(1.0, 0.75 + 0.5 * h.z)) + 0.09 * (vnoise(q / 2.6) - 0.5) + 0.03 * (vnoise(q / 0.8) - 0.5); let t = (d - r) * 19.0;
      o *= 1.0 - M.pulp.w * (smoothstep(0.7, -0.7, t) * 0.8 + 0.35 * exp(-t * t / 0.35)) * vec3f(0.9, 1.0, 1.15);
    }
  }
  return o;
}
/**
 * Dyed construction paper is groundwood laid down on a moving wire: short thin fibres and streaks, paler and darker, lying mostly one way (M.nature.z, the way the sheet ran through the machine).
 * That is its grain far more than its clouds are (real sheets: references 08, 14, 24 and 03; streaks of 1 to 2 mm, 0.2 to 0.3 mm wide, and most of the unevenness under 1 mm).
 * x: paler and darker streaks, about 1 = one standard deviation; its mean is 0, so the colour stays. y: a single pale fibre here, 0..1.
 */
fn streaks(M: Matter, p: vec2f, px: f32) -> vec2f {
  let c = cos(M.nature.z); let s = sin(M.nature.z); var q = vec2f(c * p.x + s * p.y, c * p.y - s * p.x) + 47.0 * fract(M.seed * vec2f(7.19, 3.43));
  q.y += 0.3 * (vnoise(q / 2.3 + 11.0) - 0.5) + 1.6 * (vnoise(q / 5.5 + 3.0) - 0.5);   // (they do not run in ruled lines)
  var o = 0.0;
  for (var k = 0; k < 3; k++) {
    let size = array<vec2f, 3>(vec2f(1.7, 0.36), vec2f(0.8, 0.23), vec2f(0.34, 0.17))[k]; let a = vec3f(0.11, -0.17, 0.05)[k];
    let at = mat2x2f(cos(a), sin(a), -sin(a), cos(a)) * q / size + 23.0 * f32(k);
    // (a pattern finer than a dot of the picture can show is left out, not turned into sparkle)
    o += vec3f(0.25 + 0.3 * fract(M.seed * 5.3), 0.68, 0.68)[k] * (vnoise(at) - 0.5) * min(1.0, size.y / (0.9 * max(px, 1e-4)));
  }
  var pale = 0.0;
  for (var l = 0; l < 2; l++) {
    let size = vec2f(2.4, 0.7); let g = q / size + vec2f(0.37, 0.61) * f32(l) * 3.0; let id = floor(g); let h = hash4(id + 19.0 * f32(l) + 5.0);
    if (h.w > 0.3) { continue; }
    let k = hash4(id * 2.3 + 29.0); let d = (g - id - vec2f(0.5, 0.3 + 0.4 * h.y)) * size; let long_ = 0.35 + 0.6 * h.x; let wide = select(0.045 + 0.04 * h.z, 0.018 + 0.018 * h.z, fineDots());
    let across = d.y - (k.x - 0.5) * 1.1 * d.x; let end = 1.0 - d.x * d.x / (long_ * long_); if (end <= 0.0) { continue; }
    let w = max(wide, 0.7 * px); let much = (wide / w) * exp(-across * across / (w * w)) * smoothstep(0.0, 0.35, end) * (0.5 + 0.5 * k.y);
    if (k.z < 0.7) { pale += much; } else { o -= 0.8 * much; }   // (stronger, they were scratches)
  }
  return vec2f(5.2 * o, pale);
}
/** Single fibres: above 0 a paler one, below a darker. Each lies whole in its own square, so one look tells. */
fn hairs(M: Matter, p: vec2f, px: f32) -> f32 {
  var o = 0.0;
  for (var l = 0; l < 3; l++) {
    let size = select(3.1, 2.3, l == 1); let t = 1.1 * f32(l); let q = mat2x2f(cos(t), sin(t), -sin(t), cos(t)) * p / size + vec2f(13.7, 5.1) * f32(l + 1) + 31.0 * M.seed; let id = floor(q);
    let h = hash4(id + 3.0 * f32(l)); if (h.w > 0.62) { continue; }
    let k = hash4(id * 1.7 + 11.0); let a = 6.2831853 * h.z; let u = vec2f(cos(a), sin(a)); let half_ = 0.16 + 0.24 * k.x; let v = (q - id - 0.42 - 0.16 * h.xy);
    let along = dot(v, u); if (abs(along) > half_) { continue; }
    let across = dot(v, vec2f(-u.y, u.x)) + (k.y - 0.5) * 0.9 * (along * along / half_ - 0.3 * half_);
    let wide = select(0.045 + 0.05 * k.z, 0.018 + 0.02 * k.z, fineDots()); let w = max(wide, 0.7 * px) / size; let end = 1.0 - along * along / (half_ * half_);
    o += select(-0.7, 1.0, k.w > 0.32) * (wide / size / w) * exp(-across * across / (w * w)) * smoothstep(0.0, 0.3, end);
  }
  return o;
}
/**
 * The pale fibres of a dyed sheet. Sown evenly and all alike they read as drawn (a blind test, 30 Dec): pulp clumps them, so they lie in
 * patches with bare paper between, many are short and faint and a few long and bright, and more lie the way the sheet ran than across it.
 * Above 0 a paler one, below a darker, as hairs(). Never repeats: everything hangs on the place in mm and the piece's own seed.
 */
fn dyedHairs(M: Matter, p: vec2f, px: f32) -> f32 {
  let r = p + 53.0 * fract(M.seed * vec2f(4.37, 9.11));
  let lot = 2.0 * smoothstep(0.33, 0.67, 0.6 * vnoise(r / 6.5) + 0.4 * vnoise(r / 17.0 + 5.0));   // (how many lie here: 1 on the whole)
  var o = 0.0;
  for (var l = 0; l < 4; l++) {
    let size = select(3.1, 2.3, (l & 1) == 1); let t = 1.1 * f32(l); let turn = mat2x2f(cos(t), sin(t), -sin(t), cos(t));
    let q = turn * p / size + vec2f(13.7, 5.1) * f32(l + 1) + 31.0 * M.seed; let id = floor(q);
    let h = hash4(id + 3.0 * f32(l)); if (h.w > 0.55 * lot) { continue; }
    let k = hash4(id * 1.7 + 11.0); let long_ = 0.5 * (k.x + k.z); let half_ = 0.07 + 0.34 * long_ * long_;
    let way = M.nature.z + 3.14159265 * floor(2.0 * fract(k.y * 7.3)) + 1.4 * (h.z - 0.5);
    let a = select(6.2831853 * h.z, way, fract(k.y * 13.7) < 0.55); let u = turn * vec2f(cos(a), sin(a));
    let v = q - id - (half_ + (1.0 - 2.0 * half_) * h.xy);
    let along = dot(v, u); if (abs(along) > half_) { continue; }
    let across = dot(v, vec2f(-u.y, u.x)) + (k.y - 0.5) * 0.9 * (along * along / half_ - 0.3 * half_);
    let wide = select(0.035 + 0.06 * k.z * k.z, 0.014 + 0.024 * k.z * k.z, fineDots()); let w = max(wide, 0.7 * px) / size; let end = 1.0 - along * along / (half_ * half_);
    let bright = 0.55 + 2.5 * k.x * k.x * k.x * k.x;
    o += select(-0.7, 1.0, k.w > 0.32) * bright * (wide / size / w) * exp(-across * across / (w * w)) * smoothstep(0.0, 0.3, end);
  }
  return o;
}
/**
 * The loose fibres of a dyed sheet on a card with the mark fibredAs (PAP-076; model/pulp.ts looseOf says how many, M.nature.w = -1 - that).
 * About two thirds as many as dyedHairs sows, in bunches with bare places, and no two alike: half deeper than the sheet, a third paler in its
 * own hue, one in eight nearly white; most just above the grain and a few plain; many short and few long, thin to as wide as before, nearly
 * straight to curled, their ends dying away. x: ln of what a dyed one does to the sheet's colour; y: a nearly white one, 0..1 (loosened).
 */
fn looseFibres(M: Matter, p: vec2f, px: f32, amount: f32) -> vec2f {
  let r = p + 53.0 * fract(M.seed * vec2f(4.37, 9.11));
  let lot = (1.9 * smoothstep(0.36, 0.66, 0.6 * vnoise(r / 5.5) + 0.4 * vnoise(r / 16.0 + 5.0)) + 0.1) * min(amount, 1.15);
  var o = vec2f(0.0);
  for (var l = 0; l < 4; l++) {
    let size = select(3.1, 2.3, (l & 1) == 1); let t = 1.1 * f32(l); let turn = mat2x2f(cos(t), sin(t), -sin(t), cos(t));
    let q = turn * p / size + vec2f(13.7, 5.1) * f32(l + 1) + 31.0 * M.seed; let id = floor(q);
    let h = hash4(id + 3.0 * f32(l)); if (h.w > 0.42 * lot) { continue; }
    let k = hash4(id * 1.7 + 11.0); let half_ = 0.075 * (1.0 + 5.0 * pow(k.x, 2.5));
    let way = M.nature.z + 3.14159265 * floor(2.0 * fract(k.y * 7.3)) + 1.4 * (h.z - 0.5);
    let a = select(6.2831853 * h.z, way, fract(k.y * 13.7) < 0.45); let u = turn * vec2f(cos(a), sin(a));
    let v = q - id - (half_ + (1.0 - 2.0 * half_) * h.xy);
    let along = dot(v, u); if (abs(along) > half_) { continue; }
    let b = 2.0 * k.y - 1.0;
    let across = dot(v, vec2f(-u.y, u.x)) + 1.2 * b * abs(b) * (along * along / half_ - 0.3 * half_) + 0.14 * half_ * k.z * sin(5.0 * along / half_ + 6.3 * fract(k.w * 5.1));
    let wide = select(0.035 + 0.06 * k.z * k.z, 0.014 + 0.024 * k.z * k.z, fineDots()) * (0.6 + 0.5 * fract(k.w * 7.3));
    let w = max(wide, 0.7 * px) / size; let end = 1.0 - along * along / (half_ * half_);
    // (half sunk in: it comes up out of the sheet and goes down again)
    let up = 0.5 + 0.5 * smoothstep(0.25, 0.75, vnoise(vec2f(along * size / 0.4 + 40.0 * h.x, 7.0 * f32(l) + 0.5)));
    // (a thin one gives less than a wide one, but not so little as its share of a dot of the picture: then none showed)
    let much = sqrt(wide / size / w) * exp(-across * across / (w * w)) * smoothstep(0.0, 0.75, end) * up;
    let kind = fract(h.z * 37.0 + k.w * 11.0); let strong = pow(fract(h.x * 17.0 + k.z * 3.0), 2.5);
    if (kind >= 0.875) { o.y = max(o.y, (0.4 + 0.45 * strong) * much); } else { o.x += select(0.4 + 0.8 * strong, -(0.55 + 0.9 * strong), kind < 0.5) * much; }
  }
  return o;
}
/** A dyed sheet on a card with measuredAs 4 (model/measuredPaper.ts dyedOf): the whole part of the third number is 1 + how uneven it is, in thousandths. */
fn softDyed(M: Matter) -> bool { return M.flecks.z >= 1.0; }
/** Lumps of pulp of half a mm to 9 mm, each size turned and laid its own way so that no grid shows: about 1 from one mm to the next (measured on the picture). */
fn lumps(M: Matter, p: vec2f) -> f32 {
  var q = p + 61.0 * fract(M.seed * vec2f(5.31, 2.77)); q += 0.5 * (vec2f(vnoise(q / 3.1 + 3.0), vnoise(q / 3.1 + 83.0)) - 0.5); var o = 0.0;
  for (var k = 0; k < 5; k++) { let n = f32(k); let a = 0.7 + 1.1 * n; o += vec4f(0.7, 0.85, 1.0, 1.0)[min(k, 3)] * select(1.0, 0.8, k == 4) * (vnoise(mat2x2f(cos(a), sin(a), -sin(a), cos(a)) * q * vec4f(0.14, 0.3, 0.62, 1.15)[min(k, 3)] * select(1.0, 1.9, k == 4) + 17.0 * n) - 0.5); }
  return LUMP_GAIN * o;
}
/** The sheet with its lumps. What one sees of a dark sheet is for a good part its sheen: what is uneven there is both. */
fn lumped(M: Matter, c: vec3f, p: vec2f) -> vec3f {
  let y = max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-4); let n = lumps(M, p);
  return max(c + (floor(M.flecks.z) - 1.0) * 0.001 * n * (y + M.f0) * mix(vec3f(1.0), c / y, 0.7), 0.3 * c);
}
/** Its flecks: fibres from a tenth of a mm to one mm, soft at the side and dying away at the ends, most of them hardly off the sheet's own tone and a few plain;
 *  a paler one is greyer as well, never the sheet's colour turned up. */
fn softFlecked(M: Matter, c: vec3f, p: vec2f, px: f32) -> vec3f {
  let r = p + 37.0 * fract(M.seed * vec2f(3.71, 8.53)); let y = max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 1e-4); let lit = (y + M.f0) * mix(vec3f(1.0), c / y, 0.55);
  // (in bunches, with bare places between)
  let chance = M.flecks.x * 0.02 * (0.3 + 1.4 * smoothstep(0.3, 0.7, vnoise(r / 6.5 + 5.0))); let share = floor(M.flecks.w) * 0.01; let orange = fract(M.flecks.w); let paler = fract(M.flecks.y);
  var o = c;
  for (var l = 0; l < 2; l++) {
    var turn = mat2x2f(1.0, 0.0, 0.0, 1.0); if (l == 1) { turn = mat2x2f(0.8290376, 0.5591929, -0.5591929, 0.8290376); }
    let q = turn * r / 2.0 + vec2f(11.3, 4.7) * f32(l); let id = floor(q);
    let h = hash4(id + 43.0 * f32(l) + 7.0); if (h.w > chance) { continue; }
    let k = hash4(id * 1.9 + 3.0); let half_ = 0.06 + 0.44 * k.x * k.x * k.x;   // mm
    let a = 6.2831853 * h.z; let u = turn * vec2f(cos(a), sin(a)); let v = (q - id - 0.25 - 0.5 * h.xy) * 2.0;
    let along = dot(v, u) / half_; if (abs(along) > 1.0) { continue; }
    let across = dot(v, vec2f(-u.y, u.x)) + (k.y - 0.5) * 0.7 * half_ * (along * along - 0.33);
    let wide = 0.055 + 0.05 * k.z; let w = max(wide, 0.7 * px);
    let strong = fract(k.w * 7.3); let end = 1.0 - along * along;
    let much = (wide / w) * exp(-across * across / (w * w)) * end * end * (0.3 + 1.1 * strong * strong * strong);
    if (fract(k.w * 13.1) < orange) { o = mix(o, vec3f(0.62, 0.36, 0.2), clamp(0.45 * much, 0.0, 0.5)); }
    else if (fract(k.z * 17.0 + h.x) < share) { o += paler * much * lit; } else { o = max(o - fract(M.flecks.z) * much * lit, 0.3 * c); }
  }
  return min(o, vec3f(0.97));
}
fn looseIn(M: Matter) -> f32 { return -1.0 - M.nature.w; }
/** The flecks of measured coloured paper (model/measuredPaper.ts): short straight fibres, 0.25 to 0.7 mm long and about 0.12 wide, each
 *  whole in its own square of 2 mm, in two layers that do not line up. Paler ones, darker ones, and on some colours orange ones. */
fn flecked(M: Matter, c: vec3f, p: vec2f, px: f32) -> vec3f {
  let r = p + 37.0 * fract(M.seed * vec2f(3.71, 8.53));
  let chance = M.flecks.x * 0.02; let share = floor(M.flecks.w) * 0.01; let orange = fract(M.flecks.w);
  // (a whole one over the share of paler: model/measuredPaper.ts, full)
  let full = M.flecks.y >= 1.0; let paler = M.flecks.y - f32(full);
  var o = c;
  for (var l = 0; l < 2; l++) {
    var turn = mat2x2f(1.0, 0.0, 0.0, 1.0); if (l == 1) { turn = mat2x2f(0.8290376, 0.5591929, -0.5591929, 0.8290376); }
    let q = turn * r / 2.0 + vec2f(11.3, 4.7) * f32(l); let id = floor(q);
    let h = hash4(id + 43.0 * f32(l) + 7.0); if (h.w > chance) { continue; }
    let k = hash4(id * 1.9 + 3.0);
    let half_ = 0.14 + 0.2 * k.x * k.x;   // mm
    let way = M.nature.z + 3.14159265 * floor(2.0 * fract(k.y * 7.3)) + 1.2 * (h.z - 0.5);
    let a = select(6.2831853 * h.z, way, fract(k.y * 13.7) < 0.4); let u = turn * vec2f(cos(a), sin(a));
    let v = (q - id - 0.25 - 0.5 * h.xy) * 2.0;
    let along = dot(v, u); if (abs(along) > half_) { continue; }
    let across = dot(v, vec2f(-u.y, u.x));
    let wide = 0.062 + 0.025 * k.z; let w = max(wide, 0.6 * px);
    let much = (wide / w) * exp(-across * across / (w * w)) * smoothstep(0.0, 0.45, 1.0 - along * along / (half_ * half_)) * (0.6 + 0.8 * fract(k.w * 7.3));
    if (fract(k.w * 13.1) < orange) { o = mix(o, vec3f(0.8, 0.42, 0.2), clamp(0.7 * much, 0.0, 0.8)); }
    else { o *= 1.0 + select(-M.flecks.z, paler, fract(k.z * 17.0 + h.x) < share) * much; }
    // (a bright yellow sheet has no more red to give, and no blue to begin with: a third of what makes its flecks paler was cut off. That much of them is undyed fibre)
    if (full) { let y = vec3f(0.2126, 0.7152, 0.0722); let lost = dot(max(o - 0.97, vec3f(0.0)), y); if (lost > 0.0) { o = min(o, vec3f(0.97)); o = mix(o, vec3f(0.97), min(1.0, lost / max(1e-3, 0.97 - dot(o, y)))); } }
  }
  return min(o, vec3f(0.97));
}
/** The colour of a sheet with what looseFibres found there. g: how much this sheet shows them, 0..1. */
fn loosened(c: vec3f, f: vec2f, g: f32) -> vec3f {
  let d = c * exp(clamp(f.x, -1.3, 1.0) * g);
  return mix(d, 0.42 + 0.45 * sqrt(max(c, vec3f(1e-4))), clamp(f.y * g, 0.0, 0.8));
}
/**
 * How much of a kraft sheet's pale strands (and specks) shows at a place: the tile has them all alike and comes round. Clumps and bare
 * places, and each stretch its own strength, mostly faint. About 0.9 on the whole. On a dark sheet none is made brighter than the tile's: there the pale colour is many times as bright as the sheet, and a strand reads as a white hair.
 */
fn strandLot(M: Matter, p: vec2f, dark: f32, strong: f32) -> f32 {
  let r = p + 61.0 * fract(M.seed * vec2f(6.71, 2.93));
  let lot = 2.0 * smoothstep(0.33, 0.67, 0.6 * vnoise(r / 6.5 + 23.0) + 0.4 * vnoise(r / 17.0 + 41.0));
  let own = smoothstep(0.2, 0.8, vnoise(mat2x2f(0.8, 0.6, -0.6, 0.8) * r / 1.7 + 31.0));
  // (only where a strand or speck is: the faint rest of the tile is part of the sheet's colour, and changed in patches it was mould)
  let k = min(lot * (0.45 + 2.6 * own * own * own), mix(2.0, 1.1, dark));
  return mix(1.0, k, smoothstep(0.04, 0.1, strong));
}
`;
