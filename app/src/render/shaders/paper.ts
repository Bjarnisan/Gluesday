/**
 * Paper shading library (GLSL): paper surface (fibres, tooth, formation), crumple, glue cockle,
 * print models, cut-edge models, aging, back-side print, lighting. OWNER: renderer agent.
 *
 * Conventions: positions in mm anchored to the paper ("pmm"), colours in LINEAR rgb inside the
 * shading, pixMm = size of one target pixel in mm (for anti-aliasing and LOD fading).
 */
import { CRUMPLE_CELLS } from './common';
import { edgeFibresGlsl } from '../edgeFibres';
import { RIM_GLSL } from '../../model/rimWander';
import { FLOC_GLSL } from '../../sheet/flocs';
import { OWN_TAPS_GLSL } from '../../three/material/paperTiles';

export const PAPER_UNIFORMS = /* glsl */ `
uniform sampler2D u_paperTex;   // 1024^2 tileable: R tooth, G fibres, B flecks, A cold-press cells (mipmapped)
uniform sampler2D u_crumple;    // 1024^2 tileable crumple network (slope.xy, crease line), CRUMPLE_CELLS per tile;
                                // A: the back-side text page (BP_TILE mm per tile, backPrintT)
const float FOIL_TILE_MM = 38.4;  // FACET_CELLS x 1.3 cells of 4.8 mm, as Ray traced draws it
const float CRUMPLE_CELLS = ${CRUMPLE_CELLS.toFixed(1)};
uniform vec3 u_base;            // paper surface colour (sRGB)
uniform vec3 u_coreC;           // core colour revealed at cuts (sRGB)
uniform vec3 u_backC;           // back side colour (sRGB); x < 0 = dyed through: the back is the sheet's own colour
uniform float u_thick, u_gloss, u_rough, u_fibScale, u_showThr, u_inkAbs;
uniform float u_Tw, u_dyeP, u_sssMm, u_sssWrap, u_edgeGlow, u_glueT;   // sheet optics (Renderer sheetOptics, LIGHTS)
uniform float u_tearFiber, u_tearCore, u_cockle, u_stiff, u_metal, u_sparkle;
uniform float u_foil;          // foil only: how deep its creases are; u_crumple then holds the facet field (Renderer foilRelief)
uniform vec4 u_surfH;           // bump amplitudes (mm): tooth, fibres, flecks, cells
uniform float u_warpMm;          // length of the slow wander, as a floc size (sheetWarp)
uniform float u_twoTaps;         // 1 = two copies of the tile over each other, 0 = one (ruled lines: they would make a moire)
uniform float u_own;             // 1 = the tile is the paper's own (three/material/paperTiles.ts), read where 3D paper reads it
uniform float u_felt;            // how much lighter its high fibres are, per standard deviation (feltTone there)
uniform float u_warm;            // 1 = the palest flecks of the tile are bits of other paper (three/material/paperTiles.ts BITS_GLSL)
uniform vec4 u_surfHd;          // relief seen by DIFFUSE light: u_surfH x the sheet's lateral-diffusion MTF
uniform vec4 u_surfA;           // albedo: formation density (KM), light inclusions, dark inclusions, large mottle (x strength)
uniform vec4 u_surfA2;          // tooth density (KM, x strength), white formation (x strength), gloss mottle, peel slope RMS
uniform vec2 u_fine;            // undyed specks of a deep coloured sheet; share of fine fibre in the grain; 0 = none
uniform float u_flocDye;        // how much more and less dye lies in a floc (KM density); 0 = plain light and dark only
uniform vec4 u_mottle;          // share of that density that is dye; how much of it is plain light and dark (white: +, dyed: -); the tooth's part in that (x); shade of this piece (x)
uniform sampler2D u_paperTex2;  // 1024^2 tileable formation: R flocs, G mottle, BA coating peel slope (mipmapped)
uniform float u_formMm;         // floc size (mm); u_paperTex2 tile = 8 x u_formMm
uniform vec2 u_grainV;          // machine (grain) direction in piece mm space (unit)
uniform vec3 u_pattern;         // sheet pattern: id (0 none, 1 laid, 2 ribbed, 3 linen, 4 wire), pitch mm, slope RMS
uniform vec4 u_patShape;        // its ridge sets (util.ts PATTERN_SHAPE): amplitude x, y; frequency x, y (x 2 pi / pitch)
uniform vec4 u_patWarp;         // ridge wobble: amplitude x, y (rad); frequency (1/mm) along y / along x
uniform vec3 u_fibTint;         // linear multiplier of fibre colour
uniform vec3 u_fleckTint;       // linear multiplier of flecks
uniform float u_crinkle;        // small facet crinkle (foil, tissue)
uniform int u_backPrint;        // 0 none, 1 text, 2 magazine
uniform int u_print;            // see render/util.ts PRINT_ID
uniform float u_lpi, u_wrinkle, u_aging;
uniform int u_tool;             // see render/util.ts TOOL_ID
uniform float u_skill, u_cutRough, u_lip;   // u_lip: roll-over of a dull knife or punch, 0..1 (cut/scale.ts bladeLip)
uniform float u_fresh;                      // burnt since Project.burnedAs: ash, cracks, flakes and a brown shade of its own colour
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
// means of the baked inclusion fields as paperSurf reads them (max of two taps). Re-measure after
// changing BAKE_FS (measured E[max(a, 0.85 b)] at mip 0-3: G 0.059-0.056, B 0.015; ~1.8 x the means)
const float FIBL_MEAN = 0.048;
const float FIBD_MEAN = 0.015;

// g: relief slope (specular + diffuse), gd: relief slope that diffuse light sees (lateral transport
// low-pass), h: height, sd: height of its own tile in standard deviations, fibL / fibD: light / dark inclusions, tooth: felted fibre bundles 0..1,
// cell: cold-press cells, q: grain-space mm (x along the machine direction), cav: how deep the point lies in its surroundings
// (height below the mean of ~4 pixels, over that width: + valley, - ridge)
struct PSurf { vec2 g; vec2 gd; float h; float fibL; float fibD; float tooth; float sd; float cell; vec2 q; vec2 wq; float cav; };

float surfH(vec4 t) { return dot(t - vec4(0.5, 0.0, 0.0, 0.5), u_surfH); }
float surfHd(vec4 t) { return dot(t - vec4(0.5, 0.0, 0.0, 0.5), u_surfHd); }
/** Piece mm -> grain space (x along the machine direction u_grainV), and grain-space vectors back. */
vec2 grainQ(vec2 v) { return vec2(dot(v, u_grainV), dot(v, vec2(-u_grainV.y, u_grainV.x))); }
vec2 grainToPmm(vec2 v) { return v.x * u_grainV + v.y * vec2(-u_grainV.y, u_grainV.x); }

/**
 * A slow wander of the sheet's textures (-0.5..0.5 per axis, over ~7 flocs): u_paperTex2 at 7.1 x its tile, longer than a card.
 * paperSurf shifts its taps by it, so no tile repeats across a card.
 */
vec2 sheetWarp(vec2 q) {
  // (read at half its flocs, so it bends the texture by a few percent and never smears it)
  // (a length of its own, not that of the clouds: where those are small, it would stretch the fibres into planks)
  return textureLod(u_paperTex2, q / (u_warpMm * 57.0) + vec2(0.31, 0.77), 6.0).rg - 0.5;
}

${OWN_TAPS_GLSL}
PSurf paperSurf(vec2 pmm, float pixMm) {
  PSurf s;
  vec2 q = grainQ(pmm);
  s.q = q;
  s.wq = sheetWarp(q);
  float tile = u_fibScale * 48.0;
  float tile2 = tile * 0.77;
  mat2 R2 = mat2(0.9945, 0.1045, -0.1045, 0.9945);   // 6 deg: both taps keep the fibres along the grain
  vec2 uv1 = q / tile + s.wq * 0.3 * u_twoTaps;        // (ruled lines stay straight)
  vec2 uv2 = R2 * q / tile2 + vec2(0.31, 0.57) - s.wq.yx * 0.3;
  if (u_own > 0.5) {
    vec2 om = u_twoTaps > 0.5 ? ownSlide(q) : q;
    uv1 = om / tile;
    uv2 = ownTap2(om, tile);
  }
  float d = max(pixMm, tile / 1024.0);
  vec2 g1 = vec2(pixMm / tile, 0.0), g1y = vec2(0.0, pixMm / tile);
  vec2 g2 = vec2(pixMm / tile2, 0.0), g2y = vec2(0.0, pixMm / tile2);
  vec4 a0 = textureGrad(u_paperTex, uv1, g1, g1y);
  vec4 ax = textureGrad(u_paperTex, uv1 + vec2(d / tile, 0.0), g1, g1y);
  vec4 ay = textureGrad(u_paperTex, uv1 + vec2(0.0, d / tile), g1, g1y);
  vec4 b0 = textureGrad(u_paperTex, uv2, g2, g2y);
  vec4 bx = textureGrad(u_paperTex, uv2 + R2 * vec2(d / tile2, 0.0), g2, g2y);
  vec4 by = textureGrad(u_paperTex, uv2 + R2 * vec2(0.0, d / tile2), g2, g2y);
  float k2 = 0.8 * u_twoTaps;
  float h0 = surfH(a0) + surfH(b0) * k2;
  float hx = surfH(ax) + surfH(bx) * k2;
  float hy = surfH(ay) + surfH(by) * k2;
  s.h = h0;
  s.g = grainToPmm(vec2(hx - h0, hy - h0) / d);
  float d0 = surfHd(a0) + surfHd(b0) * k2;          // same 6 taps: 6 extra dot4, no new taps
  float dx = surfHd(ax) + surfHd(bx) * k2;
  float dy = surfHd(ay) + surfHd(by) * k2;
  s.gd = grainToPmm(vec2(dx - d0, dy - d0) / d);     // relief that diffuse light sees (lateral transport low-pass)
  s.cav = (surfHd(textureGrad(u_paperTex, uv1, g1 * 4.0, g1y * 4.0)) - surfHd(a0)) / (2.0 * d);
  s.fibL = clamp(max(a0.g, b0.g * 0.85 * u_twoTaps), 0.0, 1.0);
  s.fibD = clamp(max(a0.b, b0.b * 0.85 * u_twoTaps), 0.0, 1.0);
  s.tooth = clamp((a0.r - 0.5 + (b0.r - 0.5) * u_twoTaps) * 1.4 + 0.5, 0.0, 1.0);
  s.sd = (a0.r - 0.5 + (b0.r - 0.5) * u_twoTaps) * 4.243;
  s.cell = 0.5 * (a0.a + b0.a);
  return s;
}

/**
 * Formation / mottle / coating peel from u_paperTex2 (tile 8 x u_formMm), in the two taps of sheet/flocs.ts, which 3D paper reads too. q = grain-space mm.
 * f: formation 0..1 (mean 0.5, SD ~0.18; high = floc), m: mottle 0..1 (raw),
 * peel: coating slope (unit RMS per component, piece-mm frame), peelVis: resolved fraction of the peel.
 */
${FLOC_GLSL}
struct PForm { float f; float m; vec2 peel; float peelVis; };
PForm paperForm(vec2 q, float pixMm) {
  PForm r;
  float tile = u_formMm * 8.0, tile2 = tile * FLOC_SECOND;
  vec2 w = flocWander(q);
  vec4 B = textureGrad(u_paperTex2, flocTap2(q, w, tile), vec2(pixMm / tile2, 0.0), vec2(0.0, pixMm / tile2));
  B.ba = (B.ba - 0.5) * FLOC_TURN + 0.5;   // (its slopes turned back)
  vec4 A = textureGrad(u_paperTex2, flocTap1(q, w, tile), vec2(pixMm / tile, 0.0), vec2(0.0, pixMm / tile));
  r.f = flocMix(A.r, B.r, q);
  r.m = A.g * 0.65 + B.g * 0.35;
  vec2 pq = (A.ba + B.ba - 1.0) * 5.657;      // (v-0.5)*8 per tap, /sqrt(2): unit RMS
  r.peel = grainToPmm(pq);
  // the finest peel wavelength (formMm/4) is gone below ~2 px: its slope variance moves to roughness
  r.peelVis = 1.0 - smoothstep(0.06, 0.25, pixMm / u_formMm);
  return r;
}

/**
 * Analytic sheet patterns in grain space q (mm), unit RMS slope (scaled by u_pattern.z): 1 laid
 * (laid lines across the grain + chain lines along it every 25 mm), 2 ribbed (ribs along the grain),
 * 3 linen (two crossed, wavering rib sets), 4 wire (twill diamond of the forming wire).
 * Fades out before the pitch aliases (< ~3 px). Returns (h mm per unit slope, dh/dq.x, dh/dq.y).
 */
vec3 paperPattern(vec2 q, float pixMm) {
  // every kind is two cosine ridge sets, across q.x and q.y, described by uniforms (one short code
  // path compiles much faster than four branches; util.ts PATTERN_SHAPE). Laid adds chain lines
  // along the grain every 25 mm.
  float P = u_pattern.y;
  float w = 6.2831853 / P;
  float A = 1.41421 / w;                      // sine amplitude (mm) for unit RMS slope
  vec2 fr = w * u_patShape.zw;
  vec2 ph = fr * q + u_patWarp.xy * sin(vec2(u_patWarp.z * q.y, u_patWarp.w * q.x + 2.1));
  vec3 r = vec3(A * dot(u_patShape.xy, cos(ph)), -A * u_patShape.xy * fr * sin(ph)) * smoothstep(2.0, 4.0, P / pixMm);
  float cy = (fract(q.y / 25.0 + 0.5) - 0.5) * 25.0;        // mm from the chain line
  float cw = 0.35;
  float g = exp(-cy * cy / (cw * cw)) * smoothstep(1.0, 2.5, cw / pixMm) * step(u_pattern.x, 1.5);
  return r + vec3(-0.5 * cw * g, 0.0, cy / cw * g);
}

/**
 * Crumple facets from the baked tileable crease network (u_crumple, CRUMPLE_CELLS cells per tile,
 * see shaders/finish.ts CRUMPLE_BAKE_FS), rotated by ang so octaves don't align; mipmapping fades
 * facets/creases smaller than a pixel. Returns (slope.xy, crease line: + ridge / - valley).
 */
vec3 crumple(vec2 pmm, float cellMm, float amt, float pixMm, float ang) {
  float cs = cos(ang), sn = sin(ang);
  mat2 R = mat2(cs, sn, -sn, cs);
  float s = 1.0 / (cellMm * CRUMPLE_CELLS);
  vec2 uv = R * pmm * s;
  vec4 t = textureGrad(u_crumple, uv, R * vec2(pixMm * s, 0.0), R * vec2(0.0, pixMm * s));
  vec2 slope = transpose(R) * (t.xy * 2.0 - 1.0) * amt;
  // gentle undulation between creases. Foil facets are flatter, but not mirror-flat: each one sweeps
  // across part of the room, so dark facets are gradients, not one flat value (critic paper-M:
  // nearly planar facets left a flat dark plateau over ~45 % of a foil piece)
  slope += vnoised(pmm / (cellMm * 1.7) + 3.3).yz * amt * 0.6 * (1.0 - 0.5 * u_metal);
  return vec3(slope, t.z * 2.0 - 1.0);
}

/** d/dx smoothstep(a, b, x). */
float dsmooth(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return 6.0 * t * (1.0 - t) / (b - a);
}

/** Value noise in the turned, stretched frame M (1/mm): value and its gradient per mm. */
vec3 vnoiseM(vec2 p, mat2 M, vec2 o) { vec3 n = vnoised(M * p + o); return vec3(n.x, n.yz * M); }
/**
 * Glue cockle height field (about -0.5..0.5) and its gradient (per mm; the slow domain warp's own derivative is
 * ignored). Real cockle (references/17 raking-light sheet, references/06 glued collages) is a tangle of buckles that only
 * LEAN one way: each octave has its own direction (-20, +24, -52 deg about the ridge axis) and length (26 x 13, 13 x 8,
 * 7 x 5 mm), the warp bends them, and a slow envelope leaves flat areas between the buckled ones. (One axis-aligned
 * stretched lattice drew ruled horizontal bands: a washboard.) Very wet paper adds a few short soft ridges.
 */
const mat2 CK_A = mat2(0.0361, 0.0263, -0.0132, 0.0723);
const mat2 CK_B = mat2(0.0703, -0.0508, 0.0313, 0.1142);
const mat2 CK_C = mat2(0.0880, 0.1576, -0.1126, 0.1231);
vec3 cockleHD(vec2 pmm, float wet) {
  vec4 wv = vnoise4(pmm / 31.0 + 5.0);
  vec2 w = (wv.xy - 0.5) * 2.2;
  vec3 a = vnoiseM(pmm, CK_A, w + 3.7);
  vec3 b = vnoiseM(pmm, CK_B, w * 1.6 + 1.3);
  vec3 c = vnoiseM(pmm, CK_C, w.yx * 2.4 + 8.1);
  vec3 h = a * 0.62 + b * 0.28 + c * 0.1 - vec3(0.5, 0.0, 0.0);
  // a broad soft crest along the middle level of the second octave, only where the first one is high
  float sg = b.x * 2.0 - 1.0, rid = 1.0 - abs(sg);
  float m = smoothstep(0.45, 0.75, a.x) * 0.3 * smoothstep(0.25, 0.6, wet);
  h += vec3(smoothstep(0.55, 1.0, rid) - 0.15, dsmooth(0.55, 1.0, rid) * -sign(sg) * 2.0 * b.yz) * m;
  return h * (0.35 + 1.1 * smoothstep(0.25, 0.7, wv.z));
}

/** Brown age spots (sparse, irregular, 0.3-2 mm): thresholded warped noise, no loops. */
float foxing(vec2 pmm) {
  vec4 w = vnoise4(pmm / 1.7 + 101.0);
  float n = vnoise(pmm / 2.1 + (w.xy - 0.5) * 0.9 + 37.0);
  float dens = smoothstep(0.35, 0.8, w.z * 0.5 + vnoise(pmm / 17.0 + 3.0) * 0.5);
  float s = smoothstep(0.78 - 0.1 * dens, 0.86 - 0.08 * dens, n * (0.75 + 0.35 * w.w));
  return s * (0.45 + 0.55 * w.z);
}

/** n: slow 0..1 noise (~10 mm; the caller passes the formation mottle pf.m: no extra noise taps). */
vec3 applyAging(vec3 col, vec2 pmm, float e, float aging, float n) {
  if (aging <= 0.001) return col;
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

/**
 * What's printed on the back side, as transmittance (linear). kind 1 = text columns, 2 = magazine page.
 * The text is a baked page of glyph-like letters (words, gaps, ragged paragraph ends, a headline per
 * column; shaders/finish.ts CRUMPLE_BAKE_FS writes it into the crumple texture's alpha, BP_TILE mm per
 * tile), seen mirrored from the back; pixMm also carries the scatter blur of the sheet (mip filtered).
 * One texture tap instead of the old procedural bars (critic paper-D; much cheaper to compile).
 */
const float BP_TILE = 96.0;
vec3 backPrintT(vec2 pmm, float pixMm, int kind) {
  vec2 p = mat2(0.9986, 0.0523, -0.0523, 0.9986) * vec2(-pmm.x, pmm.y) + vec2(37.0, 11.0);
  float ts = BP_TILE * (kind == 2 ? 1.12 : 1.0);
  float g = pixMm / ts;
  float ink = textureGrad(u_crumple, p / ts, vec2(g, 0.0), vec2(0.0, g)).a;
  vec3 T = vec3(1.0 - 0.9 * ink);
  if (kind == 2) {
    // picture blocks: a colour per picture, its light and shade from the (smooth) crumple slopes of
    // the same texture at a large scale (no noise evaluation: compile cost)
    vec2 bq = (p + vec2(13.0, 7.0)) / vec2(58.0, 44.0);
    vec2 bi = floor(bq);
    float blk = step(0.45, hash12(bi + 9.0));
    vec2 fb = fract(bq);
    float inBlk = blk * smoothstep(0.02, 0.04, fb.x) * smoothstep(0.02, 0.04, fb.y) * (1.0 - smoothstep(0.96, 0.98, fb.x)) * (1.0 - smoothstep(0.96, 0.98, fb.y));
    vec2 sl = textureGrad(u_crumple, p / 41.0 + bi * 0.37, vec2(g * 2.3, 0.0), vec2(0.0, g * 2.3)).rg;
    vec3 pic = toLin(clamp((0.2 + 0.7 * vec3(hash22(bi + 3.0), hash12(bi + 5.0))) * (0.55 + 0.9 * sl.x * sl.y), 0.0, 1.0));
    T = mix(T, pic, inBlk);
  }
  return T;
}
`;

/** Needs PAPER_SURFACE. Print models return the ink TRANSMITTANCE (linear) to multiply with the paper colour. */
export const PRINT = /* glsl */ `
// Measured solid inks over their paper (linear): coated offset (FOGRA39) and coldset newsprint (IFRA26); a stock in between by
// its ink absorption (PAP-48, PAP-49: newsprint black is only 0.14 of the paper, a soft dark grey)
const vec3 INK_C = vec3(0.0, 0.354, 0.772), NEWS_C = vec3(0.026, 0.501, 0.852);
const vec3 INK_M = vec3(0.798, 0.004, 0.216), NEWS_M = vec3(0.882, 0.175, 0.399);
const vec3 INK_Y = vec3(1.0, 0.851, 0.0), NEWS_Y = vec3(1.0, 0.861, 0.124);
const vec3 INK_K = vec3(0.024), NEWS_K = vec3(0.150, 0.140, 0.132);

vec4 lin2cmyk(vec3 lin) {
  float k = 1.0 - max(max(lin.r, lin.g), lin.b);
  float ik = 1.0 / max(1.0 - k, 1e-3);
  return clamp(vec4((1.0 - lin.r - k) * ik, (1.0 - lin.g - k) * ik, (1.0 - lin.b - k) * ik, k), 0.0, 1.0);
}
vec3 inkMul(mat4x3 ink, vec4 cov) {
  return mix(vec3(1.0), ink[0], cov.x) * mix(vec3(1.0), ink[1], cov.y) * mix(vec3(1.0), ink[2], cov.z) * mix(vec3(1.0), ink[3], cov.w);
}
/**
 * The screened print as seen: the light that comes out where it went in reads the dots; the rest has spread in the sheet (d mm,
 * against the screen cell) and crossed the ink twice at unrelated places (Yule-Nielsen): that is the optical dot gain, and it
 * softens the dots on absorbent paper (PAP-52). a = the tint, cov = its dots; both parts are linear in cov, so the colour is the
 * same whether or not the dots are resolved. Newsprint inks trap badly: the darkest overprint stays at 0.12 of the paper.
 */
vec3 inkT(vec4 cov, vec4 a, float absorb, float cellMm) {
  float w = smoothstep(0.1, 0.75, absorb);
  mat4x3 ink = mat4x3(mix(INK_C, NEWS_C, w), mix(INK_M, NEWS_M, w), mix(INK_Y, NEWS_Y, w), mix(INK_K, NEWS_K, w));
  mat4x3 rt = mat4x3(sqrt(ink[0]), sqrt(ink[1]), sqrt(ink[2]), sqrt(ink[3]));
  float q = 6.2831853 * mix(0.041, 0.083, smoothstep(0.1, 0.4, absorb)) / cellMm;
  vec3 T = mix(inkMul(rt, cov) * inkMul(rt, a), inkMul(ink, cov), 1.0 / sqrt(1.0 + q * q));
  return T + max(0.0, 0.12 * w - luma(T));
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
  float aa = pixMm / cellMm * 1.8;
  // (the ends move out by the filter width: no ink prints no dots, a solid has no pinholes; the tones between keep their area)
  float v = spotThr(a) + aa * (smoothstep(0.94, 1.0, a) + smoothstep(0.0, 0.06, a) - 1.0);
  float cov = smoothstep(-aa, aa, spot - (1.0 - v));
  // micro-roughness of real dots (ink on paper)
  float fade = smoothstep(0.28, 0.5, pixMm / cellMm);
  return mix(cov, a, fade);
}
const vec3 RISO_A = vec3(1.0, 0.07, 0.33);  // fluorescent pink
const vec3 RISO_B = vec3(0.0, 0.20, 0.52);  // medium blue
const vec3 RISO_C = vec3(1.0, 0.80, 0.0);   // yellow
/**
 * Screened prints share ONE set of four screens (compile cost):
 *  riso = false: offset CMYK (halftone / newsprint). i1..i3 = misregistered C, M, Y plate samples.
 *  riso = true : risograph, soy inks on a stencil drum: pink from i1, blue from i2, yellow from img;
 *                tints are a coarse 55 lpi screen, solids mottled with tiny white skips.
 */
vec3 screenT(bool riso, vec3 i1, vec3 i2, vec3 i3, vec3 img, vec2 pmm, float cellMm, float gain, float absorb, float pixMm) {
  vec4 d;
  vec4 ang = vec4(0.2618, 1.309, 0.0, 0.7854);
  if (riso) {
    d = clamp(vec4(1.0 - pow(i1.g, 0.7) * 1.05, 1.0 - pow(i2.r, 0.7) * 1.05, 1.0 - pow(img.b, 0.7) * 1.02, 0.0), 0.0, 1.0);
    d = clamp((d - 0.06) * 1.12, 0.0, 1.0);
    ang = vec4(0.2618, 1.309, 0.7854, 0.0);
    cellMm = 25.4 / 55.0;
  } else {
    d = vec4(lin2cmyk(i1).x, lin2cmyk(i2).y, lin2cmyk(i3).z, lin2cmyk(img).w);
    d = clamp(d + gain * d * (1.0 - d), 0.0, 1.0);
    // ragged dot edges
    float rag = (vnoise(pmm / max(0.03, pixMm)) - 0.5) * 0.12 * (1.0 - smoothstep(0.03, 0.08, pixMm));
    d = clamp(d + rag * vec4(1.0, -1.0, 1.0, -1.0), 0.0, 1.0);
  }
  vec4 cov = vec4(htScreen(pmm, cellMm, ang.x, d.x, pixMm), htScreen(pmm, cellMm, ang.y, d.y, pixMm),
                  htScreen(pmm, cellMm, ang.z, d.z, pixMm), htScreen(pmm, cellMm, ang.w, d.w, pixMm));
  if (!riso) return inkT(cov, d, absorb, cellMm);
  // ink mottle + white speckle skips (grain), faded out when sub-pixel; one noise channel per ink
  float detail = 1.0 - smoothstep(0.05, 0.14, pixMm);
  vec3 mot = vnoise4(pmm / 0.35 + 3.0).rgb * 0.6 + vnoise4(pmm / 1.4 + 6.0).rgb * 0.4;
  vec3 skip = smoothstep(0.78, 0.9, vnoise4(pmm / max(0.07, pixMm) + 9.0).rgb) * detail;
  vec3 c = cov.xyz * (0.82 + 0.18 * mot) * (1.0 - skip * 0.7);
  return mix(vec3(1.0), RISO_A, c.x) * mix(vec3(1.0), RISO_B, c.y) * mix(vec3(1.0), RISO_C, c.z);
}
vec3 inkjetT(vec3 lin, vec2 pmm, float tooth, float floc, float absorb, float pixMm) {
  float dmin = 0.022 + 0.06 * absorb;
  vec3 T = mix(vec3(dmin), vec3(1.0), lin);
  T = satur(T, 1.0 - 0.15 * absorb);
  // the ink soaks in unevenly: denser in fibre clumps (1 to 3 mm) and bundles, and the drops (~0.08 mm) scatter. An exponent on
  // the transmittance, so bare paper and pale tints stay clean. Soft: no hard specks
  float drops = (vnoise(pmm / 0.08) - 0.5) * (1.0 - smoothstep(0.03, 0.09, pixMm));
  T = pow(T, vec3(1.0 + ((tooth - 0.5) * 0.22 + (floc - 0.5) * 0.14 + drops * 0.2) * absorb));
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
vec3 linToOklab(vec3 c) {
  vec3 lms = mat3(0.4122214708, 0.2119034982, 0.0883024619, 0.5363325363, 0.6806995451, 0.2817188376, 0.0514459929, 0.1073969566, 0.6299787005) * max(c, vec3(0.0));
  lms = pow(lms + 1e-9, vec3(1.0 / 3.0));
  return mat3(0.2104542553, 1.9779984951, 0.0259040371, 0.7936177850, -2.4285922050, 0.7827717662, -0.0040720468, 0.4505937099, -0.8086757660) * lms;
}
vec3 oklabToLin(vec3 lab) {
  vec3 lms = mat3(1.0, 1.0, 1.0, 0.3963377774, -0.1055613458, -0.0894841775, 0.2158037573, -0.0638541728, -1.2914855480) * lab;
  lms = lms * lms * lms;
  return mat3(4.0767416621, -1.2684380046, -0.0041960863, -3.3077115913, 2.6097574011, -0.7034186147, 0.2309699292, -0.3413193965, 1.7076147010) * lms;
}
/** Soft round-to-nearest-integer (a short smooth ramp instead of a hard step: no aliasing / speckle). */
float softRound(float x, float w) { return floor(x) + smoothstep(0.5 - w, 0.5 + w, fract(x)); }
/**
 * A picture rebuilt from flat construction-paper colours, quantised in OKLab: lightness in 5 levels
 * (from linL: a lightly blurred picture, keeps the features), chroma in 4 (grey, muted, colour,
 * vivid) and hue in 18 sectors (from linC: a more blurred picture, so colour areas are big and flat).
 * Returns the linear colour; xL = continuous lightness level coordinate (for the cut-paper step lines).
 */
vec3 posterizeC(vec3 linL, vec3 linC, out float xL) {
  vec3 labL = linToOklab(linL);
  vec3 lab = linToOklab(linC);
  float L = labL.x;
  // small, vivid details (berries, lights) keep their own colour instead of the blurred surroundings'
  vec2 ab = mix(lab.yz, labL.yz, smoothstep(0.02, 0.06, length(labL.yz) - length(lab.yz)));
  float C = length(ab) * 1.15;
  float h = atan(ab.y, ab.x);
  xL = clamp((L - 0.16) / 0.78, 0.0, 1.0) * 4.0;
  float Lq = mix(0.27, 0.95, softRound(xL, 0.07) / 4.0);
  float Cq = min(softRound(C / 0.06, 0.12), 3.2) * 0.06;
  // darkest and lightest papers are less colourful (black / white / cream card)
  Cq *= mix(0.55, 1.0, smoothstep(0.27, 0.45, Lq)) * mix(1.0, 0.6, smoothstep(0.85, 0.95, Lq));
  float sec = 6.2831853 / 18.0;
  float hq = softRound(h / sec, 0.1) * sec;
  vec3 c = oklabToLin(vec3(Lq, Cq * cos(hq), Cq * sin(hq)));
  return clamp(c, vec3(0.004), vec3(1.0));
}
`;

/** Cut-edge models. Needs PAPER_SURFACE. */
export const EDGES = /* glsl */ `
float bandAA(float e, float w, float pix) { return clamp((w - e) / pix + 0.5, 0.0, 1.0); }

// plates of char (burn/crust.ts): how far, mm, from where two meet, and a number of the plate
float charHash(ivec2 c, uint s) {
  uint h = uint(c.x) * 374761393u ^ uint(c.y) * 668265263u ^ s * 1442695041u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return float(h ^ (h >> 16)) / 4294967296.0;
}
vec2 charPlates(vec2 p, float size, uint seed) {
  ivec2 c = ivec2(floor(p / size));
  float d1 = 1e9, d2 = 1e9, own = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 q = c + ivec2(i, j);
    float d = distance(p, (vec2(q) + vec2(charHash(q, seed), charHash(q, seed + 1u))) * size);
    if (d < d1) { d2 = d1; d1 = d; own = charHash(q, seed + 2u); } else if (d < d2) d2 = d;
  }
  return vec2((d2 - d1) * 0.5, own);
}

// The char and brown along an edge burnt since Project.burnedAs: the twin of what a photo paints (raytrace/shape/charred.ts edgeMarks and
// charredFilm, geometry/noise.ts, burn/rag.ts, burn/look.ts), with the same noise at the same places on the canvas
vec2 g_fireAt = vec2(0.0);   // mm on the canvas
float nHash(ivec2 c, uint s) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return float(h ^ (h >> 16)) / 4294967296.0;
}
float nValue(vec2 p, uint s) {
  vec2 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 i = ivec2(floor(p));
  return mix(mix(nHash(i, s), nHash(i + ivec2(1, 0), s), u.x), mix(nHash(i + ivec2(0, 1), s), nHash(i + ivec2(1, 1), s), u.x), u.y) * 2.0 - 1.0;
}
// (two and three octaves, written out: no loop whose length the compiler does not know)
float nFbm2(vec2 p, uint seed, float mm) {
  return (nValue(p / mm, seed) + 0.5 * nValue(p * (2.07 / mm) + vec2(17.3, -9.1), seed + 1013u)) / 1.5;
}
float nFbm3(vec2 p, uint seed, float mm) {
  return (nValue(p / mm, seed) + 0.5 * nValue(p * (2.07 / mm) + vec2(17.3, -9.1), seed + 1013u) + 0.25 * nValue(p * (4.2849 / mm) + vec2(34.6, -18.2), seed + 2026u)) / 1.75;
}
float fireNoise(vec2 p, uint seed, float mm) { return clamp(0.5 + 0.65 * nFbm2(p, seed, mm), 0.0, 1.0); }
float ragHash(ivec2 c, uint s) {
  uint h = uint(c.x) * 374761393u + uint(c.y) * 668265263u + s * 982451653u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return float(h ^ (h >> 16)) / 4294967296.0;
}
float ragWave(vec2 p, float n, uint seed) {
  vec2 q = fract(p / 128.0) * n, f = fract(q);
  ivec2 i = ivec2(floor(q)), j = (i + 1) % int(n);
  f = f * f * (3.0 - 2.0 * f);
  return 2.0 * mix(mix(ragHash(i, seed), ragHash(ivec2(j.x, i.y), seed), f.x), mix(ragHash(ivec2(i.x, j.y), seed), ragHash(j, seed), f.x), f.y) - 1.0;
}
// how wide the char is here, 0..1 (rag[2])
float ragWide(vec2 p) { return smoothstep(-0.35, 1.0, ragWave(p, 9.0, 21u) + 0.4 * ragWave(p, 21.0, 22u)); }
// (burn/look.ts RAMP)
vec3 rampTint(float s) {
  vec3 c = mix(vec3(1.0), vec3(0.96, 0.86, 0.63), clamp((s - 0.06) / 0.2, 0.0, 1.0));
  c = mix(c, vec3(0.8, 0.55, 0.29), clamp((s - 0.26) / 0.2, 0.0, 1.0));
  c = mix(c, vec3(0.47, 0.25, 0.11), clamp((s - 0.46) / 0.2, 0.0, 1.0));
  c = mix(c, vec3(0.26, 0.165, 0.115), clamp((s - 0.66) / 0.17, 0.0, 1.0));
  return mix(c, vec3(0.19, 0.155, 0.138), clamp((s - 0.83) / 0.12, 0.0, 1.0));
}
vec3 asLinear(vec3 v) { return mix(v / 12.92, pow((v + 0.055) / 1.055, vec3(2.4)), step(0.04045, v)); }
// What paper of the colour own (linear) shows e mm in from the edge; blackW: rimScorch's black there; charM: how much of it is char
vec3 freshFire(vec3 own, float e, out float blackW, out float charM) {
  vec2 p = g_fireAt;
  float d = max(e, 0.0), rag = ragWide(p), fine = fireNoise(p, 7u, 1.6);
  blackW = 0.05 + 0.25 * fine + 2.2 * rag * rag;
  charM = 0.0;
  if (d > 7.0) return own;
  float wide = 2.0 + 5.0 * (0.7 * fireNoise(p, 17u, 6.5) + 0.3 * fireNoise(p, 19u, 1.4));
  float sc = 0.8 * max(0.0, 1.0 - d / wide) * (0.8 + 0.3 * rag), reach = blackW + 1.5 + 3.2 * rag;
  if (d < reach) sc = max(sc, 0.97 * pow(1.0 - max(0.0, (d - blackW) / (reach - blackW)), 2.2));
  vec3 ownS = pow(max(own, 0.0), vec3(1.0 / 2.2)), burnt = ownS * rampTint(sc);
  float chroma = smoothstep(0.12, 0.45, max(ownS.r, max(ownS.g, ownS.b)) - min(ownS.r, min(ownS.g, ownS.b)));
  // (coloured paper never stands beside its char as it is: burn/crust.ts)
  vec3 dye = vec3(0.259, 0.149, 0.067) * 0.65 + ownS * vec3(0.8, 0.55, 0.29) * 0.35;
  burnt = mix(burnt, dye, smoothstep(0.16, 0.68, sc) * (1.0 - smoothstep(0.82, 0.96, sc)) * chroma);
  vec3 col = min(asLinear(burnt), own);
  charM = smoothstep(0.86, 0.95, sc);
  if (d > 1.825) return col;
  float ed = d - 0.35 * max(0.0, nFbm3(p, 23u, 0.45) + 0.5 * nFbm2(p, 29u, 2.2));
  float black = 1.0 - smoothstep(0.45, 0.65, ed), brown = 0.8 * (1.0 - smoothstep(0.45, 1.3, ed));
  if (brown <= 0.0) return col;
  vec3 ratio = col / max(own, 1e-4), C = asLinear(vec3(0.19, 0.155, 0.138));
  float a0 = clamp(1.0 - min(ratio.r, min(ratio.g, ratio.b)), 0.0, 1.0), a1 = black + (1.0 - black) * (brown + (1.0 - brown) * a0);
  vec3 had = col - (1.0 - a0) * own;
  vec3 laid = C * black + (1.0 - black) * (asLinear(vec3(0.27, 0.16, 0.09)) * brown + (1.0 - brown) * had);
  vec3 m = min(laid, max(vec3(0.0), had + a1 - a0));
  m.g -= brown * max(0.0, m.g - 0.75 * m.r);
  m.b -= brown * max(0.0, m.b - 0.75 * m.g);
  if (a1 >= 0.9) m = max(m, C * a1);
  charM = max(charM, black);
  vec3 done = min(m + (1.0 - a1) * own, vec3(1.0));
  // (char is not one flat tone: three/scene3d/singed.ts has the same)
  vec3 s = pow(max(done, 0.0), vec3(1.0 / 2.2));
  float dark = 1.0 - smoothstep(0.176, 0.333, dot(s, vec3(0.3, 0.6, 0.1)));
  float shade = 0.82 * (1.0 + 0.6 * (fireNoise(p, 101u, 0.35) - 0.5) + 0.45 * (fireNoise(p, 102u, 1.6) - 0.5));
  s = mix(s, s * shade * vec3(1.03, 1.0, 0.95) + 0.055 * smoothstep(0.6, 0.85, fireNoise(p, 103u, 1.1)), dark);
  return pow(max(s, 0.0), vec3(2.2));
}

${RIM_GLSL}
/**
 * e: signed distance to the cut (mm, + inside). nOut: outward edge normal (paper space).
 * bandMax: widest torn core band / burned char allowed here (mm; ~0.25 x the local half-width of the
 * piece, huge for wide pieces) so narrow pieces and letter strokes never turn entirely white / black.
 * frontE: a tear's second line (cut/tornLine.ts): signed distance (mm, + inside) to where the printed front skin ends, 1e3 when
 * the outline has none (the card's own torn edge): then the band width is guessed from noise.
 * dyed: 1 = the sheet is dyed through: its core has the sheet's own colour, so no line and no step may mark where the skin ends.
 * wallT: tan of the view angle onto this wall (0 = seen from straight above or facing away from the camera).
 * Modifies colour (linear), coverage alpha, height gradient/height; returns bevel (outward normal tilt), sheen and lip: the
 * share of this pixel's paper that is cut WALL (the crushed lip + the projected wall, sub-pixel on most papers). The
 * piece shader LIGHTS it (R-08); it is never mixed into the albedo, so it cannot glow on the shadow side.
 */
void cutEdge(int tool, float e, vec2 pmm, vec2 nOut, float pixMm, float tooth, vec3 coreLin, float bandMax, float frontE, float dyed, float wallT,
             inout vec3 col, inout float alpha, inout vec2 grad, inout float hgt, out float bevel, out float sheen, out float lip) {
  float sk = 1.0 - u_skill;
  float aaW = pixMm * 0.5;
  bevel = 0.0;
  sheen = 0.0;
  lip = 0.0;
  // the cut wall itself is vertical (invisible from above); only its crushed/rounded lip shows
  float bevW = clamp(u_thick * 1.3, 0.07, 0.35);
  if (tool == 2) {
    // ---- TORN: wide fibrous white core band, feathered thin margin
    // (noise taps shared through the 4 independent channels of vnoise4: compile cost)
    vec4 nA = vnoise4(pmm / 2.4 + 5.0);
    vec4 nB = vnoise4(pmm / 0.9 + 7.0);
    vec4 nC = vnoise4(pmm / 0.26);
    float nT = nA.r * 0.68 + nB.g * 0.32;
    float nT2 = vnoise(pmm / 11.0 + 1.0);
    float fz = tooth - 0.5;
    float eF = e + fz * 0.08 + (nC.r - 0.5) * 0.07;
    alpha = clamp(eF / pixMm + 0.5, 0.0, 1.0);
    float bw = min(u_tearCore * (0.12 + 1.3 * nT * nT) * (0.25 + 0.75 * smoothstep(0.12, 0.5, nT2)), bandMax);
    // a tear shears the sheet to ONE side: the core shows where the top layer was pulled back, hardly at all opposite (RG13b)
    bw *= 0.12 + 0.88 * smoothstep(-0.45, 0.55, dot(nOut, sin(u_seedOff + vec2(0.0, 1.57))) + (nT2 - 0.5) * 1.2);
    // ragged inner boundary of the core band: fine jitter fades out before it would alias
    float jVis = 1.0 - smoothstep(0.05, 0.13, pixMm);
    float jit = ((nC.g - 0.5) * jVis + (nB.r - 0.5) * 0.6) * 0.45 * u_tearCore * (0.5 + nT)
              + fz * 0.3 * u_tearCore * jVis;
    float ej = e + jit;
    float band = 1.0 - smoothstep(bw - 0.04 - aaW, bw + 0.04 + aaW, ej);
    if (frontE < 1e2) {
      // two lines: the skin ends at frontE = 0. Exact share of the pixel's paper that is core: 1 - skin cover / paper cover (a
      // band thinner than a pixel dims instead of breaking up or glowing). Only fibre-size jitter is added here
      bw = max(e - frontE, 0.0);
      ej = frontE + ((nC.g - 0.5) * 0.09 + fz * 0.08) * jVis * smoothstep(0.0, 0.12, bw);
      band = clamp(1.0 - clamp(ej / pixMm + 0.5, 0.0, 1.0) / max(alpha, 0.02), 0.0, 1.0);
      ej += bw;
    }
    // (the guessed band fades out over its margin; a real second line needs only the thin last fibres)
    bool two = frontE < 1e2;
    float feather = mix(two ? 0.82 : 0.55, 1.0, smoothstep(0.0, (two ? 0.08 : 0.25) * u_tearCore + aaW, e));
    vec3 coreTex = coreLin * mix(0.9 + 0.16 * tooth, 0.94 + 0.12 * tooth, dyed);
    // the top layer ends with a tiny step: soft shadow line on the band side
    float stepSh = exp(-pow((ej - bw) / max(0.06, pixMm), 2.0)) * 0.14 * smoothstep(0.08, 0.3, bw) * (1.0 - 0.85 * dyed);
    col = mix(col, coreTex, band);
    col *= 1.0 - stepSh * band;
    alpha *= feather;
    // exposed core is slightly lower and rough
    hgt -= band * u_thick * 0.3;
    bevel = (1.0 - smoothstep(0.0, bevW, e)) * (two ? 0.12 : 0.25);
    return;
  }
  if (tool == 3) {
    // ---- BURNED: ash rim -> char -> brown scorch gradient (2-8 mm), curled
    // (noise taps shared through the 4 channels of vnoise4: compile cost)
    vec4 n65 = vnoise4(pmm / 6.5 + 1.7);
    vec4 n14 = vnoise4(pmm / 1.4 + 8.1);
    vec4 n05 = vnoise4(pmm / 0.5 + 3.0);
    vec4 nPx = vnoise4(pmm / max(0.08, pixMm) + 9.0);
    float detail = 1.0 - smoothstep(0.05, 0.15, pixMm);
    float nA = n65.r * 0.7 + n14.b * 0.3;
    float nB = n14.r * 0.62 + mix(0.5, n05.g, 1.0 - smoothstep(0.12, 0.25, pixMm)) * 0.38;
    float eW = e + (nB - 0.5) * (0.35 + 0.7 * sk);
    float charW = min(0.06 + 0.16 * nB + (0.2 + 1.0 * nA * nA) * (0.45 + 0.9 * sk) * (0.7 + 0.6 * u_cutRough), bandMax);
    float ashW = min(0.06 + 0.16 * nB, charW);
    float scW = (1.0 + 6.0 * nA) * (0.55 + 0.8 * sk);
    float s = 1.0 - smoothstep(0.0, scW, eW - charW);
    s = s * s;
    vec3 scorch = mix(vec3(1.0), vec3(0.88, 0.66, 0.36), smoothstep(0.0, 0.3, s));
    scorch = mix(scorch, vec3(0.40, 0.19, 0.06), smoothstep(0.3, 0.75, s));
    scorch = mix(scorch, vec3(0.10, 0.05, 0.025), smoothstep(0.75, 1.0, s));
    // the scorch is mottled (uneven heating of fibres)
    scorch = mix(scorch, scorch * scorch, (n05.r - 0.4) * 0.5 * smoothstep(0.1, 0.6, s));
    vec3 ownS = pow(max(col, 0.0), vec3(1.0 / 2.2));
    float charM;
    if (u_fresh > 0.5) {
      col = freshFire(col, e, charW, charM);
    } else {
      col *= scorch;
      charM = 1.0 - smoothstep(charW - 0.12 - aaW, charW + 0.05 + aaW, eW);
    }
    // char: dark grey-brown, grainy, with lighter ash flecks (not pure black)
    float grain = mix(0.5, nPx.r, detail) * 0.6 + n05.b * 0.4;
    vec3 charC = mix(vec3(0.030, 0.022, 0.017), vec3(0.075, 0.060, 0.050), grain);
    float fleck = smoothstep(0.82, 0.95, nPx.g) * detail;
    charC = mix(charC, vec3(0.22, 0.21, 0.2), fleck * 0.6);
    if (u_fresh < 0.5) col = mix(col, charC, charM);
    // silvery ash rim right at the edge, patchy
    float ashM = 1.0 - smoothstep(ashW - 0.03 - aaW, ashW + 0.03 + aaW, eW);
    vec3 ashC = vec3(0.30, 0.29, 0.28) * (0.6 + 0.8 * mix(nPx.b, 0.5, smoothstep(0.1, 0.3, pixMm)));
    if (u_fresh < 0.5) col = mix(col, ashC, ashM * smoothstep(0.3, 0.6, nB + 0.2 * n05.a));
    sheen = charM * 0.5;
    if (u_fresh > 0.5 && e < charW * 1.1 + 0.4) {
      // ash along the edge in some stretches, cracks across the wide black and flakes about to come off, more where the flame stayed
      // (at the same places as burn/crust.ts puts them)
      vec2 q = g_fireAt;
      float stayed = smoothstep(0.35, 1.3, charW);
      float stretch = fireNoise(q, 71u, 5.0), thr = 0.63 - 0.1 * stayed;
      float wide = 0.14 + 0.36 * stayed * fireNoise(q, 72u, 1.3);
      float at = e + 0.22 * (fireNoise(q, 74u, 0.35) - 0.5);
      float ash = smoothstep(thr, thr + 0.07, stretch) * (1.0 - smoothstep(wide * 0.6 - aaW, wide + aaW, at)) * (0.3 + 0.7 * smoothstep(0.36, 0.62, fireNoise(q, 73u, max(0.3, pixMm))));
      vec2 u = q + 0.5 * (vec2(fireNoise(q, 76u, 0.9), fireNoise(q, 77u, 0.9)) - 0.5);
      vec2 big = charPlates(u, 2.4, 911u), small = charPlates(u, 1.25, 517u);
      float here = smoothstep(0.46, 0.6, fireNoise(q, 75u, 4.5)) * stayed;
      float fine = min(1.0, 0.12 / max(0.12, pixMm));
      float crack = here * fine * (1.0 - smoothstep(0.015 - aaW, 0.075 + aaW, big.x)) * (1.0 - smoothstep(charW * 0.75, charW * 1.05, e));
      float flake = 0.0;
      if (small.y < 0.05 + 0.18 * stayed * here && big.y > 0.25) {
        float near = 1.0 - smoothstep(0.6, 0.95, e);
        flake = stayed * near * smoothstep(0.03, 0.16, small.x);
        crack = max(crack, stayed * near * fine * (1.0 - smoothstep(0.015, 0.065 + aaW, small.x)));
      }
      col = mix(col, vec3(0.136, 0.102, 0.075), 0.55 * flake);
      col *= 1.0 - 0.7 * crack * (1.0 - smoothstep(0.9, 1.0, 1.0 - charM));
      col = mix(col, mix(vec3(0.366, 0.342, 0.305), vec3(0.41, 0.24, 0.138), smoothstep(0.12, 0.45, max(ownS.r, max(ownS.g, ownS.b)) - min(ownS.r, min(ownS.g, ownS.b)))), 0.75 * ash);
    }
    float eR = e + (nPx.a * 0.5 + n05.a * 0.5 - 0.5) * 0.14 * (0.5 + sk);
    alpha = clamp(eR / pixMm + 0.5, 0.0, 1.0) * mix(0.7, 1.0, smoothstep(0.0, 0.2 + aaW, e));
    // curl upward toward the edge
    float curlW = 2.0 + 3.0 * nA;
    float curlA = 0.3 * (0.5 + sk) * (1.0 - 0.5 * u_stiff);
    // (since Project.burnedAs: it lifts in long stretches and hardly in others, in short waves along those, farther in where the char is wide)
    if (u_fresh > 0.5) {
      curlA *= (0.3 + 2.4 * smoothstep(0.34, 0.66, vnoise(pmm / 16.0 + 81.0))) * (0.5 + vnoise(pmm / 4.5 + 83.0));
      curlW = 2.5 + 2.5 * charW;
    }
    float tt = clamp(1.0 - e / curlW, 0.0, 1.0);
    hgt += curlA * tt * tt;
    grad += nOut * (2.0 * curlA * tt / curlW);
    bevel = bandAA(e, 0.12, pixMm) * (u_fresh > 0.5 ? 0.07 : 0.25);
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
  // ---- SCISSORS (0) / KNIFE (1) / PINKING (5) / DECKLE (6): the crushed lip (mm) plus the wall as the camera sees it,
  // t tan(view): box-filtered over the paper in this pixel, so its light is right at every zoom
  float bw = (tool == 1 ? 0.012 + 0.02 * sk : (0.03 + 0.09 * sk + 0.05 * u_cutRough) * (u_rimWander < 0.0 ? 0.7 + 0.6 * n1 : 0.45 + 1.1 * n1)) * rimShare(pmm);
  // (a side that leans is never broader than the sheet is thick allows, however far the blades went over: thin paper has but a thread)
  if (u_rimWander < 0.0) { float most = 1.3 * u_thick + 0.05; bw = most * (1.0 - exp(-bw / most)); }
  bw += u_thick * wallT;
  lip = clamp((min(bw, e + aaW) - max(e - aaW, 0.0)) / (pixMm * max(alpha, 0.1)), 0.0, 1.0);
  bevel = lip * 0.3;
  if (u_lip > 0.0) {
    // a dull knife or punch pushed the top face down before it cut through: the face bends over the last .1 to .3 mm. In a pixel
    // wider than that the bend is spread out and weaker by the same share, so its light is right at every zoom
    float w = clamp(1.5 * u_thick, 0.1, 0.3), wp = max(w, pixMm);
    float t = clamp(1.0 - e / wp, 0.0, 1.0) * u_lip * (0.75 + 0.5 * n1);
    bevel += 0.9 * t * w / wp;
    hgt -= 0.4 * u_thick * t * t * w / wp;
  }
}

// Edge fibres (docs/EDGE_FIBRES.md): the analytic hair field edgeHairs and the rim roughness edgeRim. It REPLACES the old
// value-noise haze tornFibres (kept only as LEGACY_TORN_FIBRES below, for the identity proof of tests/fibres/identity-off.mjs).
${edgeFibresGlsl()}
`;

/**
 * The old torn-edge haze (value-noise blobs on a lattice that scales with the pixel footprint). NOT part of the shipped program:
 * piece.ts builds PIECE_FS_LEGACY_TORN with it only when the page is opened with ?legacytorn=1 (the harness proof that with the
 * Edge fibres at 0 every pixel equals the baseline recorded before the hair field existed).
 */
export const LEGACY_TORN_FIBRES = /* glsl */ `
float tornFibres(float e, vec2 pmm, vec2 nOut, float pixMm) {
  if (e > 0.15) return 0.0;
  vec2 c = pmm + nOut * min(e, 0.0);
  float fw = max(0.035, pixMm);
  vec2 tng = vec2(-nOut.y, nOut.x);
  vec4 j = vnoise4(pmm / 0.25);
  c += tng * (j.r - 0.5) * 0.06;
  vec4 a = vnoise4(c / fw * 0.75 + 17.0);
  float fn = a.r;
  float fn2 = a.g;
  // fibre length: most are short, a few long ones
  float fl = u_tearFiber * (0.08 + 0.92 * pow(vnoise(c / 0.15 + 5.0), 2.5));
  float dens = max(smoothstep(0.62, 0.8, fn), smoothstep(0.7, 0.85, fn2) * 0.6);
  float out_ = max(-e, 0.0);
  dens *= 1.0 - smoothstep(fl * 0.4, fl, out_);
  float sub = min(1.0, 0.06 / fw);
  dens *= mix(exp(-out_ / max(0.12, 0.3 * u_tearFiber)), 1.0, sub);
  float haze = (1.0 - smoothstep(0.0, 0.04 + u_tearFiber * 0.05, out_)) * 0.18;
  return clamp(max(dens * 0.9 * sub, haze * smoothstep(0.0, 0.05, -e + 0.05)), 0.0, 1.0);
}
`;

/**
 * Sheet optics (Kubelka-Munk), PIECE_FS only, after RIG. kmT: diffuse transmittance of the sheet + print
 * (u_Tw at the paper's white, falling with the dye as base^u_dyeP; ink filters it as sqrt(inkT));
 * kmR0: the sheet's reflectance over black given its reflectance over white-ish C and its transmittance T.
 */
export const SHEET_OPTICS = /* glsl */ `
const float KM_W = 0.88;
vec3 kmT(vec3 C, vec3 paperLin, vec3 inkT, bool dyed) {
  vec3 base = dyed ? C : paperLin;
  vec3 T = u_Tw * pow(clamp(base / 0.9, 0.0, 1.0), vec3(u_dyeP));
  return dyed ? T : T * sqrt(clamp(inkT, 0.0, 1.0));
}
vec3 kmR0(vec3 C, vec3 T) {
  vec3 b = 1.0 + C * KM_W;
  vec3 disc = max(b * b - 4.0 * KM_W * (C - T * T * KM_W), 0.0);
  return clamp((b - sqrt(disc)) / (2.0 * KM_W), 0.0, 1.0);
}
`;
