/**
 * The two cloths of the program (render/shaders/surface.ts kinds 5 and 3) as a camera sees them from a chair: the same colours, the same linen
 * threads at the same places. Felt is wool pressed until it holds: short curled hairs that lie over each other in every direction, dark where
 * one looks down between them, in soft tufts. Linen is a plain weave of threads that were spun thick and thin.
 */

/** Hairs: at most one in each cell of so many mm, a piece of an arc. Needs hash42 (common.ts). */
const HAIRS = /* glsl */ `
/** How much of a texel pix wide the strip from -w to w covers, seen from y. */
float strand(float y, float w, float pix) { return clamp((min(y + 0.5 * pix, w) - max(y - 0.5 * pix, -w)) / pix, 0.0, 1.0); }
/**
 * Lays one layer of hairs over what is there (tone, 1 = the colour of the wool). They are about as long as two cells and w mm thin; light:
 * how bright they are up here; dense: how many cells have one. lean: how much their round backs catch the light.
 */
void hairs(vec2 p, float cell, float w, float seed, float dense, float light, float lean, float pix, inout float tone, inout vec2 grad) {
  vec2 at = floor(p / cell);
  float px = max(pix, 0.02);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = at + vec2(float(i), float(j));
    vec4 h = hash42(id + seed), k = hash42(id.yx + seed * 1.3 + 57.0);
    if (k.w > dense) continue;
    float a = h.z * 6.283, l = cell * mix(0.45, 1.0, k.x);
    vec2 d = vec2(cos(a), sin(a)), n = vec2(-d.y, d.x), q = p - (id + 0.5 + 0.8 * (h.xy - 0.5)) * cell;
    float t = dot(q, d);
    if (abs(t) >= l) continue;
    // (curled, and with a small crimp of its own)
    float bend = (h.w - 0.5) * 1.5 / cell, wave = 0.09 * cell * sin(t / cell * mix(3.0, 7.0, k.y) + k.z * 6.283), y = dot(q, n) - bend * t * t - wave;
    float wide = w * mix(0.7, 1.4, k.y), c = strand(y / sqrt(1.0 + 4.0 * bend * bend * t * t), wide, px) * smoothstep(1.0, 0.7, abs(t) / l);
    tone = mix(tone, light * mix(0.88, 1.12, k.z), 0.8 * c);
    grad += n * c * clamp(-y / wide, -1.0, 1.0) * lean;
  }
}
`;

export const FELT = /* glsl */ `
${HAIRS}
void photoFelt(vec2 pmm, float pix, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  // ---- tufts: where the wool is pressed less it stands a little higher
  vec3 a = vnoised(pmm / 0.62 + 3.0), b = vnoised(mat2(0.8, 0.6, -0.6, 0.8) * pmm / 1.5 + 11.0), c = vnoised(pmm / 4.6 + 29.0);
  float seeA = 1.0 - smoothstep(0.2, 0.45, pix);
  grad = a.yz * (0.09 * seeA) + (b.yz * mat2(0.8, 0.6, -0.6, 0.8)) * 0.075 + c.yz * 0.045;
  float high = 0.5 * (a.x - 0.5) * seeA + 0.45 * (b.x - 0.5) + 0.3 * (c.x - 0.5);
  // ---- hairs, from deep and dark up to the ones that lie on top
  float tone = 0.80 + 0.22 * high;
  for (int k = 0; k < 9; k++) {
    float f = float(k), an = f * 2.4;
    mat2 R = mat2(cos(an), sin(an), -sin(an), cos(an));
    vec2 g = vec2(0.0);
    hairs(R * pmm + f * 31.7, 0.52 + 0.07 * f, 0.021 + 0.002 * f, 5.0 + f * 41.0, 0.95, 0.80 + 0.055 * f + 0.34 * high, 0.14, pix, tone, g);
    grad += g * R;
  }
  // a few loose ones are longer and lighter: light comes through them
  for (int k = 0; k < 2; k++) { vec2 g; hairs(pmm + float(k) * 13.0, k == 0 ? 3.4 : 5.2, 0.017, 311.0 + float(k) * 17.0, 0.17, 1.9, 0.1, pix, tone, g); }
  // ---- clouds: not every handful of wool took the same dye
  float cloud = fbm3(pmm / 27.0 + 9.0) - 0.5, spot = fbm3(pmm / 6.5 + 40.0) - 0.5;
  // (lighter than the red of surface(): between the hairs it is dark, and a camera shows a dark red darker still)
  alb = toLin(vec3(0.345, 0.062, 0.072)) * tone * 1.55 * (1.0 + 0.16 * cloud + 0.10 * spot);
  gloss = 0.0;
  rough = 1.0;
}
`;

export const LINEN = /* glsl */ `
void photoLinen(vec2 pmm, float pix, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  // ---- the threads of surface(): 0.55 mm from one to the next, the same tones along them. Not quite straight, not quite evenly far apart
  float th = 0.55, pt = pix / th;
  vec2 sway = (vec2(fbm3(vec2(pmm.y / 21.0, pmm.x / 60.0) + 5.0), fbm3(vec2(pmm.x / 21.0, pmm.y / 60.0) + 35.0)) - 0.5) * 1.1 + (vec2(vnoise(vec2(pmm.y / 3.1, pmm.x / 7.0) + 61.0), vnoise(vec2(pmm.x / 3.1, pmm.y / 7.0) + 91.0)) - 0.5) * 0.22;
  vec2 q = pmm / th + sway, qi = floor(q), f = fract(q) - 0.5;
  float hW = hash12(vec2(qi.x, 7.0)), hF = hash12(vec2(qi.y, 19.0)), see = 1.0 - smoothstep(0.30, 0.62, pt);
  f += (vec2(hash12(vec2(qi.x, 71.0)), hash12(vec2(qi.y, 83.0))) - 0.5) * 0.19;
  float warpT = vnoise(vec2(pmm.y / 22.0, hW * 97.0)) - 0.5, weftT = vnoise(vec2(pmm.x / 22.0, hF * 97.0 + 3.0)) - 0.5;
  // thick and thin: slubs a few mm long, now and then a real knot of flax
  float fatW = vnoise(vec2(pmm.y / 4.2, hW * 61.0 + 0.5)), fatF = vnoise(vec2(pmm.x / 4.2, hF * 61.0 + 20.5));
  float slubW = smoothstep(0.80, 0.97, fatW), slubF = smoothstep(0.80, 0.97, fatF);
  float wW = 0.33 + 0.10 * (fatW - 0.5) + 0.05 * (hW - 0.5) + 0.13 * slubW, wF = 0.35 + 0.10 * (fatF - 0.5) + 0.05 * (hF - 0.5) + 0.13 * slubF;
  // ---- which one lies on top here, and how high each of them is: a wave along it, a round back across it
  float over = mod(qi.x + qi.y, 2.0) > 0.5 ? 1.0 : -1.0;       // 1: the weft (along x) is on top
  float backW = 1.0 - f.x * f.x / (wW * wW), backF = 1.0 - f.y * f.y / (wF * wF);
  float zW = -over * 0.5 * cos(3.1416 * f.y) + 0.75 * sqrt(max(backW, 0.0)), zF = over * 0.5 * cos(3.1416 * f.x) + 0.75 * sqrt(max(backF, 0.0));
  float inW = smoothstep(-0.12, 0.28, backW), inF = smoothstep(-0.12, 0.28, backF);
  float weft = inF * mix(1.0, smoothstep(-0.12, 0.12, zF - zW), inW), any = max(inW, inF);
  // ---- light and dark: down in the holes it is dark, threads are darker at their sides and where they dive under
  float zed = mix(zW, zF, weft), deep = any * mix(0.60, 1.10, smoothstep(-0.35, 0.95, zed));
  float twist = mix(vnoise(vec2(pmm.y * 5.0 + f.x * 5.0, hW * 40.0 + f.x * 3.0)), vnoise(vec2(pmm.x * 5.0 + f.y * 5.0, hF * 40.0 + f.y * 3.0)), weft) - 0.5;
  float tone = mix(warpT, weftT, weft), slub = mix(slubW, slubF, weft);
  float light = mix(0.52, 1.0, any) * mix(0.70, 1.12, smoothstep(-0.35, 0.95, zed)) * (1.0 + 0.13 * twist * (1.0 - smoothstep(0.06, 0.2, pix)));
  float dull = 0.935;                                          // (what it comes to on average, for further away)
  vec3 c = toLin(vec3(0.71, 0.655, 0.55)) * mix(dull * (1.0 + 0.16 * 0.5 * (warpT + weftT)), light * (1.0 + 0.24 * tone + 0.10 * slub), see);
  // the same threads show as faint stripes both ways where the weave itself is too fine to see
  c *= 1.0 + 0.10 * (1.0 - see) * (fbm3(vec2(pmm.x / 1.1, pmm.y / 30.0)) + fbm3(vec2(pmm.x / 30.0 + 7.0, pmm.y / 1.1)) - 1.0);
  c *= 1.0 + 0.09 * (fbm3(pmm / 45.0) - 0.5);
  // flax: here and there a bit of straw that was spun in
  float straw = smoothstep(0.90, 0.97, mix(vnoise(vec2(pmm.y / 2.6, qi.x * 3.7 + 0.5)), vnoise(vec2(pmm.x / 2.6, qi.y * 3.7 + 60.5)), weft)) * see;
  alb = c * (1.0 - straw * vec3(0.20, 0.27, 0.36));
  // ---- how it leans: the threads' backs, and the cloth itself, that never lies quite flat again once it has been folded
  vec2 back = weft > 0.5 ? vec2(-over * 0.5 * 3.1416 * sin(3.1416 * f.x) * 0.45, -1.5 * f.y / wF * 0.55) : vec2(-1.5 * f.x / wW * 0.55, over * 0.5 * 3.1416 * sin(3.1416 * f.y) * 0.45);
  grad = back * 0.32 * any * see + (vnoised(pmm / 83.0 + 2.0).yz * 1.3 + vnoised(pmm / 31.0 + 17.0).yz * 0.7 + vnoised(pmm / 9.0 + 51.0).yz * 0.25) * 0.032;
  gloss = 0.08 * any;
  rough = 0.85;
}
`;
