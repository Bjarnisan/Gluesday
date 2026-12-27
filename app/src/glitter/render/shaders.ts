/**
 * GLSL of the one glitter program, `glitter-slots` (docs/GLITTER.md 1.2 and 1.8). The module exports both sources as
 * plain strings, so `tests/zoom/compilebench.mjs --module /src/glitter/render/shaders.ts --fs GLITTER_SLOTS_FS
 * --vs GLITTER_SLOTS_VS --label glitter-slots` can measure the cold compile.
 *
 * The flake data is two bytes per slot in an RG8 texture (a plain `sampler2D`: R is read with `texelFetch`, nothing is
 * filtered, a single stray flake survives; G is 255 where a slot is occupied and is mip-mapped, a density). One flake lives
 * in each occupied slot of the lattice: a hexagon, hashed position, turn, size and tilt. Bits of the byte: 0 held in glue,
 * 1 caught at a seam, 2-4 loose flakes in the slot.
 *
 * Shape of the cost: only the 2 x 2 slots around the pixel are tested (hash, hexagon, coverage); the flake that wins the
 * pixel is lit ONCE after the loop, so the lamp and room helpers appear one time in the source.
 *
 * Look (calibrated against REAL photographs of glitter, references/26-glitter-and-stickers/glitter; see
 * tests/glitter/glitter-render.mjs sheet):
 *   - every flake has its own brightness (a wide spread, a few nearly black, a few bright), a foil gradient across it, a fold
 *     that splits about half of them into two facets, and a brighter rim
 *   - glints keep the ink's colour (saturated, only a small white core); a bright body is scaled, not clipped to white
 *   - no blur anywhere: between the flakes of a dense bed there is a hard-edged dark fill (density threshold), and every
 *     flake casts a hard-edged shadow (a copy of its hexagon pushed away from the lamp)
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
 * `u_flat` (Render view off, the working view's plain work light): no room, no per-flake diffuse, a calmer brightness
 * spread and a small, steady glint, so the glitter is visible and does not shimmer while the person works.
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
uniform float u_new;     // 1 = the brighter metal of glitter made since 26 Dec 2026 (model: GlitterLayer.metal)
uniform float u_holo;      // 1 = holographic ink: the flake colour is a rainbow that follows the view angle
uniform sampler2D u_char;  // the card's burn marks (burn/charTex.ts): R = how brown
uniform vec4 u_charRect;   // x0, y0, width, height in canvas px; width 0 = none
uniform float u_pxPerMm;
out vec4 o;
${G_COMMON}
${G_LIGHT}

float hexD(vec2 r) { return max(abs(r.x), max(abs(0.5 * r.x + 0.866 * r.y), abs(0.5 * r.x - 0.866 * r.y))); }

/** Unit normal of the flake in a slot: tilt by state (flat in glue, leaning at a seam, heaped, loose). No trigonometry. */
vec3 flakeNormal(int v, vec4 k) {
  float heap = float(((v >> 2) & 7) >= 2);                          // heaped flakes tilt more
  float r = fract(k.z * 91.7 + k.y * 13.3);
  float sig = (0.105 + 0.095 * float(v & 1) + 0.2 * heap) * mix(1.0, 0.5, u_chunk) * 1.6;   // loose 6, held 11, heaped 17 deg
  vec2 tl = (k.xy * 2.0 - 1.0) * sig;
  tl = mix(tl, (k.wz - 0.5) * 1.1, step(r, 0.05));                  // a few per cent at 15-35 degrees
  tl = mix(tl, vec2(0.0, 0.6 + 0.9 * k.x), float((v & 2) != 0) * step(0.5, r));   // caught at a seam: half lean on it
  return normalize(vec3(tl, 1.0));
}
/** A saturated spectral colour, of about even brightness (blue and red are lifted so no hue reads as a dark flake). */
vec3 spectrum(float h) {
  vec3 rb = clamp(0.5 + 0.62 * cos(6.2831853 * (h + vec3(0.0, 0.6667, 0.3333))), 0.0, 1.0);
  return rb * (1.25 - 0.55 * luma(rb));
}
/**
 * The colour of one flake: a small hue turn towards a neighbour of the ink (a channel rotation, so a neutral ink such as
 * silver is unmoved), some flakes paler, a slight warm or cool cast and its own value. r = three random numbers.
 */
vec3 flakeTone(vec3 c, vec3 r, float am) {
  float h = (r.x - 0.5) * 0.2 * (0.5 + 0.5 * am);
  c = mix(c, h > 0.0 ? c.brg : c.gbr, h > 0.0 ? 0.4 * h : -h);
  c = mix(c, vec3(luma(c)), 0.12 * r.y * r.y);
  c *= 1.0 + (r.z - 0.5) * vec3(0.1, 0.0, -0.1);
  return c * (1.0 + (r.z - 0.5) * 0.4 * am);
}
/**
 * Linear colour of one flake. A foil flake is a mirror: it shows a different part of the room than its neighbours, so its
 * brightness has a wide spread (a few near black, a few near the lamp), a gradient runs across it, a fold splits some into two
 * facets, and its edge catches more light. lc = the pixel in flake units (rim at about 1), zero for sub-pixel flakes.
 */
vec3 flakeLit(vec3 nb, vec3 nf, vec3 V, vec4 k, vec2 lc) {
  vec4 q = fract(k * vec4(23.1, 17.7, 31.3, 11.9) + k.wxyz * vec4(5.3, 9.1, 3.7, 13.3));    // a second set of numbers per flake
  float am = u_flat > 0.5 ? 0.5 : 1.0;                                  // the working view keeps the spread calmer
  // real glitter is not one colour (owner request, 19 Dec 2026, close-up photos): every flake leans its own way in hue and
  // value, but only to the neighbours of the ink (gold towards amber or pale straw, never green; silver stays neutral)
  vec3 foil = flakeTone(satur(mix(u_body, u_glint * 0.8, 0.25 + 0.5 * k.z), 1.15), q.yzw, am);
  vec3 body = foil;
  float t = dot(lc, q.xy * 2.0 - 1.0);                                  // a gradient across the flake
  float fold = dot(lc, q.zw * 2.0 - 1.0) - 0.45 * (q.w - 0.5);
  float facet = step(0.45, q.z) * step(0.0, fold);                      // about half of the flakes are folded
  float rim = ss(0.78, 0.97, hexD(lc));
  float sh = max((1.0 + am * 1.5 * (q.x - 0.5) * t) * mix(1.0, 0.45 + 1.15 * q.w, facet * am) * (1.0 + 0.3 * am * rim), 0.1);
  float rad = u_flat > 0.5 ? 0.11 : mix(0.07, 0.26, u_soft);
  float gl = ss(cos(rad + 0.025), cos(rad), dot(reflect(-V, nf), u_L));
  // the glint keeps its colour: the ink's saturated glint, only a small white core
  vec3 gc = flakeTone(u_glint, q.yzw, 0.5);
  gc /= max(max(gc.r, gc.g), gc.b);
  vec3 fire = vec3(0.0);
  if (u_holo > 0.5) {
    // holographic foil (GLU-148): every flake is a small diffraction grating with its own line direction g. The colour it
    // sends to the eye is set by how far the half way vector of lamp and eye lies across those lines, so it runs through
    // the spectrum when the light or the view moves, and neighbouring flakes show unrelated colours
    vec3 H = u_L + V;
    vec2 t2 = (H - nf * dot(H, nf)).xy;                                  // across the flake's own plane
    vec2 g = normalize(q.xy * 2.0 - 1.0 + vec2(1e-4));
    float along = dot(t2, g);
    vec3 rb = spectrum(along * 1.9 + k.z);
    // some flakes are in step with the lamp and flash their colour; which ones also follows light and view
    float on = 0.5 + 0.5 * cos(6.2831853 * (dot(t2, vec2(-g.y, g.x)) * 1.3 + q.w));
    float tune = on * on;                                                // how much of its colour the flake shows
    gc = mix(vec3(1.0), rb, 0.2 + 0.75 * tune);
    body = mix(vec3(0.46, 0.48, 0.52), rb * 0.9, 0.1 + 0.85 * tune);     // a silver mirror where it is out of step, never dark
    on = tune * tune; on *= on;
    fire = rb * on * u_Lcol * u_int * (u_flat > 0.5 ? 0.35 : 0.8);
  }
  vec3 spark = (gc * gc * gc * gl + vec3(0.18, 0.16, 0.14) * gl * gl * gl * gl) * u_Lcol * u_int;
  float spread = u_flat > 0.5 ? 0.6 + 0.5 * k.y : 0.24 + 0.85 * k.y * k.y + 1.8 * k.y * k.y * k.y * k.y * k.y * k.y;      // brightness of the flake against the room
  vec3 lit = u_flat > 0.5 ? diffuseL(vec3(0.0, 0.0, 1.0)) * 0.9 : diffuseL(nb) * 0.55 + roomL(reflect(-V, nb)) * 0.9;
  if (u_new > 0.5 && u_holo < 0.5) {
    // foil mirrors the whole bright room: most flakes are light, about one in eight turns to something dark
    spread = u_flat > 0.5 ? 0.9 + 0.6 * k.y : 0.5 + 1.2 * k.y * k.y + 1.8 * k.y * k.y * k.y * k.y * k.y * k.y;
    if (k.y < 0.12) spread = 0.22;
  }
  if (u_holo > 0.5) spread = 0.2 + 0.95 * spread;
  vec3 c = body * spread * sh * lit;
  c /= max(1.0, max(c.r, max(c.g, c.b)));                               // a bright flake keeps its colour instead of clipping towards white
  c += spark * (u_flat > 0.5 ? 1.2 : 2.4) + fire;
  // the odd flake sits at just the angle that throws the lamp (or the window) straight at the eye: a white-hot spot, about
  // one in 28, brighter and whiter than anything its neighbours do, with a little warmth or cool of the ink left in it
  float hot = step(0.93 - 0.02 * u_new, fract(q.x * 47.3 + q.z * 29.1 + k.z * 7.7));
  float hotK = hot * (0.45 + 0.55 * am) * (0.6 + 0.4 * q.w);
  // about half of them burn in the ink's own colour; the others have the white on one side of the flake and the colour on
  // the other (a flat white hexagon reads as paper)
  float core = ss(-0.5, 0.7, dot(lc, q.zx * 2.0 - 1.0));
  float pale = step(0.78 - 0.28 * u_new, fract(q.y * 13.7 + k.x * 5.1));
  vec3 flash = mix(gc * (1.5 + 0.5 * q.y) + 0.02, vec3(1.0, 0.98, 0.94), pale * (0.1 + 0.75 * core));
  return mix(c, flash, clamp(hotK, 0.0, 1.0));
}
void main() {
  vec2 q = v_mm / u_pitch;
  float spx = u_pitch * u_tpmm;                 // target px per slot
  bool stat = spx < ${STAT_BELOW_PX.toFixed(2)};
  float cov = 0.0;                              // flake coverage
  float gap = 0.0;                              // flakes underneath the top ones (sub-pixel beds: a density)
  vec4 under = vec4(0.5);                       // the flake underneath: its random numbers
  float ucov = 0.0;                             // and its coverage
  float shd = 0.0;                              // crisp contact shadow of the flakes on whatever is under them
  vec4 k = vec4(0.5);                           // the winning flake's random numbers
  vec2 lc = vec2(0.0);                          // the winning flake's local coordinates (rim at about 1)
  int sv = 1;                                   // the winning slot's state byte
  float edgeOn = 0.0;                           // the winning flake stands on its edge: its random number (0 = it does not)
  float star = 0.0;                             // the thin arms of a glint
  vec2 dm = vec2(u_dim);
  float dens = (q.x < 0.0 || q.y < 0.0 || q.x >= dm.x || q.y >= dm.y) ? 0.0 : textureLod(u_lat, q / dm, stat ? log2(1.0 / max(spx, 0.02)) : 1.5).g;
  if (!stat) {
    vec2 ci = floor(q - 0.5);                   // the 2 x 2 slots around the pixel: a flake reaches at most 0.64 slot past its centre
    float best = -1.0;
    vec4 bh = vec4(0.5);
    vec2 away = -u_L.xy / max(length(u_L.xy), 0.2);
    for (int j = 0; j <= 1; j++) {
      for (int i = 0; i <= 1; i++) {
        vec2 cell = ci + vec2(float(i), float(j));
        ivec2 ic = ivec2(cell);
        if (ic.x < 0 || ic.y < 0 || ic.x >= u_dim.x || ic.y >= u_dim.y) continue;
        int v = int(texelFetch(u_lat, ic, 0).r * 255.0 + 0.5);
        if (v == 0) continue;
        uint hq = g_uh(g_cu(cell + u_salt));
        vec4 h = vec4(float(hq & 255u), float((hq >> 8) & 255u), float((hq >> 16) & 255u), float(hq >> 24)) * (1.0 / 255.0);
        float size = u_pitch * 0.5 * (1.0 + 0.32 * (h.z - 0.5)) * min(1.0 + 0.12 * float(max(((v >> 2) & 7) - 1, 0)), 1.6);
        vec2 d = v_mm - (cell + 0.5 + (h.xy - 0.5) * 0.8) * u_pitch;
        float a = h.w * 1.0472;
        float ca = cos(a), sa = sin(a);
        float sq = fract(h.y * 29.7 + h.x * 7.3);
        float upr = step(0.975, sq) * step(float((v >> 2) & 7), 1.5) * float((v & 1) == 0 || sq > 0.985);   // standing on edge: a few, more of them loose
        float fs = mix(1.0 + 0.35 * sq * sq, 6.5, upr);        // tilted flakes look foreshortened; a standing one is a sliver
        size *= 1.0 + 0.25 * upr;
        vec2 rr = vec2(ca * d.x + sa * d.y, (-sa * d.x + ca * d.y) * fs);        float c = clamp((size - hexD(rr)) * u_tpmm + 0.5, 0.0, 1.0);
        cov = max(cov, c);
        float cs = clamp((size - hexD(rr + vec2(ca * away.x + sa * away.y, (-sa * away.x + ca * away.y) * fs) * (-0.2 * u_pitch))) * u_tpmm + 0.5, 0.0, 1.0);
        shd = max(shd, cs);                     // the flake's hard-edged shadow: a copy of it pushed away from the lamp
        float score = c > 0.55 ? 1.0 + fract(h.x * 17.31 + h.y * 5.77) + upr : c;
        // a very bright glint: which flakes catch the lamp follows the lamp's direction; thin arms, no bloom
        float g1 = step(0.993, fract(h.x * 91.7 + h.y * 53.3 + dot(u_L.xy, h.zw - 0.5) * 2.5)) * (1.0 - u_flat);
        if (g1 > 0.0) {
          vec2 ad = abs(d), arm = sqrt(max(1.0 - ad / (size * 1.55), 0.0));
          vec2 line = clamp(1.0 - ad.yx * u_tpmm, 0.0, 1.0);
          star = max(star, max(line.x * arm.x, line.y * arm.y));
          star = max(star, c * (1.0 - ss(0.3, 0.55, hexD(rr) / size)));   // a small hard core, the rest of the flake keeps its colour
        }
        if (score > best && c > 0.0) { best = score; bh = h; sv = v; lc = rr / size; edgeOn = upr * (0.01 + fract(h.z * 31.7 + h.w * 11.3)); }
      }
    }
    // inside a dense bed, flakes lie under the top ones: a second, half offset lattice of dimmer flakes (one is tested,
    // the nearest), and only the crevices left between those are a hard-edged dark fill, never a soft one
    gap = 0.9 * step(0.9, dens);
    if (dens > 0.45 && cov < 0.999) {
      // the four nearest of the flakes underneath, each moved, turned and sized at random (a regular second lattice shows
      // as rows and columns): the one lying on top where they overlap is drawn
      vec2 uc0 = floor(q);
      float top = -1.0;
      for (int n = 0; n < 4; n++) {
        vec2 cu = uc0 + vec2(float(n & 1), float(n >> 1));
        uint hu = g_uh(g_cu(cu + u_salt + 517.0));
        vec4 h = vec4(float(hu & 255u), float((hu >> 8) & 255u), float((hu >> 16) & 255u), float(hu >> 24)) * (1.0 / 255.0);
        vec2 d = v_mm - (cu + (h.xy - 0.5) * 0.75) * u_pitch;
        float a = h.z * 1.0472;
        float ca = cos(a), sa = sin(a);
        float c = clamp(((0.44 + 0.18 * fract(h.w * 7.7)) * u_pitch - hexD(vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y))) * u_tpmm + 0.5, 0.0, 1.0);
        float z = c * (1.0 + fract(h.x * 13.7 + h.y * 3.1));   // (not by h.w: that is its brightness)
        if (z > top) { top = z; under = h; }
        ucov = max(ucov, c);
      }
    }
    if (best < 0.0 && shd < 0.004 && gap < 0.004 && ucov < 0.004 && star < 0.004) discard;
    k = fract(bh.wxyz * vec4(37.7, 91.1, 53.3, 29.9) + bh.yzwx * vec4(7.3, 13.1, 3.7, 17.3));
  } else {
    // slots smaller than a pixel: the presence channel (G) is mip-mapped, so one lookup is the density under the pixel.
    // An empty slot inside a bed is covered by its neighbours' flakes close up: from afar too (a lone flake stays itself)
    if (spx > 0.5 && q.x > 0.0 && q.y > 0.0 && q.x < dm.x && q.y < dm.y) dens = max(dens, ss(0.4, 0.75, textureLod(u_lat, q / dm, 1.0).g));
    if (dens <= 0.004) discard;
    cov = dens * 0.6;
    gap = 0.985 * ss(0.35, 0.7, dens);  // sub-pixel flakes: a density, nothing to see an edge on; a full bed hides its paper as it does close up
    uint hh = g_uh(g_cu(floor(v_mm * u_tpmm) + u_salt));
    k = vec4(float(hh & 255u), float((hh >> 8) & 255u), float((hh >> 16) & 255u), float(hh >> 24)) * (1.0 / 255.0);
    // the very bright glints that have arms close up are single bright pixels from afar
    star = step(fract(k.x * 57.1 + k.w * 23.9), (0.006 + 0.009 * u_new) * dens) * (1.0 - u_flat);
  }
  vec3 nf = flakeNormal(sv, k);
  vec3 nb = stat ? vec3(0.0, 0.0, 1.0) : nf;     // the statistical path averages the body over many flat flakes
  vec3 V = normalize(u_cam - vec3(v_mm, 0.0));
  vec3 cF = flakeLit(nb, nf, V, k, lc);
  // on edge: the thin side of the foil, either catching the lamp along its whole length or nearly black
  if (edgeOn > 0.0) cF = edgeOn > 0.6 ? mix(u_glint * (0.6 + 0.8 * edgeOn), vec3(1.0), (0.05 + 0.35 * ss(0.7, 0.0, abs(lc.x))) * u_chunk) * u_Lcol : u_body * (0.1 + 0.6 * edgeOn);
  vec3 dl = diffuseL(vec3(0.0, 0.0, 1.0));
  vec3 cG = u_body * dl * (stat ? mix(0.26, 0.41, u_new) : mix(0.07, 0.11, u_new));
  if (ucov > 0.0) {
    vec3 uc = flakeTone(u_body, under.yxw, 1.0);
    if (u_holo > 0.5) uc = mix(uc, spectrum(under.w + dot(u_L + V, vec3(under.x - 0.5, under.y - 0.5, 0.0)) * 1.9) * 0.8, 0.45);
    cG = mix(cG, satur(uc, 1.2) * dl * (mix(0.075, 0.16, u_new) + mix(0.75, 1.0, u_new) * under.w * under.w * under.w), ucov);
  }
  float gA = max(gap, ucov) * (1.0 - cov);
  float sA = 0.5 * shd * (1.0 - cov) * (1.0 - gA);   // the shadow darkens what is below; it adds no colour
  float A = cov + gA + sA;
  if (A < 0.004 && star < 0.004) discard;
  float cA = cov + gA;
  vec4 col = vec4(toSrgb((cF * cov + cG * gA) / max(cA, 1e-3)) * cA, A);
  // the glint over whatever is there: nearly white, the ink's colour left in it
  float sg = clamp(star * 1.1, 0.0, 1.0);
  col = mix(col, vec4(mix(vec3(1.0, 0.98, 0.93), toSrgb(u_glint / max(max(u_glint.r, u_glint.g), max(u_glint.b, 1e-3))), 0.9 - 0.45 * u_chunk - (stat ? 0.55 * u_new : 0.0)), 1.0), sg);
  if (u_charRect.z > 0.0) {
    // glitter stays where it was stuck, blackened where the card burnt under it
    float burnt = ss(0.3, 0.9, textureLod(u_char, (v_mm * u_pxPerMm - u_charRect.xy) / u_charRect.zw, 0.0).r);
    col.rgb *= 1.0 - 0.88 * burnt;
  }
  o = col * clamp(u_opacity, 0.0, 1.0);
}
`;