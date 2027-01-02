/**
 * Paper piece shader (the heart of the realism). ONE program draws the background card (u_card = 1:
 * analytic outline instead of a fields texture, background photo as albedo), every piece, and the
 * translucent papers that transmit what is below them (u_transmit = 1). OWNER: renderer agent
 * (lighting / sheet optics: LIGHTS, shaders/rig.ts shadePaper).
 *
 * Why one program: on Windows (ANGLE -> D3D11) each program variant of this shader costs seconds of
 * HLSL compilation on a cold shader cache, and the variants only differed by a few cheap uniform
 * branches. See common.ts for the compile-cost rules.
 *
 * Output: premultiplied colour (sRGB-encoded). Single output on purpose: the height is drawn by
 * HEIGHT_FS (see there why).
 */
import { CARD_TEAR } from './cardTear';
import { FOLDS_GLSL } from './folds';
import { RIM_MOST } from '../../model/rimWander';
import { SHEET_CORNER } from './sheet';
import { COLOR, HEADER, NOISE } from './common';
import { EDGES, LEGACY_TORN_FIBRES, LIGHT_UNIFORMS, PAPER_SURFACE, PAPER_UNIFORMS, PRINT, SHEET_OPTICS } from './paper';
import { FILM_CONTACT } from '../../sticker/filmContact';
import { FOIL_PATCH_GLSL, FOIL_PATCH_MM } from '../../three/material/noise';
import { FOIL_OUT_MM } from '../../sheet/foilEdge';
import { BITS_GLSL } from '../../three/material/paperTiles';
import { IMPERF } from './imperfections';
import { RIG } from './rig';
import { TEST_SWITCHES } from '../../testSwitches';

export const PIECE_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;    // canvas px -> clip
uniform mat3 u_piece;   // texel -> canvas px
uniform vec2 u_texSize;
uniform vec2 u_quadMin; // texel rect drawn (min, max)
uniform vec2 u_quadMax;
out vec2 v_tex;
out vec2 v_canvas;
void main() {
  vec2 t = mix(u_quadMin, u_quadMax, a_unit);
  vec3 c = u_piece * vec3(t, 1.0);
  v_tex = t;
  v_canvas = c.xy;
  gl_Position = vec4((u_view * vec3(c.xy, 1.0)).xy, 0.0, 1.0);
}`;

/** Canvas-px card outline helpers (the piece program, and render/cornerKeep.ts). */
export const CARD_SDF = /* glsl */ `${SHEET_CORNER}${CARD_TEAR}
/** How far (mm) the card's cut edge lies inside its nominal rectangle. All tools share 3 noise taps. (A torn card: cardTearAt.) */
float cardDisp(vec2 c, vec2 d, int tool) {
  if (tool == 8 || tool == 4) return 0.0;
  if (tool == 1 || tool == 7) return 0.05;
  float along = d.x > d.y ? c.y : c.x;
  if (tool == 5) { float tri = abs(fract(along / 4.2) - 0.5) * 2.0; return 0.2 + 1.3 * tri; }
  vec4 nA = vnoise4(c / 9.5);            // large wander (4 independent channels)
  vec4 nB = vnoise4(c / 2.0 + 3.0);      // medium
  float nC = vnoise(c / 0.65);           // fine
  if (tool == 3) return 0.6 + 2.6 * (nA.g * 0.75 + nB.b * 0.25) + 0.5 * nB.a;
  if (tool == 6) return 0.35 + 0.9 * (nB.g * 0.6 + nA.b * 0.4) + 0.25 * nC;
  // scissors: slow wander along the side + short facets
  return 0.15 + 0.5 * vnoise(vec2(along / 30.0, 0.0)) + 0.12 * nB.r;
}
/**
 * Signed distance (mm, + inside) of the card outline (size in canvas px) at canvas px t: the cut
 * edge of the given tool, or (cut = false) the plain rounded rectangle.
 */
float cardSdfAt(vec2 t, vec2 sizePx, int tool, bool cut) {
  if (cut && u_tearA.x > 0.5) return cardTearAt(t, sizePx).r / u_pxPerMm - cornerIn(t);
  vec2 hm = sizePx * 0.5 / u_pxPerMm;
  vec2 c = t / u_pxPerMm - hm;
  vec2 d = abs(c) - hm;
  float r = 0.1; // mm: a guillotine leaves sharp corners
  vec2 dr = d + r;
  float sd = -(length(max(dr, 0.0)) + min(max(dr.x, dr.y), 0.0) - r);
  return cut ? sd - cardDisp(c, d, tool) - cornerIn(t) : sd;
}
/** Outward normal of the card rectangle at canvas px t. */
vec2 cardNormal(vec2 t, vec2 sizePx) {
  vec2 c = t - sizePx * 0.5;
  vec2 d = abs(c) - sizePx * 0.5;
  return d.x > d.y ? vec2(sign(c.x), 0.0) : vec2(0.0, sign(c.y));
}
`;

/**
 * The piece program's fragment shader. `legacyTorn` (only the identity proof, ?legacytorn=1) keeps the old torn-edge haze on top
 * of the hair field, so that with Edge fibres 0 the output is bit-identical to the baseline of before the hair field existed.
 */
const pieceFs = (legacyTorn: boolean, lean = false): string => /* glsl */ `${HEADER}${lean ? '#define PIECE_LEAN\n' : ''}
layout(location=0) out vec4 o_color;

uniform vec2 u_texSize;
uniform float u_pieceScale;   // canvas px per texel
uniform vec2 u_tilt;          // [LIGHT R-11] micro-tilt of this piece: slope added to its normal (canvas space; 0 = flat, the card)
uniform vec4 u_pieceRotV;     // texel-space direction -> canvas direction (column-major mat2)
#define u_pieceRot mat2(u_pieceRotV.xy, u_pieceRotV.zw)
uniform float u_pxPerMm;      // canvas px per mm
uniform float u_scale;        // target px per canvas px
uniform vec2 u_seedOff;       // mm
// the texel and canvas position of this fragment come from gl_FragCoord with ONE affine map (Renderer.setFragMap), not from the quad's
// interpolated varyings: the interpolation of a big quad's corners carries a rounding error that depends on the clip transform, so a view
// frame and an export tile (same pixel grid) read the fields texture at positions a few 1e-4 texel apart, and the bilinear filter's
// 8-bit weights then flip: an edge a few 1e-2 px off. Here the position is a function of the global pixel only.
uniform mat3 u_fragToTex;
uniform vec2 u_tileOrg;     // the tile's first pixel in the global pixel grid (target px)
uniform vec2 u_fragScale;   // target px per canvas px (x, y)
uniform float u_baseH;        // mm: height of the paper's underside
uniform float u_liftMm;
uniform float u_opacity;
uniform float u_card;         // 1: the background card (analytic outline, no fields / glue textures)
uniform float u_split;        // 1: the alpha of u_albedo is how much of a glossy coat is there (BuiltPiece.split)
uniform sampler2D u_albedo;   // piece albedo, or the card's background photo
uniform float u_hasImg;       // 0: no picture (plain paper colour)
uniform vec4 u_imgMap;        // texel -> albedo uv: uv = (t - xy) * zw
uniform vec4 u_marginC;       // rgb: flat margin fill of the albedo (sRGB), w = 1 if flat (0: margin shows the photo)
uniform sampler2D u_fields;
uniform sampler2D u_glue;
uniform float u_hasGlue;
uniform float u_padShow;      // foam pad under thin paper: how much the white pad lightens the spot above it (glueMap foamPadShow; 0 = off, exact)
uniform float u_hotShow;      // hot glue under thin paper: how much the clear lump darkens the spot above it (glueMap hotGlueShow; 0 = off, exact)
uniform float u_ageTint;      // aged rubber cement / foam / tape adhesive: yellow-brown tint of the glue footprint (glueMap adhesiveAgeTint; 0 = off, exact)
uniform float u_foilWarp;    // hot glue under thin metallic foil: dents and a raised bead outline with a bright edge (glueMap hotGlueFoilWarp; 0 = off, exact)
uniform float u_foilEdge;     // cut foil: how far its outline follows its creases, mm for one unit of their height (sheet/foilEdge.ts; 0 = off, exact)
uniform float u_sheetBow;         // big thin sheet glued only at points: unglued stretches puff (glueMap bigSheetBow; 0 = off, exact)
uniform float u_tornCurl;    // torn edge lifts/curls where glue is absent or wet (glueMap tornEdgeCurl; 0 = off, exact)
uniform float u_slide;       // glossy paper slid on wet glue: bright squeeze-out smear on one side (glueMap glossySlideSmear; 0 = off, exact)
uniform float u_gCurl;      // heavy glitter glue shrinks as it dries and curls thin paper toward the glitter side (glueMap glitterGlueCurl; 0 = off, exact)
uniform float u_bubble;     // pressed on wet glue: share of 15 mm cells with a low blister / crease (glueMap pressBubbleShow; 0 = off, exact)
uniform float u_feather;    // wet glue on newsprint: how far the printed ink bleeds and the paper darkens where wet (glueMap inkFeatherShow; 0 = off, exact)
uniform float u_wet;     // glue cockle factor (wetness x paper cockle), glue/glueMap.ts glueCockleFactor
uniform vec4 u_clip;          // card w, h (canvas px), on, card edge tool. Pieces: overhangs trimmed flush with the card.
                              // Card: its own cut edge (on = table shown).
uniform float u_transmit;     // 1: the sheet transmits what is below (T >= 0.18; reads u_below / u_hread)
uniform float u_seeThru;      // thin non-transmitting paper: fraction of what lies below that the blend lets through (papers.ts thinPaperSeeThrough; 0 = opaque, exact)
uniform float u_legacyTr;     // classic projects, non-transmitting translucent papers: the old alpha see-through
uniform float u_char;         // paper that burned with the card (burn/meet.ts): no cut line on its burnt edge (0 = off, exact)
uniform float u_clear;        // sticker on clear film: the albedo alpha is the ink coverage; the film shows only a ~12 % sheen where there is none (0 = off, exact)
uniform sampler2D u_below;    // read copy of the colour target (sRGB-encoded, premultiplied, opaque)
uniform sampler2D u_hread;    // read copy of the height buffer
uniform vec2 u_targetSize;
uniform float u_frostMax;     // mm
// edge fibres (render/edgeFibres.ts packEdgeFibreUniforms): short class (C, p, n, lenMed), (lenMin, lenMax, anisotropy, 0), long class,
// general (width, maxAng, zoneRate, zoneMult); u_efA = (strength K, piece seed, hair opacity, reach mm: 0 = no hairs);
// u_efB = (rim roughness mm, inside lightening, its width mm, 1 = ash flakes). K = 0 skips every term.
uniform vec4 u_efS, u_efS2, u_efL, u_efL2, u_efGen, u_efA, u_efB;
// a piece torn along a part of its outline only (a torn half fetched back from the desk): u_efRip = 1, and the hair field of a torn edge for that part
uniform float u_efRip;
uniform vec4 u_efTS, u_efTS2, u_efTL, u_efTL2, u_efTGen, u_efTA, u_efTB;
#ifndef PIECE_LEAN
uniform float u_regScale;     // print plate misregistration x this (render/thickness.ts printRegistrationScale; 1 = the base offsets, 0 = perfectly registered)
#endif
${COLOR}
${NOISE}
${FOIL_PATCH_GLSL}
${BITS_GLSL}
${PAPER_UNIFORMS}
${LIGHT_UNIFORMS}
${PAPER_SURFACE}
${FOLDS_GLSL}
${PRINT}
${EDGES}
${legacyTorn ? LEGACY_TORN_FIBRES : ''}
${IMPERF}
${RIG}
${SHEET_OPTICS}
${CARD_SDF}
#ifndef PIECE_LEAN
${FILM_CONTACT}
#endif

vec3 belowBlur(vec2 uv, float rpx, float rot) {
  vec3 s = textureLod(u_below, uv, 0.0).rgb;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rr = rpx * sqrt((fi + 0.5) / 12.0);
    float a = fi * 2.39996323 + rot;
    s += textureLod(u_below, uv + rr * vec2(cos(a), sin(a)) / u_targetSize, 0.0).rgb;
  }
  return s / 13.0;
}
vec4 albedoAt(vec2 t, float pixTex, float blurLod) {
  if (u_hasImg < 0.5) return vec4(u_base, 1.0);
  vec2 uv = (t - u_imgMap.xy) * u_imgMap.zw;
  float g = pixTex * exp2(blurLod);
  return textureGrad(u_albedo, uv, vec2(g * u_imgMap.z, 0.0), vec2(0.0, g * u_imgMap.w));
}

/** How far the cut edge of foil is out at a spot, mm: where a crease of its relief (the one below that lights it) meets it (sheet/foilEdge.ts foilOut). */
float foilRise(vec2 pmm, float pixMm) {
  mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  vec4 fP = foilPatch(pmm / ${FOIL_PATCH_MM.toFixed(1)});
  mat2 fM = mat2(fP.x, fP.y, -fP.y, fP.x);
  vec2 uv = fM * pmm / FOIL_TILE_MM + fP.zw * 4.0;
  float lod = max(0.0, log2(pixMm * 1024.0 / FOIL_TILE_MM));
  float h = 0.8 * (textureLod(u_crumple, uv, lod).a - 0.5) + 0.822 * (textureLod(u_crumple, R * uv / 1.37, lod).a - 0.5);
  return ${FOIL_OUT_MM.toFixed(2)} * tanh(6.0 * h * u_foilEdge / ${FOIL_OUT_MM.toFixed(2)});
}

void main() {
  vec2 fragG = gl_FragCoord.xy + u_tileOrg;
  vec2 v_tex = (u_fragToTex * vec3(fragG, 1.0)).xy;
  vec2 v_canvas = fragG / u_fragScale;
  float mmPerTex = u_pieceScale / u_pxPerMm;
  float pixMm = 1.0 / (u_scale * u_pxPerMm);
  float pixTex = 1.0 / (u_scale * u_pieceScale);
  float lodF = max(0.0, log2(pixTex) - 0.5);
  float stepT = max(1.0, pixTex);
  bool card = u_card > 0.5;
  bool torn = u_tool == 2;
  // the card outline: the background card's own cut edge, or the trim of pieces hanging over it.
  // Without the table (u_clip.z = 0) the card has no visible cut edge, but its plain rectangle
  // still drives the edge effects that are not the cut (aged, yellowed borders)
  bool edgeOn = u_clip.z > 0.5;
  float cardE = card || edgeOn ? cardSdfAt(v_canvas, u_clip.xy, int(u_clip.w + 0.5), edgeOn) : 1e4;
  vec4 F, gX, gY;
  vec2 nOut;
  // a torn card has the same two lines as a torn piece, in the same form
  bool lines = !card;
  if (card && edgeOn && u_tearA.x > 0.5) {
    lines = true;
    F = cardTearAt(v_canvas, u_clip.xy);
    F.r -= cornerIn(v_canvas) * u_pxPerMm;
  } else if (card) {
    F = vec4(cardE * u_pxPerMm / u_pieceScale, 0.0, 0.0, 0.0);
    gX = vec4(0.0);
    gY = vec4(0.0);
    nOut = cardNormal(v_canvas, u_clip.xy);
  } else {
    // (the two gradient taps come below the early discard: the enlarged quad of the edge fibres costs one tap away from edges)
    F = textureLod(u_fields, v_tex / u_texSize, lodF);
  }
  // a second line in G (below 0) says this stretch is torn, whatever cut the rest of the piece (a torn half fetched back
  // from the desk: build/keptPiece.ts)
  torn = torn || (!card && F.g < -0.5);
  float e = F.r * mmPerTex;
  // (wrinkled paper: the card's edge goes in and out with the folds, where it is seen. A piece's stays here: its shadow is drawn by another program
  // from the unmoved outline, and would peek out as a dark rim. 3D paper and Ray traced move the mesh itself, pieces too)
  // (since the mark 2 a piece's runs in waves too, mostly outwards: its shadow is drawn from the unmoved outline)
  if (u_foldAmt.x > 0.0 && (card ? edgeOn : u_foldMarks > 0.5) && e < 2.0) e -= foldRag((v_tex - u_texSize * 0.5) * mmPerTex, u_texSize * mmPerTex) - (card ? 0.0 : 0.6 * ragMost());
  if (u_foilEdge > 0.0 && abs(e) < 2.0) e += foilRise(v_tex * mmPerTex + u_seedOff, pixMm);
  // B < 0: the edge of a tear where the BACK skin is the missing one (build/rasterize.ts stampThin)
  float tornBack = clamp(-F.b, 0.0, 1.0);
  // (on a piece that blades cut, B < 0 is how they leaned there: cut/lean.ts leanOut)
  if (u_rimWander < 0.0) { g_rimLean = tornBack > 0.25 ? clamp((tornBack - 0.5) * ${(2 * RIM_MOST).toFixed(1)}, 0.0, ${RIM_MOST.toFixed(1)}) : 1.0; tornBack = 0.0; }
  F.b = max(F.b, 0.0);
  // overcut slits (scissor snips, knife overruns, over-tears): the lips lie against each other, so a
  // slit reads as a continuous dark hairline (the groove in B, drawn below), not as a gap. Its stamped
  // gap (build/rasterize.ts stampSlit: steep, ~1 texel wide) aliased into dashed white / dark lines
  // (cut core bands on both lips). The 8x8 texel average of the field (ec) closes the slit but keeps
  // the real outline: near the slit's mouth the cut edge follows ec (its band runs on across the mouth,
  // nothing is added outside the piece), further in the slit is plain paper. A crease (also in B) does
  // not cut the field, so its fine and coarse distances agree: untouched.
  float slitC = 0.0;
  if (F.b > 0.12 && e < 1.0) {
    float ec = textureLod(u_fields, v_tex / u_texSize, lodF + 3.0).r * mmPerTex;
    slitC = smoothstep(0.12, 0.4, F.b) * smoothstep(0.04, 0.12, ec - e);
    e = mix(e, max(e, ec + 3.0 * smoothstep(0.05, 0.4, ec)), slitC);
  }
  // reach: how far outside the cut anything is drawn (the hair field's reach, u_efA.w; 0 with Edge fibres 0 or no hairs)
  bool efEdge = !card || edgeOn;
  float efReach = efEdge ? u_efA.w : 0.0;
  bool ripped = !card && u_efRip > 0.5;
  if (ripped) efReach = max(efReach, u_efTA.w);   // (until it is known which part this is)
  ${legacyTorn ? 'float reach = max(efReach, torn ? u_tearFiber + 0.15 : 0.0) + pixMm;' : 'float reach = efReach + pixMm;'}
  if (e < -reach) discard;
  if (lines) {
    vec4 Fx = card ? cardTearAt(v_canvas + vec2(stepT, 0.0), u_clip.xy) : textureLod(u_fields, (v_tex + vec2(stepT, 0.0)) / u_texSize, lodF);
    vec4 Fy = card ? cardTearAt(v_canvas + vec2(0.0, stepT), u_clip.xy) : textureLod(u_fields, (v_tex + vec2(0.0, stepT)) / u_texSize, lodF);
    Fx.b = max(Fx.b, 0.0);
    Fy.b = max(Fy.b, 0.0);
    gX = (Fx - F) / stepT;
    gY = (Fy - F) / stepT;
    vec2 gS = vec2(gX.r, gY.r);
    nOut = -gS / max(length(gS), 1e-4);
  }
  // the share of the torn hair field: whether G marks the ripped run here and 0.6 mm to each side along the edge, so it fades in over
  // about a millimetre; a pixel farther out than the reach of its own part is not drawn
  float efW = 0.0;
  vec4 efB = u_efB;
  if (ripped) {
    vec2 along = vec2(-nOut.y, nOut.x) * (0.6 / mmPerTex);
    float ga = textureLod(u_fields, (v_tex + along) / u_texSize, lodF).g, gb = textureLod(u_fields, (v_tex - along) / u_texSize, lodF).g;
    efW = (step(F.g, -0.5) + step(ga, -0.5) + step(gb, -0.5)) / 3.0;
    efReach = efW > 0.0 ? max(u_efA.w, u_efTA.w) : u_efA.w;
    efB = mix(u_efB, u_efTB, efW);
    if (e < -(efReach + pixMm)) discard;
  }

  vec2 pmm = v_tex * mmPerTex + u_seedOff;
  float flap = clamp(F.g, 0.0, 1.0);

  // ---------------- paper surface (fibres, tooth, flecks) ----------------
  PSurf ps = paperSurf(pmm, pixMm);
  vec2 grad = ps.g;
  vec2 foldG = vec2(0.0);
  float hgt = ps.h;
  if (u_pattern.x > 0.5) {                       // laid / ribbed / linen / wire, analytic, grain space
    vec3 pt = paperPattern(ps.q, pixMm) * u_pattern.z;
    grad += grainToPmm(pt.yz);
    hgt += pt.x;
  }
  // formation / mottle / coating peel (2 taps of u_paperTex2); pf.f is also the thickness
  // modulation for the translucency / SSS work (flocs = thicker, transmit less)
  PForm pf = paperForm(ps.q, pixMm);
  // ---------------- handling & wear: shared noise, wear texture, bow / bend / dents ----------------
  // (everything that needs the wear texture is derived here, so only a few scalars stay live
  // through the long middle of main(): compile cost)
  bool imp = u_handling > 0.001;
  vec4 hn = vec4(0.5);    // 13 mm noise: r dust density, g rubbed / scratched patches, b edge wear / trace wander, a ink density
  vec3 gate = vec3(0.0);  // patches where the marks are: dust, scratches, rubbing (0 when the amount is 0: hn <= 1)
  float fp = 0.0, scr = 0.0;
  vec2 dust = vec2(0.0);  // light / dark speck cover, applied after the cut edge
  if (imp) {
    hn = vnoise4(pmm / 13.0 + 71.3);
    vec4 W = wearTex(pmm, pixMm);
    impGeom((v_tex - u_texSize * 0.5) * mmPerTex, W, grad, hgt);
    fp = fingerprint(pmm, e, pixMm);   // exactly 0 when the amount is 0
    vec3 a = vec3(u_imp.x, u_imp.y, u_imp2.x);
    gate = smoothstep(1.0 - 1.3 * a, 1.15 - 1.3 * a, hn.rgg);
    float sp = (W.r - WEAR_MID) * 2.0;
    dust = vec2(max(sp, 0.0) * 0.6, max(-sp, 0.0) * 0.5) * gate.x;
    scr = W.g * gate.y * (1.0 - flap);
  }
  float twLoc = u_Tw;     // local sheet transmittance (raised where wet glue soaked in)

  // ---------------- print model ----------------
  int pm = u_print;
  bool dyedLook = pm == 0 || pm == 7 || pm == 8;
  float blur = u_inkAbs * 0.9;
  // posterize rebuilds the picture from a smooth (~0.7 mm) version of it: flat areas, clean boundaries
#ifdef PIECE_LEAN
  float aBlur = blur;   // (posterize's smoothed picture alone would look out of focus: the stand-in stays sharp)
#else
  float aBlur = pm == 7 ? max(blur, log2(max(1.0, 0.7 / (mmPerTex * pixTex)))) : blur;
#endif
  // ink wicks along the fibres of an absorbent sheet: the edge of a printed shape wanders by up to ~0.05 mm (0 on coated stock)
  vec2 wick = pm > 1 && pm < 6 ? (vec2(ps.tooth, pf.f) - 0.5) * (0.14 * u_inkAbs / mmPerTex) : vec2(0.0);
  vec4 A = albedoAt(v_tex + wick, pixTex, aBlur);
  vec3 img = toLin(A.rgb);
  vec3 paperLin = toLin(u_base);
  vec3 col;
  vec3 inkT = vec3(1.0);  // ink transmittance of the print (light through the sheet is filtered by it)
  if (pm == 8) {
    // silhouette: the picture is not printed; plain paper cut to the subject's outline
    col = paperLin;
  } else if (pm == 0) {
    col = img;
#ifndef PIECE_LEAN
  } else if (pm == 7) {
    // lightness from a ~0.7 mm blur, colour areas from a ~1.6 mm one. The blurs must not pull the
    // margin (outside the subject mask) into the picture: a fringe of the margin colour along every
    // edge, blobs of it at narrow tips and thin parts (tree tips, an ornament's hanger loop).
    //  - flat margin fill (u_marginC.w = 1): the albedo is M + (picture - M) * mask, so the fill
    //    un-mixes exactly: picture blurred over the subject only = M + (blur(rgb) - M) / blur(mask);
    //    the sharp mask then decides subject vs margin (a crisp paper-colour margin, no fringe)
    //  - the photo itself as margin: sample from just inside the cut (unblurred in narrow tips)
    bool flatM = u_marginC.w > 0.5;
    vec2 tIn = flatM ? v_tex : v_tex - nOut * (max(0.0, 0.9 - e) / mmPerTex);
    vec4 aS = albedoAt(tIn, pixTex, blur);
    vec4 aL = albedoAt(tIn, pixTex, aBlur);
    vec4 aC = albedoAt(tIn, pixTex, aBlur + 1.2);
    vec3 sL = aL.rgb, sC = aC.rgb;
    float wL = smoothstep(0.55, 0.9, aL.a), wC = smoothstep(0.55, 0.9, aC.a);
    if (flatM) {
      vec3 M = u_marginC.rgb;
      float inS = smoothstep(0.3, 0.6, aS.a);
      sL = clamp(M + (aL.rgb - M) / max(aL.a, 0.03), 0.0, 1.0);
      sC = clamp(M + (aC.rgb - M) / max(aC.a, 0.03), 0.0, 1.0);
      wL = inS * smoothstep(0.03, 0.12, aL.a);
      wC = inS * smoothstep(0.03, 0.12, aC.a);
    }
    vec3 iL = toLin(mix(aS.rgb, sL, wL));
    vec3 iC = toLin(mix(aS.rgb, sC, wC));
    float xL;
    col = posterizeC(iL, iC, xL);
    // every colour area is its own piece of construction paper, the lighter one glued on top of the
    // darker: a hairline shadow on the darker side of each lightness step
    float fw = max(fwidth(xL), 1e-4);
    float fx = fract(xL) - 0.5;
    float lw = 0.11;
    float dMm = abs(fx) / fw * pixMm;
    float line = step(fx, 0.0) * exp(-dMm / max(lw, pixMm)) * min(1.0, lw / pixMm);
    col *= 1.0 - 0.32 * line;
#endif
  } else {
    vec3 T;
    if (pm == 1) {
      T = satur(img, 1.06);
    } else if (pm == 2) {
      T = inkjetT(img, pmm, ps.tooth, pf.f, u_inkAbs, pixMm);
#ifndef PIECE_LEAN
    } else if (pm == 5) {
      T = photocopyT(img, pmm, pixMm);
    } else {
      // screened prints: halftone (3), newsprint (4), riso (6). Misregistered plates are separate,
      // slightly offset samples of the picture.
      bool riso = pm == 6;
      bool news = pm == 4;
      vec3 i1 = img, i2 = img, i3 = img;
      {
        // plates off by about 0.03 mm (magazine, at most 0.1), 0.09 mm (newsprint, at most 0.15), 0.28 mm (riso)
        float mr = (riso ? 0.28 : news ? min(0.09 * u_regScale, 0.11) : min(0.03 * u_regScale, 0.08)) / mmPerTex;
        float bb = news ? blur + 0.5 : blur;
        i1 = toLin(albedoAt(v_tex + (riso ? vec2(mr, 0.3 * mr) : vec2(mr, -0.6 * mr)), pixTex, bb).rgb);
        i2 = toLin(albedoAt(v_tex + (riso ? vec2(-0.5 * mr, -0.8 * mr) : vec2(-0.7 * mr, 0.4 * mr)), pixTex, bb).rgb);
        if (!riso) i3 = toLin(albedoAt(v_tex + vec2(0.3 * mr, 1.1 * mr), pixTex, bb).rgb);
      }
      float cell = 25.4 / clamp(u_lpi, 20.0, news ? 85.0 : 175.0);   // (a newspaper press cannot hold a finer screen)
      // (physical dot gain only; the optical share comes from the light spread in inkT)
      T = screenT(riso, i1, i2, i3, img, pmm, cell, news ? 0.3 : 0.28 + 0.2 * u_inkAbs, news ? max(u_inkAbs, 0.75) : u_inkAbs, pixMm);
#else
    } else {
      T = pm == 5 ? vec3(luma(img)) : img;   // print modes 3-7: a plain print (the copier's already grey) until the full program is ready
#endif
    }
    // ink density drifts a little across a printed sheet (+-1-4 % on dense ink, ~13 mm patches)
    if (imp && u_imp2.z > 0.0) T = pow(max(T, vec3(1e-4)), vec3(1.0 + (hn.a - 0.5) * u_imp2.z));
    // fading with age (blue fades first)
    T = mix(T, vec3(1.0), u_aging * vec3(0.12, 0.15, 0.24));
    inkT = T;
    col = paperLin * T;
  }

  // char is no ink: what burned takes its own colour, not the print's, whose darkest black is a grey that reads as a rim drawn round the hole
  if (u_char > 0.0) col = mix(col, img, 1.0 - smoothstep(0.012, 0.035, luma(img)));

  // ---------------- paper albedo texture ----------------
  // (amplitudes include the project's paper-texture strength: Renderer.setPaper)
  // (a) fibre / dye density: flocs (formation, 2-10 mm) and felted fibre bundles (tooth, 0.2-1 mm).
  //     Kubelka-Munk: more fibre / dye per area scales K/S; a saturated dye channel moves ~d, a white
  //     one barely ((1-R)/(1+R)): the hue/saturation mottle of dyed paper and of ink on uncoated stock
  //     (a deep dye saturates the fibres: K/S swings less there, or navy mottles 5 x as much as yellow; R-05)
  // (dyed sheets and raw pulp: single fibres as well as bundles; two finer taps across each other, so that nothing looks combed)
  float grain = ps.tooth - 0.5, fine = 0.0;
  if (u_fine.y > 0.0) {
    float ft = u_fibScale * 18.0;
    vec2 fq = mat2(0.8, 0.6, -0.6, 0.8) * ps.q / ft + ps.wq * 0.3, gx = vec2(pixMm / ft, 0.0), gy = vec2(0.0, pixMm / ft);
    fine = (textureGrad(u_paperTex, fq, gx, gy).r + textureGrad(u_paperTex, vec2(-fq.y, fq.x) * 1.13 + 0.37, gx, gy).r - 1.0) * 0.7071;
    grain = mix(grain, fine * 3.0, u_fine.y);
  }
  float dens = ((pf.f - 0.5) * 2.0 * u_surfA.x + grain * 2.0 * u_surfA2.x) * (0.45 + 0.55 * smoothstep(0.0, 0.35, luma(col)));
  col = kmScale(col, exp(dens * u_mottle.x + (pf.f - 0.5) * 2.0 * u_flocDye));
  // achromatic part for white / undyed sheets (flocs: a little more opaque, lighter), and the felted
  // tooth on light sheets, where KM barely moves a near-white: albedo, so a soft, high key cannot
  // flatten it (critic paper-A/B; mean-preserving)
  col *= 1.0 + ((pf.f - 0.5) * 2.0 * u_surfA2.y + grain * 0.6 * u_surfA2.x * u_mottle.z) * u_mottle.y;   // (a dyed sheet the other way: where there is more fibre it is darker, in one hue)
  col *= u_mottle.w;
  // (b) inclusions, normalised so the sheet's average colour stays its base colour.
  //     Light: pale fibre hairs and undyed specks on top (they show the paper even over ink).
  //     Dark: dye-dense fibres, shives.
  //     Printed ink lies on top of the fibres and covers them (x the ink's transmittance): no pale
  //     hairs scratched across dark ink (critic paper-L).
  //     (a pale fibre took less dye: a paler brown on brown. Mixed with white it was a pink scratch)
  vec3 lightC = min(mix(kmScale(paperLin, 0.22), vec3(1.0), 0.12) * u_fibTint, vec3(1.0));
  if (u_warm > 0.5) {
    float ochre = ochreBit(ps.fibL, ps.fibD);
    lightC = paperBits(lightC, ps.fibL, ochre);
    ps.fibD *= 1.0 - ochre;
    col *= darkBit(ps.fibD);
  }
  col *= 1.0 + u_felt * clamp(ps.sd, -2.5, 2.5);
  float fibK = u_surfA.y * luma(inkT);
  // (undyed specks: small and round, 0.1 to 0.2 mm, at random)
  float sp = 0.0;
  if (u_fine.x > 0.0) { sp = max(0.0, vnoise(pmm / 0.11) * 0.5 + vnoise(mat2(0.8, 0.6, -0.6, 0.8) * pmm / 0.13 + 5.0) * 0.5 - 0.54); sp *= sp * (1.0 - smoothstep(0.1, 0.2, pixMm)); }
  float mL = fibK * FIBL_MEAN;
  col = max((col - mL * lightC) / (1.0 - mL), vec3(0.0));
  col = mix(col, lightC, clamp(ps.fibL * fibK + sp * 12.0 * u_fine.x, 0.0, 1.0));
  col *= mix(vec3(1.0), u_fleckTint, clamp(ps.fibD * u_surfA.z, 0.0, 1.0))
       / mix(vec3(1.0), u_fleckTint, u_surfA.z * FIBD_MEAN);
  // (c) large cloudy mottle (unbleached / recycled / handmade sheets; darkens, as before)
  if (u_surfA.w > 0.0) col *= 1.0 - smoothstep(0.45, 0.68, pf.m) * u_surfA.w * vec3(0.8, 1.0, 1.3);
  // (d) cold-press cavities: a touch darker under any light (inter-reflection), +-2.4% max
  col *= 1.0 + (ps.cell - 0.5) * min(u_surfH.w, 0.05);
  // (e) cavities of the tooth: soft light reaches the bottom of a pore less than its rim, so the relief stays readable where no
  //     lamp rakes it (PAP-12); a few tenths of a percent on smooth stock, never more than 3 %
  col *= 1.0 - clamp(ps.cav * 0.5, -0.03, 0.03) * u_amb;

  // ---------------- printed back side: show-through, and on folded-back flaps ----------------
  vec3 backT = vec3(1.0);
#ifndef PIECE_LEAN
  if (u_backPrint > 0 && (u_showThr > 0.001 || flap > 0.001)) {
    // seen through the sheet the print spreads by about the sheet's thickness (PAP-24); on a folded-back flap it is sharp
    backT = backPrintT(pmm, max(pixMm, mix(2.5 * u_thick, 0.05, flap)), u_backPrint);
    col *= mix(vec3(1.0), backT, u_showThr * (1.0 - flap));
  }
#endif

  vec3 coreC = toLin(u_coreC);   // the white core of printed paper (one call site: compile cost)
  float lostSlope = 0.0;         // crumple facets finer than a pixel (reflection blur; ENVIRONMENT fills it in)

  // ---------------- crumple / creases / crinkle ----------------
  if (u_foil > 0.0) {
    // foil: the facet field of 3D paper and Ray traced (flat facets, creases that meet in points), two sizes turned against each other
    mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
    vec4 fP = foilPatch(pmm / ${FOIL_PATCH_MM.toFixed(1)});
    mat2 fM = mat2(fP.x, fP.y, -fP.y, fP.x);
    vec2 uv = fM * pmm / FOIL_TILE_MM + fP.zw * 4.0, ux = fM * vec2(0.6 * pixMm / FOIL_TILE_MM, 0.0), uy = fM * vec2(0.0, 0.6 * pixMm / FOIL_TILE_MM);   // (0.6: keep the folds sharp)
    vec2 s1 = textureGrad(u_crumple, uv, ux, uy).rg;
    vec2 s2 = textureGrad(u_crumple, R * uv / 1.37, R * ux / 1.37, R * uy / 1.37).rg;
    s1 = (s1 * 255.0 - 128.0) / 127.0 * 4.0;
    s2 = (s2 * 255.0 - 128.0) / 127.0 * 4.0;
    grad += ((s1 * 0.8 + (s2 * R) * 0.6) * fM) * u_foil * (1.0 + u_wrinkle);
    // (the facets average darker than the flat colour, a saturated one more: this keeps each foil's mean as it was)
    col *= mix(1.34, 0.97, smoothstep(0.15, 0.4, luma(col)));  // foil gain
  } else if (u_wrinkle > 0.002 || u_crinkle > 0.0) {
    // reflattened crumple: big planar facets (2-4 cm), secondary creases, fine wrinkles; foil and
    // tissue crinkle into small facets (foil: each mirrors a different part of the room)
    // (three evaluations shared between crumple and crinkle: compile cost)
    float cell = mix(11.0, 20.0, u_stiff);
    bool crk = u_crinkle > 0.0;
    float ck = u_crinkle * (1.0 + u_metal * (0.6 + 2.5 * u_wrinkle));
    vec3 c1 = vec3(0.0);
    if (u_wrinkle > 0.002) c1 = crumple(pmm, cell, u_wrinkle * 0.5, pixMm, 0.3);
    // secondary creases of crumpled paper, or the tiny facets of a crinkled sheet
    float cell2 = crk ? mix(0.55, 0.8, u_metal) : cell * 0.42;
    float amt2 = crk ? ck * 0.12 : u_wrinkle * 0.22;
    vec3 c2 = crumple(pmm + 31.0, cell2, amt2, pixMm, 1.9);
    // fine wrinkles of crumpled paper / crinkle facets
    float cell3 = crk ? mix(1.4, 2.6, u_metal) : cell * 0.16;
    float amt3 = u_wrinkle * u_wrinkle * 0.1 + ck * mix(0.22, 0.3, u_metal);
    vec3 c3 = crumple(pmm + 7.0, cell3, amt3, pixMm, 4.1);
    // facets the pixel footprint averages away blur the reflection instead of vanishing (ENVIRONMENT)
    vec2 lf = smoothstep(vec2(0.2), vec2(0.7), pixMm / vec2(cell2, cell3));
    lostSlope = 0.7 * length(vec2(amt2, amt3) * lf);
    grad += c1.xy + c2.xy + c3.xy;
    // (crinkled foil: the crease network itself, bright ridges and dark valleys between facets)
    float cl = c1.z + (crk ? 0.0 : 0.4 * c2.z);
    // and its micro-crinkle: facets tilted one way scatter a little more of the room into the lens
    // than those tilted the other (no facet is the same flat value: plateau <= 20 % target)
    float fk = dot(c2.xy + c3.xy, vec2(0.8, -0.6)) / max(amt2 + amt3, 1e-3);
    col *= (1.0 + c3.z * 0.35 * u_metal * float(crk)) * (1.0 + 0.6 * clamp(fk, -1.0, 1.0) * u_metal * float(crk));
    // ink cracks on sharp ridges of printed paper show the white core a little
    if (!dyedLook) col = mix(col, coreC, max(cl, 0.0) * 0.12 * u_wrinkle * u_wrinkle);
    col *= 1.0 - max(-cl, 0.0) * 0.06 * u_wrinkle;
  }
  if (u_foldAmt.x > 0.0) {
    // a sheet that was crumpled and smoothed out: its folds (folds.ts), and along some of them the print is cracked or the dye loosened
    vec3 fd = folds((v_tex - u_texSize * 0.5) * mmPerTex, u_texSize * mmPerTex, pixMm);
    grad += fd.xy;
    foldG = fd.xy;
    col = mix(col, dyedLook ? min(col * 1.3 + 0.02, vec3(1.0)) : coreC, 0.55 * fd.z);
    if (u_foldMarks > 0.5) {
      vec2 size = u_texSize * mmPerTex, toL = u_L.xy * u_pieceRot;
      float across = max(length(toL), 1e-4);
      col = foldMarked(col, foldMarks(u_folds, (v_tex - u_texSize * 0.5) * mmPerTex, foldPlace(size), pixMm, toL / across, u_L.z / across, u_foldAmt.x));
    }
  }

  // ---------------- glue under the paper: streak bumps + cockle ----------------
  float matt = 0.0;
  if (u_hasGlue > 0.5) {
    vec2 uv = v_tex / u_texSize;
    // (a) the glue film telegraphs through the paper: the paper bridges it, so sample it blurred
    //     (0.35-0.9 mm by stiffness); streaks read as very low bumps, mostly in the specular
    float gs = max(stepT, mix(0.35, 0.9, u_stiff) / mmPerTex);
    float glod = max(lodF, log2(gs) - 0.5);
    float g0 = textureLod(u_glue, uv, glod).r;
    float gx = textureLod(u_glue, uv + vec2(gs / u_texSize.x, 0.0), glod).r;
    float gy = textureLod(u_glue, uv + vec2(0.0, gs / u_texSize.y), glod).r;
    float a0 = 0.005 * (1.0 - 0.8 * u_stiff);
    grad += vec2(gx - g0, gy - g0) / (gs * mmPerTex) * a0;
    hgt += g0 * a0;
    // where it got wet: glue coverage blurred over ~4 mm (damp patches, not the individual strokes)
    float wl = max(lodF, log2(4.0 / mmPerTex));
    float w0 = textureLod(u_glue, uv, wl).r;
    // a foam pad shows as a pale square through thin paper (crisp: the pad has hard cut edges, so no blur)
    if (u_padShow > 0.0) {
      float pad = textureLod(u_glue, uv, lodF).r;
      col = mix(col, max(col, vec3(0.55, 0.53, 0.48)), pad * u_padShow);
      // around each pad a flexible sheet sags toward the card: the same blurred pad map as the streak bumps above (no
      // extra texture reads: compile cost) with a much larger amplitude, up to ~0.1 mm on thin paper, none on stiff card
      float sag = 0.1 * (1.0 - u_stiff);
      vec2 sg = vec2(gx - g0, gy - g0) / (gs * mmPerTex) * sag;
      grad += sg * min(1.0, 0.1 / max(length(sg), 1e-4));
      hgt += g0 * sag;
    }
    // a hot-glue lump shows through thin paper as a slightly darker spot (R = its footprint under the paper)
    if (u_hotShow > 0.0) {
      col *= 1.0 - g0 * u_hotShow * 0.35;
    }
    // foil over hot glue: the soft sheet is pushed up over each bead in a soft bulge that the light reveals (no painted ring;
    // reuses g0/gx/gy: no new sample; u_foilWarp = 0 skips it exactly)
    if (u_foilWarp > 0.0) {
      vec2 fg = vec2(gx - g0, gy - g0) / (gs * mmPerTex) * (0.4 * u_foilWarp);
      grad += fg * min(1.0, 0.45 / max(length(fg), 1e-4));
      hgt += g0 * 0.3 * u_foilWarp;
    }
    // dried glitter glue shrinks and pulls thin paper toward the glitter side: a broad, gentle tilt rising to the glued rim
    // and a slight lift (reuses g0/gx/gy; capped slope; u_gCurl = 0 skips it exactly)
    // below 0 (pieces made from now on): the sheet's own edges and corners rise toward the thick glue, with a soft shade
    // under the turn and nothing across the sheet. The distance is read blurred (~2 mm), so no mitre fold shows at corners
    if (u_gCurl < 0.0) {
      float cl = max(lodF, log2(2.0 / mmPerTex)), cs = 3.0 / mmPerTex;
      vec3 et = vec3(textureLod(u_fields, uv, cl).r, textureLod(u_fields, uv + vec2(cs / u_texSize.x, 0.0), cl).r, textureLod(u_fields, uv + vec2(0.0, cs / u_texSize.y), cl).r) * mmPerTex;
      vec3 ct = clamp(1.0 - et / 9.0, 0.0, 1.0);
      vec3 ch = ct * ct * min(2.6, -8.0 * u_gCurl);
      grad += vec2(ch.y - ch.x, ch.z - ch.x) / 3.0;
      hgt += ch.x;
      col *= 1.0 + 2.2 * u_gCurl * ct.x * ct.x * (1.0 - ct.x);
    }
    if (u_gCurl > 0.0) {
      vec2 cu = vec2(gx - g0, gy - g0) / (gs * mmPerTex) * (4.0 * u_gCurl);
      grad += cu * min(1.0, 1.5 / max(length(cu), 1e-4));
      hgt += g0 * 5.0 * u_gCurl;
    }
    // big thin sheet glued only here and there: the unglued stretches puff up a little between the glue points. The sheet is
    // stiff over ~10 mm, so it reads the glue map blurred that far (the 0.5 mm map gave a cliff round every spot of glue and
    // along every glue stick lane: contour lines, a washboard). u_sheetBow = 0 skips it exactly
    if (u_sheetBow > 0.0) {
      float bl = wl + 1.3, bs = 5.0 / mmPerTex;
      float b0 = textureLod(u_glue, uv, bl).r;
      vec2 bw = vec2(b0 - textureLod(u_glue, uv + vec2(bs / u_texSize.x, 0.0), bl).r, b0 - textureLod(u_glue, uv + vec2(0.0, bs / u_texSize.y), bl).r);
      bw *= 0.2 * 1.6 * u_sheetBow;                 // per mm (5 mm steps) x mm of puff
      grad += bw * min(1.0, 0.12 / max(length(bw), 1e-4));
      hgt += (1.0 - b0) * 1.6 * u_sheetBow;
    }
    // torn edge lifts and curls slightly, most where no (or little) glue holds it down (reuses g0 and nOut; u_tornCurl = 0 skips it exactly)
    if (u_tornCurl > 0.0) {
      float tk = smoothstep(4.0, 0.0, e) * (1.0 - 0.5 * clamp(g0 * 2.0, 0.0, 1.0)) * u_tornCurl;
      hgt += tk * 0.4;
      grad += nOut * (tk * 0.25);
    }
    // glossy paper slid on wet glue: a bright glossy squeeze-out smear along one (per-piece) side's edge (reuses w0 and nOut;
    // u_slide = 0 skips it exactly)
    // below 0: at most a thin film of glue along that side, which dries matt on the gloss: no pale band, no tint
    if (u_slide < 0.0) {
      matt = smoothstep(0.0, 0.7, dot(nOut, normalize(vec2(sin(u_seedOff.x), cos(u_seedOff.y))))) * smoothstep(1.8, 0.4, e + 0.5 * sin(dot(pmm, vec2(0.9, 1.3)) + u_seedOff.x)) * clamp(w0 * 3.0, 0.0, 1.0) * min(1.0, -u_slide * 1.5);
      col *= 1.0 - 0.02 * matt;
    }
    if (u_slide > 0.0) {
      float sq = smoothstep(0.0, 0.7, dot(nOut, normalize(vec2(sin(u_seedOff.x), cos(u_seedOff.y))))) * smoothstep(4.0, 0.0, e) * clamp(w0 * 3.0, 0.0, 1.0) * u_slide;
      hgt += sq * 0.35;
      col *= 1.0 + sq * 2.0;
    }
    // aged rubber cement / foam / tape adhesive yellows the glue footprint (reuses g0; u_ageTint = 0 skips it exactly)
    if (u_ageTint > 0.0) {
      col *= mix(vec3(1.0), vec3(0.90, 0.74, 0.44), clamp(g0, 0.0, 1.0) * u_ageTint);
    }
    // pressed down on wet glue by a hurried hand: a few low, bent, elongated blisters and creases where air stayed under the
    // sheet (at most one per 15 mm cell; u_bubble is the share of cells: glueMap pressBubbleShow). RELIEF ONLY: the light
    // shows them, the colour never changes (references/06 cockling__torn-collage-glue-wrinkles-bubbles). 0 skips it exactly
    if (u_bubble > 0.0) {
      vec2 bq = pmm / 15.0;
      vec2 bc = floor(bq);
      vec4 bh = hash42(bc + 417.0);
      float bOn = step(hash12(bc + 91.0), u_bubble) * smoothstep(0.15, 0.4, w0);
      float ba = bh.z * 6.2831853;
      vec2 bu = vec2(cos(ba), sin(ba));
      vec2 bd = (bq - bc - (0.35 + 0.3 * bh.xy)) * 15.0;
      vec2 bl = vec2(dot(bd, bu), dot(bd, vec2(-bu.y, bu.x)));
      float bend = (bh.w - 0.5) * 0.22;                           // 1/mm: it curves
      vec2 bi = 1.0 / vec2(2.6 + 2.2 * bh.x, 0.55 + 0.75 * bh.y); // half length, half width (mm)
      float by = bl.y + bend * bl.x * bl.x + (pf.f - 0.5) * 0.5;  // and its outline is irregular
      float bk = max(0.0, 1.0 - bl.x * bl.x * bi.x * bi.x - by * by * bi.y * bi.y);
      float bAmp = (0.025 + 0.035 * bh.y) * bOn;                  // mm: a hair, slope at most ~5 deg
      vec2 bg = -4.0 * bk * bAmp * vec2(bl.x * bi.x * bi.x + 2.0 * bend * bl.x * by * bi.y * bi.y, by * bi.y * bi.y);
      hgt += bk * bk * bAmp;
      grad += bg.x * bu + bg.y * vec2(-bu.y, bu.x);
    }
    // wet glue on newsprint: the printed ink bleeds a little where it got wet (one wider sample of the print, mixed in by
    // the damp-patch coverage) and the paper darkens slightly. u_feather = 0 skips all of it exactly.
    if (u_feather > 0.0) {
      vec3 wide = toLin(albedoAt(v_tex, pixTex, blur + 3.0).rgb);
      float ratio = clamp((luma(wide) + 0.03) / (luma(img) + 0.03), 0.75, 1.3);
      float fk = clamp(w0 * 1.5, 0.0, 1.0) * min(u_feather * 2.2, 1.0);
      col *= mix(1.0, ratio, fk) * (1.0 - fk * 0.2);
    }
    // soaked glue makes a thin sheet a little clearer: soft damp patches, at most +8 % transmission
    // (the strokes themselves read as ruled bands through vellum / tissue: critic paper-C)
    twLoc = u_Tw * (1.0 + min(2.5 * w0 * u_glueT, 0.08));
    // (b) cockle: wet glue swells thin paper into random buckles (5-50 mm, no single wavelength,
    //     elongated along the grain) wherever it got wet
    if (u_wet > 0.002) {
      // how wet the sheet got, over ~14 mm: water spreads in the sheet and a buckle is stiff, so it never traces the outline of
      // a glue blob or the lanes of a glue stick (the 4 mm patch map drew both: a contour map, a washboard)
      float wc = textureLod(u_glue, uv, wl + 1.8).r;
      float amp = u_wet * 0.8;
      // ridges run ALONG the grain (glue/glueMap.ts glueCockleRidgeAngle): the sheet swells across its fibres, is held, and
      // buckles under that squeeze. ps.q is in the grain frame and the buckle field is elongated along its own x
      vec3 ch = cockleHD(ps.q, u_wet);
      ch.yz = grainToPmm(ch.yz);
      // buckles are gentle: their slope is capped at ~6 deg (critic regress-F3)
      vec2 cg = ch.yz * (wc * amp);
      grad += cg * min(1.0, 0.1 / max(length(cg), 1e-4));
      hgt += wc * ch.x * amp;
      // wet glue darkens thin, absorbent paper a touch (dried: faint mottled patches; the mottle is
      // the sheet's formation, 3-6 mm flocs, instead of an extra noise call: compile cost)
      col *= 1.0 - w0 * u_wet * 0.07 * (1.0 - u_stiff) * (0.6 + 0.8 * pf.f);
      // tide-mark: where a damp patch dried, its rim keeps a faint darker line (the dissolved size and dirt
      // collect at the edge of the wet area); only where the damp patch has an edge, thin paper only
      float tide = smoothstep(0.1, 0.3, w0) * (1.0 - smoothstep(0.3, 0.6, w0));
      col *= 1.0 - tide * u_wet * 0.05 * (1.0 - u_stiff);
    }
  }

  // ---------------- lift, creases/slits, flaps ----------------
  hgt += F.a * u_liftMm;
  grad += vec2(gX.a, gY.a) / mmPerTex * u_liftMm;
  // creases are shallow grooves (light catches one flank, the other is in shade); only the deep,
  // narrow slit gaps really darken
  float crease = clamp(F.b, 0.0, 1.0);
  grad -= vec2(gX.b, gY.b) / mmPerTex * (0.05 + 0.04 * u_thick);
  hgt -= crease * 0.03;
  col *= 1.0 - crease * crease * 0.3;
  // sheet optics (Kubelka-Munk): transmittance of the sheet + print; a transmitting sheet's own
  // reflectance over black is R0 (what is below is added back in the output)
  vec3 Tsh = kmT(col, paperLin, inkT, dyedLook);
#ifndef PIECE_LEAN
  if (u_transmit > 0.5) {
    // formation: flocs are thicker, so they transmit less and reflect more (the cloudy 5-20 mm look of
    // vellum and tissue; albedo KM alone barely moves a pale sheet: critic paper-C). Strongly mottled
    // sheets (parchment) already carry it in their albedo, which this would cancel on a dark card.
    Tsh *= 1.0 - (pf.f - 0.5) * 2.0 * min(u_surfA.x * 2.5, 0.3) * (1.0 - smoothstep(0.4, 0.7, u_surfA.x));
    col = kmR0(col, Tsh) * (1.0 - (twLoc - u_Tw) / max(1.0 - u_Tw, 0.2));
    Tsh *= twLoc / max(u_Tw, 1e-3);
  }
#endif
  if (flap > 0.001) {
    // a folded-back flap: the back layer on top of the front one (KM two-layer composite)
    // (a dyed-through sheet, u_backC.x < 0, has the same colour on its back: the piece's own, or the bare sheet under a print)
    vec3 backLin = (u_backC.x < 0.0 ? (dyedLook ? col : paperLin) : kmScale(toLin(u_backC), exp((pf.f - 0.5) * 2.0 * u_surfA.x))) * backT;
    vec3 Tb = kmT(backLin, paperLin, vec3(1.0), true);
    vec3 Rb = kmR0(backLin, Tb);
    vec3 den = max(vec3(1.0) - Rb * col, vec3(0.05));
    col = mix(col, Rb + Tb * Tb * col / den, flap);
    Tsh = mix(Tsh, Tb * Tsh / den, flap);
    hgt += flap * u_thick;
    grad += vec2(gX.g, gY.g) / mmPerTex * (u_thick * 2.0);
  }

  // ---------------- sheet-to-sheet colour (dye lot / print run; front and folded-back flaps) ----------------
  if (imp) col *= u_dyeMul;

  // ---------------- aging ----------------
  col = applyAging(col, pmm, e, u_aging, pf.m);

  // ---------------- handling marks on the face ----------------
  // (branch-free inside: every term is exactly 0 when its amount is 0; fewer blocks compile faster)
  float burn = 0.0;   // burnished: rubbed patches, graphite (a little glossier)
  if (imp) {
    float lum = luma(col);
    // rubbed patches on dark dyed paper: raised, roughened fibres scatter more light (a little
    // lighter and greyer, slightly burnished); nothing on light paper
    // (their strength grows with the amount too: a few faint patches are not yet visible rubbing)
    float rub = gate.z * (0.6 + 0.8 * ps.fibL) * (1.0 - smoothstep(0.03, 0.25, lum)) * smoothstep(0.05, 0.5, u_imp2.x);
    col = mix(col, vec3(lum), rub * 0.2) + rub * 0.008;
    // one line along the cut, by print: printed paper has the ink chipped / rubbed off in spots
    // right at the cut (0.06-0.24 mm, the white core shows); dyed paper may keep the kids' traced
    // template line (graphite catches on the tooth, a little shiny), wandering over 4-13 mm (the
    // fine wander is the formation noise: no extra noise tap)
    bool mk = u_imp3.w > 0.5;
    float w0 = dyedLook ? u_imp3.x : 0.06 + 0.18 * hn.b;
    float lineA, graph = 0.0;
    if (dyedLook) {
      // (a pencil line wanders smoothly: mostly the 13 mm noise, a little floc jitter; a jagged line
      // that dips in and out of the cut read as dark veins: critic regress-F3)
      float off = (0.88 * hn.b + 0.12 * pf.f - u_imp3.z) * u_imp3.y;
      // a drawn line has crisp edges: 1.6 x w0 wide, box-filtered over the pixel (a Gaussian of the
      // same width read as a soft grey halo / smudge band, not as pencil: real traced lines are crisp,
      // references/12 kids traced-handprint photo). Graphite only catches on the tooth tops (broken,
      // grainy, a little shiny); a felt-tip marker covers
      float hw = 0.8 * w0, p = max(pixMm, 0.02), dl = abs(e - off);
      float cov = max(0.0, min(hw, dl + 0.5 * p) - max(-hw, dl - 0.5 * p)) / p;
      graph = mk ? 0.0 : cov * mix(0.3, 1.0, smoothstep(0.25, 0.75, ps.tooth));
      lineA = u_imp2.w * (mk ? 0.75 * cov : 0.5 * graph);
    } else {
      float w = max(w0, 0.7 * pixMm);
      float d = max(e, 0.0) / w;
      lineA = exp(-d * d) * (w0 / w) * smoothstep(0.45, 0.75, hn.b * 0.4 + ps.tooth * 0.6) * min(u_imp2.y, 0.6) * 0.8 * min(1.0, u_rimWander < 0.0 ? g_rimLean : 1.0);
    }
    // (no traced line and no white core where the edge is burnt: the fire took them, and on char they read as a grey or white rim)
    if (u_char > 0.0) { float kept = smoothstep(0.03, 0.1, luma(col)); lineA *= kept; graph *= kept; }
    col = mix(col, dyedLook ? (mk ? vec3(0.012) : vec3(0.075, 0.075, 0.08)) : coreC, lineA);
    burn = rub + 0.6 * u_imp2.w * graph;
    // fingerprint oil darkens absorbent paper a touch
    col *= 1.0 - fp * 0.02 * (1.0 - min(u_gloss * 2.0, 1.0));
  }

  // ---------------- cut edge ----------------
  // dyed paper: a cut shows the same dyed fibres, exactly the sheet's colour. (Even a 2.5 % mix toward
  // white is +30 % LINEAR on a dark dye, a +8-13 % sRGB rim on both sides of every cut: critic paper-E;
  // real cut construction paper shows no light rim, references/08 construction-paper photos.)
  // A tear pulls fibres apart and shows a lighter fibrous band (dark paper stays darkish)
  vec3 coreLin = dyedLook ? col : coreC * (1.0 - u_aging * 0.15 * vec3(0.0, 0.1, 0.25));
  float alpha = 1.0, bevel = 0.0, sheen = 0.0, lip = 0.0;
  vec2 nOutC = u_pieceRot * nOut;
  // the wall shows only where it faces the camera (which stands over the card's middle): at most tan(20 deg) at a corner
  float wallT = max(dot(nOutC, u_cam.xy - v_canvas / u_pxPerMm), 0.0) / u_cam.z;
  // torn core band / burned char: at most ~0.25 x the local half-width, so narrow strips and letter
  // strokes never turn entirely white / black. Half-width from up to 3 taps along the inward normal:
  // the SDF is 1-Lipschitz, so it equals the probe depth until the probe crosses the medial axis; the
  // first tap that falls short gives w = (sdf + depth) / 2 (exact for parallel sides). No tap short
  // (w > ~7.5 mm, the fields' clamp is >= 8 mm): no limit. The limit relaxes smoothly from w = 5 mm.
  float bandMax = 1e3;
  if (!card && (torn || u_tool == 3) && e < 3.0) {
    vec3 t = max(vec3(1.5, 3.5, 7.5), e + 0.3);
    vec2 dir = nOut / (mmPerTex * u_texSize);
    vec3 s = vec3(textureLod(u_fields, v_tex / u_texSize - dir * (t.x - e), lodF).r,
                  textureLod(u_fields, v_tex / u_texSize - dir * (t.y - e), lodF).r,
                  textureLod(u_fields, v_tex / u_texSize - dir * (t.z - e), lodF).r) * mmPerTex;
    bvec3 fell = lessThan(s, t - 0.12 * (t - e) - 0.05);   // crossed the medial axis before this tap
    vec3 w3 = 0.5 * (max(s, -t) + t);
    float w = fell.x ? w3.x : (fell.y ? w3.y : (fell.z ? w3.z : 1e3));
    bandMax = 0.25 * max(w, 0.0) + 12.0 * smoothstep(5.0, 7.5, w);
  }
  // edge fibres: the cut line itself is displaced by a hashed micro-roughness (the alpha ramp and the core band only: the
  // signed-distance field the shadow and glue passes read is untouched), and a thin band just inside the cut is a little
  // lighter where it faces a lamp (below, with the lit wall). Both are 0 with Edge fibres 0: eC is then exactly e.
  float eC = e;
  // a torn piece's second line rides in G, below 0 (build/rasterize.ts TORN_LINE_BIAS); no other piece has G < 0
  float frontE = torn && F.g < -0.5 ? (F.g + 24.0) * mmPerTex : 1e3;
  // where the back skin came away the print runs to the outline (no core band); between the two lines only the front skin is
  // left: from about half the sheet to a third of it at the rim, so it lies lower, curls a little and lets what is below through
  float thinS = 0.0;
  if (tornBack > 0.0 && frontE < 1e2) {
    // (the sheet thins out over 1.3 mm, from 0.6 mm inside the line where the back skin ends: a wedge, not a step)
    float s = clamp((0.6 - frontE) / 1.3, 0.0, 1.0);
    float thin = tornBack * s * s * (3.0 - 2.0 * s);
    vec2 gF = vec2(gX.g, gY.g);
    float curl = 0.3 * smoothstep(0.35, 0.75, pf.f);
    grad += gF * (tornBack * u_thick * 2.8 * s * (1.0 - s) - thin * s * curl);
    hgt -= thin * 0.6 * u_thick;
    // share of the sheet that is left (at the rim at most ~0.06 mm of fibres), and by how much a scatterer that thin transmits more
    float share = mix(1.0, min(0.3, 0.06 / u_thick), thin);
    float rT = 1.0 / mix(share, 1.0, u_Tw);
    // in and out again; x 5: light bounces between the strip and what is below, and reaches it from the side of the rim
    float Tl = mix(u_Tw, luma(Tsh), 0.3) * rT;
    thinS = thin * min(Tl * Tl * 5.0, 0.4) * (1.0 - step(0.5, u_transmit));
#ifndef PIECE_LEAN
    if (u_transmit > 0.5) {
      col *= (1.0 - u_Tw * rT) / max(1.0 - u_Tw, 0.05);   // what goes through is not reflected
      Tsh *= rT;
    }
#endif
    coreLin = mix(coreLin, col, 0.85 * tornBack);
    frontE += 60.0 * tornBack;
  }
  // dyed paper: the torn rim is the same colour, a little lighter and duller because loose fibres scatter the light (measured on a
  // real photo of torn dyed paper: 10 to 25 sRGB levels), strongest at the outline and gone where the skin ends: no line there
  // (the loose fibres of a strip without its back skin are the paper's own, thin and light, with a little of the ink on them)
  vec3 looseLin = tornBack > 0.0 && !dyedLook ? mix(coreC, col, 0.35 * tornBack) : coreLin;
  if (dyedLook && torn) {
    float lc = luma(col), k = mix(0.45, 1.0, smoothstep(0.0, 0.2, lc)) * (1.0 - tornBack);
    vec3 dull = mix(col, vec3(lc), 0.12);
    float rim = frontE < 1e2 ? clamp(-frontE / max(e - frontE, 0.05), 0.0, 1.0) : 1.0;
    coreLin = mix(col, mix(dull, vec3(1.0), 0.05), rim * k);
    looseLin = mix(col, mix(dull, vec3(1.0), 0.09), k);
  }
  if (efEdge && efB.x > 0.0 && e < 0.5) eC = e + edgeRim(pmm + nOut * e, u_efA.y, efB.x);
  g_fireAt = v_canvas / u_pxPerMm;
  if (!card || edgeOn) cutEdge(torn ? 2 : u_tool, eC, pmm, nOut, pixMm, ps.tooth, coreLin, bandMax, frontE, dyedLook ? 1.0 : 0.0, wallT, col, alpha, grad, hgt, bevel, sheen, lip);
  // the closed slit itself, fading towards its tip with B: a cut is a dark hairline (the shadow between
  // the lips); an over-tear shows its fibrous light core with the dark hairline in the middle
  float slitL = slitC * smoothstep(0.45, 0.9, F.b);
  col = torn ? mix(col, coreLin, 0.6 * slitL) * (1.0 - 0.35 * slitL * slitL) : col * (1.0 - 0.6 * slitL);
  float geomA = alpha;
  float fibA = 0.0;
  ${legacyTorn ? 'if (torn) fibA = tornFibres(e, pmm, nOut, pixMm) * (1.0 - alpha);' : ''}
  // the hair field: only where a hair can be: outside the cut up to the reach (and the anti-aliased ramp), and on a tear also over
  // the printed skin beside the core band, where the fibres of the core stand out as well (one call site for both: compile cost)
  bool efIn = e >= pixMm;
  if (efReach > 0.0 && (!efIn || (frontE > -pixMm && frontE < min(efReach, 22.0 * mmPerTex)))) {
    // efN points from the core over the skin (inside) or off the sheet (outside); efD = distance from the root along it
    vec2 efN = efIn ? vec2(gX.g, gY.g) / max(length(vec2(gX.g, gY.g)), 1e-4) : nOut;
    float efD = efIn ? frontE : -e;
    vec2 efTng = vec2(-efN.y, efN.x);
    // (the edge's own field, or on a ripped run the torn one, each fading towards where the other takes over: one call site, no loop)
    bool rip = efW > 0.5;
    float efLg = efGrain(efTng.x, efTng.y, u_grainV.x, u_grainV.y, rip ? u_efTL2.z : u_efL2.z);
    float efCov = edgeHairs(pmm - efN * efD + (efIn ? 37.3 : 0.0), efTng, max(efD, 0.0), rip ? u_efTS : u_efS, rip ? u_efTS2 : u_efS2,
      rip ? u_efTL : u_efL, rip ? u_efTL2 : u_efL2, rip ? u_efTGen : u_efGen, efLg, pixMm, u_efA.y) * (rip ? u_efTA.z : u_efA.z) * (rip ? efW : 1.0 - efW);
    // (inside they lie on the paper: part of its colour, lit with it) a see-through sheet's fibres are see-through
    // (its own hairs, not the outer ones run through; fewer show where the core is only a thread)
    if (efIn) col = mix(col, looseLin, efCov * (dyedLook ? 0.4 : 0.85) * smoothstep(0.02, 0.3, e - frontE));
    else fibA = max(fibA, efCov * (1.0 - alpha) * (0.6 + 0.4 * (1.0 - u_Tw)));
  }
  // ---------------- dust, lint, dirt specks (lie on top of everything) ----------------
  // (unconditional: with handling 0 both factors are exactly 0, so col is unchanged bit for bit)
  // light specks lift the local colour a little (lint is semi-transparent): no white stars on dark card
  col = mix(col, col * 1.2 + 0.006, dust.x);
  col *= 1.0 - dust.y;

  // ---------------- normal & lighting ----------------
  vec2 gC = u_pieceRot * grad + u_tilt;                             // [LIGHT R-11]
  vec3 N = normalize(vec3(-gC, 1.0));
  N = normalize(N + vec3(nOutC * bevel, 0.0));
  float hTop = u_baseH + u_thick + hgt;
  vec3 P = vec3(v_canvas / u_pxPerMm, hTop);
  float gloss = u_gloss * (1.0 - flap * 0.85) * (1.0 - 0.6 * matt);
  // (a coat that split: no gloss where the bare paper shows. build/worn.ts)
  if (u_split > 0.5) gloss *= 1.0 - 0.95 * (1.0 - A.a) * (1.0 - flap);
  gloss *= 1.0 + (pf.f - 0.5) * 2.0 * u_surfA2.z;                   // coated stock: gloss mottle follows formation
  gloss = max(gloss, sheen * 0.25);
  // coating orange peel / pebble tilts only the specular normal; peel finer than a pixel widens the
  // lobe instead (Toksvig-like), so nothing shimmers when zooming
  float pk = u_surfA2.w * (1.0 - flap);
  vec3 Ns = normalize(N - vec3(u_pieceRot * pf.peel * (pk * pf.peelVis), 0.0));
  float rough = sqrt(u_rough * u_rough + 19.4 * pk * pk * (1.0 - pf.peelVis));
  // handling marks in the specular (unconditional: with handling 0, scr = fp = burn = 0 and every
  // line below leaves gloss, rough and lit unchanged bit for bit; no branch merges before shade()):
  // micro-scratches (scr: coverage, from the wear texture above) roughen the coating along each
  // groove; fingerprint oil blurs the reflection (and gives matte paper a faint sheen); rubbed /
  // graphite areas are a little burnished
  rough = mix(rough, max(rough, 0.6), min(scr * 1.5, 1.0) * 0.6);
  rough = mix(rough, max(rough, 0.32), fp);
  gloss = mix(gloss, max(gloss * 0.8, 0.06), fp) + burn * 0.04;
  // a groove scatters the lamp sideways into the camera when it runs across the light direction
  // (most scratches follow one swipe direction: u_bow.w, imperfections.ts scratchGlint); oil adds
  // a faint haze on glossy paper
  vec3 impSpec = u_Lcol * u_int * u_lnorm * mix(vec3(1.0), clamp(col * 2.0, 0.0, 1.0), u_metal) * gloss
               * (scr * u_bow.w * 0.12 + fp * 0.01);
  // diffuse light sees the relief smoothed by the sheet's lateral light diffusion (u_surfHd = MTF x u_surfH)
  vec2 gCd = u_pieceRot * (grad + ps.gd - ps.g) + u_tilt;           // [LIGHT R-11]
  vec3 Nd = normalize(normalize(vec3(-gCd, 1.0)) + vec3(nOutC * bevel, 0.0));
  float backW = clamp(0.35 + F.a * u_liftMm / 0.8, 0.0, 1.0) * (1.0 - flap);   // lifted / curled parts get light through the back
  Rig rg;
  vec3 lit = shadePaper(col, N, Nd, Ns, P, gloss, rough, u_metal * (1.0 - flap), lostSlope, Tsh, backW, nOutC, u_sssWrap, rg);
  // clear film (u_clear): the highlight is recovered here (shadePaper's lit = diffuse part + spec) so it can stay at full strength
  // while the base colour fades to the see-through film; the unlit-by-fade part is added back at the output
  vec3 clearHi = vec3(0.0);
  if (u_clear > 0.0) clearHi = max(lit - (col * rg.diff + Tsh * rg.back * backW) * (1.0 - u_metal * (1.0 - flap) * 0.88) * (1.0 - 0.04 * gloss), vec3(0.0)) + impSpec;
  lit += impSpec;
  // (crumpled white paper stays as white as flat: what faces the lamp is a little brighter, and the whole makes up for what its slopes lose)
  if (u_foldAmt.x > 0.0) {
    float toward = dot(-(u_pieceRot * foldG), u_L.xy / max(length(u_L.xy), 1e-4));
    lit *= 1.0 + 0.12 * u_foldAmt.x + 0.12 * clamp(toward, 0.0, 1.0);
  }
  // the cut wall (R-08): the sheet's core seen edge-on, LIT: bright toward a lamp (at most 1.25 x an open sheet: a photo of
  // white cards measures that), a little sky light elsewhere and never brighter there than the face beside it. Dyed paper
  // shows its own fibres edge-on: a shade paler and greyer (Neuman 2011), so a coloured sheet has no white outline.
  // the band just inside the cut (edge fibres: nap raised by the blade) also lights up on the lamp's side only
  // (u_rimWander -2: white inside, whatever its print mode says: model/paperSides.ts)
  bool dyedWall = dyedLook && u_rimWander > -1.5;
  vec3 wallC = dyedWall ? mix(col, vec3(luma(col)), 0.15) * 0.96 + 0.015 : coreC;
  float side = clamp(luma(rg.rim) / max(luma(rg.eflat), 1e-3), 0.0, 1.0);
  float nap = efEdge ? efB.y * (1.0 - smoothstep(0.0, max(efB.z, 1e-3), eC)) : 0.0;
  lit *= 1.0 + nap * side;
  // (a squeezed lip is round, not a wall: on the lamp's side part of it still looks up, so it is about as light as the face. On printed paper
  // that part still carries its ink: only the wall below it is white)
  vec3 wallL = min(wallC * min(rg.rim * 1.2 + rg.eflat * (dyedWall ? 0.3 + 0.35 * smoothstep(0.0, 0.3, side) : 0.3), rg.eflat * 1.25), mix(lit * 0.92, vec3(8.0), side));
  lit = mix(lit, wallL, lip * (1.0 - flap));
  // the cut lip of a clear film keeps its highlight where the base colour fades to see-through
  if (u_clear > 0.0) clearHi += rg.rim * (bevel * 0.1 * (dyedLook ? 1.0 - smoothstep(0.0, 0.08, luma(col)) : 1.0 - luma(col) * 0.7) * (1.0 - flap));
  // edge glow: light entering the cut wall facing a lamp scatters inside the sheet and leaves near the edge
  if (u_edgeGlow > 0.0 && (!card || edgeOn)) {
    float rG = 0.5 * u_thick + u_sssMm;
    float wG = max(rG, pixMm);
    float band = exp(-max(e, 0.0) / wG) * (rG / wG) * geomA * (1.0 - flap);
    vec3 gc = dyedLook ? col : toLin(u_coreC) * sqrt(clamp(inkT, 0.0, 1.0));
    lit += rg.rim * (u_edgeGlow * band) * gc;
  }
#ifndef PIECE_LEAN
  if (u_sparkle > 0.0) {
    // glitter: tiny cut flakes (two offset, rotated grids so no lattice shows), each a tilted mirror:
    // most are dark-ish or tinted, a few glint hard
    float fs = max(0.32, pixMm * 1.1);
    vec2 qa = mat2(0.866, 0.5, -0.5, 0.866) * pmm / fs;
    vec2 qb = mat2(0.276, -0.961, 0.961, 0.276) * pmm / (fs * 0.83) + 0.5;
    vec4 ha = hash42(floor(qa) + 13.0), hb = hash42(floor(qb) + 71.0);
    bool useB = hb.w > ha.w;
    vec4 h = useB ? hb : ha;
    vec2 fq = useB ? fract(qb) : fract(qa);
    vec3 fn = normalize(N + vec3((h.xy - 0.5) * 1.4, 0.0));
    vec3 V = normalize(u_cam - P);
    float edgeF = smoothstep(0.0, 0.1, min(min(fq.x, 1.0 - fq.x), min(fq.y, 1.0 - fq.y)));
    vec3 flakeC = clamp(col * 2.2, 0.0, 1.0);
    lit *= 0.55 + 0.8 * h.w * h.w;
    if (u_envOn > 0.5) {
      // baked room: each flake mirrors a small patch of the room (lamps, windows, tree lights)
      float fsig = (0.007 + 0.2 * smoothstep(0.25, 0.8, pixMm)) * (0.6 + 0.8 * h.z);
      vec3 envF = u_envM * envSample(reflect(-V, fn), fsig);
      vec3 tint = mix(flakeC, vec3(1.0), smoothstep(1.5, 6.0, luma(envF)) * 0.6);
      lit += tint * min(envF * 0.85, vec3(6.0)) * edgeF * u_sparkle * (1.0 - flap) * u_envGain;
    } else {
      vec3 H = normalize(u_L + V);
      float sp = pow(max(dot(fn, H), 0.0), 120.0 + 400.0 * h.z);
      vec3 tint = mix(flakeC, vec3(1.0), smoothstep(0.6, 1.0, sp) * 0.6);
      lit += tint * min(sp * 9.0, 6.0) * u_int * edgeF * u_sparkle * (1.0 - flap) * u_lnorm;
    }
  }
#endif
  if (fibA > 0.0) {
    vec3 fibCol = (efB.w > 0.5 ? vec3(0.3) : dyedLook ? mix(looseLin, vec3(0.9), torn ? 0.1 : 0.3) : looseLin * 0.96) * rg.eflat * mix(mix(0.5, 0.85, tornBack), 1.0, side);  // (on a wall away from the light they stand in the sheet's own shadow)
    fibA *= 1.0 - 0.45 * tornBack;   // half see-through, and never darker than the piece
    fibCol = mix(fibCol, max(fibCol, lit), tornBack);
    float outA = alpha + fibA;
    lit = (lit * alpha + fibCol * fibA) / max(outA, 1e-4);
    alpha = outA;
  }

  if (!card && u_clip.z > 0.5) {
    float cm = clamp(cardE / pixMm + 0.5, 0.0, 1.0);
    alpha *= cm;
    geomA *= cm;
  }
  // ---------------- output ----------------
  // u_seeThru: the cheap see-through of thin office / magazine / wrapping paper: the fixed-function blend (ONE, ONE_MINUS_SRC_ALPHA)
  // keeps this fraction of the framebuffer below (no read copy, no blur, no apron); exactly x 1.0 when 0
  float aOut = clamp(alpha * u_opacity * (1.0 - u_legacyTr * 0.82 * (1.0 - flap * 0.5)) * (1.0 - max(u_seeThru, thinS)), 0.0, 1.0);
  float aFull = aOut;
  float glint = 0.0;
  vec4 film = vec4(0.12, 0.0, 0.0, 0.0);   // clear film: strength without ink, deeper colour, relief light and shade (sticker/filmContact.ts)
#ifndef PIECE_LEAN
  if (u_clear > 0.0) film = filmContact(v_canvas / u_pxPerMm, pixMm, glint);
#endif
  if (u_clear > 0.0) aOut *= mix(film.x, 1.0, A.a);   // clear film: the BASE colour is opaque where inked; highlights are added back below
#ifndef PIECE_LEAN
  if (u_transmit > 0.5) {
    // what is below shows through the sheet: diffused by it (more when it sits higher above), filtered
    // by the sheet + print (Tsh) on the way in when it lies on it, and by Tsh again on the way out;
    // inter-reflection between the sheet and the surface below (den)
    vec2 fuv = gl_FragCoord.xy / u_targetSize;
    vec4 hbr = textureLod(u_hread, fuv, 0.0);
    float gap = clamp(u_baseH + F.a * u_liftMm - hbr.r / max(hbr.a, 1e-3), 0.0, 20.0);
    float gT = smoothstep(0.1, 1.2, gap);
    float rpx = min(u_frostMax, 1.2 * u_thick + 0.3 * gap) * u_pxPerMm * u_scale;
    vec3 below;
    if (u_Tw < 0.25 || rpx < 1.25) {
      below = toLin(textureLod(u_below, fuv, 0.0).rgb);
    } else {
      vec2 cp = floor(v_canvas * u_scale);   // canvas-anchored IGN rotation: identical in export tiles
      float rot = 6.2831853 * fract(52.9829189 * fract(dot(cp, vec2(0.06711056, 0.00583715))));
      below = toLin(belowBlur(fuv, rpx, rot));
    }
    vec3 Tin = mix(Tsh, vec3(1.0), gT);
    vec3 den = max(vec3(1.0) - col * min(below, vec3(1.0)) * (1.0 - gT), vec3(0.05));
    lit += Tsh * Tin * backT * below / den;
  }
#endif
  vec3 hiAdd = u_clear > 0.0 ? toSrgb(clearHi) * (aFull - aOut) : vec3(0.0);   // the film's glints do not fade with the ink (premultiplied: extra light, alpha unchanged)
  if (aOut < 0.002 && max(hiAdd.r, max(hiAdd.g, hiAdd.b)) < 0.002) discard;
  vec3 srgb = toSrgb(lit);
  // (alpha without colour darkens what is below: the deeper colour where the film is wetted out)
  vec3 ink = srgb * aOut;
  float cover = aOut;
  // clear film: its bends and pockets brighten or darken what is seen through it (ink or the paper below), keeping its
  // colour; only a glint where a bend mirrors the lamp is white
  if (u_clear > 0.0) {
    vec3 seen = ink + textureLod(u_below, gl_FragCoord.xy / u_targetSize, 0.0).rgb * (1.0 - aOut);
    ink = ink * (1.0 - film.w * aFull) + (seen * film.z + vec3(glint)) * aFull;
    cover += (film.y * (1.0 - A.a) + film.w) * aFull * (1.0 - aOut);
  }
  o_color = vec4(ink + hiAdd, cover);
}`;

/** The FULL program: every feature (all print modes, back-side print, glitter sparkle, transmitting sheets). */
export const PIECE_FS = pieceFs(false);
/**
 * The LEAN program (#define PIECE_LEAN): the same source with the rare feature blocks left out (print modes 3-7: halftone,
 * newsprint, photocopy, riso, posterize; the printed back side; glitter sparkle; transmitting sheets). It is the first-frame program
 * (shorter cold compile: NFR-089 / NFR-090). Renderer.pieceProgram() sends a piece to PIECE_FS exactly when it needs one of the
 * left-out blocks (piecePathNeedsFull), so the output is the same as the full program's, bit for bit.
 */
export const PIECE_FS_LEAN = pieceFs(false, true);
/** Pieces that need a feature the lean program lacks (the Renderer mirrors the shader's guards: print id, u_backPrint, u_sparkle, u_transmit). */
export const piecePathNeedsFull = (a: { printId: number; backPrint: number; sparkle: number; transmit: boolean; clear?: boolean }): boolean =>
  (a.printId >= 3 && a.printId <= 7) || a.backPrint > 0 || a.sparkle > 0 || a.transmit || a.clear === true;
/** The identity proof's program: the shipped one plus the old torn haze (?legacytorn=1 only; see pieceFs). */
export const PIECE_FS_LEGACY_TORN = pieceFs(true);
/** True when the page was opened with ?legacytorn=1 (tests/fibres/identity-off.mjs). Evaluated once, at module load. */
export const legacyTornRequested = (): boolean => TEST_SWITCHES && typeof location !== 'undefined' && /[?&]legacytorn=1(&|$)/.test(location.search);

/**
 * Height of a piece (mm above the table, premultiplied by coverage) into the accumulation target's
 * height attachment, bound as the ONLY colour attachment of its own framebuffer.
 *
 * Why a separate (tiny) program instead of a second output of PIECE_FS: ANGLE/D3D11 compiles a
 * program's pixel shader at link time for a single render target only; the first draw with two
 * enabled draw buffers recompiles the whole pixel shader synchronously on the GPU thread (~3 s for
 * the piece shader on a cold cache), stalling the first frame. The height consumers (shadows,
 * translucent papers, the scanner depth of field, tape draping) only need the coarse shape:
 * the cut outline from the fields SDF, lift, folded flaps and creases.
 */
export const HEIGHT_FS = /* glsl */ `${HEADER}
in vec2 v_tex;
in vec2 v_canvas;
out vec4 o;
uniform vec2 u_texSize;
uniform float u_pieceScale;
uniform float u_pxPerMm;
uniform float u_scale;
uniform float u_baseH;
uniform float u_liftMm;
uniform float u_thick;
uniform sampler2D u_fields;
uniform vec4 u_clip;          // card w, h (canvas px), on: pieces are trimmed at the card edge
${SHEET_CORNER}${CARD_TEAR}
void main() {
  float mmPerTex = u_pieceScale / u_pxPerMm;
  float pixMm = 1.0 / (u_scale * u_pxPerMm);
  float pixTex = 1.0 / (u_scale * u_pieceScale);
  vec4 F = textureLod(u_fields, v_tex / u_texSize, max(0.0, log2(pixTex) - 0.5));
  float a = clamp(F.r * mmPerTex / pixMm + 0.5, 0.0, 1.0);
  if (u_clip.z > 0.5) {
    vec2 c = min(v_canvas, u_clip.xy - v_canvas) / u_pxPerMm;
    float in_ = u_tearA.x > 1.5 ? cardTearAt(v_canvas, u_clip.xy).r / u_pxPerMm : min(c.x, c.y);
    a *= clamp((in_ - cornerIn(v_canvas)) / pixMm + 0.5, 0.0, 1.0);
  }
  if (a < 0.002) discard;
  float flap = clamp(F.g, 0.0, 1.0);
  float h = u_baseH + u_thick * (1.0 + flap) + F.a * u_liftMm - clamp(F.b, 0.0, 1.0) * 0.03;
  // the strip of a tear where the back skin is gone is half as thick: its shadow is thinner too
  if (F.g < -0.5) h -= 0.6 * u_thick * clamp(-F.b, 0.0, 1.0) * smoothstep(-0.6, 0.7, -(F.g + 24.0) * mmPerTex);
  o = vec4(h * a, a, a, a);   // [LIGHT] G, B: how much of the two shadow lamps reaches this new surface (all of it; see shadow.ts)
}`;
