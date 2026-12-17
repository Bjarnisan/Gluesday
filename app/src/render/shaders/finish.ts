/**
 * Finish pass (clean / flatbed scan / photo of the card), presenter, and the one-off paper
 * texture bake. OWNER: renderer agent.
 */
import { COLOR, CRUMPLE_CELLS, HEADER, NOISE, VORONOI } from './common';
import { SURFACES } from './surface';

export const FULLSCREEN_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
out vec2 v_uv;
void main() {
  v_uv = a_unit;
  gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FINISH_FS = /* glsl */ `${HEADER}
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_src;
uniform sampler2D u_height;
uniform int u_mode;          // 0 clean, 1 scan, 2 photo
uniform float u_vignette, u_grain;
uniform float u_scale;       // target px per canvas px
uniform vec2 u_targetSize;   // this tile
uniform vec2 u_tileOrigin;   // target px of the tile within the full image
uniform vec2 u_fullSize;     // full image size in target px
uniform vec2 u_lampDir;      // screen direction towards the lamp (xy of L)
uniform vec3 u_wb;           // white-balance multiplier
uniform float u_maxH;        // mm: highest surface
uniform float u_seed;
uniform float u_pxPerMm;     // canvas px per mm (target px per mm = u_pxPerMm * u_scale)
${COLOR}
/** 12-tap golden-angle disc around uv (radius in target px), optionally only the part above 'over'. */
vec3 discAvg(vec2 uv, float rpx, float over) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rr = rpx * sqrt((fi + 0.5) / 12.0);
    float a = fi * 2.39996323 + 0.7;
    vec3 c = textureLod(u_src, uv + rr * vec2(cos(a), sin(a)) / u_targetSize, 0.0).rgb;
    s += max(c - over, 0.0);
  }
  return s / 12.0;
}
vec3 discBlur(vec2 uv, float rpx) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rr = rpx * sqrt((fi + 0.5) / 12.0);
    float a = fi * 2.39996323 + 0.7;
    s += textureLod(u_src, uv + rr * vec2(cos(a), sin(a)) / u_targetSize, 0.0).rgb;
  }
  return s / 12.0;
}
float h21(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p)) + 65536);
  uint h = q.x * 0x8da6b343u ^ q.y * 0xd8163841u ^ uint(u_seed);
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return float(h) * 2.3283064e-10;
}
vec3 tone(vec3 c) {
  // gentle filmic shoulder (values may exceed 1 where specular highlights are)
  vec3 x = max(c, 0.0);
  vec3 hi = 0.86 + (1.0 - exp(-(x - 0.86) * 4.0)) * 0.14;
  return mix(x, hi, step(0.86, x));
}
void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 g = u_tileOrigin + fc;
  vec2 uvF = g / u_fullSize;
  vec2 asp = u_fullSize / max(u_fullSize.x, u_fullSize.y);
  vec2 c = (uvF * 2.0 - 1.0) * asp;    // centred, aspect-correct, y down
  float r = length(c);
  vec2 uv = fc / u_targetSize;
  vec3 col;
  if (u_mode == 2) {
    // lens: chromatic aberration + softer corners
    vec2 px = 1.0 / u_targetSize;
    float ca = 0.9 * r * r * u_scale;
    vec2 cd = normalize(c + 1e-5) * vec2(1.0, 1.0);
    float rr = texture(u_src, uv + cd * ca * px).r;
    vec3 base = texture(u_src, uv).rgb;
    float bb = texture(u_src, uv - cd * ca * px).b;
    col = vec3(rr, base.g, bb);
    float bl = smoothstep(0.85, 1.5, r) * 1.6 * max(u_scale, 0.35);
    if (bl > 0.25) {
      vec3 s = texture(u_src, uv + vec2(bl, 0.0) * px).rgb + texture(u_src, uv - vec2(bl, 0.0) * px).rgb
             + texture(u_src, uv + vec2(0.0, bl) * px).rgb + texture(u_src, uv - vec2(0.0, bl) * px).rgb;
      col = mix(col, s * 0.25, 0.6);
    }
    // glossy highlights (above paper white) clip and spill a soft glow, like a real camera
    float mmPx = u_pxPerMm * u_scale;
    vec3 bloom = discAvg(uv, 0.9 * mmPx, 1.0) * 0.55 + discAvg(uv, 2.6 * mmPx, 1.0) * 0.3;
    col = toLin(col) + min(bloom, vec3(2.0)) * 1.3;
    // lamp falloff: brighter towards the lamp, darker away
    vec2 hs = normalize(u_lampDir + 1e-5) * 0.45;
    float lamp = 1.06 - 0.16 * dot(c - hs, c - hs) * (0.4 + u_vignette);
    float vig = 1.0 - u_vignette * 0.75 * pow(smoothstep(0.3, 1.55, r), 1.4);
    col *= max(lamp, 0.4) * vig;
    col *= u_wb;
    col = toSrgb(col);
    // slight S curve + lifted blacks (camera look)
    col = mix(col, col * col * (3.0 - 2.0 * col), 0.18);
    col = col * 0.975 + 0.012;
    col = tone(col);
    // grain (luminance + a little chroma), statistically scaled with the render scale
    float gs = u_grain * 0.075 * sqrt(clamp(u_scale, 0.05, 1.0));
    float n = (h21(g) + h21(g + 17.3) - 1.0);
    vec3 nc = vec3(h21(g + 3.1), h21(g + 7.7), h21(g + 9.9)) - 0.5;
    float mid = 0.6 + 0.8 * (1.0 - abs(luma(col) - 0.45) * 1.4);
    col += (n * 0.8 + nc * 0.35) * gs * mid;
  } else if (u_mode == 1) {
    // scanner (the collage lies face down on the glass): the highest paper touches the glass and is
    // sharp; anything deeper is out of the (shallow, CIS) depth of field and gets less light
    vec4 hb = texture(u_height, uv);
    float h = hb.r / max(hb.a, 1e-3);
    float depth = max(0.0, u_maxH - h - 0.25);
    // (kept gentle so deep diorama styles stay usable: a real lid-open scan of them is murkier)
    float rpx = min(0.55, depth * 0.07) * u_pxPerMm * u_scale;
    col = texture(u_src, uv).rgb;
    if (rpx > 0.6) col = mix(col, (discBlur(uv, rpx) * 12.0 + col) / 13.0, smoothstep(0.6, 1.6, rpx));
    col *= 1.0 - 0.28 * (1.0 - 1.0 / (1.0 + (depth / 10.0) * (depth / 10.0)));
    // white point / black point of a scanner (clips paper white)
    col = (col - 0.015) / (0.955 - 0.015);
    col = satur(col, 0.96);
    col *= 1.0 - u_vignette * 0.25 * smoothstep(0.6, 1.5, r);
    col = tone(col);
    float gs = (0.006 + u_grain * 0.03) * sqrt(clamp(u_scale, 0.05, 1.0));
    col += (h21(g) - 0.5) * gs + (vec3(h21(g + 1.7), h21(g + 2.9), h21(g + 4.3)) - 0.5) * gs * 0.6;
    // faint scanner streak along the scan direction
    col *= 1.0 + (h21(vec2(g.x * 0.37, 1.0)) - 0.5) * 0.006;
  } else {
    col = texture(u_src, uv).rgb;
    col *= 1.0 - u_vignette * 0.45 * smoothstep(0.5, 1.5, r);
    col = tone(col);
    float gs = u_grain * 0.025 * sqrt(clamp(u_scale, 0.05, 1.0));
    col += (h21(g) - 0.5) * gs;
  }
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export const PRESENT_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform sampler2D u_tex;
uniform vec4 u_texRect;     // canvas px rect covered by the rendered texture
uniform vec2 u_pan;         // CSS px
uniform float u_zoom;       // CSS px per canvas px
uniform float u_dpr;
uniform vec2 u_vp;          // viewport in device px
uniform vec2 u_cardSize;    // canvas px
uniform float u_pxPerMm;
uniform int u_desk;
uniform float u_deskDim;
uniform float u_cardShadow; // 0 when the render already contains the table
uniform vec2 u_shadowDir;
${COLOR}
${NOISE}
${VORONOI}
${SURFACES}
float boxSd(vec2 p, vec4 r) {
  vec2 c = 0.5 * (r.xy + r.zw), hs = 0.5 * (r.zw - r.xy);
  vec2 d = abs(p - c) - hs;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
void main() {
  vec2 sp = vec2(gl_FragCoord.x, u_vp.y - gl_FragCoord.y) / u_dpr;
  vec2 cp = (sp - u_pan) / u_zoom;
  vec2 tuv = (cp - u_texRect.xy) / (u_texRect.zw - u_texRect.xy);
  vec2 dx = dFdx(tuv), dy = dFdy(tuv);
  float pixCanvas = 1.0 / (u_zoom * u_dpr);
  float pixMm = pixCanvas / u_pxPerMm;
  vec3 alb; vec2 grad; float gloss, rough;
  surface(u_desk, cp / u_pxPerMm, pixMm, alb, grad, gloss, rough);
  vec3 N = normalize(vec3(-grad, 1.0));
  float lit = 0.82 + 0.25 * dot(N, normalize(vec3(-0.4, -0.5, 1.0))) - 0.25 * N.z * 0.0;
  // dim towards the viewport edges so the card stays the focus
  vec2 vc = sp / (u_vp / u_dpr) * 2.0 - 1.0;
  float vig = 1.0 - 0.25 * smoothstep(0.4, 1.5, length(vc));
  vec3 desk = alb * lit * vig * u_deskDim;
  // card drop shadow on the desk
  if (u_cardShadow > 0.0) {
    float sMm = boxSd(cp - u_shadowDir * 2.2 * u_pxPerMm, vec4(0.0, 0.0, u_cardSize)) / u_pxPerMm;
    float s = 1.0 - smoothstep(-2.5, 4.0 + pixMm, sMm);
    float ao = 1.0 - smoothstep(0.0, 1.0 + pixMm, boxSd(cp, vec4(0.0, 0.0, u_cardSize)) / u_pxPerMm);
    desk *= 1.0 - s * 0.45 * u_cardShadow - ao * 0.25 * u_cardShadow;
  }
  vec3 col = toSrgb(desk);
  // the rendered card (trilinear minification)
  vec3 card = textureGrad(u_tex, tuv, dx, dy).rgb;
  float bw = pixCanvas / max(u_texRect.z - u_texRect.x, 1.0);
  float bh = pixCanvas / max(u_texRect.w - u_texRect.y, 1.0);
  float inX = smoothstep(-0.5 * bw, 0.5 * bw, tuv.x) * (1.0 - smoothstep(1.0 - 0.5 * bw, 1.0 + 0.5 * bw, tuv.x));
  float inY = smoothstep(-0.5 * bh, 0.5 * bh, tuv.y) * (1.0 - smoothstep(1.0 - 0.5 * bh, 1.0 + 0.5 * bh, tuv.y));
  float a = inX * inY;
  // when the render includes a table, blend its outer margin into the desk
  if (u_cardShadow == 0.0) {
    vec2 m = min(tuv, 1.0 - tuv);
    float edge = min(m.x * (u_texRect.z - u_texRect.x), m.y * (u_texRect.w - u_texRect.y)) / u_pxPerMm;
    a *= smoothstep(0.0, 8.0, edge);
  }
  o = vec4(mix(col, card, a), 1.0);
}`;

export const PRESENT_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;

/**
 * One-off bake of a tileable crumple network: CRUMPLE_CELLS x CRUMPLE_CELLS domain-warped Voronoi
 * facets per tile. R,G = facet slope (x0.5+0.5, unit amplitude; mixed with the neighbour's slope right
 * at the border so creases are a short bend, not a step), B = crease line (+ ridge / - valley, x0.5+0.5).
 * Sampling it (mipmapped) replaces three per-pixel Voronoi searches in the piece shader.
 */
export const CRUMPLE_BAKE_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform float u_res;
const float P = ${CRUMPLE_CELLS.toFixed(1)};
uint uhash2(uvec2 v) {
  uint h = v.x * 0x8da6b343u ^ v.y * 0xd8163841u;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return h;
}
uvec2 cellU(vec2 p) { return uvec2(ivec2(floor(p)) + ivec2(1048576)); }
float hash12(vec2 p) { return float(uhash2(cellU(p))) * 2.3283064e-10; }
vec2 hash22(vec2 p) { uint h = uhash2(cellU(p)); return vec2(float(h & 0xffffu), float(h >> 16)) * (1.0 / 65535.0); }
float pnoise(vec2 p, float per, float seed) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(mod(i, per) + seed), b = hash12(mod(i + vec2(1.0, 0.0), per) + seed);
  float c = hash12(mod(i + vec2(0.0, 1.0), per) + seed), d = hash12(mod(i + vec2(1.0, 1.0), per) + seed);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
void main() {
  vec2 t = gl_FragCoord.xy / u_res;
  vec2 q = t * P;
  // periodic domain warp: the creases wander a little instead of being exact Voronoi bisectors
  // (but stay nearly straight: a fold is a straight line; strong warp gives curved arcs)
  vec2 w = vec2(pnoise(t * 4.0, 4.0, 11.0), pnoise(t * 4.0, 4.0, 57.0)) - 0.5;
  w += (vec2(pnoise(t * 32.0, 32.0, 23.0), pnoise(t * 32.0, 32.0, 91.0)) - 0.5) * 0.12;
  q += w * 0.7;
  vec2 n = floor(q), f = fract(q);
  float d1 = 8.0, d2 = 8.0;
  vec2 r1 = vec2(0.0), r2 = vec2(1.0), g1 = vec2(0.0), g2 = vec2(1.0);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + hash22(mod(n + g, P)) * 0.85 + 0.075 - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; r2 = r1; g2 = g1; d1 = d; r1 = r; g1 = g; }
      else if (d < d2) { d2 = d; r2 = r; g2 = g; }
    }
  vec2 dd = r2 - r1;
  float ed = max(dot(0.5 * (r1 + r2), dd) / max(length(dd), 1e-5), 0.0);
  vec2 cA = mod(n + g1, P), cB = mod(n + g2, P);
  vec2 tA = hash22(cA + 7.0) * 2.0 - 1.0;
  vec2 tB = hash22(cB + 7.0) * 2.0 - 1.0;
  // every border is a fold of its own strength: sharp creases, soft bends, a few that barely show
  // (the border between two cells is shared, so hash the unordered pair)
  vec2 pk = min(cA, cB) * 1.31 + max(cA, cB) * 2.17;
  float es = hash12(pk + 11.0);
  float sharp = smoothstep(0.15, 0.75, es);
  float b = smoothstep(0.0, mix(0.12, 0.025, sharp), ed);
  vec2 slope = mix(0.5 * (tA + tB), tA, b);
  float line = (1.0 - smoothstep(0.0, 0.018, ed)) * sharp * (hash12(pk + 0.37) > 0.45 ? 1.0 : -1.0);
  o = vec4(slope * 0.5 + 0.5, line * 0.5 + 0.5, 1.0);
}`;

/** One-off bake of the tileable paper micro-structure texture. */
export const BAKE_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform float u_res;
uniform sampler2D u_noise;
uint uhash2(uvec2 v) {
  uint h = v.x * 0x8da6b343u ^ v.y * 0xd8163841u;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return h;
}
uvec2 cellU(vec2 p) { return uvec2(ivec2(floor(p)) + ivec2(1048576)); }
float hash12(vec2 p) { return float(uhash2(cellU(p))) * 2.3283064e-10; }
vec2 hash22(vec2 p) { uint h = uhash2(cellU(p)); return vec2(float(h & 0xffffu), float(h >> 16)) * (1.0 / 65535.0); }
vec4 hash42(vec2 p) {
  uint h = uhash2(cellU(p));
  uint g = h * 0x9e3779b9u + 0x7f4a7c15u; g ^= g >> 15; g *= 0x2c1b3c6du; g ^= g >> 12; g *= 0x297a2d39u; g ^= g >> 15;
  return vec4(float(h & 0xffffu), float(h >> 16), float(g & 0xffffu), float(g >> 16)) * (1.0 / 65535.0);
}
float phash(vec2 i, float per) { return hash12(mod(i, per)); }
float pnoise(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(phash(i, per), phash(i + vec2(1.0, 0.0), per), u.x), mix(phash(i + vec2(0.0, 1.0), per), phash(i + vec2(1.0, 1.0), per), u.x), u.y);
}
void main() {
  vec2 t = gl_FragCoord.xy / u_res;
  // R: tooth (isotropic grain, 4 octaves)
  float tooth = 0.0, amp = 0.5, nrm = 0.0;
  for (int k = 0; k < 4; k++) {
    float per = 48.0 * exp2(float(k));
    tooth += amp * pnoise(t * per, per);
    nrm += amp;
    amp *= 0.62;
  }
  tooth /= nrm;
  // G: fibres (mostly along x, some random), slightly bent, tapered
  float fib = 0.0;
  float G = 24.0;
  vec2 gp = t * G;
  vec2 gi = floor(gp);
  for (int j = -2; j <= 2; j++)
    for (int i = -2; i <= 2; i++) {
      vec2 c = gi + vec2(float(i), float(j));
      vec2 cw = mod(c, G);
      for (int k = 0; k < 3; k++) {
        vec4 h = hash42(cw + vec2(float(k) * 64.0, 0.0));
        vec2 center = c + h.xy;
        float ang = k == 2 ? h.z * 6.2832 : (h.z - 0.5) * 2.2;
        float len = 0.6 + 1.9 * h.w;
        vec2 dir = vec2(cos(ang), sin(ang));
        vec2 d = gp - center;
        float al = clamp(dot(d, dir), -len * 0.5, len * 0.5);
        vec2 perp = vec2(-dir.y, dir.x);
        float tn = al / (len * 0.5);
        float bend = (fract(h.x * 7.13) - 0.5) * 0.3 * (1.0 - tn * tn);
        float dist = length(d - dir * al - perp * bend);
        float w = 0.018 + 0.03 * fract(h.y * 5.7);
        float v = 1.0 - smoothstep(w * 0.4, w * 1.3, dist);
        v *= 1.0 - smoothstep(0.75, 1.0, abs(tn));
        fib = max(fib, v * (0.45 + 0.55 * fract(h.w * 3.3)));
      }
    }
  // B: flecks
  float fl = 0.0;
  // sparse shives: ~0.1-0.5 mm (fibre scale 0.5), a few per cm^2, elongated, irregular
  float FG = 18.0;
  vec2 fg = t * FG;
  vec2 fi = floor(fg);
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = fi + vec2(float(i), float(j));
      vec2 cw = mod(c, FG);
      vec4 h = hash42(cw + 500.0);
      if (h.w < 0.16) {
        vec2 d = fg - c - h.xy;
        float a = fract(h.y * 13.7) * 6.2832;
        d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d;
        float r = 0.035 + 0.08 * h.z * h.z;
        d.y *= 1.4 + 2.5 * fract(h.x * 5.3);
        float wob = pnoise(fg * 9.0 + h.zw * 40.0, 9.0 * FG) - 0.5;
        float dd = length(d) + wob * r * 0.7;
        fl = max(fl, (1.0 - smoothstep(r * 0.5, r, dd)) * (0.55 + 0.45 * fract(h.y * 9.1)));
      }
    }
  // A: cold-press cells (domes)
  float CG = 28.0;
  vec2 cg = t * CG;
  vec2 ci = floor(cg);
  float md = 8.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 c = ci + vec2(float(i), float(j));
      vec2 cw = mod(c, CG);
      vec2 off = hash22(cw + 900.0);
      vec2 d = cg - c - off;
      md = min(md, dot(d, d));
    }
  float cell = 1.0 - smoothstep(0.0, 0.8, sqrt(md));
  cell = cell * 0.8 + 0.2 * pnoise(t * 96.0, 96.0);
  o = vec4(tooth, fib, fl, cell);
}`;

