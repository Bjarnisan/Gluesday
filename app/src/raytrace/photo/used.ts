/**
 * What years of use have left on the tables of birch.ts and acacia.ts (RND-232; wear.ts is what the older tables have). It is the surface
 * that is worn, not lines drawn on it: where hands, plates and cloths have been the varnish or oil is duller and uneven, in large soft areas
 * that fade into each other, and shinier where nobody comes; the grain is a little opened and raised; the edges of the boards are rounded and
 * a touch darker; tiny dents catch the light; and hair marks by the thousand, every way, none of which one could point at. On some cards part
 * of the ring of a cup, and now and then something left from making the card: a speck of white glue, a pencil line, a crumb. It all follows
 * from the card's id.
 */
import { hashSeed, Rng } from '../../util/random';

/** Nothing one would notice lies nearer to the card than this (mm). */
const CLEAR_MM = 14;

export const BITS = 2;
export type Four = [number, number, number, number];
export interface Used {
  seed: number;
  /** Where it is used most: middle (canvas mm), radius, how much. */
  patch: Four;
  /** Part of a cup's ring: middle, radius (0 = none), where on it. */
  cup: Four;
  /** Leftovers: middle, which way it lies, what (0 nothing, 1 glue, 2 pencil, 3 paper). */
  bits: Four[];
}

export function usedOf(id: string, w: number, h: number): Used {
  const r = new Rng(hashSeed(id, 'used table'));
  // a place `gap` mm outside the card, mostly behind it (canvas y is down, one looks from below), and a way there that goes round the card
  const beside = (near: number, far: number): [x: number, y: number, round: number] => {
    const a = r.chance(0.7) ? -Math.PI * r.range(0.05, 0.95) : Math.PI * r.range(-0.1, 1.1);
    const c = Math.cos(a), s = Math.sin(a), gap = CLEAR_MM + r.range(near, far);
    const t = Math.min((w / 2 + gap) / Math.max(1e-6, Math.abs(c)), (h / 2 + gap) / Math.max(1e-6, Math.abs(s)));
    // (along the nearer edge of the card, give or take)
    const flat = Math.abs(c) * h > Math.abs(s) * w ? Math.PI / 2 : 0;
    return [w / 2 + c * t, h / 2 + s * t, flat + r.range(-0.5, 0.5)];
  };
  const seed = r.int(1, 900);
  const [px, py] = beside(15, 70);
  const patch: Four = [px, py, r.range(45, 95), r.range(0.45, 1)];
  const [cx, cy] = beside(45, 85);
  const cup: Four = [cx, cy, r.chance(0.3) ? r.range(34, 43) : 0, r.range(-Math.PI, Math.PI)];
  // (leftovers: none on two cards in five, one on most others, two on a few; on either side of the card, not only behind it)
  const many = r.float(), count = many < 0.4 ? 0 : many < 0.85 ? 1 : 2;
  // (a dark crumb was tried as a fourth kind: it looked like an insect, so half of them are paper)
  // (two crumbs of paper on one table were two white eyes: the second leftover is then a pencil line)
  let paper = false;
  const bits = Array.from({ length: BITS }, (_, i): Four => {
    const [x, y, turn] = beside(2, 24);
    const drawn = Math.min(3, r.int(1, 4)), what = i >= count ? 0 : drawn === 3 && paper ? 2 : drawn;
    paper ||= what === 3;
    return [x, y, turn, what];
  });
  return { seed, patch, cup, bits };
}

export const usedUniforms = (id: string, w: number, h: number): [name: string, ...value: number[]][] => {
  const u = usedOf(id, w, h);
  return [['u_usedSeed', u.seed], ['u_patch', ...u.patch], ['u_cup', ...u.cup],
    ...u.bits.map((v, i): [string, ...number[]] => [`u_bit${i}`, ...v])];
};

const names = (name: string, n: number): string => Array.from({ length: n }, (_, i) => `${name}${i}`).join(', ');
const pick = (name: string, n: number): string => `${Array.from({ length: n - 1 }, (_, i) => `k == ${i} ? ${name}${i} : `).join('')}${name}${n - 1}`;

/** Needs WOOD_PARTS (calm, strip, along1, dent, grain, vessels, scratch) and laid() (table.ts). */
export const USED = /* glsl */ `
uniform float u_usedSeed;
uniform vec4 u_patch, u_cup, ${names('u_bit', BITS)};
/** v in the frame that is turned a from the table's. */
vec2 turned(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x + s * v.y, c * v.y - s * v.x); }
/** A thin line 2 * half_ long, wide mm to each side, not quite straight, pressed unevenly. q: from its middle, x along it. side: -1 or 1 of it. */
float stroke(vec2 q, float half_, float wide, float key, float pix, out float side) {
  float t = q.x / half_;
  side = 1.0;
  if (abs(t) >= 1.0 || abs(q.y) > wide + pix + 0.08 * half_ + 1.0) return 0.0;
  float y = q.y - (fract(key * 7.13) - 0.5) * 0.07 * half_ * t * t - along1(q.x * 0.07, key) * min(1.1, 0.035 * half_);
  side = y < 0.0 ? -1.0 : 1.0;
  float press = smoothstep(-0.45, 0.1, along1(q.x * 0.11, key + 3.0));
  return strip(y, wide * (1.0 - 0.5 * t * t), max(pix, 0.04)) * (1.0 - smoothstep(0.55, 1.0, abs(t))) * mix(0.35, 1.0, press);
}
/** Something fell there: at most one dent in each cell of so many mm. The varnish or the oil held, so it shows by its light. */
void dented(vec2 p, float cell, float dense, float seed, float much, float pix, inout vec3 c, inout vec2 grad) {
  vec2 id = floor(p / cell);
  vec4 h = hash42(id + seed), k = hash42(id.yx + seed * 3.0 + 9.0);
  if (h.x > dense) return;
  vec2 e = p - (id + mix(vec2(0.2), vec2(0.8), h.yz)) * cell;
  float size = 0.6 + 1.7 * h.w * h.w;
  if (dot(e, e) > 9.0 * size * size) return;
  float w = max(pix, 0.05), turn = 3.14159 * k.x, key = k.y * 40.0, z = dent(e, size, turn, key) * much;
  grad += vec2(z - dent(e + vec2(w, 0.0), size, turn, key) * much, z - dent(e + vec2(0.0, w), size, turn, key) * much) / w;
  c *= 1.0 - 1.1 * z / size;
}
/** What is left from making the card. */
void leftovers(vec2 pmm, float pix, float far_, inout vec3 c, inout vec2 grad, inout float gloss, inout float rough) {
  for (int k = 0; k < ${BITS}; k++) {
    vec4 B = ${pick('u_bit', BITS)};
    if (B.w < 0.5) continue;
    vec2 e = turned(pmm - laid(B.xy), B.z);
    if (dot(e, e) > 900.0) continue;
    float px = max(pix, 0.04), key = u_usedSeed + float(k) * 41.0;
    if (B.w > 1.5 && B.w < 2.5) {
      // a pencil line that went off the paper: graphite, a little shiny, faint
      float side, s = stroke(e, 10.0 + 14.0 * fract(key * 0.173), 0.14, key, pix, side) * far_;
      s *= 0.6 + 0.4 * vnoise(pmm * 4.0);
      c = mix(c, vec3(0.20, 0.20, 0.21), 0.55 * s);
      gloss *= 1.0 + 0.4 * s;
      continue;
    }
    // glue that dried (round, raised, milky) or a crumb of paper (cornered, pale)
    float size = B.w < 1.5 ? 1.0 + 0.9 * fract(key * 0.37) : 0.7 + 0.5 * fract(key * 0.53);
    vec2 q = e * vec2(1.0, 1.35);
    float a = atan(q.y, q.x), edge = size * (1.0 + (B.w < 1.5 ? 0.35 : 0.55) * (vnoise(vec2(a * (B.w < 1.5 ? 1.3 : 2.4) + 7.0, key)) - 0.5));
    float d = length(q) - edge, s = clamp(0.5 - d / px, 0.0, 1.0) * far_;
    vec2 out_ = turned(e / max(length(e), 0.01), -B.z);
    if (B.w < 1.5) {
      c = mix(c, vec3(0.86, 0.84, 0.78), s * (0.35 + 0.3 * smoothstep(-size, 0.0, d)));
      grad += out_ * 0.22 * s * smoothstep(-size, 0.0, d);
      gloss = mix(gloss, 0.8, s);
      rough = mix(rough, 0.22, s);
    } else {
      // (duller than the card's own paper: as white as that it was the first thing one saw)
      vec3 paper = vec3(0.68, 0.61, 0.47);
      c = mix(c, paper * (0.85 + 0.3 * vnoise(e * 3.0)), s);
      grad += out_ * 0.3 * s * smoothstep(-0.6 * size, 0.0, d);
      // (it stands a little on the wood: a thin shade on one side)
      c *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.7, length(q - vec2(0.45, 0.35)) - edge)) * (1.0 - s) * far_;
      gloss *= 1.0 - 0.7 * s;
      rough = mix(rough, 0.8, s);
    }
  }
}
/** How much a place has been used, 0..1: large soft areas that fade into each other, and most about one place on the table. */
float usedMuch(vec2 pmm) {
  vec2 q = (pmm - laid(u_patch.xy)) / (2.0 * u_patch.z);
  float a = vnoise(pmm * 0.0065 + u_usedSeed * 0.37) + 0.5 * vnoise(pmm * 0.017 + u_usedSeed * 0.71 + 19.0);
  return clamp(0.85 * smoothstep(0.45, 1.05, a) + u_patch.w * (1.0 - smoothstep(0.15, 1.0, length(q) + 0.5 * (fbm3(pmm * 0.022) - 0.5))), 0.0, 1.0);
}
/** Hair marks by the thousand, every way, none longer than a finger nail or two: only in the shine, and there only as a fine unrest. */
float hairMarks(vec2 p, float pix) {
  float key = u_usedSeed;
  float s = scratch(p, 4.0, key + 1.0, pix) + scratch(p + 1.7, 5.5, key + 2.0, pix) + scratch(p + 3.1, 7.0, key + 3.0, pix) +
    scratch(p + 5.3, 9.0, key + 4.0, pix) + scratch(p + 2.2, 13.0, key + 5.0, pix) + scratch(p + 8.9, 19.0, key + 6.0, pix);
  return min(1.0, s) * (1.0 - smoothstep(0.15, 0.6, pix));
}
/** Tiny dents, a few to every thumb's width: each catches the light on one side, hardly seen one by one. */
void pitted(vec2 p, float much, float pix, inout vec3 c, inout vec2 grad) {
  vec2 id = floor(p / 7.0);
  vec4 h = hash42(id + u_usedSeed + 211.0);
  if (h.x > 0.25 + 0.5 * much) return;
  float size = 0.25 + 0.6 * h.w * h.w;
  vec2 e = (p - (id + mix(vec2(0.2), vec2(0.8), h.yz)) * 7.0) / size;
  e.x *= 0.7; // (drawn out along the grain)
  float r = dot(e, e);
  if (r >= 1.0) return;
  float seen = clamp(1.5 * size / max(pix, 0.01) - 0.5, 0.0, 1.0);
  grad += e * (1.0 - r) * 0.16 * seen;
  c *= 1.0 - 0.07 * (1.0 - r) * seen;
}
/**
 * The worn surface, the same on both woods: w how much this place has been used, x along the grain. The pores stand open, the softer wood
 * is wiped away between them, the sheen is broken into blots of a few mm to a few cm.
 */
void worn(vec2 pmm, float w, float pix, inout vec3 c, inout vec2 grad, inout float gloss, inout float rough) {
  float key = u_usedSeed, open = 0.35 + 0.65 * w, fine = 1.0 - smoothstep(0.08, 0.3, pix), mid = 1.0 - smoothstep(0.2, 0.7, pix);
  float g1 = (grain(vec2(pmm.x * 0.3, pmm.y * 1.9) + key) - 0.5) * mid, g2 = (grain(vec2(pmm.x * 0.9, pmm.y * 5.0) + key * 2.0) - 0.5) * fine;
  grad.y += (0.045 * g1 + 0.04 * g2) * open;
  c *= 1.0 + (0.06 * g1 + 0.07 * g2) * open;
  float edge, p = vessels(pmm, vec2(3.6, 0.6), vec2(0.09, 0.22), 41.0 + key, 0.55 * open, pix, edge) * mid;
  c *= 1.0 - p * vec3(0.09, 0.12, 0.15);
  grad.y += edge * p * 0.05;
  float m = fbm3(pmm * 0.11 + key * 0.13) - 0.5, n = vnoise(pmm * 0.37 + key) - 0.5;
  float blot = (m + 0.45 * n) * (0.35 + 0.65 * w);
  gloss *= (1.08 - 0.40 * w) * (1.0 + 0.32 * blot) * (1.0 - 0.4 * p) * (1.0 + 0.3 * g1 * open);
  rough += -0.035 + 0.17 * w - 0.05 * blot + 0.06 * p - 0.06 * g1 * open;
  c *= 1.0 + 0.085 * blot;
  grad += (vnoised(pmm / 6.0 + 5.0).yz * 0.6 + vnoised(pmm / 2.3 + 11.0).yz * 0.4) * 0.006 * w * mid;
  float s = hairMarks(pmm, pix) * (0.4 + 0.6 * w);
  gloss *= 1.0 - 0.3 * s;
  rough += 0.1 * s;
  pitted(pmm, w, pix, c, grad);
}
/** The edge of a board after years: rounded, and dirt sits in it. near_, far_: mm to the edge behind and ahead (along the axis given). */
float rounded(float near_, float far_, out float slope) {
  float a = 1.0 - smoothstep(0.0, 2.2, near_), b = 1.0 - smoothstep(0.0, 2.2, far_);
  slope = a - b;
  return max(a, b);
}
/** py, sw: from the near edge of the stave, and its width; jx, jl: the same for its ends (mm). */
void usedBirch(vec2 pmm, vec2 pc, float py, float sw, float jx, float jl, float pix, inout vec3 c, inout vec2 grad, inout float gloss, inout float rough) {
  float far_ = calm(pc), key = u_usedSeed, w = usedMuch(pmm), sy, sx;
  worn(pmm, w, pix, c, grad, gloss, rough);
  // (where it is used the varnish has lost a little of its gold)
  c *= 1.0 + w * vec3(0.004, 0.012, 0.030);
  float side = rounded(py, sw - py, sy), end_ = rounded(jx, jl - jx, sx), soft = 1.0 - smoothstep(0.4, 1.2, pix);
  grad += vec2(0.07 * sx, 0.07 * sy) * soft * (0.5 + 0.5 * w);
  c *= 1.0 - max(side, end_) * (0.03 + 0.05 * w) * (0.6 + 0.8 * vnoise(pmm * 0.06 + key)) * vec3(0.8, 1.0, 1.2) * soft;
  // ---- part of the ring a cup left, on some tables, very faint
  if (u_cup.z > 0.0) {
    vec2 r_ = pmm - laid(u_cup.xy);
    float r = length(r_);
    if (abs(r - u_cup.z) < 6.0) {
      float a = atan(r_.y, r_.x), from = a - u_cup.w;
      from -= 6.283 * floor(from / 6.283 + 0.5);
      float wob = along1(a * 2.3 + 9.0, key) * 0.9, ring = exp(-pow((r - u_cup.z - wob) / 0.8, 2.0)) + 0.3 * exp(-pow((r - u_cup.z + 1.7 - wob) / 1.4, 2.0));
      ring *= (1.0 - smoothstep(0.5, 1.4, abs(from))) * smoothstep(0.2, 0.6, vnoise(vec2(a * 2.6, key * 0.3))) * far_;
      c *= 1.0 - ring * vec3(0.018, 0.025, 0.035);
      gloss *= 1.0 - 0.25 * min(1.0, ring);
      rough += 0.05 * ring;
    }
  }
  dented(pmm, 70.0, 0.4, key + 5.0, far_, pix, c, grad);
  leftovers(pmm, pix, far_, c, grad, gloss, rough);
}
/** py, sw: from the near edge of the strip, and its width (mm). */
void usedAcacia(vec2 pmm, vec2 pc, float py, float sw, float strip_, float pix, inout vec3 c, inout vec2 grad, inout float gloss, inout float rough) {
  float far_ = calm(pc), key = u_usedSeed, w = usedMuch(pmm), sy;
  // ---- where the oil has worn off or dried in: greyer, paler, duller, in soft uneven places
  float dry = min(1.0, (0.25 + w) * smoothstep(0.25, 0.75, fbm3(pmm * vec2(0.012, 0.022) + key * 0.37)) * (0.6 + 0.8 * vnoise(pmm * vec2(0.05, 0.35) + key)));
  c = mix(c, c * vec3(1.20, 1.27, 1.36) + 0.014, dry);
  rough += 0.06 * dry;
  worn(pmm, w, pix, c, grad, gloss, rough);
  // (on dark wood use shows most as a pale, grey bloom of fine scuffs, in mottles)
  float scuff = (0.3 + 0.7 * w) * clamp(0.5 + 2.4 * (fbm3(pmm * vec2(0.022, 0.045) + key) - 0.5), 0.0, 1.0);
  float fuzz = max(0.0, grain(pmm * vec2(0.9, 2.6) + key) + grain(pmm * 0.33 + 3.0) - 1.0) * (1.0 - smoothstep(0.2, 0.7, pix));
  c += vec3(0.044, 0.038, 0.033) * scuff * (0.4 + 2.0 * fuzz);
  float side = rounded(py, sw - py, sy), soft = 1.0 - smoothstep(0.4, 1.2, pix);
  grad.y += 0.08 * sy * soft * (0.5 + 0.5 * w);
  c *= 1.0 - side * (0.07 + 0.08 * w) * soft;
  // ---- dents: here and there on the face, more along the edges of the strips
  dented(pmm, 80.0, 0.4, key + 5.0, far_, pix, c, grad);
  float near_ = py < 0.5 * sw ? py : py - sw, edge = py < 0.5 * sw ? strip_ : strip_ + 1.0;
  dented(vec2(pmm.x, near_ + 14.0), 28.0, 0.11, key + edge * 7.0, far_, pix, c, grad);
  leftovers(pmm, pix, far_, c, grad, gloss, rough);
}
`;
