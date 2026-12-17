/**
 * Paper piece shader (the heart of the realism). ONE program draws the background card (u_card = 1:
 * analytic outline instead of a fields texture, background photo as albedo), every piece, and the
 * translucent papers that diffuse what is below them (u_frost = 1). OWNER: renderer agent.
 *
 * Why one program: on Windows (ANGLE -> D3D11) each program variant of this shader costs seconds of
 * HLSL compilation on a cold shader cache, and the variants only differed by a few cheap uniform
 * branches. See common.ts for the compile-cost rules.
 *
 * Output: premultiplied colour (sRGB-encoded). Single output on purpose: the height is drawn by
 * HEIGHT_FS (see there why).
 */
import { COLOR, HEADER, NOISE } from './common';
import { EDGES, LIGHTING, LIGHT_UNIFORMS, PAPER_SURFACE, PAPER_UNIFORMS, PRINT } from './paper';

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

/** Canvas-px card outline helpers (shared with nothing else, kept here for the piece program). */
const CARD_SDF = /* glsl */ `
/** How far (mm) the card's cut edge lies inside its nominal rectangle. All tools share 3 noise taps. */
float cardDisp(vec2 c, vec2 d, int tool) {
  if (tool == 8 || tool == 4) return 0.0;
  if (tool == 1 || tool == 7) return 0.05;
  float along = d.x > d.y ? c.y : c.x;
  if (tool == 5) { float tri = abs(fract(along / 4.2) - 0.5) * 2.0; return 0.2 + 1.3 * tri; }
  vec4 nA = vnoise4(c / 9.5);            // large wander (4 independent channels)
  vec4 nB = vnoise4(c / 2.0 + 3.0);      // medium
  float nC = vnoise(c / 0.65);           // fine
  if (tool == 2) return 0.25 + 1.5 * (nA.r * 0.7 + nB.g * 0.3) + 0.6 * nB.r + 0.25 * nC;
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
  vec2 hm = sizePx * 0.5 / u_pxPerMm;
  vec2 c = t / u_pxPerMm - hm;
  vec2 d = abs(c) - hm;
  float r = 0.6;
  vec2 dr = d + r;
  float sd = -(length(max(dr, 0.0)) + min(max(dr.x, dr.y), 0.0) - r);
  return cut ? sd - cardDisp(c, d, tool) : sd;
}
/** Outward normal of the card rectangle at canvas px t. */
vec2 cardNormal(vec2 t, vec2 sizePx) {
  vec2 c = t - sizePx * 0.5;
  vec2 d = abs(c) - sizePx * 0.5;
  return d.x > d.y ? vec2(sign(c.x), 0.0) : vec2(0.0, sign(c.y));
}
`;

export const PIECE_FS = /* glsl */ `${HEADER}
in vec2 v_tex;
in vec2 v_canvas;
layout(location=0) out vec4 o_color;

uniform vec2 u_texSize;
uniform float u_pieceScale;   // canvas px per texel
uniform vec4 u_pieceRotV;     // texel-space direction -> canvas direction (column-major mat2)
#define u_pieceRot mat2(u_pieceRotV.xy, u_pieceRotV.zw)
uniform float u_pxPerMm;      // canvas px per mm
uniform float u_scale;        // target px per canvas px
uniform vec2 u_seedOff;       // mm
uniform float u_baseH;        // mm: height of the paper's underside
uniform float u_liftMm;
uniform float u_opacity;
uniform float u_card;         // 1: the background card (analytic outline, no fields / glue textures)
uniform sampler2D u_albedo;   // piece albedo, or the card's background photo
uniform float u_hasImg;       // 0: no picture (plain paper colour)
uniform vec4 u_imgMap;        // texel -> albedo uv: uv = (t - xy) * zw
uniform vec4 u_marginC;       // rgb: flat margin fill of the albedo (sRGB), w = 1 if flat (0: margin shows the photo)
uniform sampler2D u_fields;
uniform sampler2D u_glue;
uniform float u_hasGlue;
uniform float u_wet;          // glue cockle factor (wetness x paper cockle), glue/glueMap.ts glueCockleFactor
uniform vec4 u_clip;          // card w, h (canvas px), on, card edge tool. Pieces: overhangs trimmed flush with the card.
                              // Card: its own cut edge (on = table shown).
uniform float u_frost;        // 1: translucent paper diffusing what is below (reads u_below / u_hread)
uniform sampler2D u_below;    // read copy of the colour target (sRGB-encoded, premultiplied, opaque)
uniform sampler2D u_hread;    // read copy of the height buffer
uniform vec2 u_targetSize;
uniform float u_frostMax;     // mm
${COLOR}
${NOISE}
${PAPER_UNIFORMS}
${LIGHT_UNIFORMS}
${PAPER_SURFACE}
${PRINT}
${EDGES}
${LIGHTING}
${CARD_SDF}

vec3 belowBlur(vec2 uv, float rpx) {
  vec3 s = textureLod(u_below, uv, 0.0).rgb;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rr = rpx * sqrt((fi + 0.5) / 12.0);
    float a = fi * 2.39996323 + 1.3;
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

void main() {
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
  if (card) {
    F = vec4(cardE * u_pxPerMm / u_pieceScale, 0.0, 0.0, 0.0);
    gX = vec4(0.0);
    gY = vec4(0.0);
    nOut = cardNormal(v_canvas, u_clip.xy);
  } else {
    F = textureLod(u_fields, v_tex / u_texSize, lodF);
    vec4 Fx = textureLod(u_fields, (v_tex + vec2(stepT, 0.0)) / u_texSize, lodF);
    vec4 Fy = textureLod(u_fields, (v_tex + vec2(0.0, stepT)) / u_texSize, lodF);
    gX = (Fx - F) / stepT;
    gY = (Fy - F) / stepT;
    vec2 gS = vec2(gX.r, gY.r);
    nOut = -gS / max(length(gS), 1e-4);
  }
  float e = F.r * mmPerTex;
  float reach = (torn ? u_tearFiber + 0.15 : 0.0) + pixMm;
  if (e < -reach) discard;

  vec2 pmm = v_tex * mmPerTex + u_seedOff;
  float stepMm = stepT * mmPerTex;
  float flap = clamp(F.g, 0.0, 1.0);

  // ---------------- paper surface (fibres, tooth, flecks) ----------------
  PSurf ps = paperSurf(pmm, pixMm);
  vec2 grad = ps.g;
  float hgt = ps.h;

  // ---------------- print model ----------------
  int pm = u_print;
  bool dyedLook = pm == 0 || pm == 7 || pm == 8;
  float blur = u_inkAbs * 0.9;
  // posterize rebuilds the picture from a smooth (~0.7 mm) version of it: flat areas, clean boundaries
  float aBlur = pm == 7 ? max(blur, log2(max(1.0, 0.7 / (mmPerTex * pixTex)))) : blur;
  vec4 A = albedoAt(v_tex, pixTex, aBlur);
  vec3 img = toLin(A.rgb);
  vec3 paperLin = toLin(u_base);
  vec3 col;
  if (pm == 8) {
    // silhouette: the picture is not printed; plain paper cut to the subject's outline
    col = paperLin;
  } else if (pm == 0) {
    col = img;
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
  } else {
    vec3 T;
    if (pm == 1) {
      T = satur(img, 1.06);
    } else if (pm == 2) {
      T = inkjetT(img, pmm, ps.tooth, u_inkAbs, pixMm);
    } else if (pm == 5) {
      T = photocopyT(img, pmm, pixMm);
    } else {
      // screened prints: halftone (3), newsprint (4), riso (6). Misregistered plates are separate,
      // slightly offset samples of the picture.
      bool riso = pm == 6;
      bool news = pm == 4;
      vec3 i1 = img, i2 = img, i3 = img;
      if (pm != 3) {
        float mr = (riso ? 0.28 : 0.09) / mmPerTex;
        float bb = news ? blur + 0.5 : blur;
        i1 = toLin(albedoAt(v_tex + (riso ? vec2(mr, 0.3 * mr) : vec2(mr, -0.6 * mr)), pixTex, bb).rgb);
        i2 = toLin(albedoAt(v_tex + (riso ? vec2(-0.5 * mr, -0.8 * mr) : vec2(-0.7 * mr, 0.4 * mr)), pixTex, bb).rgb);
        if (news) i3 = toLin(albedoAt(v_tex + vec2(0.3 * mr, 1.1 * mr), pixTex, bb).rgb);
      }
      float cell = 25.4 / max(news ? u_lpi * 0.8 : u_lpi, 20.0);
      T = screenT(riso, i1, i2, i3, img, pmm, cell, news ? 0.3 : 0.12 + 0.2 * u_inkAbs, news ? 0.22 : 0.0, pixMm);
      if (news) T = mix(T, vec3(luma(T)), 0.12);
    }
    // fading with age (blue fades first)
    T = mix(T, vec3(1.0), u_aging * vec3(0.12, 0.15, 0.24));
    col = paperLin * T;
  }

  // ---------------- paper albedo texture ----------------
  float form = fbmLod(pmm / (u_fibScale * 9.0) + 4.0, pixMm / (u_fibScale * 9.0), 4);
  float texAmt = dyedLook ? 1.0 : 0.7;
  col *= 1.0 + (form - 0.5) * u_surfA.x * texAmt;
  col = mix(col, col * u_fibTint, ps.fib * u_surfA.y * texAmt);
  col = mix(col, col * u_fleckTint, ps.fleck * u_surfA.z);
  if (u_surfA.w > 0.0) {
    float m = fbm3(pmm / 13.0 + 7.0);
    float m2 = fbm3(pmm / 3.5 + 1.0);
    col *= 1.0 - smoothstep(0.42, 0.72, m * 0.8 + m2 * 0.2) * u_surfA.w * vec3(0.8, 1.0, 1.3);
  }

  // ---------------- printed back side: show-through, and on folded-back flaps ----------------
  vec3 backT = vec3(1.0);
  if (u_backPrint > 0 && (u_showThr > 0.001 || flap > 0.001)) {
    backT = backPrintT(pmm, max(pixMm, 0.2 * (1.0 - flap)), u_backPrint);
    col *= mix(vec3(1.0), backT, u_showThr * (1.0 - flap));
  }

  // ---------------- crumple / creases / crinkle ----------------
  if (u_wrinkle > 0.002 || u_crinkle > 0.0) {
    // reflattened crumple: big planar facets (2-4 cm), secondary creases, fine wrinkles; foil and
    // tissue crinkle into small facets (foil: each mirrors a different part of the room)
    // (three evaluations shared between crumple and crinkle: compile cost)
    float cell = mix(11.0, 20.0, u_stiff);
    bool crk = u_crinkle > 0.0;
    float ck = u_crinkle * (1.0 + u_metal * (0.6 + 2.5 * u_wrinkle));
    vec3 c1 = vec3(0.0);
    if (u_wrinkle > 0.002) c1 = crumple(pmm, cell, u_wrinkle * 0.5, pixMm, 0.3);
    // secondary creases of crumpled paper, or the tiny facets of a crinkled sheet
    vec3 c2 = crumple(pmm + 31.0, crk ? mix(0.55, 0.8, u_metal) : cell * 0.42, crk ? ck * 0.12 : u_wrinkle * 0.22, pixMm, 1.9);
    // fine wrinkles of crumpled paper / crinkle facets
    vec3 c3 = crumple(pmm + 7.0, crk ? mix(1.4, 2.6, u_metal) : cell * 0.16, u_wrinkle * u_wrinkle * 0.1 + ck * mix(0.22, 0.3, u_metal), pixMm, 4.1);
    grad += c1.xy + c2.xy + c3.xy;
    float cl = c1.z + (crk ? 0.0 : 0.4 * c2.z);
    // ink cracks on sharp ridges of printed paper show the white core a little
    if (!dyedLook) col = mix(col, toLin(u_coreC), max(cl, 0.0) * 0.12 * u_wrinkle * u_wrinkle);
    col *= 1.0 - max(-cl, 0.0) * 0.06 * u_wrinkle;
  }

  // ---------------- glue under the paper: streak bumps + cockle ----------------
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
    // (b) cockle: wet glue swells thin paper into random buckles (5-50 mm, no single wavelength,
    //     elongated along the grain) wherever it got wet: glue coverage blurred over ~4 mm
    if (u_wet > 0.002) {
      float wl = max(lodF, log2(4.0 / mmPerTex));
      float cs = max(stepMm, 0.7);
      vec2 cS = vec2(cs / mmPerTex) / u_texSize;
      float w0 = textureLod(u_glue, uv, wl).r;
      float wx = textureLod(u_glue, uv + vec2(cS.x, 0.0), wl).r;
      float wy = textureLod(u_glue, uv + vec2(0.0, cS.y), wl).r;
      float amp = u_wet * 0.8;
      vec3 ch = cockleHD(pmm, u_wet);
      grad += (w0 * ch.yz + ch.x * vec2(wx - w0, wy - w0) / cs) * amp;
      hgt += w0 * ch.x * amp;
      // wet glue darkens thin, absorbent paper a touch (dried: faint mottled patches)
      col *= 1.0 - w0 * u_wet * 0.07 * (1.0 - u_stiff) * (0.6 + 0.8 * vnoise(pmm / 3.0 + 9.0));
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
  if (flap > 0.001) {
    vec3 backLin = toLin(u_backC) * (1.0 + (form - 0.5) * u_surfA.x) * backT;
    col = mix(col, backLin, flap);
    hgt += flap * u_thick;
    grad += vec2(gX.g, gY.g) / mmPerTex * (u_thick * 2.0);
  }

  // ---------------- aging ----------------
  col = applyAging(col, pmm, e, u_aging);

  // ---------------- cut edge ----------------
  // dyed paper: the cut fibres scatter more light, so the cut lip reads a little lighter (dark paper
  // stays darkish: black paper shows a dark grey lip)
  vec3 coreLin = dyedLook
    ? mix(col, vec3(1.0), 0.16 * mix(0.45, 1.0, smoothstep(0.0, 0.2, luma(col))))
    : toLin(u_coreC) * (1.0 - u_aging * 0.15 * vec3(0.0, 0.1, 0.25));
  float alpha = 1.0, bevel = 0.0, sheen = 0.0;
  if (!card || edgeOn) cutEdge(u_tool, e, pmm, nOut, pixMm, ps.tooth, coreLin, col, alpha, grad, hgt, bevel, sheen);
  float geomA = alpha;
  float fibA = torn ? tornFibres(e, pmm, nOut, pixMm) * (1.0 - alpha) : 0.0;

  // ---------------- normal & lighting ----------------
  vec2 gC = u_pieceRot * grad;
  vec3 N = normalize(vec3(-gC, 1.0));
  vec2 nOutC = u_pieceRot * nOut;
  N = normalize(N + vec3(nOutC * bevel, 0.0));
  float hTop = u_baseH + u_thick + hgt;
  vec3 P = vec3(v_canvas / u_pxPerMm, hTop);
  float gloss = u_gloss * (1.0 - flap * 0.85);
  gloss = max(gloss, sheen * 0.25);
  vec3 lit = shade(col, N, P, gloss, u_rough, u_metal * (1.0 - flap));
  // rim: the crushed, rounded lip of a cut catches the lamp independently of the dye (rough fibres
  // scatter white light). Keeps dark pieces on dark paper (black silhouettes) readable.
  float facing = max(dot(nOutC, normalize(u_L.xy + 1e-5)), 0.0) * (1.0 - u_L.z * 0.5);
  lit += u_Lcol * u_int * u_lnorm * (bevel * (0.04 + 0.1 * facing)) * (1.0 - luma(col) * 0.7) * (1.0 - flap);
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
    vec3 H = normalize(u_L + V);
    float sp = pow(max(dot(fn, H), 0.0), 120.0 + 400.0 * h.z);
    float edgeF = smoothstep(0.0, 0.1, min(min(fq.x, 1.0 - fq.x), min(fq.y, 1.0 - fq.y)));
    vec3 flakeC = clamp(col * 2.2, 0.0, 1.0);
    vec3 tint = mix(flakeC, vec3(1.0), smoothstep(0.6, 1.0, sp) * 0.6);
    lit *= 0.55 + 0.8 * h.w * h.w;
    lit += tint * min(sp * 9.0, 6.0) * u_int * edgeF * u_sparkle * (1.0 - flap) * u_lnorm;
  }
  if (fibA > 0.0) {
    vec3 fibCol = diffuseFlat(dyedLook ? mix(coreLin, vec3(0.9), 0.3) : coreLin * 0.96);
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
  float tr = u_transl * 0.82 * (1.0 - flap * 0.5);
  float aOut;
  if (u_frost > 0.5) {
    // what is below shows through, diffused by the sheet (more when the sheet sits higher above it)
    // and filtered twice by the dye/print; the sheet's own scatter supplies the rest
    vec2 fuv = gl_FragCoord.xy / u_targetSize;
    vec4 hbr = textureLod(u_hread, fuv, 0.0);
    float gap = clamp(u_baseH - hbr.r / max(hbr.a, 1e-3), 0.0, 20.0);
    float rmm = min(u_frostMax, 0.18 + u_transl * 0.25 + 0.3 * gap);
    vec3 below = toLin(belowBlur(fuv, rmm * u_pxPerMm * u_scale));
    vec3 dye = clamp(mix(sqrt(max(col, 0.0)), col, 0.4) * 1.08, 0.0, 1.0);
    lit = lit * (1.0 - tr) + below * tr * dye;
    aOut = clamp(alpha * u_opacity, 0.0, 1.0);
  } else {
    aOut = clamp(alpha * (1.0 - tr) * u_opacity, 0.0, 1.0);
  }
  if (aOut < 0.002) discard;
  vec3 srgb = toSrgb(lit);
  o_color = vec4(srgb * aOut, aOut);
}`;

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
void main() {
  float mmPerTex = u_pieceScale / u_pxPerMm;
  float pixMm = 1.0 / (u_scale * u_pxPerMm);
  float pixTex = 1.0 / (u_scale * u_pieceScale);
  vec4 F = textureLod(u_fields, v_tex / u_texSize, max(0.0, log2(pixTex) - 0.5));
  float a = clamp(F.r * mmPerTex / pixMm + 0.5, 0.0, 1.0);
  if (u_clip.z > 0.5) {
    vec2 c = min(v_canvas, u_clip.xy - v_canvas) / u_pxPerMm;
    a *= clamp(min(c.x, c.y) / pixMm + 0.5, 0.0, 1.0);
  }
  if (a < 0.002) discard;
  float flap = clamp(F.g, 0.0, 1.0);
  float h = u_baseH + u_thick * (1.0 + flap) + F.a * u_liftMm - clamp(F.b, 0.0, 1.0) * 0.03;
  o = vec4(h * a, 0.0, 0.0, a);
}`;
