/**
 * What years of use left on the table in a photo: scratches, a few dents, splinters gone at the joints, on some tables the ring of a cup; on
 * the cutting mat old cuts, ink that is rubbed a little, lint. All of it faint, and none of it close to the card: the card is what one
 * should look at. It follows from the card's id, so a card always lies on the same table and two cards seldom on the same one.
 */
import { hash01 } from '../../render/util';

/** 1 = used, 0 = as new (for comparing). */
export const LIVED_IN = { on: 1 };

/** Nothing one would notice lies nearer to the card than this (mm); scratches fade out towards it. */
export const WEAR_CLEAR_MM = 14;
export const DENTS = 4;

export interface Wear {
  /** Where the noise begins on this table. */
  seed: number;
  /** Middle (canvas mm), radius, strength (0 = no cup ever stood here). */
  ring: [x: number, y: number, r: number, much: number];
  /** Middle, half its length (mm, 0 = none), which way it lies. */
  dents: [x: number, y: number, size: number, turn: number][];
}

/** The marks round a card of w x h mm. */
export function wearOf(id: string, w: number, h: number): Wear {
  const r = (k: string, i = 0): number => hash01(id, 'wear', k, i);
  // a point `gap` mm outside the card's edge, seen from its middle in direction a
  const outside = (a: number, gap: number): [number, number] => {
    const c = Math.cos(a), s = Math.sin(a), t = Math.min((w / 2 + gap) / Math.max(1e-6, Math.abs(c)), (h / 2 + gap) / Math.max(1e-6, Math.abs(s)));
    return [w / 2 + c * t, h / 2 + s * t];
  };
  // (a cup stands behind the card, never in front, where it would be the first thing one sees; canvas y is down)
  const size = 33 + 9 * r('cup'), at = outside(-Math.PI * (0.28 + 0.44 * r('ring at')), size + WEAR_CLEAR_MM + 26 * r('ring gap'));
  const n = 1 + Math.floor(DENTS * r('dents') * 0.999);
  return {
    seed: Math.floor(900 * r('seed')),
    ring: [...at, size, r('ring') < 0.45 ? 0.7 + 0.4 * r('ring much') : 0],
    dents: Array.from({ length: DENTS }, (_, i) => [...outside(2 * Math.PI * r('dent at', i), WEAR_CLEAR_MM + 70 * r('dent gap', i) ** 1.5), i < n ? 0.7 + 1.5 * r('dent size', i) ** 2 : 0, Math.PI * r('dent turn', i)]),
  };
}

/** Its uniforms, and the card's size. */
export const wearUniforms = (id: string, w: number, h: number): [name: string, ...value: number[]][] => {
  const { seed, ring, dents } = wearOf(id, w, h);
  return [['u_wearSeed', seed], ['u_ring', ...ring], ...dents.map((d, i): [string, ...number[]] => [`u_dent${i}`, ...d])];
};

/** For both tables. Needs hash42, vnoise, fbm3 (common.ts), u_mid and laid() (table.ts). */
export const WEAR = /* glsl */ `
uniform float u_wearSeed;
uniform vec4 u_ring;
uniform vec4 ${Array.from({ length: DENTS }, (_, i) => `u_dent${i}`).join(', ')};
/** 0 under and close to the card, 1 further away. pc: canvas mm. */
float calm(vec2 pc) { vec2 d = max(abs(pc - u_mid) - u_mid, 0.0); return smoothstep(${(0.35 * WEAR_CLEAR_MM).toFixed(1)}, ${(2 * WEAR_CLEAR_MM).toFixed(1)}, length(d)); }
/** Noise along a line, -0.5..0.5. */
float along1(float t, float k) { return vnoise(vec2(t, k * 7.31 + 0.5)) - 0.5; }
/** How much of a texel pix wide the strip from -w to w covers, seen from y. */
float strip(float y, float w, float pix) { return clamp((min(y + 0.5 * pix, w) - max(y - 0.5 * pix, -w)) / pix, 0.0, 1.0); }
`;

/** The wood. */
export const WEAR_WOOD = /* glsl */ `
${WEAR}
/**
 * One scratch in each cell of so many mm, or none: something hard was pushed over the varnish by hand. So it wavers, presses now more and now
 * less, skips, and begins softly but ends short, or the other way round. Some have a thinner one beside them.
 */
float dragged(vec2 p, float cell, float seed, float dense, float pix) {
  vec2 id = floor(p / cell);
  vec4 h = hash42(id + seed), k = hash42(id.yx + seed * 1.7 + 31.0);
  if (h.x > dense) return 0.0;
  float a = h.y * 6.283, l = cell * mix(0.10, 0.36, h.z * h.z), key = h.w * 90.0;
  vec2 d = vec2(cos(a), sin(a)), q = p - (id + mix(vec2(0.42), vec2(0.58), k.xy)) * cell;
  float t = dot(q, d), y = dot(q, vec2(-d.y, d.x)) + (h.w - 0.5) * 0.35 * t * t / l + along1(t * 0.10, key) * 2.6 + along1(t * 0.55, key + 3.0) * 0.30;
  float press = smoothstep(-0.36, 0.12, along1(t * 0.21, key + 7.0) + 0.5 * along1(t * 1.3, key + 9.0)), e = t / l;
  press *= smoothstep(-1.0, -0.4, e) * (1.0 - smoothstep(0.75, 1.0, e));
  float s = strip(y, 0.02 + 0.045 * press * k.z, max(pix, 0.04)) * press;
  if (k.w > 0.6) s = max(s, 0.55 * strip(y - 0.35 - 0.8 * k.x, 0.018, max(pix, 0.04)) * smoothstep(0.1, 0.4, along1(t * 0.33, key + 15.0) + 0.3) * smoothstep(-0.7, 0.0, e) * (1.0 - smoothstep(0.3, 0.7, e)));
  return s * (0.5 + 0.5 * k.z);
}
/**
 * How deep a dent is at e mm from its middle (mm). Something fell on it, a corner or a handle: wood gives way more along its fibres, one side
 * is steeper, the bottom is uneven, and nowhere is there a rim.
 */
float dent(vec2 e, float size, float turn, float key) {
  vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * e / size;
  q.x += 0.35 * q.y * q.y;
  float d = length(q * vec2(1.0, 1.9)) + 0.55 * (vnoise(e * 0.8 / size + key) - 0.5) + 0.25 * (vnoise(e * 2.3 / size + key * 2.0) - 0.5) + 0.22 * q.x;
  float t = clamp(1.0 - d, 0.0, 1.0);
  return size * 0.068 * t * t * (3.0 - 2.0 * t) * (0.75 + 0.5 * vnoise(e * vec2(0.9, 4.0) + key));
}
/**
 * A splinter that is gone from the edge of a board, at most one in each 80 mm: a sliver along the grain, longer or shorter, pointed at one
 * end, broken off at the other. x along the edge, y away from it. Returns how much is gone, 0..1, and how fresh the wood in it looks.
 */
vec2 splinter(float x, float y, float seed, float pix) {
  if (y > 2.6) return vec2(0.0);
  float id = floor(x / 80.0);
  vec4 h = hash42(vec2(id, seed)), k = hash42(vec2(seed + 5.0, id));
  if (h.x > 0.62) return vec2(0.0);
  float l = mix(3.0, 26.0, h.y * h.y), t = ((x / 80.0 - id - mix(0.36, 0.64, h.z)) * 80.0) / l;
  if (k.x > 0.5) t = -t;
  if (abs(t) >= 1.0) return vec2(0.0);
  float top = mix(0.35, 0.92, k.y), way = t < top ? pow((t + 1.0) / (top + 1.0), mix(0.7, 1.8, k.z)) : (1.0 - t) / (1.0 - top);
  float wide = mix(0.4, 1.9, h.w * h.w) * way * (0.8 + 0.7 * along1(x * 0.7, seed)) + 0.12 * along1(x * 3.1, seed + 2.0);
  return vec2(clamp((wide - y) / max(pix, 0.08) + 0.5, 0.0, 1.0), k.w);
}
/** pmm: on the table; pc: on the canvas; by: mm to the board's edges (long sides, then ends); g: along and across the grain. */
void livedIn(vec2 pmm, vec2 pc, vec4 by, float board, float pix, inout vec3 c, inout vec2 grad, inout float gloss, inout float rough) {
  float far_ = calm(pc), key = u_wearSeed;
  float s = max(max(dragged(pmm, 118.0, 61.0 + key, 0.6, pix), 0.9 * dragged(pmm + 41.0, 63.0, 70.0 + key, 0.55, pix)), 0.7 * dragged(pmm + 17.0, 34.0, 77.0 + key, 0.4, pix)) * far_;
  c *= 1.0 + s * vec3(0.25, 0.28, 0.32);
  gloss *= 1.0 - 0.6 * s;
  rough += 0.2 * s;
  // the cup: a thin line where the drop dried, darker outside, broken where the cup did not touch. Some were put down twice
  if (u_ring.w > 0.0) for (int k = 0; k < 2; k++) {
    float twice = fract(u_ring.z * 7.7);
    if (k == 1 && twice > 0.45) break;
    vec2 q = pmm - laid(u_ring.xy) - (k == 0 ? vec2(0.0) : (4.0 + 9.0 * twice) * vec2(cos(twice * 50.0), sin(twice * 50.0)));
    float r = length(q), a = atan(q.y, q.x) + key, wob = along1(a * 2.2 + 9.0, 1.0 + float(k)) * 0.9;
    float ring = exp(-pow((r - u_ring.z - wob) / 0.55, 2.0)) + 0.45 * exp(-pow((r - u_ring.z + 1.9 - wob * 0.6) / 1.3, 2.0));
    ring *= mix(0.12, 1.0, smoothstep(0.32, 0.66, vnoise(vec2(a * 1.4 + 4.0, 8.0 + float(k) * 3.0)))) * (0.75 + 0.5 * vnoise(pmm * vec2(0.5, 2.6)));
    ring *= u_ring.w * (k == 0 ? 0.85 : 0.4);
    c *= 1.0 - ring * vec3(0.10, 0.135, 0.17);
    gloss *= 1.0 - 0.35 * min(1.0, ring);
  }
  // dents. The varnish held, so they show by their light; the fibres at the bottom are pressed together, a shade darker
  for (int k = 0; k < ${DENTS}; k++) {
    vec4 D = ${Array.from({ length: DENTS - 1 }, (_, i) => `k == ${i} ? u_dent${i} : `).join('')}u_dent${DENTS - 1};
    vec2 e = pmm - laid(D.xy);
    if (D.z <= 0.0 || dot(e, e) > 9.0 * D.z * D.z) continue;
    float w = max(pix, 0.05), z = dent(e, D.z, D.w, key + float(k) * 13.0);
    grad += vec2(z - dent(e + vec2(w, 0.0), D.z, D.w, key + float(k) * 13.0), z - dent(e + vec2(0.0, w), D.z, D.w, key + float(k) * 13.0)) / w;
    c *= 1.0 - 0.9 * z / D.z;
  }
  // the edges of the boards are rubbed paler in places
  float edge = min(min(by.x, by.y), min(by.z, by.w)), rub = vnoise(pmm * 0.045 + 70.0 + key);
  float bare = (1.0 - smoothstep(0.1, 0.5 + 1.6 * rub * rub, edge)) * smoothstep(0.3, 0.7, rub) * mix(0.4, 1.0, far_);
  c = mix(c, c * vec3(1.11, 1.13, 1.15), bare);
  // and splinters are gone: an old hole is dark with polish and dust, a new one shows bare wood, paler at its edge
  vec2 s1 = splinter(pmm.x, by.x, board * 3.0 + key + 11.0, pix), s2 = splinter(pmm.x + 37.0, by.y, board * 3.0 + key + 12.0, pix), sp = (s1.x > s2.x ? s1 : s2) * vec2(far_, 1.0);
  c *= mix(vec3(1.0), mix(vec3(0.58, 0.54, 0.50), vec3(1.05, 1.03, 0.98) * (0.86 + 0.22 * vnoise(pmm * vec2(0.5, 6.0))), smoothstep(0.55, 0.8, sp.y)), sp.x);
  gloss *= 1.0 - 0.7 * max(0.8 * bare, sp.x);
  // hands and sleeves have dulled it unevenly
  rough += 0.05 * smoothstep(0.45, 0.7, fbm3(pmm * 0.011 + 12.0 + key));
}
`;

/** The mat. */
export const WEAR_MAT = /* glsl */ `
${WEAR}
/**
 * A knife follows the lines, so nearly all cuts run along or across, a hair askew, two or three beside each other. The mat closes over
 * them: most are only a pale thread, a few stay open and dark, with a lip that catches light.
 */
void oldCuts(vec2 mp, float much, float pix, inout vec3 alb, inout vec2 grad, inout float rough) {
  for (int k = 0; k < 4; k++) {
    bool up = k == 1 || k == 3;
    vec2 cell = k < 2 ? vec2(150.0, 13.0) : vec2(64.0, 21.0), p = (up ? mp.yx : mp) + float(k) * vec2(37.0, 5.0) + u_wearSeed * 17.0;
    vec2 id = floor(p / cell);
    vec4 h = hash42(id + u_matCol.w + float(k) * 71.0), g = hash42(id.yx + u_matCol.w + float(k) * 29.0 + 400.0);
    if (h.x > 0.52) continue;
    float l = cell.x * mix(0.05, 0.42, h.y * h.y), t = p.x - (id.x + mix(0.45, 0.55, h.z)) * cell.x, y = p.y - (id.y + 0.3 + 0.4 * h.w) * cell.y - t * (g.x - 0.5) * 0.02 + along1(t * 0.07, h.w * 90.0) * 0.25;
    for (int j = 0; j < 3; j++) {
      vec4 q = hash42(vec2(float(j) + 3.0, id.x * 7.0 + id.y * 57.0 + float(k)) + u_matCol.w);
      if (j > 0 && q.x > 0.5) continue;
      float yy = y - (j == 0 ? 0.0 : (q.y - 0.5) * 3.4), tt = (t - (q.z - 0.5) * 0.5 * l) / (l * mix(0.5, 1.0, q.w));
      if (abs(tt) > 1.0) continue;
      float open_ = step(0.76, q.y) * smoothstep(1.0, 0.8, abs(tt)), w = mix(0.018, 0.045 * (1.0 - tt * tt) + 0.012, open_), px = max(pix, 0.03);
      float held = much * smoothstep(1.0, 0.85, abs(tt)) * (0.55 + 0.9 * (along1(t * 0.16, q.w * 90.0) + 0.5)) * mix(0.55, 1.0, q.z);
      float line = strip(yy, w, px) * held, lip = clamp((min(yy + 0.5 * px, w + 0.07) - max(yy - 0.5 * px, w)) / px, 0.0, 1.0) * open_ * held;
      alb *= max(0.0, 1.0 + line * mix(0.32, -0.5, open_) + 0.16 * lip);
      vec2 a = vec2(0.0, 0.10 * lip) * smoothstep(0.3, 0.1, pix);
      grad += up ? a.yx : vec2(a.x, -a.y);
      rough += 0.1 * line;
    }
  }
}
/** What is left of the ink where sleeves and card have rubbed over it: a little less, in patches, thinner on the tops of the grain. */
float inkLeft(vec2 mp, float grain_) { return 1.0 - 0.34 * smoothstep(0.46, 0.68, fbm3(mp / 41.0 + 3.0 + u_wearSeed)) * (0.75 + 0.8 * max(0.0, grain_)); }
/** Lint: a few short curled threads of paper and cloth that lie on the mat. */
float lint(vec2 pc, float pix) {
  float s = 0.0;
  for (int k = 0; k < 2; k++) {
    float cell = k == 0 ? 47.0 : 29.0;
    vec2 p = pc + float(k) * 17.0 + u_wearSeed, id = floor(p / cell);
    vec4 h = hash42(id + 211.0 + float(k) * 5.0), g = hash42(id.yx + 317.0 + float(k));
    if (h.x > 0.36) continue;
    // a piece of an arc, uneven
    float r = mix(1.2, 7.0, h.y), a0 = h.z * 6.283, span = mix(1.2, 3.4, g.x) / r;
    vec2 q = p - (id + mix(vec2(0.35), vec2(0.65), g.yz)) * cell;
    float a = atan(q.y, q.x) - a0; a -= 6.283 * floor(a / 6.283 + 0.5);
    float away = length(q) - r + along1(a * r * 1.1, h.w * 80.0) * 0.5;
    s = max(s, strip(away, 0.011 + 0.012 * g.w, max(pix, 0.02)) * (1.0 - smoothstep(0.8, 1.0, abs(a) / span)) * (0.5 + 0.5 * h.w));
  }
  return s;
}
`;
