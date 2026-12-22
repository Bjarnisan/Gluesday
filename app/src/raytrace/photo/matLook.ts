/**
 * The cutting mat of the straight-down view (render/workSurface.ts, printed by shaders/desk.ts) as a camera sees it: the same green, the same
 * lines and digits at the same places. What is added is the stuff itself: dull plastic that came out of a mould with a fine, even grain,
 * and ink that lies on the tops of the grain and is thin in its pits. In a photo from a chair a grain is two or three pixels wide.
 */
import { noiseH } from '../../render/shaders/noiseH';
import { deskConstants, MAT_INK, MAT_PRINT_FUNCS } from '../../render/shaders/desk';
import type { WorkMat } from '../../render/workSurface';

export const MAT = /* glsl */ `
uniform vec4 u_matRect;     // x0, y0, x1, y1, canvas mm
uniform vec4 u_matPar;      // corner radius, thickness, fine line, bold line
uniform vec2 u_matOrigin;   // where the print begins: its lower left corner
uniform vec4 u_matCol;      // colour, seed
uniform vec3 u_inkCol;
${noiseH(['sdDigit'], { hash: false })}
${deskConstants()}
${MAT_PRINT_FUNCS}
/** Noise that never repeats, -0.5..0.5, and its slope. */
vec3 grainD(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0)), c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y - 0.5, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
}
/**
 * What years of cutting leave (wood.ts LIVED_IN). A knife follows the lines, so nearly all cuts run along or across, a hair askew, two or
 * three beside each other. The mat closes over them: most are only a pale thread, a few stay open and dark, with a lip that catches light.
 */
void oldCuts(vec2 mp, float pix, inout vec3 alb, inout vec2 grad, inout float rough) {
  for (int k = 0; k < 4; k++) {
    bool up = k == 1 || k == 3;
    vec2 cell = k < 2 ? vec2(150.0, 13.0) : vec2(64.0, 21.0), p = (up ? mp.yx : mp) + float(k) * vec2(37.0, 5.0);
    vec2 id = floor(p / cell);
    vec4 h = hash42(id + u_matCol.w + float(k) * 71.0), g = hash42(id.yx + u_matCol.w + float(k) * 29.0 + 400.0);
    if (h.x > 0.4) continue;
    float l = cell.x * mix(0.05, 0.42, h.y * h.y), t = p.x - (id.x + mix(0.45, 0.55, h.z)) * cell.x, y = p.y - (id.y + 0.3 + 0.4 * h.w) * cell.y - t * (g.x - 0.5) * 0.02;
    for (int j = 0; j < 3; j++) {
      vec4 q = hash42(vec2(float(j) + 3.0, id.x * 7.0 + id.y * 57.0 + float(k)) + u_matCol.w);
      if (j > 0 && q.x > 0.5) continue;
      float yy = y - (j == 0 ? 0.0 : (q.y - 0.5) * 3.4), tt = (t - (q.z - 0.5) * 0.5 * l) / (l * mix(0.5, 1.0, q.w));
      if (abs(tt) > 1.0) continue;
      float open_ = step(0.72, q.y) * smoothstep(1.0, 0.8, abs(tt)), w = mix(0.018, 0.05 * (1.0 - tt * tt) + 0.012, open_), px = max(pix, 0.03);
      float line = clamp((min(yy + 0.5 * px, w) - max(yy - 0.5 * px, -w)) / px, 0.0, 1.0) * smoothstep(1.0, 0.9, abs(tt));
      float lip = clamp((min(yy + 0.5 * px, w + 0.07) - max(yy - 0.5 * px, w)) / px, 0.0, 1.0) * open_ * smoothstep(1.0, 0.9, abs(tt));
      alb *= 1.0 + line * mix(0.28, -0.62, open_) + 0.2 * lip;
      vec2 a = vec2(0.0, 0.12 * lip) * smoothstep(0.3, 0.1, pix);
      grad += up ? a.yx : vec2(a.x, -a.y);
      rough += 0.1 * line;
    }
  }
}
void photoMat(vec2 pc, float pix, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  vec2 mp = vec2(pc.x - u_matOrigin.x, u_matOrigin.y - pc.y);
  float e = 1.3 * pix;
  // ---- the grain of the mould: two sizes, neither along the lines. Too fine for this picture, it only makes the shine wider
  const mat2 R = mat2(0.829, 0.559, -0.559, 0.829), Q = mat2(0.342, -0.940, 0.940, 0.342);
  vec2 see = 1.0 - smoothstep(vec2(0.30), vec2(0.62), vec2(pix) / vec2(0.34, 0.20));
  vec3 g1 = grainD(R * pc / 0.17), g2 = grainD(Q * pc / 0.10 + 90.0);
  vec3 G = vec3(g1.x * see.x + 0.6 * g2.x * see.y, 0.0, 0.0);
  grad = (g1.yz * R) * (0.045 * see.x) + (g2.yz * Q) * (0.042 * see.y);
  // ---- it does not lie quite flat, and hands have rubbed some of it smoother
  vec3 wave = vnoised(pc / 61.0 + 5.0), rub = vnoised(pc / 23.0 + 31.0);
  grad += (wave.yz * 0.5 + rub.yz * 0.2) * 0.010;
  float cloud = fbm3(pc / 34.0 + 11.0) - 0.5;
  alb = toLin(u_matCol.rgb) * (1.0 + 0.10 * G.x + 0.07 * cloud);
  // ---- the print of the straight-down view
  ${MAT_INK}
  ink *= 1.0 - 0.30 * smoothstep(0.02, -0.34, G.x) * see.x;
  alb = mix(alb, toLin(u_inkCol) * (1.0 + 0.08 * G.x), ink);
  gloss = 0.46 * (1.0 + 0.16 * G.x + 0.2 * cloud) * (1.0 + 0.1 * ink);
  rough = 0.52 + 0.05 * (1.0 - see.x) + 0.05 * (rub.x - 0.5);
  if (u_lived > 0.5) oldCuts(mp, pix, alb, grad, rough);
}
`;

/** Its uniforms, as shaders/desk.ts packs them. */
export const matUniforms = (m: WorkMat): [name: string, ...value: number[]][] => [
  ['u_matRect', m.x, m.y, m.x + m.w, m.y + m.h], ['u_matPar', m.radius, m.thick, m.lineMm, m.boldMm], ['u_matOrigin', m.origin.x, m.origin.y],
  ['u_matCol', ...m.colour, m.seed], ['u_inkCol', ...m.ink],
];
