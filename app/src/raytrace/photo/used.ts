/**
 * What use has left on the tables of birch.ts and acacia.ts (RND-232; wear.ts is what the older tables have). The varnished birch has hair
 * scratches in loose bundles the way it was wiped, that one sees where the lamp is mirrored and hardly elsewhere, a few long ones, small
 * dents, a duller patch, on some cards part of the ring of a cup. The oiled dark board has knife marks across the grain, paler than the wood,
 * dents at the edges of its strips and places where the oil has dried in. And now and then something left from making the card: a speck of
 * white glue, a pencil line, a crumb. Where all of it lies follows from the card's id, never close to the card and never pointing at it.
 */
import { hashSeed, Rng } from '../../util/random';

/** Nothing one would notice lies nearer to the card than this (mm). */
const CLEAR_MM = 14;

export const BUNDLES = 3, LONGS = 3, BITS = 2;
export type Four = [number, number, number, number];
export interface Used {
  seed: number;
  /** Middle (canvas mm), which way the scratches run, how far the bundle reaches (mm, 0 = none). */
  bundles: Four[];
  /** Middle, which way, half its length (mm, 0 = none). */
  longs: Four[];
  /** The duller patch: middle, radius, how much. */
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
  const bundles = Array.from({ length: BUNDLES }, (_, i): Four => {
    const [x, y, turn] = beside(8, 55);
    return [x, y, turn, i < 2 || r.chance(0.5) ? r.range(45, 100) : 0];
  });
  const longs = Array.from({ length: LONGS }, (_, i): Four => {
    const [x, y, turn] = beside(10, 75);
    return [x, y, turn + r.range(-0.25, 0.25), i === 0 || r.chance(0.65) ? r.range(25, 75) : 0];
  });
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
  return { seed, bundles, longs, patch, cup, bits };
}

export const usedUniforms = (id: string, w: number, h: number): [name: string, ...value: number[]][] => {
  const u = usedOf(id, w, h);
  return [['u_usedSeed', u.seed], ['u_patch', ...u.patch], ['u_cup', ...u.cup],
    ...u.bundles.map((v, i): [string, ...number[]] => [`u_bundle${i}`, ...v]), ...u.longs.map((v, i): [string, ...number[]] => [`u_long${i}`, ...v]), ...u.bits.map((v, i): [string, ...number[]] => [`u_bit${i}`, ...v])];
};

const names = (name: string, n: number): string => Array.from({ length: n }, (_, i) => `${name}${i}`).join(', ');
const pick = (name: string, n: number): string => `${Array.from({ length: n - 1 }, (_, i) => `k == ${i} ? ${name}${i} : `).join('')}${name}${n - 1}`;

/** Needs WOOD_PARTS (calm, strip, along1, dent) and laid() (table.ts). */
export const USED = /* glsl */ `
uniform float u_usedSeed;
uniform vec4 u_patch, u_cup, ${names('u_bundle', BUNDLES)}, ${names('u_long', LONGS)}, ${names('u_bit', BITS)};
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
/** Many such lines about e = 0, all much the same way (x): at most one in each row of cell mm, len.x..len.y long to each side. */
float rows(vec2 e, float cell, float seed, float dense, vec2 len, float wide, float reach, float pix, out float side) {
  float row = floor(e.y / cell);
  vec4 h = hash42(vec2(row, seed)), k = hash42(vec2(seed + 7.0, row));
  side = 1.0;
  if (h.x > dense) return 0.0;
  vec2 q = vec2(e.x - (h.z - 0.5) * 1.5 * reach, e.y - (row + mix(0.25, 0.75, h.w)) * cell);
  q.y -= q.x * (k.x - 0.5) * 0.05;
  return stroke(q, mix(len.x, len.y, h.y * h.y), wide, k.y * 90.0, pix, side) * (0.4 + 0.6 * k.z);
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
    float size = B.w < 1.5 ? 1.0 + 0.9 * fract(key * 0.37) : 0.9 + 0.8 * fract(key * 0.53);
    vec2 q = e * vec2(1.0, 1.35);
    float a = atan(q.y, q.x), edge = size * (1.0 + (B.w < 1.5 ? 0.35 : 0.8) * (vnoise(vec2(a * (B.w < 1.5 ? 1.3 : 2.4) + 7.0, key)) - 0.5));
    float d = length(q) - edge, s = clamp(0.5 - d / px, 0.0, 1.0) * far_;
    vec2 out_ = turned(e / max(length(e), 0.01), -B.z);
    if (B.w < 1.5) {
      c = mix(c, vec3(0.86, 0.84, 0.78), s * (0.35 + 0.3 * smoothstep(-size, 0.0, d)));
      grad += out_ * 0.22 * s * smoothstep(-size, 0.0, d);
      gloss = mix(gloss, 0.8, s);
      rough = mix(rough, 0.22, s);
    } else {
      // (duller than the card's own paper: as white as that it was the first thing one saw)
      vec3 paper = fract(key * 0.29) < 0.7 ? vec3(0.58, 0.53, 0.44) : vec3(0.46, 0.35, 0.23);
      c = mix(c, paper * (0.85 + 0.3 * vnoise(e * 3.0)), s);
      grad += out_ * 0.3 * s * smoothstep(-0.6 * size, 0.0, d);
      // (it stands a little on the wood: a thin shade on one side)
      c *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.7, length(q - vec2(0.45, 0.35)) - edge)) * (1.0 - s) * far_;
      gloss *= 1.0 - 0.7 * s;
      rough = mix(rough, 0.8, s);
    }
  }
}
void usedBirch(vec2 pmm, vec2 pc, float pix, inout vec3 c, inout vec2 grad, inout float gloss, inout float rough) {
  float far_ = calm(pc), key = u_usedSeed;
  // ---- bundles of hair scratches the way of the wiping, a few across it, and a haze of short ones: in the varnish, so nearly all in the shine
  for (int k = 0; k < ${BUNDLES}; k++) {
    vec4 B = ${pick('u_bundle', BUNDLES)};
    if (B.w <= 0.0) continue;
    vec2 e = turned(pmm - laid(B.xy), B.z);
    float d = length(e * vec2(0.75, 1.25)) / B.w;
    if (d > 1.6) continue;
    float fall = exp(-1.5 * d * d) * far_, seed = key + float(k) * 101.0, way = 0.55 + 0.8 * fract(seed * 0.137), s1, s2, s3;
    float a = rows(e, 6.5, seed, 0.8, vec2(6.0, 48.0), 0.075, B.w, pix, s1);
    float b = rows(turned(e, way), 10.0, seed + 17.0, 0.6, vec2(8.0, 38.0), 0.065, B.w, pix, s2);
    float h = rows(turned(e, -0.2) + 0.7, 2.4, seed + 29.0, 0.75, vec2(2.0, 8.0), 0.055, B.w, pix, s3);
    float s = max(max(a, 0.9 * b), 0.7 * h) * fall;
    grad += turned(vec2(0.0, (a * s1 + h * 0.5 * s3) * fall * 0.06), -B.z) + turned(vec2(0.0, b * s2 * fall * 0.05), -(B.z + way));
    gloss *= (1.0 - 0.9 * s) * (1.0 - 0.1 * fall);
    rough += 0.34 * s + 0.025 * fall;
    c *= 1.0 - 0.22 * max(a, 0.9 * b) * fall;
  }
  // ---- a few long single ones; the first has gone through to paler wood
  for (int k = 0; k < ${LONGS}; k++) {
    vec4 L = ${pick('u_long', LONGS)};
    if (L.w <= 0.0) continue;
    float side, s = stroke(turned(pmm - laid(L.xy), L.z), L.w, k == 0 ? 0.13 : 0.09, key + float(k) * 13.0, pix, side) * far_;
    if (s <= 0.0) continue;
    grad += turned(vec2(0.0, side * s * 0.07), -L.z);
    gloss *= 1.0 - 0.6 * s;
    rough += 0.2 * s;
    c *= k == 0 ? 1.0 + s * vec3(0.13, 0.18, 0.24) : vec3(1.0 - 0.14 * s);
  }
  // ---- where things are put down and moved about the varnish is duller, unevenly
  vec2 q = (pmm - laid(u_patch.xy)) / u_patch.z;
  float worn = u_patch.w * far_ * (1.0 - smoothstep(0.25, 1.15, length(q * vec2(0.8, 1.2)) + 0.9 * (fbm3(pmm * 0.028 + key) - 0.5)));
  gloss *= 1.0 - 0.3 * worn * (0.7 + 0.6 * vnoise(pmm * 0.19));
  rough += 0.13 * worn;
  c *= 1.0 + worn * vec3(0.012, 0.018, 0.035);
  // ---- part of the ring a cup left, on some tables
  if (u_cup.z > 0.0) {
    vec2 r_ = pmm - laid(u_cup.xy);
    float r = length(r_);
    if (abs(r - u_cup.z) < 6.0) {
      float a = atan(r_.y, r_.x), from = a - u_cup.w;
      from -= 6.283 * floor(from / 6.283 + 0.5);
      float wob = along1(a * 2.3 + 9.0, key) * 0.9, ring = exp(-pow((r - u_cup.z - wob) / 0.8, 2.0)) + 0.3 * exp(-pow((r - u_cup.z + 1.7 - wob) / 1.4, 2.0));
      ring *= (1.0 - smoothstep(0.5, 1.4, abs(from))) * smoothstep(0.2, 0.6, vnoise(vec2(a * 2.6, key * 0.3))) * far_;
      c *= 1.0 - ring * vec3(0.035, 0.05, 0.07);
      gloss *= 1.0 - 0.35 * min(1.0, ring);
      rough += 0.08 * ring;
    }
  }
  dented(pmm, 93.0, 0.4, key + 5.0, far_, pix, c, grad);
  leftovers(pmm, pix, far_, c, grad, gloss, rough);
}
/** py, sw: from the near edge of the strip, and its width (mm). */
void usedAcacia(vec2 pmm, vec2 pc, float py, float sw, float strip_, float pix, inout vec3 c, inout vec2 grad, inout float gloss, inout float rough) {
  float far_ = calm(pc), key = u_usedSeed;
  // ---- where the oil has dried in: greyer, paler, duller, in soft uneven places
  float dry = smoothstep(0.57, 0.80, fbm3(pmm * vec2(0.0075, 0.013) + key * 0.37)) * (0.75 + 0.5 * vnoise(pmm * vec2(0.06, 0.4) + key));
  vec2 q = (pmm - laid(u_patch.xy)) / u_patch.z;
  dry = max(dry, u_patch.w * (1.0 - smoothstep(0.25, 1.1, length(q * vec2(0.8, 1.3)) + 0.9 * (fbm3(pmm * 0.03 + key) - 0.5))));
  c = mix(c, c * vec3(1.08, 1.10, 1.13) + 0.004, 0.5 * dry);
  gloss *= 1.0 - 0.3 * dry;
  rough += 0.09 * dry;
  // ---- knife marks, across the grain, finer and paler than the wood: many short and shallow where something was cut, a few longer
  float marks = 0.0;
  for (int k = 0; k < ${BUNDLES}; k++) {
    vec4 B = ${pick('u_bundle', BUNDLES)};
    if (B.w <= 0.0) continue;
    vec2 at = pmm - laid(B.xy);
    float way = 1.5708 + 0.45 * sin(B.z * 5.0 + float(k)), d = length(at) / B.w;
    if (d > 1.5) continue;
    vec2 e = turned(at, way);
    float fall = exp(-1.5 * d * d) * far_, seed = key + float(k) * 101.0, s1, s2;
    float a = rows(e, 3.6, seed, 0.8, vec2(2.5, 17.0), 0.14, 0.6 * B.w, pix, s1), b = rows(turned(e, 0.5), 11.0, seed + 17.0, 0.65, vec2(4.0, 30.0), 0.12, 0.6 * B.w, pix, s2);
    marks = max(marks, max(a, 0.9 * b) * min(1.0, 1.4 * fall));
    grad += turned(vec2(0.0, a * s1 * fall * 0.07), -way);
  }
  float side;
  marks = max(marks, 0.7 * rows(turned(pmm, 1.25), 13.0, key + 3.0, 0.3, vec2(2.0, 9.0), 0.07, 700.0, pix, side) * far_);
  for (int k = 0; k < ${LONGS}; k++) {
    vec4 L = ${pick('u_long', LONGS)};
    if (L.w <= 0.0) continue;
    float way = 1.5708 + 0.6 * sin(L.z * 3.0 + float(k));
    marks = max(marks, stroke(turned(pmm - laid(L.xy), way), 0.7 * L.w, 0.16, key + float(k) * 13.0, pix, side) * 0.6 * far_);
  }
  c = mix(c, c * 1.5 + vec3(0.058, 0.050, 0.040), 0.75 * marks);
  rough += 0.06 * marks;
  // ---- dents: here and there on the face, more along the edges of the strips
  dented(pmm, 115.0, 0.35, key + 5.0, far_, pix, c, grad);
  float near_ = py < 0.5 * sw ? py : py - sw, edge = py < 0.5 * sw ? strip_ : strip_ + 1.0;
  dented(vec2(pmm.x, near_ + 14.0), 28.0, 0.11, key + edge * 7.0, far_, pix, c, grad);
  leftovers(pmm, pix, far_, c, grad, gloss, rough);
}
`;
