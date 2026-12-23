/**
 * What a sheet of paper is like (model/pulp.ts) and what happened to it since: dents, a smudge, a fold, faded corners (photo quality). Those belong
 * to the piece. Same card, same seeds: same picture.
 */
import { fbm2D } from '../../geometry/noise';
import { CLUMP_STRETCH, type Nature, type White } from '../../model/pulp';
import type { Project } from '../../model/types';
import { effectiveDefault } from '../../state/pieceDefaults';
import { hashSeed, mulberry32 } from '../../util/random';
import { wearOf } from '../shape/outline';

/** What a card says about its sheets. perfect: made by the best hands there are, from paper without a flaw. bent: the corner that shape/outline.ts bends (x + 2 y, y up), no second fold there. */
export function handled(p: Project): { card: string; wear: number; perfect: boolean; bent: number } {
  return { card: p.id, wear: wearOf(p), perfect: effectiveDefault(p, 'skill') >= 0.99, bent: bentCorner(p.id) };
}
export function bentCorner(id: string): number { const k = Math.floor(4 * mulberry32(hashSeed(id, 'tip'))()); return (k & 1) + 2 * (1 - (k >> 1)); }

/** What happened to a sheet. dent: pressed in. smudge: a finger that was not clean. fold: bent over once at a corner and laid back. crease: a short
 *  bent line where it buckled in somebody's hand. faded: lay in the sun, or was rubbed. */
export type MarkKind = 'dent' | 'smudge' | 'fold' | 'faded' | 'crease';
export interface Mark { kind: MarkKind; x: number; y: number;
  /** How far it reaches, mm. A fold: which way its corner lies, a crease: which way it runs, radians. */
  r: number;
  /** 0..1 */
  strong: number }
export const MOST_MARKS = 5;
/** scene3d has y up, the tracer y down. */
export const yDown = (m: Mark): Mark => ({ ...m, y: -m.y, r: m.kind === 'fold' || m.kind === 'crease' ? -m.r : m.r });

/**
 * box: x0, y0, x1, y1 of the sheet, mm. wear: 0 = never touched (skill at its best), 1 = as usual. cards get more than pieces: they are
 * larger and lie at the bottom of the work. `skipCorner`: this corner is bent in earnest (shape/outline.ts bentTip): 0 to 3, x + 2 y.
 */
export function marksOf(seed: number, box: readonly [number, number, number, number], wear: number, card: boolean, dyed: number, skipCorner = -1): Mark[] {
  if (!(wear > 0)) return [];
  const r = mulberry32(hashSeed(seed, 'marks')), [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, small = Math.min(w, h), out: Mark[] = [];
  const most = Math.min(1, 0.55 + 0.45 * wear), luck = (p: number): boolean => r() < p * Math.min(1.4, wear);
  if (small < 12) return [];
  const inside = (m: number): [number, number] => [x0 + w * (m + (1 - 2 * m) * r()), y0 + h * (m + (1 - 2 * m) * r())];
  if (luck(card ? 0.85 : small > 25 ? 0.4 : 0)) { const [x, y] = inside(0.12); out.push({ kind: 'dent', x, y, r: Math.min(0.2 * small, 2.5 + 5 * r()), strong: most * (0.5 + 0.5 * r()) }); }
  if (card && luck(0.7)) {
    // a finger holds a card by its edge
    const side = Math.floor(4 * r()), t = 0.15 + 0.7 * r(), d = 3 + 4 * r();
    out.push({ kind: 'smudge', x: side === 0 ? x0 + d : side === 1 ? x1 - d : x0 + w * t, y: side === 2 ? y0 + d : side === 3 ? y1 - d : y0 + h * t, r: 5 + 3 * r(), strong: most * (0.5 + 0.5 * r()) });
  }
  if (card && luck(0.2)) {
    const c = Math.floor(4 * r()), d = 7 + 9 * r(), right = c & 1, low = c >> 1, a = Math.PI / 4 + 0.4 * (r() - 0.5), dx = (right ? 1 : -1) * Math.cos(a), dy = (low ? 1 : -1) * Math.sin(a);
    if (c !== skipCorner) out.push({ kind: 'fold', x: (right ? x1 : x0) - dx * d, y: (low ? y1 : y0) - dy * d, r: Math.atan2(dy, dx), strong: most * (0.4 + 0.6 * r()) });
  }
  if (dyed > 0.2 && small > 18 && luck(card ? 0.6 : 0.45)) {
    const side = r() < 0.5, t = r();
    out.push({ kind: 'faded', x: side ? (r() < 0.5 ? x0 : x1) : x0 + w * t, y: side ? y0 + h * t : r() < 0.5 ? y0 : y1, r: small * (0.35 + 0.35 * r()), strong: most * (0.4 + 0.6 * r()) });
  }
  if (small > 40 && luck(card ? 0.35 : 0.15)) {
    const side = r() < 0.5, near = 0.06 + 0.2 * r(), t = 0.15 + 0.7 * r(), far = r() < 0.5;
    out.push({ kind: 'crease', x: side ? x0 + w * (far ? 1 - near : near) : x0 + w * t, y: side ? y0 + h * t : y0 + h * (far ? 1 - near : near), r: 2 * Math.PI * r(), strong: most * (0.35 + 0.65 * r()) });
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
/** In a material's row (table.ts): nature 4 floats (the second is free), pulp 4, white 4, felt 4, then 4 per mark: x, y, r, kind + how strong. */
export const NATURE_FLOATS = 16 + 4 * MOST_MARKS;
/** What relief shows of a white sheet needs no paint: these shares of its clouds and of their yellow and blue are left (model/pulp.ts WHITES was measured before there was any). */
const WHITE_CLOUDS = 0.5, WHITE_TINT = 0.6;
/** Relief and single fibres add to what pulp does here, more than in the other views: this share of its clumps is left, and dyed sheets are as uneven as the real ones (measured per
 *  colour of light, 1 to 3 mm: red paper 2 % in red light and 6 in green, green 3 in green and 4 in blue, orange 0.5, 3 and 5, blue 2 in blue, 5 in green, 7 in red). */
const PHOTO_CLUMPS = 0.85;
/** No two sheets of a kind were pressed alike: how strong the felt shows on this one. */
export const feltOf = (seed: number): number => 0.6 * 2.6 ** mulberry32(hashSeed(Math.round(seed * 9973), 'felt'))();
/** felt: slope of the felt's pattern, its size mm, slope of the slow waves of a sheet that was handled. */
export function natureRow(n: Nature | undefined, marks: readonly Mark[] | undefined, w?: White & { dabs: number }, felt: readonly [number, number, number] = [0, 1, 0]): number[] {
  const out = n ? [n.size, 0, n.turn, n.hairs, n.floc * PHOTO_CLUMPS, n.flocMm] : [1, 0, 0, 0, 0, 1];
  out.push(...(w ? [w.mm, DABS * w.dabs, w.share * WHITE_CLOUDS, w.drift * WHITE_TINT, w.shade, 1] : [1, 0, 0, 0, 0, 0]), ...felt, 0);
  for (let k = 0; k < MOST_MARKS; k++) { const m = marks?.[k]; out.push(...(m ? [m.x, m.y, m.r, { dent: 1, smudge: 2, fold: 3, faded: 4, crease: 5 }[m.kind] + Math.min(0.99, m.strong)] : [0, 0, 0, 0])); }
  return out;
}

export const NATURE_WGSL = /* wgsl */ `
const DENT = 0.06;     // steepest slope of a dent (three times this was a navel in the light of a window)
const FOLD = 0.13;     // ... of the ridge a fold leaves
/** Slope of vnoise. */
fn dnoise(p: vec2f) -> vec2f {
  let i = floor(p); let f = p - i; let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let g = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let a = vhash(i); let b = vhash(i + vec2f(1.0, 0.0)); let c = vhash(i + vec2f(0.0, 1.0)); let k = a - b - c + vhash(i + vec2f(1.0, 1.0));
  return g * vec2f(b - a + k * w.y, c - a + k * w.x);
}
/**
 * The pattern of the felt a wet sheet was pressed on: short low ridges, 0.4 to 3 mm, that lie every way, and the slow uneven waves of a sheet that was handled.
 * Slope, so only light brings it out: strong in light from the side, hardly there in light from everywhere. This is what the eye knows white paper by
 * (blind test of white squares: ours were told by "almost no tooth").
 */
fn feltSlope(M: Matter, p: vec2f) -> vec2f {
  if (M.felt.x + M.felt.z <= 0.0) { return vec2f(0.0); }
  let q = p + 53.0 * fract(M.seed * vec2f(9.17, 3.71)); var s = vec2f(0.0);
  for (var k = 0; k < 6; k++) {
    let a = M.nature.z + 0.4 + 2.1 * f32(k); let u = vec2f(cos(a), sin(a)); let v = vec2f(-u.y, u.x);
    let mm = select(M.felt.y * vec4f(0.5, 0.85, 1.5, 2.9)[k & 3], select(5.5, 13.0, k == 5), k > 3); let l = mm * vec2f(1.2, 0.82);
    // (some places have more of it than others)
    var w = 0.0; if (k > 3) { w = M.felt.z * 2.2 * vnoise(q / 21.0 + 7.0 * f32(k)); } else { w = M.felt.x * vec4f(0.5, 1.0, 0.8, 0.5)[k] * (0.7 + 0.6 * vnoise(q / 6.0 + 7.0 * f32(k))); }
    let g = dnoise(vec2f(dot(q, u), dot(q, v)) / l + 19.0 * f32(k)) * vec2f(0.82 / 1.2, 1.0);
    s += 1.5 * w * (u * g.x + v * g.y);
  }
  return s;
}
/** Slope of what happened to the sheet at a point. */
fn markSlope(M: Matter, p: vec2f) -> vec2f {
  var s = vec2f(0.0);
  for (var k = 0; k < ${MOST_MARKS}; k++) {
    let q = M.marks[k]; if (q.w < 1.0) { break; }
    let kind = floor(q.w); let a = fract(q.w); let d = p - q.xy;
    if (kind == 1.0) {
      // (not round: it was pressed by the edge of something)
      let e = vec2f(cos(q.x * 9.0), sin(q.x * 9.0)); let v = (vec2f(dot(d, e), 2.6 * dot(d, vec2f(-e.y, e.x))) + 2.4 * (vec2f(vnoise(p * 0.28 + q.xy), vnoise(p * 0.28 + 40.0)) - 0.5)) / q.z; let g = dot(v, v); if (g > 9.0) { continue; }
      let t = 2.33 * DENT * a * exp(-g) * v; s += e * t.x + vec2f(-e.y, e.x) * t.y;
    } else if (kind == 3.0) {
      // (paper breaks here more and there less, and never along a ruler)
      let u = vec2f(cos(q.z), sin(q.z)); let t = dot(d, u) + 1.1 * (vnoise(p * 0.17 + q.xy) - 0.5) + 0.35 * (vnoise(p * 0.5) - 0.5); let deep = 0.25 + 0.9 * vnoise(p * 0.33 + 5.0);
      s += u * a * (0.022 * smoothstep(0.0, 0.8, t) - FOLD * deep * sign(t) * smoothstep(0.0, 0.1, abs(t)) * exp(-abs(t) / 0.32));
    } else if (kind == 5.0) {
      let u = vec2f(cos(q.z), sin(q.z)); let l = dot(d, u); let half_ = 4.0 + 7.0 * fract(q.x * 7.3); if (abs(l) > half_) { continue; }
      let t = dot(d, vec2f(-u.y, u.x)) + 0.025 * (fract(q.y * 3.7) - 0.3) * l * l + 0.8 * (vnoise(p * 0.3 + q.xy) - 0.5) + 0.2 * (vnoise(p * 1.1) - 0.5); let r = l / half_;
      s += vec2f(-u.y, u.x) * a * (1.0 - r * r) * (0.3 + 0.9 * vnoise(p * 0.4 + 11.0)) * -0.075 * sign(t) * smoothstep(0.0, 0.16, abs(t)) * exp(-abs(t) / 0.65);
    }
  }
  return s;
}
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
/** White paper at a point, times its colour: its own shade, lighter and darker and yellower clouds, and glue that shows through from below. */
fn whiteAt(M: Matter, p: vec2f) -> vec3f {
  if (M.white.w < 0.5) { return vec3f(1.0); }
  let q = p + 71.0 * fract(M.seed * vec2f(5.77, 9.31));
  let slow = 3.4 * (0.62 * vnoise(q / 24.0) + 0.38 * vnoise(q / 9.5 + 9.0) - 0.5);
  let mid = 3.4 * (0.6 * vnoise(q / 3.4 + 27.0) + 0.4 * vnoise(q / 1.5 + 41.0) - 0.5);
  let warm = M.white.z + M.white.y * (slow + 0.7 * mid);
  var o = vec3f(1.0 + 0.34 * warm, 1.0, 1.0 - warm) * (1.0 + M.white.x * flocs(M, p, M.pulp.z) - 0.35 * M.white.y * slow);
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
/** Single fibres: above 0 a paler one, below a darker. Each lies whole in its own square, so one look tells. */
fn hairs(M: Matter, p: vec2f, px: f32) -> f32 {
  var o = 0.0;
  for (var l = 0; l < 3; l++) {
    let size = select(3.1, 2.3, l == 1); let t = 1.1 * f32(l); let q = mat2x2f(cos(t), sin(t), -sin(t), cos(t)) * p / size + vec2f(13.7, 5.1) * f32(l + 1) + 31.0 * M.seed; let id = floor(q);
    let h = hash4(id + 3.0 * f32(l)); if (h.w > 0.62) { continue; }
    let k = hash4(id * 1.7 + 11.0); let a = 6.2831853 * h.z; let u = vec2f(cos(a), sin(a)); let half_ = 0.16 + 0.24 * k.x; let v = (q - id - 0.42 - 0.16 * h.xy);
    let along = dot(v, u); if (abs(along) > half_) { continue; }
    let across = dot(v, vec2f(-u.y, u.x)) + (k.y - 0.5) * 0.9 * (along * along / half_ - 0.3 * half_);
    let wide = 0.045 + 0.05 * k.z; let w = max(wide, 0.7 * px) / size; let end = 1.0 - along * along / (half_ * half_);
    o += select(-0.7, 1.0, k.w > 0.32) * (wide / size / w) * exp(-across * across / (w * w)) * smoothstep(0.0, 0.3, end);
  }
  return o;
}
`;
