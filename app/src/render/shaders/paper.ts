/**
 * Paper shading library (GLSL): paper surface (fibres, tooth, formation), crumple, glue cockle,
 * print models, cut-edge models, aging, back-side print, lighting. OWNER: renderer agent.
 *
 * Conventions: positions in mm anchored to the paper ("pmm"), colours in LINEAR rgb inside the
 * shading, pixMm = size of one target pixel in mm (for anti-aliasing and LOD fading).
 */

export const PAPER_UNIFORMS = /* glsl */ `
uniform sampler2D u_paperTex;   // 1024^2 tileable: R tooth, G fibres, B flecks, A cold-press cells (mipmapped)
uniform vec3 u_base;            // paper surface colour (sRGB)
uniform vec3 u_coreC;           // core colour revealed at cuts (sRGB)
uniform vec3 u_backC;           // back side colour (sRGB)
uniform float u_thick, u_gloss, u_rough, u_fibScale, u_transl, u_showThr, u_inkAbs;
uniform float u_tearFiber, u_tearCore, u_cockle, u_stiff, u_metal, u_sparkle;
uniform vec4 u_surfH;           // bump amplitudes (mm): tooth, fibres, flecks, cells
uniform vec4 u_surfA;           // albedo: formation, fibre contrast, fleck darkness, large mottle
uniform vec3 u_fibTint;         // linear multiplier of fibre colour
uniform vec3 u_fleckTint;       // linear multiplier of flecks
uniform float u_crinkle;        // small facet crinkle (foil, tissue)
uniform int u_backPrint;        // 0 none, 1 text, 2 magazine
uniform int u_print;            // see render/util.ts PRINT_ID
uniform float u_lpi, u_wrinkle, u_aging;
uniform int u_tool;             // see render/util.ts TOOL_ID
uniform float u_skill, u_cutRough;
`;

export const LIGHT_UNIFORMS = /* glsl */ `
uniform vec3 u_L;        // towards the light (canvas: x right, y down, z up)
uniform vec3 u_Lcol;     // key light colour (linear)
uniform vec3 u_Acol;     // ambient colour (linear)
uniform float u_amb, u_int, u_soft, u_lnorm;
uniform vec3 u_cam;      // camera position in mm (canvas mm x,y; height z)
`;

/** Needs NOISE, COLOR, PAPER_UNIFORMS. */
export const PAPER_SURFACE = /* glsl */ `
struct PSurf { vec2 g; float h; float fib; float fleck; float tooth; float cell; };

float surfH(vec4 t) {
  return dot(t - vec4(0.5, 0.0, 0.0, 0.5), u_surfH);
}

PSurf paperSurf(vec2 pmm, float pixMm) {
  PSurf s;
  float tile = u_fibScale * 48.0;
  float tile2 = tile * 0.77;
  mat2 R2 = mat2(0.7986, 0.6018, -0.6018, 0.7986);
  vec2 uv1 = pmm / tile;
  vec2 uv2 = R2 * pmm / tile2 + vec2(0.31, 0.57);
  float d = max(pixMm, tile / 1024.0);
  vec2 g1 = vec2(pixMm / tile, 0.0), g1y = vec2(0.0, pixMm / tile);
  vec2 g2 = vec2(pixMm / tile2, 0.0), g2y = vec2(0.0, pixMm / tile2);
  vec4 a0 = textureGrad(u_paperTex, uv1, g1, g1y);
  vec4 ax = textureGrad(u_paperTex, uv1 + vec2(d / tile, 0.0), g1, g1y);
  vec4 ay = textureGrad(u_paperTex, uv1 + vec2(0.0, d / tile), g1, g1y);
  vec4 b0 = textureGrad(u_paperTex, uv2, g2, g2y);
  vec4 bx = textureGrad(u_paperTex, uv2 + R2 * vec2(d / tile2, 0.0), g2, g2y);
  vec4 by = textureGrad(u_paperTex, uv2 + R2 * vec2(0.0, d / tile2), g2, g2y);
  float h0 = surfH(a0) + surfH(b0) * 0.8;
  float hx = surfH(ax) + surfH(bx) * 0.8;
  float hy = surfH(ay) + surfH(by) * 0.8;
  s.h = h0;
  s.g = vec2(hx - h0, hy - h0) / d;
  s.fib = clamp(max(a0.g, b0.g * 0.85), 0.0, 1.0);
  s.fleck = max(a0.b, b0.b);
  s.tooth = clamp((a0.r + b0.r - 1.0) * 1.4 + 0.5, 0.0, 1.0);
  s.cell = 0.5 * (a0.a + b0.a);
  return s;
}

/** Crumple facets (Voronoi crease network). Returns (slope.xy, crease line: + ridge / - valley). */
vec3 crumple(vec2 pmm, float cellMm, float amt, float pixMm) {
  vec2 q = pmm / cellMm;
  q += (vnoise4(q * 0.55 + 11.0).xy - 0.5) * 0.9;
  vec2 ca, cb;
  vec4 v = voronoiB(q, ca, cb);
  vec2 tA = hash22(ca + 7.0) * 2.0 - 1.0;
  vec2 tB = hash22(cb + 7.0) * 2.0 - 1.0;
  float bw = pixMm / cellMm;
  float b = smoothstep(0.0, max(0.025, bw * 1.2), v.y);
  vec2 slope = mix(0.5 * (tA + tB), tA, b) * amt;
  // gentle undulation between creases (foil keeps crisp planar facets instead: soft undulation in
  // a mirror reads as camouflage blotches)
  slope += (vnoised(pmm / (cellMm * 1.7) + 3.3).yz) * amt * 0.6 * (1.0 - 0.85 * u_metal);
  float line = (1.0 - smoothstep(0.0, max(0.012, bw * 1.2), v.y)) * (v.w > 0.5 ? 1.0 : -1.0);
  line *= 1.0 - smoothstep(0.5, 1.5, bw * 20.0);
  return vec3(slope, line);
}

/**
 * Glue cockle height field (about -0.5..0.5): domain-warped, elongated along the paper grain (x),
 * buckles of 5-50 mm; very wet thin paper also gets a few short sharp ridges (3-8 mm apart).
 */
float cockleH(vec2 pmm, float wet) {
  vec2 w = (vnoise4(pmm / 23.0 + 5.0).xy - 0.5) * 1.4;
  vec2 q = pmm / vec2(15.0, 6.5) + w;
  float h = vnoise(q + 3.7) * 0.6 + vnoise(q * 2.3 + 1.3) * 0.28 + vnoise(q * 5.1 + 8.1) * 0.12 - 0.5;
  // short ridges (ridged noise), only for wet glue on thin paper
  float rk = smoothstep(0.25, 0.6, wet);
  if (rk > 0.0) {
    vec2 r = pmm / vec2(9.0, 3.2) + w * 0.6 + 17.0;
    float rid = 1.0 - abs(vnoise(r) * 2.0 - 1.0);
    h += (smoothstep(0.82, 0.98, rid) - 0.1) * 0.35 * rk * smoothstep(0.45, 0.7, vnoise(pmm / 12.0 + 4.0));
  }
  return h;
}

/** Brown age spots. */
float foxing(vec2 pmm) {
  vec2 q = pmm / 6.0;
  vec2 n = floor(q), f = fract(q);
  float s = 0.0;
  for (int j = -1; j <= 1; j++)
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec4 h = hash42(n + g + 101.0);
      if (h.w > 0.22) continue;
      vec2 c = (g + h.xy - f) * 6.0;
      float r = 0.2 + 1.0 * h.z * h.z;
      float d = length(c + (vnoise4(pmm * 1.3 + h.zw * 50.0).xy - 0.5) * r * 0.8);
      s = max(s, (1.0 - smoothstep(r * 0.2, r, d)) * (0.35 + 0.65 * h.x));
    }
  return s;
}

vec3 applyAging(vec3 col, vec2 pmm, float e, float aging) {
  if (aging <= 0.001) return col;
  float n = fbm3(pmm / 11.0 + 2.3);
  float edgeAge = exp(-max(e, 0.0) / (2.0 + 6.0 * n));
  float yel = aging * (0.3 + 0.7 * edgeAge) * (0.55 + 0.9 * n);
  col = mix(col, col * vec3(1.0, 0.78, 0.48), clamp(yel * 0.85, 0.0, 0.92));
  // darker brownish band right at exposed edges (oxidised), wavering width
  float band = exp(-max(e, 0.0) / (0.6 + 1.6 * n)) * smoothstep(0.3, 0.9, aging);
  col *= mix(vec3(1.0), vec3(0.78, 0.62, 0.42), band * 0.6);
  col *= 1.0 - edgeAge * aging * 0.12 * vec3(0.6, 0.8, 1.0);
  float fox = foxing(pmm) * smoothstep(0.2, 0.8, aging);
  col *= mix(vec3(1.0), vec3(0.74, 0.55, 0.36), fox * 0.75);
  return col;
}

/** What's printed on the back side, as transmittance (linear). kind 1 = text columns, 2 = magazine page. */
vec3 backPrintT(vec2 pmm, float pixMm, int kind) {
  vec2 p = mat2(0.9986, 0.0523, -0.0523, 0.9986) * vec2(-pmm.x, pmm.y) + vec2(37.0, 11.0);
  float colW = kind == 2 ? 52.0 : 44.0, gut = 4.0;
  float cx = mod(p.x, colW + gut);
  float colIdx = floor(p.x / (colW + gut));
  float soft = max(0.28, pixMm);
  float inCol = smoothstep(0.0, soft, cx) * (1.0 - smoothstep(colW - soft, colW, cx));
  float lineH = kind == 2 ? 3.6 : 3.2;
  float row = floor(p.y / lineH);
  float fy = p.y - row * lineH;
  float band = smoothstep(0.75, 0.75 + soft, fy) * (1.0 - smoothstep(2.15, 2.15 + soft, fy));
  float wn = vnoise(vec2(p.x / 2.4, row * 7.3 + colIdx * 13.0));
  float word = smoothstep(0.28, 0.34, wn);
  float rowLen = hash12(vec2(row, colIdx + 3.0));
  word *= 1.0 - step(0.86, rowLen) * step(colW * (0.25 + 0.6 * fract(rowLen * 7.0)), cx);
  float strokes = mix(0.5 + 0.5 * sin(p.x * 14.96 + 3.0 * vnoise(vec2(p.x * 2.0, row))), 0.62, smoothstep(0.06, 0.14, pixMm));
  // headline blocks
  float blockRow = floor(p.y / 70.0);
  float head = step(0.7, hash12(vec2(colIdx, blockRow + 5.0))) * (1.0 - step(9.0, p.y - blockRow * 70.0));
  float txt = inCol * band * word * strokes * (1.0 - head);
  float hb = inCol * head * smoothstep(1.5, 2.5, p.y - blockRow * 70.0) * (1.0 - smoothstep(7.0, 8.0, p.y - blockRow * 70.0)) * word;
  vec3 T = vec3(1.0 - 0.9 * max(txt, hb));
  if (kind == 2) {
    vec2 bq = (p + vec2(13.0, 7.0)) / vec2(58.0, 44.0);
    float blk = step(0.45, hash12(floor(bq) + 9.0));
    vec2 fb = fract(bq);
    float inBlk = blk * smoothstep(0.02, 0.04, fb.x) * smoothstep(0.02, 0.04, fb.y) * (1.0 - smoothstep(0.96, 0.98, fb.x)) * (1.0 - smoothstep(0.96, 0.98, fb.y));
    vec3 pic = toLin(vnoise4(p / 7.0 + floor(bq) * 3.0).rgb * 0.9 + 0.05);
    pic *= 0.6 + 0.4 * vnoise(p / 2.0);
    T = mix(T, pic, inBlk);
  }
  return T;
}
`;

/** Needs PAPER_SURFACE. Print models return the ink TRANSMITTANCE (linear) to multiply with the paper colour. */
export const PRINT = /* glsl */ `
const vec3 INK_C = vec3(0.0, 0.42, 0.87);
const vec3 INK_M = vec3(0.85, 0.02, 0.27);
const vec3 INK_Y = vec3(1.0, 0.88, 0.02);
const vec3 INK_K = vec3(0.022, 0.02, 0.024);

vec4 lin2cmyk(vec3 lin) {
  float k = 1.0 - max(max(lin.r, lin.g), lin.b);
  float ik = 1.0 / max(1.0 - k, 1e-3);
  return clamp(vec4((1.0 - lin.r - k) * ik, (1.0 - lin.g - k) * ik, (1.0 - lin.b - k) * ik, k), 0.0, 1.0);
}
vec3 inkT(vec4 cov, float dull) {
  vec3 c = mix(INK_C, vec3(0.3), dull), m = mix(INK_M, vec3(0.3), dull), y = mix(INK_Y, vec3(0.4), dull * 0.6), k = mix(INK_K, vec3(0.08), dull);
  return mix(vec3(1.0), c, cov.x) * mix(vec3(1.0), m, cov.y) * mix(vec3(1.0), y, cov.z) * mix(vec3(1.0), k, cov.w);
}
/** Threshold for the cos spot so its covered area equals a. */
float spotThr(float a) {
  float lo = min(a, 1.0 - a);
  float v = lo * (1.52 - 1.04 * lo);
  return a <= 0.5 ? v : 1.0 - v;
}
/** One halftone screen. Returns ink coverage. */
float htScreen(vec2 pmm, float cellMm, float ang, float a, float pixMm) {
  float s = sin(ang), c = cos(ang);
  vec2 q = mat2(c, s, -s, c) * pmm / cellMm;
  float spot = 0.5 + 0.25 * (cos(6.2831853 * q.x) + cos(6.2831853 * q.y));
  float v = spotThr(a);
  float aa = pixMm / cellMm * 1.8;
  float cov = smoothstep(-aa, aa, spot - (1.0 - v));
  // micro-roughness of real dots (ink on paper)
  float fade = smoothstep(0.28, 0.5, pixMm / cellMm);
  return mix(cov, a, fade);
}
vec3 halftoneT(vec3 linC, vec3 linM, vec3 linY, vec3 linK, vec2 pmm, float cellMm, float gain, float dull, float pixMm) {
  float c = lin2cmyk(linC).x, m = lin2cmyk(linM).y, y = lin2cmyk(linY).z, k = lin2cmyk(linK).w;
  vec4 v = vec4(c, m, y, k);
  v = clamp(v + gain * v * (1.0 - v), 0.0, 1.0);
  // ragged dot edges
  float rag = (vnoise(pmm / max(0.03, pixMm)) - 0.5) * 0.12 * (1.0 - smoothstep(0.03, 0.08, pixMm));
  vec4 cov;
  cov.x = htScreen(pmm, cellMm, 0.2618, clamp(v.x + rag, 0.0, 1.0), pixMm);
  cov.y = htScreen(pmm, cellMm, 1.309, clamp(v.y - rag, 0.0, 1.0), pixMm);
  cov.z = htScreen(pmm, cellMm, 0.0, clamp(v.z + rag, 0.0, 1.0), pixMm);
  cov.w = htScreen(pmm, cellMm, 0.7854, clamp(v.w - rag, 0.0, 1.0), pixMm);
  return inkT(cov, dull);
}
vec3 inkjetT(vec3 lin, vec2 pmm, float tooth, float absorb, float pixMm) {
  float dmin = 0.022 + 0.06 * absorb;
  vec3 T = mix(vec3(dmin), vec3(1.0), lin);
  T = satur(T, 1.0 - 0.15 * absorb);
  // ink density follows the paper formation a little (wicking into fibre clumps), no hard specks
  T = pow(T, vec3(1.0 + (tooth - 0.5) * 0.25 * absorb));
  // print-head banding: faint, along the paper
  float band = (vnoise(vec2(0.0, pmm.y / 0.42)) - 0.5) * 0.03 + sin(pmm.y * 6.2832 / 2.54) * 0.006;
  T *= 1.0 + band * (1.0 - luma(T)) * 1.5;
  return clamp(T, 0.0, 1.0);
}
vec3 photocopyT(vec3 lin, vec2 pmm, float pixMm) {
  float l = pow(luma(lin), 1.0 / 2.2);
  float n = vnoise(pmm / 0.7);
  float t = smoothstep(0.30, 0.62, l + (n - 0.5) * 0.1);
  float toner = 1.0 - t;
  float gp = max(0.045, pixMm);
  float grit = hash12(pmm / gp + 3.0);
  float gritA = 0.45 * (1.0 - smoothstep(0.05, 0.2, pixMm));
  toner = clamp(toner * (1.0 - gritA * 0.5 + gritA * grit) - gritA * 0.12 * (1.0 - toner) * step(0.75, grit), 0.0, 1.0);
  float sp = step(0.9975, hash12(pmm / max(0.11, pixMm) + 7.0)) * min(1.0, 0.11 / max(0.11, pixMm) * 1.5);
  float drum = smoothstep(0.75, 1.0, vnoise(vec2(pmm.x / 1.7, 3.0))) * 0.06;
  toner = max(toner, sp * 0.85);
  toner = max(toner, 0.035 + 0.03 * vnoise(pmm / 5.0) + drum);
  return mix(vec3(1.0), vec3(0.045, 0.045, 0.05), toner);
}
const vec3 RISO_A = vec3(1.0, 0.07, 0.33);  // fluorescent pink
const vec3 RISO_B = vec3(0.0, 0.20, 0.52);  // medium blue
const vec3 RISO_C = vec3(1.0, 0.80, 0.0);   // yellow
/** Soy ink on a stencil drum: solids are mottled with tiny skips, tints are a coarse dot screen. */
float risoInk(float d, vec2 pmm, float ang, float seed, float pixMm) {
  d = clamp((d - 0.06) * 1.12, 0.0, 1.0);
  // tints: coarse halftone; near-solids stay solid
  float cov = htScreen(pmm, 25.4 / 55.0, ang, d, pixMm);
  // ink mottle + white speckle skips (grain), faded out when sub-pixel
  float detail = 1.0 - smoothstep(0.05, 0.14, pixMm);
  float mot = vnoise(pmm / 0.35 + seed) * 0.6 + vnoise(pmm / 1.4 + seed * 2.0) * 0.4;
  float skip = smoothstep(0.78, 0.9, vnoise(pmm / max(0.07, pixMm) + seed * 3.0)) * detail;
  cov *= 0.82 + 0.18 * mot;
  cov *= 1.0 - skip * 0.7;
  return cov;
}
vec3 risoT(vec3 la, vec3 lb, vec3 lc, vec2 pmm, float pixMm) {
  float dA = clamp(1.0 - pow(la.g, 0.7) * 1.05, 0.0, 1.0);
  float dB = clamp(1.0 - pow(lb.r, 0.7) * 1.05, 0.0, 1.0);
  float dC = clamp(1.0 - pow(lc.b, 0.7) * 1.02, 0.0, 1.0);
  float cA = risoInk(dA, pmm, 0.2618, 3.0, pixMm);
  float cB = risoInk(dB, pmm, 1.309, 11.0, pixMm);
  float cC = risoInk(dC, pmm, 0.7854, 23.0, pixMm);
  return mix(vec3(1.0), RISO_A, cA) * mix(vec3(1.0), RISO_B, cB) * mix(vec3(1.0), RISO_C, cC);
}
vec3 posterizeC(vec3 srgb) {
  vec3 c = satur(srgb, 1.18);
  float L = 4.0;
  vec3 x = c * L;
  vec3 fl = floor(x);
  vec3 s = smoothstep(0.42, 0.58, x - fl);
  vec3 q = (fl + s) / L;
  // keep very dark areas from going pure black (it's dyed paper, not ink)
  q = mix(vec3(0.07), vec3(1.0), q);
  return toLin(q);
}
`;

/** Cut-edge models. Needs PAPER_SURFACE. */
export const EDGES = /* glsl */ `
float bandAA(float e, float w, float pix) { return clamp((w - e) / pix + 0.5, 0.0, 1.0); }

/**
 * e: signed distance to the cut (mm, + inside). nOut: outward edge normal (paper space).
 * Modifies colour (linear), coverage alpha, height gradient/height; returns bevel (outward normal tilt) and sheen.
 */
void cutEdge(int tool, float e, vec2 pmm, vec2 nOut, float pixMm, float tooth, vec3 coreLin,
             inout vec3 col, inout float alpha, inout vec2 grad, inout float hgt, out float bevel, out float sheen) {
  float sk = 1.0 - u_skill;
  float aaW = pixMm * 0.5;
  bevel = 0.0;
  sheen = 0.0;
  // the cut wall itself is vertical (invisible from above); only its crushed/rounded lip shows
  float bevW = clamp(u_thick * 1.3, 0.07, 0.35);
  if (tool == 2) {
    // ---- TORN: wide fibrous white core band, feathered thin margin
    float nT = fbm3(pmm / 2.4 + 5.0);
    float nT2 = vnoise(pmm / 11.0 + 1.0);
    float fz = tooth - 0.5;
    float eF = e + fz * 0.08 + (vnoise(pmm / 0.22) - 0.5) * 0.07;
    alpha = clamp(eF / pixMm + 0.5, 0.0, 1.0);
    float bw = u_tearCore * (0.12 + 1.3 * nT * nT) * (0.25 + 0.75 * smoothstep(0.12, 0.5, nT2));
    // ragged inner boundary of the core band: fine jitter fades out before it would alias
    float jVis = 1.0 - smoothstep(0.05, 0.13, pixMm);
    float jit = ((vnoise(pmm / 0.3 + 3.0) - 0.5) * jVis + (vnoise(pmm / 0.9 + 7.0) - 0.5) * 0.6) * 0.45 * u_tearCore * (0.5 + nT)
              + fz * 0.3 * u_tearCore * jVis;
    float ej = e + jit;
    float band = 1.0 - smoothstep(bw - 0.04 - aaW, bw + 0.04 + aaW, ej);
    float feather = mix(0.55, 1.0, smoothstep(0.0, 0.25 * u_tearCore + aaW, e));
    vec3 coreTex = coreLin * (0.9 + 0.16 * tooth);
    // the top layer ends with a tiny step: soft shadow line on the band side
    float stepSh = exp(-pow((ej - bw) / max(0.06, pixMm), 2.0)) * 0.14 * smoothstep(0.08, 0.3, bw);
    col = mix(col, coreTex, band);
    col *= 1.0 - stepSh * band;
    alpha *= feather;
    // exposed core is slightly lower and rough
    hgt -= band * u_thick * 0.3;
    bevel = (1.0 - smoothstep(0.0, bevW, e)) * 0.25;
    return;
  }
  if (tool == 3) {
    // ---- BURNED: ash rim -> char -> brown scorch gradient (2-8 mm), curled
    float nA = fbm3(pmm / 6.5 + 1.7);
    float nB = fbmLod(pmm / 1.4 + 8.1, pixMm / 1.4, 3);
    float eW = e + (nB - 0.5) * (0.35 + 0.7 * sk);
    float ashW = 0.06 + 0.16 * nB;
    float charW = ashW + (0.2 + 1.0 * nA * nA) * (0.45 + 0.9 * sk) * (0.7 + 0.6 * u_cutRough);
    float scW = (1.0 + 6.0 * nA) * (0.55 + 0.8 * sk);
    float s = 1.0 - smoothstep(0.0, scW, eW - charW);
    s = s * s;
    vec3 scorch = mix(vec3(1.0), vec3(0.88, 0.66, 0.36), smoothstep(0.0, 0.3, s));
    scorch = mix(scorch, vec3(0.40, 0.19, 0.06), smoothstep(0.3, 0.75, s));
    scorch = mix(scorch, vec3(0.10, 0.05, 0.025), smoothstep(0.75, 1.0, s));
    // the scorch is mottled (uneven heating of fibres)
    scorch = mix(scorch, scorch * scorch, (vnoise(pmm / 0.6 + 3.0) - 0.4) * 0.5 * smoothstep(0.1, 0.6, s));
    col *= scorch;
    float charM = 1.0 - smoothstep(charW - 0.12 - aaW, charW + 0.05 + aaW, eW);
    // char: dark grey-brown, grainy, with lighter ash flecks (not pure black)
    float grain = vnoise(pmm / max(0.09, pixMm)) * 0.6 + vnoise(pmm / 0.45 + 2.0) * 0.4;
    vec3 charC = mix(vec3(0.030, 0.022, 0.017), vec3(0.075, 0.060, 0.050), grain);
    float fleck = smoothstep(0.82, 0.95, vnoise(pmm / max(0.07, pixMm) + 9.0)) * (1.0 - smoothstep(0.05, 0.15, pixMm));
    charC = mix(charC, vec3(0.22, 0.21, 0.2), fleck * 0.6);
    col = mix(col, charC, charM);
    // silvery ash rim right at the edge, patchy
    float ashM = 1.0 - smoothstep(ashW - 0.03 - aaW, ashW + 0.03 + aaW, eW);
    vec3 ashC = vec3(0.30, 0.29, 0.28) * (0.6 + 0.8 * mix(vnoise(pmm / max(0.11, pixMm) + 4.0), 0.5, smoothstep(0.1, 0.3, pixMm)));
    col = mix(col, ashC, ashM * smoothstep(0.3, 0.6, nB + 0.2 * vnoise(pmm / 0.5)));
    sheen = charM * 0.5;
    float eR = e + (vnoise(pmm / 0.28) - 0.5) * 0.14 * (0.5 + sk);
    alpha = clamp(eR / pixMm + 0.5, 0.0, 1.0) * mix(0.7, 1.0, smoothstep(0.0, 0.2 + aaW, e));
    // curl upward toward the edge
    float curlW = 2.0 + 3.0 * nA;
    float curlA = 0.3 * (0.5 + sk) * (1.0 - 0.5 * u_stiff);
    float tt = clamp(1.0 - e / curlW, 0.0, 1.0);
    hgt += curlA * tt * tt;
    grad += nOut * (2.0 * curlA * tt / curlW);
    bevel = bandAA(e, 0.12, pixMm) * 0.25;
    return;
  }
  alpha = clamp(e / pixMm + 0.5, 0.0, 1.0);
  float n1 = vnoise(pmm / 1.6 + 2.0);
  if (tool == 7) {
    // ---- LASER: thin brown scorch line + faint halo
    col *= mix(vec3(1.0), vec3(0.30, 0.17, 0.08), bandAA(e, 0.045, pixMm) * 0.9);
    col *= mix(vec3(1.0), vec3(0.88, 0.78, 0.64), (1.0 - smoothstep(0.0, 0.25 + aaW, e)) * 0.45);
    bevel = bandAA(e, bevW, pixMm) * 0.2;
    return;
  }
  if (tool == 8) {
    bevel = bandAA(e, bevW, pixMm) * 0.2;
    return;
  }
  if (tool == 4) {
    // ---- FOLDED edge: rounded fold, no core
    float fw = clamp(u_thick * 2.5, 0.25, 1.2);
    float t = clamp(1.0 - e / fw, 0.0, 1.0);
    bevel = t * t * 1.2 * min(1.0, fw / pixMm);
    col *= 1.0 + t * 0.04;
    return;
  }
  // ---- SCISSORS (0) / KNIFE (1) / PINKING (5) / DECKLE (6): thin bright core bevel + crushed shadow
  float bw, bi;
  if (tool == 1) { bw = 0.02 + 0.035 * sk; bi = 0.5; }
  else { bw = (0.05 + 0.16 * sk + 0.1 * u_cutRough) * (0.45 + 1.1 * n1); bi = 0.65 + 0.3 * n1; }
  float band = bandAA(e, bw, pixMm) * bi;
  col = mix(col, coreLin, band);
  if (tool != 1) {
    float crush = smoothstep(bw, bw + 0.08, e) * (1.0 - smoothstep(bw + 0.1, bw + 0.4, e));
    col *= 1.0 - crush * 0.06 * (0.4 + sk) * min(1.0, 0.25 / pixMm);
  }
  bevel = bandAA(e, bevW, pixMm) * (tool == 1 ? 0.3 : 0.55);
}

/** Loose fibres sticking out of a torn edge (e < 0). Returns alpha of fibre coverage. */
float tornFibres(float e, vec2 pmm, vec2 nOut, float pixMm) {
  if (e > 0.15) return 0.0;
  vec2 c = pmm + nOut * min(e, 0.0);
  float fw = max(0.035, pixMm);
  vec2 tng = vec2(-nOut.y, nOut.x);
  c += tng * (vnoise(pmm / 0.25) - 0.5) * 0.06;
  float fn = vnoise(c / fw * 0.75 + 17.0);
  float fn2 = vnoise(c / (fw * 2.3) + 41.0);
  float fl = u_tearFiber * (0.08 + 0.92 * pow(vnoise(c / 0.15 + 5.0), 2.5));
  float dens = max(smoothstep(0.62, 0.8, fn), smoothstep(0.7, 0.85, fn2) * 0.6);
  dens *= 1.0 - smoothstep(fl * 0.4, fl, -e);
  // fuzz haze right at the edge
  float haze = (1.0 - smoothstep(0.0, 0.06 + u_tearFiber * 0.1, -e)) * 0.25;
  return clamp(max(dens * 0.9 * min(1.0, 0.06 / fw), haze * smoothstep(0.0, 0.05, -e + 0.05)), 0.0, 1.0);
}
`;

/** Lighting. Needs COLOR, LIGHT_UNIFORMS. */
export const LIGHTING = /* glsl */ `
vec3 envMap(vec3 R, float rough) {
  float c = dot(R, u_L);
  float rad = mix(0.10, 0.40, u_soft);
  float blur = 0.03 + rough * 0.45;
  float box = smoothstep(cos(rad + blur), cos(max(rad - blur, 0.0)), c);
  // room: brighter ceiling than walls, the camera + photographer right overhead (dark)
  float ceil = smoothstep(-0.25, 1.0, R.z);
  float cam = smoothstep(cos(0.32 + blur), cos(max(0.32 - blur, 0.0) * 0.6), R.z);
  // a window-ish secondary panel opposite-ish to the key light
  vec3 W = normalize(vec3(-u_L.y, u_L.x, 0.9));
  float win = smoothstep(cos(0.5 + blur), cos(max(0.5 - blur, 0.0)), dot(R, W));
  vec3 room = u_Acol * (ceil * (0.22 + 0.5 * u_amb) * (1.0 - 0.5 * cam) + win * 0.35 * u_amb);
  // light spill around the lamp (walls/ceiling it illuminates): a broad glow
  float glow = exp(-(1.0 - c) * mix(9.0, 4.0, u_soft)) * 0.45;
  return u_Lcol * (box * (4.5 / (1.0 + rough * 5.0)) + glow) * u_int + room;
}
/** Lit colour (linear). alb linear, N unit normal, P position mm. */
vec3 shade(vec3 alb, vec3 N, vec3 P, float gloss, float rough, float metal) {
  float ndl = max(dot(N, u_L), 0.0);
  vec3 diff = (u_Acol * u_amb * (0.55 + 0.45 * N.z) + u_Lcol * u_int * ndl) * u_lnorm;
  vec3 V = normalize(u_cam - P);
  vec3 R = reflect(-V, N);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - nv, 5.0);
  vec3 env = envMap(R, rough);
  vec3 spec = F * env * gloss;
  return alb * diff * (1.0 - metal * 0.88) * (1.0 - 0.04 * gloss) + spec;
}
`;
