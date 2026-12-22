/**
 * The program's kraft paper (render/shaders/surface.ts kind 4) as a camera sees it from a chair: a sheet of brown wrapping paper spread on the
 * table. It lay folded in a drawer, was crushed a little once and smoothed out by hand: two or three folds cross it, the fields between the
 * creases lean a degree or two, and it does not lie quite flat. Close up it is unbleached pulp: long fibres that run mostly one way, paler
 * and browner ones, dark splinters of bark, a few light ones.
 */
export const KRAFT = /* glsl */ `
/** Value noise that never repeats (vnoise comes round after 256 cells). */
float pulp(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
/** Splinters: at most one in each cell of so many mm, a short bent stroke, thicker in its middle. Returns how much of the dot it covers, and which one it is. */
vec2 bits(vec2 p, float cell, vec2 long_, vec2 wide, float dense, float seed, float pix) {
  vec2 id = floor(p / cell);
  vec4 h = hash42(id + seed), k = hash42(id.yx + seed * 1.7 + 19.0);
  if (h.x > dense) return vec2(0.0);
  float a = (k.x - 0.5) * 3.1416 * mix(0.35, 1.0, k.y), l = 0.5 * mix(long_.x, long_.y, h.y * h.y), w = 0.5 * mix(wide.x, wide.y, h.z * h.z);
  vec2 d = vec2(cos(a), sin(a)), q = p - (id + 0.5 + 0.5 * (vec2(h.w, k.z) - 0.5)) * cell;
  float t = dot(q, d) / l;
  if (abs(t) >= 1.0) return vec2(0.0);
  float y = dot(q, vec2(-d.y, d.x)) + (k.w - 0.5) * 0.5 * l * t * t, px = max(pix, 0.03);
  w *= sqrt(1.0 - t * t);
  return vec2(clamp((min(y + 0.5 * px, w) - max(y - 0.5 * px, -w)) / px, 0.0, 1.0), k.w);
}
/** A fold: 1 on its line and falling off within w mm; where along the sheet it is sharper and where softer. */
float fold(float x, float w) { return exp(-x * x / (w * w)); }
void photoKraft(vec2 pmm, float pix, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  // ---- fibres: fine ones as streaks, mostly along x, some matted; none thinner than the picture can show
  float see = 1.0 - smoothstep(0.08, 0.26, pix), see2 = 1.0 - smoothstep(0.16, 0.5, pix);
  vec2 g = pmm + (vec2(pulp(pmm / 5.0), pulp(pmm / 5.0 + 90.0)) - 0.5) * 0.9;
  vec2 ga = mat2(0.985, 0.174, -0.174, 0.985) * g, gb = mat2(0.94, -0.342, 0.342, 0.94) * g;
  float fine = pulp(ga * vec2(1.1, 7.0)) + pulp(gb * vec2(1.4, 8.0) + 50.0) - 1.0, thick = pulp(ga * vec2(0.6, 2.3) + 7.0) + pulp(gb * vec2(0.7, 2.6) + 70.0) - 1.0;
  float mat_ = pulp(g / 0.42 + 13.0) - 0.5, tuft = fbm3(pmm / 2.6 + 21.0) - 0.5, cloud = fbm3(pmm / 11.0) - 0.5, wide = fbm3(pmm / 60.0 + 4.0) - 0.5;
  float light = 1.0 + 0.07 * fine * see + 0.035 * thick * see2 + 0.06 * mat_ * see2 + 0.07 * tuft + 0.06 * cloud + 0.06 * wide;
  vec3 c = toLin(vec3(0.66, 0.50, 0.33)) * light;
  // (where the pulp is thin it is yellower, where it is thick redder)
  c *= 1.0 + vec3(0.006, -0.004, -0.03) * (thick * see2 + 1.5 * cloud);
  // ---- bark, and unbleached and bleached splinters
  vec2 b1 = bits(pmm, 6.5, vec2(0.2, 1.3), vec2(0.07, 0.24), 0.34, 5.0, pix), b2 = bits(pmm + 3.1, 2.7, vec2(0.4, 2.4), vec2(0.03, 0.09), 0.5, 23.0, pix), b3 = bits(pmm + 7.7, 3.3, vec2(0.5, 2.2), vec2(0.03, 0.10), 0.45, 47.0, pix);
  c *= 1.0 - b1.x * mix(vec3(0.45, 0.52, 0.58), vec3(0.75, 0.80, 0.82), b1.y);
  c *= 1.0 - b2.x * vec3(0.20, 0.27, 0.34);
  c = mix(c, c * vec3(1.18, 1.24, 1.34), b3.x);
  // ---- crushed once, smoothed by hand: fields that lean a little, each its own way, and a crease where two meet
  vec2 ca, cb, qk = pmm / 47.0;
  qk += (vnoise4(qk * 0.7 + 2.0).xy - 0.5) * 0.9 + (vnoise4(qk * 3.1 + 40.0).xy - 0.5) * 0.10;
  vec4 v = voronoiB(qk, ca, cb);
  vec2 tA = hash22(ca + 3.0) - 0.5, tB = hash22(cb + 3.0) - 0.5;
  float hard = smoothstep(0.35, 0.75, vnoise(pmm / 38.0 + 6.0)), e = v.y * 47.0;
  grad = mix(0.5 * (tA + tB), tA, smoothstep(0.0, mix(9.0, 2.0, hard), e)) * 0.075;
  float worn = (1.0 - smoothstep(0.0, 0.22 + pix, e)) * hard;
  // ---- the folds it lay in, straight across the sheet: a valley or a ridge, rubbed pale along its line
  vec2 at = pmm + vec2(61.0, 83.0), size = vec2(210.0, 148.0), n = floor(at / size + 0.5), q = at - n * size;
  q += (vec2(vnoise(vec2(at.y / 26.0, n.x * 5.0)), vnoise(vec2(at.x / 26.0, n.y * 5.0 + 30.0))) - 0.5) * 0.7;
  vec2 up = vec2(hash12(vec2(n.x, 3.0)), hash12(vec2(n.y, 9.0))) * 2.0 - 1.0;
  up = sign(up) * (0.6 + 0.4 * abs(up));
  grad += up * vec2(sign(q.x), sign(q.y)) * vec2(0.085 * fold(q.x, 6.0) + 0.035 * fold(q.x, 26.0), 0.085 * fold(q.y, 6.0) + 0.035 * fold(q.y, 26.0)) * smoothstep(vec2(0.0), vec2(0.5 + pix), abs(q));
  worn = max(worn, 0.9 * max(1.0 - smoothstep(0.1, 0.4 + pix, abs(q.x)), 1.0 - smoothstep(0.1, 0.4 + pix, abs(q.y))) * (0.45 + 0.55 * pulp(at / 1.7)));
  c = mix(c, c * vec3(1.13, 1.16, 1.20), worn * 0.8);
  // ---- it lies on the table like paper does: in soft waves, with the tooth of its fibres
  grad += (vnoised(pmm / 71.0 + 3.0).yz + vnoised(pmm / 24.0 + 31.0).yz * 0.45) * 0.05;
  grad += vec2(0.03, 0.055) * fine * see + (vec2(pulp(pmm / 0.5), pulp(pmm / 0.5 + 44.0)) - 0.5) * 0.06 * see2;
  alb = c;
  // (one side of it was pressed against a hot cylinder: a dull shine)
  gloss = 0.32 * (1.0 + 0.3 * cloud) * (1.0 - 0.6 * worn);
  rough = 0.58 + 0.05 * hard;
}
`;
