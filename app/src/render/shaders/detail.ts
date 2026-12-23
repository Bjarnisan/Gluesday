/**
 * render-detail: the infinite-zoom paper detail post pass (docs/ZOOM_TEXTURES.md 3.3 and 3.6, amendments Z1 to Z4, Z12).
 * Lane N4. NOT registered in the renderer yet (wave Z2, lanes W1 / W3 do that); it compiles in the private-context harness
 * tests/zoom/detail-harness.mjs.
 *
 * What it is. A second draw of a piece (or of the background card) over the shaded colour, only when a target pixel is under
 * 0.08 mm (detailParams.ts `detailDraws`). It adds, as analytic band limited functions of absolute mm:
 *   - tooth: ONE call of noiseH `bandFbm4` (4 octaves from 4 baked texels down, in grain space, stretched along the machine direction), height
 *     gradient analytic: relief shading + a small albedo (felted tooth);
 *   - fibre layers A and B: ONE call of `fibres2` (two capsule layers through one 3x3 loop), 12-40 um translucent
 *     ribbons, light / dark albedo and relief; coated papers use layer A as micro cracks;
 *   - pores / flecks: ONE call of `specks` (dark discs 6-150 um, area preserving, fade to their mean density);
 *   - loose edge hairs at cut and torn edges: `detailHairs` (one call site), rooted on the 2-D cell of the edge foot so it
 *     is curvature safe, lengths from tearFiberMm / 2.3 (detailParams.ts hairParamsFor).
 * Every term is zero mean (a faded octave / layer returns its mean), so the multiplier averages to 1: no brightness pop where
 * the pass starts. Relief enters through the effective slope-light vector of the rig (first order Lambert identity,
 * detailParams.ts slopeLightVector): m = 1 + wFoot (albedo + dot(R grad h, slope)).
 *
 * Blend (the integration binds exactly this): `blendFuncSeparate(ONE, SRC_ALPHA, ZERO, ONE)` on accumulation attachment 0 only
 * (`drawBuffers([COLOR_ATTACHMENT0, NONE])`, always the same layout, warm the program with a dummy draw in it). The output is
 * a premultiplied sRGB-encoded pair: inside the paper rgb = 0 and a = m^(1/2.2) (the multiplier, may exceed 1: RGBA16F
 * targets only, `detailPassAvailable(floatTargets)`); outside the cut edge rgb = hair colour * h, a = 1 - h.
 *
 * Two programs, one source:
 *   PIECE variant  DETAIL_FS       name DETAIL_PROGRAM       coverage from the piece fields texture; no u_noise (Z2: the
 *                                  rule "no u_noise" holds for the piece variant). Pieces that hang over the card are
 *                                  trimmed at the PLAIN card rectangle (no cut-edge displacement: that needs u_noise), see
 *                                  the open issue in the lane report.
 *   CARD variant   DETAIL_CARD_FS  name DETAIL_CARD_PROGRAM  coverage from the SAME cardSdfAt / cardDisp as the card path
 *                                  (the chunk is taken out of PIECE_FS, so it cannot drift), so the detail stops exactly at
 *                                  the true cut edge, torn / scissored included (Z2, gate G21). Uses u_noise (card only).
 * Both use PIECE_VS (DETAIL_VS), one colour output, constant loop bounds, each heavy helper at ONE call site (Z3).
 *
 * Uniforms the integration must bind (see DETAIL_GEOMETRY_UNIFORMS / DETAIL_UNIFORMS and detailParams.ts
 * detailUniformValues for the numbers):
 *   geometry: the same as render-piece draws them: u_view, u_piece, u_texSize, u_quadMin, u_quadMax, u_pieceScale,
 *             u_pieceRotV, u_pxPerMm, u_scale, u_grainV (the piece's grain, as setPaper), u_clip (card w, h, table on,
 *             edge tool);
 *   textures: PIECE: u_fields (the piece fields texture, unit of its choice); CARD: u_noise (the app's shared 256^2 noise
 *             texture, the SAME one render-piece binds: the card edge displacement reads it);
 *   detail:   u_dGate, u_dTooth, u_dToothA, u_dFibA, u_dFibB, u_dFibG, u_dMean, u_dSpeck, u_dHair, u_dHair2, u_dHairC, u_dSlope.
 * For the card draw the quad is the card rectangle (u_quadMin 0,0; u_quadMax W,H canvas px); extend it by the hair reach
 * (u_dHair.w mm in px) at table edges so hairs at the border are not clipped.
 */
import { HEADER, NOISE } from './common';
import { PIECE_FS, PIECE_VS } from './piece';
import * as PIECE_MODULE from './piece';
import { noiseH } from './noiseH';

export const DETAIL_VS: string = PIECE_VS;
export const DETAIL_PROGRAM = 'render-detail';
export const DETAIL_CARD_PROGRAM = 'render-detail-card';

/**
 * The card outline GLSL (cardDisp, cardSdfAt, cardNormal) of the card path. Taken from `piece.ts`: its `CARD_SDF` export when
 * it has one (wave Z2: `export const CARD_SDF`), else cut out of the PIECE_FS text, so there is one copy only.
 */
export function cardSdfChunk(): string {
  const exported = (PIECE_MODULE as Record<string, unknown>).CARD_SDF;
  if (typeof exported === 'string') return exported;
  const a = PIECE_FS.indexOf('float cardDisp(');
  const b = PIECE_FS.indexOf('vec3 belowBlur(');
  if (a < 0 || b < a) throw new Error('detail.ts: the card SDF chunk was not found in PIECE_FS (piece.ts changed shape)');
  return PIECE_FS.slice(a, b);
}

export const DETAIL_UNIFORMS = ['u_dGate', 'u_dTooth', 'u_dToothA', 'u_dFibA', 'u_dFibB', 'u_dFibG', 'u_dMean', 'u_dSpeck', 'u_dHair', 'u_dHair2', 'u_dHairC', 'u_dSlope'] as const;
export const DETAIL_GEOMETRY_UNIFORMS = ['u_view', 'u_piece', 'u_texSize', 'u_quadMin', 'u_quadMax', 'u_pieceScale', 'u_pieceRotV', 'u_pxPerMm', 'u_scale', 'u_grainV', 'u_clip'] as const;
/** Samplers per variant. */
export const DETAIL_SAMPLERS = { piece: ['u_fields'], card: ['u_noise', 'u_tear'] } as const;
/** The blend the program is written for. */
export const DETAIL_BLEND = { colour: ['ONE', 'SRC_ALPHA'], alpha: ['ZERO', 'ONE'], drawBuffers: 'COLOR_ATTACHMENT0 only' } as const;

const COMMON = /* glsl */ `
in vec2 v_tex;
in vec2 v_canvas;
layout(location=0) out vec4 o_color;
uniform vec2 u_texSize;
uniform float u_pieceScale;       // canvas px per texel
uniform vec4 u_pieceRotV;         // texel-space direction -> canvas direction (column-major mat2)
#define u_pieceRot mat2(u_pieceRotV.xy, u_pieceRotV.zw)
uniform float u_pxPerMm;          // canvas px per mm
uniform float u_scale;            // target px per canvas px
uniform vec2 u_grainV;            // machine direction in piece mm space (unit)
uniform vec4 u_clip;              // card w, h (canvas px), table on, card edge tool
uniform vec4 u_dGate;             // wFoot, kFib (tooth and fibre handover), 1, integer seed
uniform vec4 u_dTooth;            // lam0 mm, height mm per noise unit, aspect (machine stretch), gain
uniform vec4 u_dToothA;           // albedo per noise unit, relief visibility to diffuse light, 0, 0
uniform vec4 u_dFibA;             // layer A: cell, median length, width (mm), angle spread
uniform vec4 u_dFibB;             // layer B
uniform vec4 u_dFibG;             // albedo gain A, B (per unit coverage above the mean), relief height A, B (mm)
uniform vec4 u_dMean;             // mean coverage of A, B, of the specks, 0
uniform vec4 u_dSpeck;            // cell mm, density per mm^2, radius mm, albedo depth
uniform vec4 u_dHair;             // hair cell mm, shed probability, median length mm, length cap mm
uniform vec4 u_dHair2;            // hair width mm, largest lean (rad), opacity, enabled
uniform vec3 u_dHairC;            // hair colour (linear, times the flat light colour)
uniform vec2 u_dSlope;            // effective slope-light vector, canvas frame
vec2 grainQ(vec2 v) { return vec2(dot(v, u_grainV), dot(v, vec2(-u_grainV.y, u_grainV.x))); }
vec2 grainToPmm(vec2 v) { return v.x * u_grainV + v.y * vec2(-u_grainV.y, u_grainV.x); }
`;

/**
 * Loose hairs at an edge. foot = the edge point under the pixel (piece mm), tng = edge tangent, d = distance OUTSIDE the
 * paper (mm). Hair roots are one per 2-D cell of size C (hashed), found through three cells ALONG the tangent, so the pattern
 * follows any curve (no arc length parameter is needed). Each is a curved capsule that leans up to maxAng from the normal and
 * tapers to its tip; width max(W, 0.8 pixMm) with area preserving coverage; fades with the cell (3 px).
 */
const hairs = (o: DetailParts): string => /* glsl */ `
float detailHairs(vec2 foot, vec2 tng, float d, float C, float shed, float Lmed, float Lcap, float W, float maxAng, float pixMm, float seed) {
  float wE = max(W, 0.8 * pixMm);
  float cap = min(Lcap, 0.95 * C / (sin(maxAng) + 0.25));
  float cov = 0.0;
  for (int k = -1; k <= 1; k++) {
    vec2 cell = floor((foot + tng * (float(k) * C)) / C);
    vec4 h = hash42(cell + vec2(0.0, seed + 91.0));\n    vec4 h2 = ${o.hair1 ? 'fract(h.wxyz * 37.31 + h.yzwx * 11.77 + 0.5)' : 'hash42(cell + vec2(0.0, seed + 127.0))'};
    float a = (h.y * 2.0 - 1.0) * maxAng;
    float len = min(Lmed * exp(1.5 * (h2.x + h2.y + h2.z - 1.5)), cap);
    float lenE = max(len, wE), amp = (W / wE) * (len / lenE);
    vec2 u = vec2(sin(a), cos(a)), n = vec2(cos(a), -sin(a));
    vec2 rel = vec2(dot(foot - (cell + h.xy) * C, tng), d);
    float t = clamp(dot(rel, u), 0.0, lenE), tn = t / lenE;
    vec2 r = rel - u * t - n * ((h2.w - 0.5) * 0.5 * lenE * tn * tn);
    float wT = wE * (1.0 - 0.5 * tn);
    float s = clamp((length(r) - 0.4 * wT) / (0.9 * wT), 0.0, 1.0);
    cov = max(cov, step(h.w, shed) * amp * (1.0 - s * s * (3.0 - 2.0 * s)) * (1.0 - smoothstep(0.7, 1.0, tn)));
  }
  return cov * vis(C, pixMm);
}
`;

/** Build switches (the harness uses them to measure what each part costs; the shipped programs have all of them on). */
export interface DetailParts {
  tooth: boolean;
  /** 4 octaves (packed bandFbm4) instead of 8 (bandFbmL). */
  tooth4?: boolean;
  /** One hash per hair cell (the second draw is derived) instead of two. */
  hair1?: boolean;
}

/** The shipped build: 4 tooth octaves (the tooth is the baked one above 4 texels), one hash per hair cell (compile cost, see the lane notes). */
export const DETAIL_PARTS: DetailParts = { tooth: true, tooth4: true, hair1: true };

function main(card: boolean, o: DetailParts): string {
  return /* glsl */ `
void main() {
  float mmPerTex = u_pieceScale / u_pxPerMm;
  float pixMm = 1.0 / (u_scale * u_pxPerMm);
  vec2 pmm = v_tex * mmPerTex;                  // piece-local mm: the lattice coordinate (the seed only enters hashes)
  float wF = u_dGate.x, kF = u_dGate.y, seedI = u_dGate.w;
  bool hairOn = u_dHair2.w > 0.5 && u_dHair.y > 0.0;
  float reach = hairOn ? u_dHair.w + 0.05 : 0.0;
  float cov;                                     // coverage of the paper, 0..1
  float e;                                       // signed distance (mm), + inside
  vec2 nOut = vec2(0.0);
${
  card
    ? /* glsl */ `
  bool edgeOn = u_clip.z > 0.5;
  e = cardSdfAt(v_canvas, u_clip.xy, int(u_clip.w + 0.5), edgeOn);   // the card path's own SDF + displacement (Z2)
  cov = edgeOn ? clamp(e / pixMm + 0.5, 0.0, 1.0) : 1.0;
  if (edgeOn && e < -(reach + pixMm)) discard;
  if (hairOn && edgeOn) nOut = cardNormal(v_canvas, u_clip.xy);
`
    : /* glsl */ `
  float pixTex = 1.0 / (u_scale * u_pieceScale);
  float lodF = max(0.0, log2(pixTex) - 0.5);
  float stepT = max(1.0, pixTex);
  vec4 F = textureLod(u_fields, v_tex / u_texSize, lodF);
  e = F.r * mmPerTex;
  if (e < -(reach + pixMm)) discard;
  cov = clamp(e / pixMm + 0.5, 0.0, 1.0);
  if (u_clip.z > 0.5) {                          // pieces hanging over the card are trimmed flush with its (plain) rectangle
    vec2 cm = min(v_canvas, u_clip.xy - v_canvas) / u_pxPerMm;
    cov *= clamp(min(cm.x, cm.y) / pixMm + 0.5, 0.0, 1.0);
  }
  if (hairOn && e < 0.05) {
    float fx = textureLod(u_fields, (v_tex + vec2(stepT, 0.0)) / u_texSize, lodF).r - F.r;
    float fy = textureLod(u_fields, (v_tex + vec2(0.0, stepT)) / u_texSize, lodF).r - F.r;
    nOut = -vec2(fx, fy) / max(length(vec2(fx, fy)), 1e-4);
  }
`
}
  // ---------------- relief and albedo (zero mean) ----------------
  vec2 q = grainQ(pmm);
  vec2 gSum = vec2(0.0);                         // relief gradient (mm / mm), piece frame
  float alb = 0.0;                               // relative albedo change, linear light
${o.tooth ? `  if (kF > 0.001 && (u_dToothA.x != 0.0 || u_dTooth.y != 0.0)) {
    vec3 T = ${o.tooth4 ? 'bandFbm4' : 'bandFbmL'}(vec2(q.x / u_dTooth.z, q.y), u_dTooth.x, pixMm, u_dTooth.w, mod(seedI, 61.0));
    alb += kF * u_dToothA.x * T.x;
    gSum += kF * u_dTooth.y * grainToPmm(vec2(T.y / u_dTooth.z, T.z));
  }
` : ''}
  if (u_dFibG.x != 0.0 || u_dFibG.y != 0.0 || u_dFibG.z != 0.0 || u_dFibG.w != 0.0) {
    vec3 fa, fb;
    fibres2(q, u_dFibA, u_dFibB, vec2(seedI, seedI + 733.0), pixMm, fa, fb);
    float vA = vis(u_dFibA.x, pixMm), vB = vis(u_dFibB.x, pixMm);
    float cA = mix(u_dMean.x, fa.x, vA), cB = mix(u_dMean.y, fb.x, vB);
    alb += kF * (u_dFibG.x * (cA - u_dMean.x) + u_dFibG.y * (cB - u_dMean.y));
    gSum += kF * grainToPmm(fa.yz * (vA * u_dFibG.z) + fb.yz * (vB * u_dFibG.w));
  }
  if (u_dSpeck.y > 0.0 && u_dSpeck.w > 0.0) {
    alb -= u_dSpeck.w * (specks(pmm, u_dSpeck.x, u_dSpeck.y, u_dSpeck.z, pixMm, seedI) - u_dMean.z);
  }
  float shade = dot(u_pieceRot * gSum, u_dSlope) * u_dToothA.y;
  float m = clamp(1.0 + wF * (alb + shade), 0.25, 3.0);
  float mE = pow(m, 1.0 / 2.2);                  // the buffer is sRGB encoded: (dst_lin m)^(1/2.2) = dst_enc m^(1/2.2)

  // ---------------- loose edge hairs (outside the cut) ----------------
  float hairA = 0.0;
  if (hairOn && wF > 0.0 && e < 0.05 && dot(nOut, nOut) > 0.5) {
    vec2 tng = vec2(-nOut.y, nOut.x);
    float hw = detailHairs(pmm + nOut * e, tng, -e, u_dHair.x, u_dHair.y, u_dHair.z, u_dHair.w, u_dHair2.x, u_dHair2.y, pixMm, seedI);
    hairA = hw * u_dHair2.z * (1.0 - cov) * wF;
  }
  if (cov < 0.002 && hairA < 0.002) discard;
  vec3 hairC = pow(max(u_dHairC, vec3(0.0)), vec3(1.0 / 2.2));
  o_color = vec4(hairC * hairA, (1.0 - hairA) * mix(1.0, mE, cov));
}
`;
}

export function buildDetailFs(card: boolean, o: DetailParts = DETAIL_PARTS): string {
  const noise = noiseH(o.tooth ? [o.tooth4 ? 'bandFbm4' : 'bandFbmL', 'fibres', 'specks', 'vis'] : ['fibres', 'specks', 'vis'], { hash: !card });
  return `${HEADER}${card ? NOISE : 'uniform sampler2D u_fields;\n'}${COMMON}${noise}${card ? cardSdfChunk() : ''}${hairs(o)}${main(card, o)}`;
}

/** The piece variant (render-detail). */
export const DETAIL_FS: string = buildDetailFs(false);
/** The card variant (render-detail-card): same source, coverage from the card's own SDF and displacement. */
export const DETAIL_CARD_FS: string = buildDetailFs(true);





