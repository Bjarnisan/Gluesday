/**
 * GLSL of the one glitter program, `glitter-slots` (docs/GLITTER.md 1.2 and 1.8). The module exports both sources as
 * plain strings, so `tests/zoom/compilebench.mjs --module /src/glitter/render/shaders.ts --fs GLITTER_SLOTS_FS
 * --vs GLITTER_SLOTS_VS --label glitter-slots` can measure the cold compile.
 *
 * The flake data is one byte per slot in an R8 texture (a plain `sampler2D`, read with `texelFetch`: nothing is
 * filtered, a single stray flake survives). One flake lives in each occupied slot of the lattice: a hexagon, hashed
 * position, turn, size and tilt. Bits of the byte: 0 held in glue, 1 caught at a seam, 2-4 loose flakes in the slot.
 *
 * Shape of the cost: the nine neighbouring slots are only TESTED (hash, hexagon, coverage); the flake that wins the pixel
 * is lit ONCE after the loop, so the lamp and room helpers appear one time in the source, not nine.
 *
 * Two paths:
 *   explicit    a slot is at least STAT_BELOW_PX target pixels wide: every flake is a hexagon with an anti-aliased edge.
 *   statistical a slot is smaller than that: the pixel averages the slots under it (coverage), the body colour is the
 *               flat-flake average, and one hashed flake decides whether this pixel glints. Its chance follows the lamp
 *               like the real flakes do, so far zoom and exports at small scale keep their sparkle.
 *
 * Output: premultiplied sRGB with alpha = coverage, for blendFunc(ONE, ONE_MINUS_SRC_ALPHA) into the accumulation
 * target (no backdrop copy). Glints are HDR (above 1 in a float target).
 *
 * `u_flat` (Render view off, the working view's plain work light): no room, no per-flake diffuse, a fixed body colour with
 * a per-flake variation of +-12 % and a small, steady glint, so the glitter is visible and does not shimmer while the
 * person works.
 */
import { G_COMMON, G_HEADER, G_LIGHT } from '../../glue/shaders';
import { STAT_BELOW_PX } from './look';

export const GLITTER_SLOTS_VS = /* glsl */ `${G_HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;   // canvas px -> clip
uniform vec4 u_box;    // slot box x0, y0, x1, y1
uniform float u_pitch; // mm per slot
uniform float u_pxPerMm;
out vec2 v_mm;
void main() {
  vec2 mm = mix(u_box.xy, u_box.zw, a_unit) * u_pitch;
  v_mm = mm;
  gl_Position = vec4((u_view * vec3(mm * u_pxPerMm, 1.0)).xy, 0.0, 1.0);
}`;

export const GLITTER_SLOTS_FS = /* glsl */ `${G_HEADER}
in vec2 v_mm;
uniform sampler2D u_lat;   // RG8: R = the slot byte (read with texelFetch), G = 255 where a slot is occupied (mip-mapped)
uniform ivec2 u_dim;       // lattice size in slots
uniform float u_pitch;     // mm per slot
uniform float u_tpmm;      // target px per mm
uniform vec3 u_glint;      // linear
uniform vec3 u_body;       // linear
uniform float u_salt;      // per layer ink, an integer
uniform float u_chunk;     // 0 fine .. 1 chunky
uniform float u_flat;      // 1 = Render view off
uniform float u_opacity;
out vec4 o;
${G_COMMON}
${G_LIGHT}

float hexD(vec2 r) { return max(abs(r.x), max(abs(0.5 * r.x + 0.866 * r.y), abs(0.5 * r.x - 0.866 * r.y))); }

/** Unit normal of the flake in a slot: tilt by state (flat in glue, leaning at a seam, heaped, loose). */
vec3 flakeNormal(int v, vec4 k) {
  float g = abs(k.x + k.y + k.z - 1.5) * 2.0;                       // about a unit half-normal
  float r = fract(k.z * 91.7 + k.y * 13.3);
  float heap = float(((v >> 2) & 7) >= 2);                          // heaped flakes tilt more
  float lean = float((v & 2) != 0) * step(r, 0.5);                  // caught at a seam: half lean on it
  float sig = (0.105 + 0.095 * float(v & 1) + 0.2 * heap) * mix(1.0, 0.5, u_chunk);   // loose 6, held 11, heaped 17 deg
  float m = mix(sig * g, 0.26 + 0.35 * fract(k.x * 71.3), step(r, 0.05));             // a few per cent at 15-35 degrees
  m = mix(m, 0.52 + 0.9 * fract(k.x * 53.1), lean);
  float a = mix(6.2832 * fract(k.w * 37.7 + k.x * 3.1), 1.5708, lean);
  return vec3(sin(m) * cos(a), sin(m) * sin(a), cos(m));
}
/** Linear colour of one flake: the metal body against a dim room, plus the lamp's reflection when it glints. */
vec3 flakeLit(vec3 nb, vec3 nf, vec3 V, vec4 k) {
  vec3 b = mix(u_body, u_glint * 0.6, 0.4 * k.z);                   // flakes differ a little in hue
  vec3 Rf = reflect(-V, nf);
  float rad = u_flat > 0.5 ? 0.11 : mix(0.07, 0.26, u_soft);
  float gl = ss(cos(rad + 0.025), cos(rad), dot(Rf, u_L));
  vec3 spark = mix(u_glint, vec3(1.0), 0.15) * u_Lcol * u_int * gl;
  if (u_flat > 0.5) return b * (0.88 + 0.24 * k.y) * diffuseL(vec3(0.0, 0.0, 1.0)) * 0.9 + spark * 1.6;
  // each flake mirrors a different part of the room: a wide spread of brightness between flakes
  vec3 Rb = reflect(-V, nb);
  return b * (0.55 + 1.0 * k.y) * (diffuseL(nb) * 0.55 + roomL(Rb) * 0.9) + spark * 3.0;
}

void main() {
  vec2 q = v_mm / u_pitch;
  float spx = u_pitch * u_tpmm;                 // target px per slot
  bool stat = spx < ${STAT_BELOW_PX.toFixed(2)};
  float cov = 0.0;                              // flake coverage
  float gap = 0.0;                              // flakes underneath show through the gaps of a dense bed
  vec4 k = vec4(0.5);                           // the winning flake's random numbers
  int sv = 1;                                   // the winning slot's state byte
  if (!stat) {
    vec2 ci = floor(q);
    float best = -1.0;
    float bed = 0.0;                            // smooth density of held and caught flakes around the pixel
    vec4 bh = vec4(0.5);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 cell = ci + vec2(float(i), float(j));
        ivec2 ic = ivec2(cell);
        if (ic.x < 0 || ic.y < 0 || ic.x >= u_dim.x || ic.y >= u_dim.y) continue;
        int v = int(texelFetch(u_lat, ic, 0).r * 255.0 + 0.5);
        if (v == 0) continue;
        uint hq = g_uh(g_cu(cell + u_salt));
        vec4 h = vec4(float(hq & 255u), float((hq >> 8) & 255u), float((hq >> 16) & 255u), float(hq >> 24)) * (1.0 / 255.0);
        float size = u_pitch * 0.5 * (1.0 + 0.2 * (h.z - 0.5)) * min(1.0 + 0.12 * float(max(((v >> 2) & 7) - 1, 0)), 1.6);
        vec2 d = v_mm - (cell + 0.5 + (h.xy - 0.5) * 0.9) * u_pitch;
        float a = h.w * 1.0472;
        float ca = cos(a), sa = sin(a);
        float c = clamp((size - hexD(vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y))) * u_tpmm + 0.5, 0.0, 1.0);
        cov = max(cov, c);
        if ((v & 3) != 0) bed += clamp(1.3 - length(d) / u_pitch, 0.0, 1.0);
        float score = c > 0.55 ? 1.0 + fract(h.x * 17.31 + h.y * 5.77) : c;
        if (score > best && c > 0.0) { best = score; bh = h; sv = v; }
      }
    }
    gap = 0.85 * ss(1.5, 1.9, bed);             // flakes underneath close the gaps inside a bed; a soft edge, never a box round a stray
    if (best < 0.0 && gap < 0.004) discard;
    k = fract(bh.wxyz * vec4(37.7, 91.1, 53.3, 29.9) + bh.yzwx * vec4(7.3, 13.1, 3.7, 17.3));
  } else {
    // slots smaller than a pixel: the presence channel (G) is mip-mapped, so one lookup is the density under the pixel
    vec2 dm = vec2(u_dim);
    float dens = (q.x < 0.0 || q.y < 0.0 || q.x >= dm.x || q.y >= dm.y) ? 0.0 : textureLod(u_lat, q / dm, log2(1.0 / max(spx, 0.02))).g;
    if (dens <= 0.004) discard;
    cov = dens * 0.6;
    gap = 0.85 * ss(0.35, 0.7, dens);
    uint hh = g_uh(g_cu(floor(v_mm * u_tpmm) + u_salt));
    k = vec4(float(hh & 255u), float((hh >> 8) & 255u), float((hh >> 16) & 255u), float(hh >> 24)) * (1.0 / 255.0);
  }  vec3 nf = flakeNormal(sv, k);
  vec3 nb = stat ? vec3(0.0, 0.0, 1.0) : nf;     // the statistical path averages the body over many flat flakes
  vec3 V = normalize(u_cam - vec3(v_mm, 0.0));
  vec3 cF = flakeLit(nb, nf, V, k);
  vec3 cG = u_body * diffuseL(vec3(0.0, 0.0, 1.0)) * 0.4;
  float gA = gap * (1.0 - cov);
  float A = cov + gA;
  if (A < 0.004) discard;
  o = vec4(toSrgb((cF * cov + cG * gA) / A) * A, A) * clamp(u_opacity, 0.0, 1.0);
}
`;