/**
 * Paper piece shader (the heart of the realism) and its CARD variant (the background card,
 * with an analytic signed distance instead of a fields texture). OWNER: renderer agent.
 *
 * Outputs: location 0 = premultiplied colour (sRGB-encoded), location 1 = height (mm, premultiplied by coverage).
 */
import { COLOR, HEADER, NOISE, VORONOI } from './common';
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

/** card: background card variant (analytic outline). frost: translucent paper that diffuses what is below. */
export function pieceFS(card: boolean, frost = false): string {
  return /* glsl */ `${HEADER}
${card ? '#define CARD 1' : ''}
${frost ? '#define FROST 1' : ''}
in vec2 v_tex;
in vec2 v_canvas;
layout(location=0) out vec4 o_color;
layout(location=1) out vec4 o_height;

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
#ifdef CARD
uniform sampler2D u_img;
uniform float u_hasImg;
uniform vec4 u_imgMap;        // canvas px -> image uv: uv = (p - xy) * zw
uniform float u_edgeOn;
#else
uniform sampler2D u_albedo;
uniform sampler2D u_fields;
uniform sampler2D u_glue;
uniform float u_hasGlue;
uniform float u_wet;          // glue cockle factor (wetness x paper cockle), glue/glueMap.ts glueCockleFactor
uniform vec4 u_clip;         // card w, h (canvas px), on, card edge tool: overhangs trimmed flush with the card
#endif
#ifdef FROST
uniform sampler2D u_below;    // read copy of the colour target (sRGB-encoded, premultiplied, opaque)
uniform sampler2D u_hread;    // read copy of the height buffer
uniform vec2 u_targetSize;
uniform float u_frostMax;     // mm
vec3 belowBlur(vec2 uv, float rpx) {
  vec3 s = textureLod(u_below, uv, 0.0).rgb;
  if (rpx < 0.5) return s;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rr = rpx * sqrt((fi + 0.5) / 12.0);
    float a = fi * 2.39996323 + 1.3;
    s += textureLod(u_below, uv + rr * vec2(cos(a), sin(a)) / u_targetSize, 0.0).rgb;
  }
  return s / 13.0;
}
#endif
${COLOR}
${NOISE}
${VORONOI}
${PAPER_UNIFORMS}
${LIGHT_UNIFORMS}
${PAPER_SURFACE}
${PRINT}
${EDGES}
${LIGHTING}

float cardDisp(vec2 c, vec2 d, int tool) {
  float along = d.x > d.y ? c.y : c.x;
  if (tool == 2) return 0.25 + 1.5 * fbm3(c / 9.0) + 0.6 * fbm3(c / 2.2 + 3.0) + 0.25 * vnoise(c / 0.6);
  if (tool == 3) return 0.6 + 2.6 * fbm3(c / 10.0) + 0.5 * fbm3(c / 1.8);
  if (tool == 6) return 0.35 + 0.9 * fbm3(c / 3.0) + 0.25 * vnoise(c / 0.7);
  if (tool == 5) { float tri = abs(fract(along / 4.2) - 0.5) * 2.0; return 0.2 + 1.3 * tri; }
  if (tool == 0) return 0.15 + 0.5 * vnoise(vec2(along / 30.0, 0.0)) + 0.12 * vnoise(vec2(along / 4.0, 3.0));
  if (tool == 1 || tool == 7) return 0.05;
  return 0.0;
}
/** Signed distance (mm, + inside) of the card outline (size in canvas px) at canvas px t. */
float cardSdfAt(vec2 t, vec2 sizePx, int tool, bool disp) {
  vec2 hm = sizePx * 0.5 / u_pxPerMm;
  vec2 c = t / u_pxPerMm - hm;
  vec2 d = abs(c) - hm;
  float r = 0.6;
  vec2 dr = d + r;
  float sd = -(length(max(dr, 0.0)) + min(max(dr.x, dr.y), 0.0) - r);
  if (disp) sd -= cardDisp(c, d, tool);
  return sd;
}
#ifdef CARD
float cardSdf(vec2 t) {
  return cardSdfAt(t, u_texSize, u_tool, u_edgeOn > 0.5);
}
vec4 fieldsAt(vec2 t, float lod) {
  return vec4(cardSdf(t) * u_pxPerMm, 0.0, 0.0, 0.0);
}
vec4 albedoAt(vec2 t, float pixTex, float blurLod) {
  if (u_hasImg < 0.5) return vec4(u_base, 1.0);
  vec2 uv = (t - u_imgMap.xy) * u_imgMap.zw;
  float g = pixTex * exp2(blurLod);
  return vec4(textureGrad(u_img, uv, vec2(g * u_imgMap.z, 0.0), vec2(0.0, g * u_imgMap.w)).rgb, 1.0);
}
#else
vec4 fieldsAt(vec2 t, float lod) {
  return textureLod(u_fields, t / u_texSize, lod);
}
vec4 albedoAt(vec2 t, float pixTex, float blurLod) {
  float g = pixTex * exp2(blurLod);
  return textureGrad(u_albedo, t / u_texSize, vec2(g / u_texSize.x, 0.0), vec2(0.0, g / u_texSize.y));
}
#endif

void main() {
  float mmPerTex = u_pieceScale / u_pxPerMm;
  float pixMm = 1.0 / (u_scale * u_pxPerMm);
  float pixTex = 1.0 / (u_scale * u_pieceScale);
  float lodF = max(0.0, log2(pixTex) - 0.5);
  float stepT = max(1.0, pixTex);
  vec4 F = fieldsAt(v_tex, lodF);
  float e = F.r * mmPerTex;
  bool torn = u_tool == 2;
  float reach = (torn ? u_tearFiber + 0.15 : 0.0) + pixMm;
  if (e < -reach) discard;

  vec4 Fx = fieldsAt(v_tex + vec2(stepT, 0.0), lodF);
  vec4 Fy = fieldsAt(v_tex + vec2(0.0, stepT), lodF);
  vec4 gX = (Fx - F) / stepT;
  vec4 gY = (Fy - F) / stepT;
  vec2 gS = vec2(gX.r, gY.r);
  vec2 nOut = -gS / max(length(gS), 1e-4);
  vec2 pmm = v_tex * mmPerTex + u_seedOff;
  float stepMm = stepT * mmPerTex;
  float flap = clamp(F.g, 0.0, 1.0);

  // ---------------- paper surface (fibres, tooth, flecks) ----------------
  PSurf ps = paperSurf(pmm, pixMm);
  vec2 grad = ps.g;
  float hgt = ps.h;

  // ---------------- print model ----------------
  bool dyedLook = (u_print == 0 || u_print == 7);
  float blur = u_inkAbs * 0.9;
  vec4 A = albedoAt(v_tex, pixTex, blur);
  vec3 paperLin = toLin(u_base);
  vec3 col;
  if (u_print == 0) {
    col = toLin(A.rgb);
  } else if (u_print == 7) {
    col = posterizeC(albedoAt(v_tex, pixTex, 2.2).rgb);
  } else {
    vec3 img = toLin(A.rgb);
    vec3 T;
    if (u_print == 1) {
      T = satur(img, 1.06);
    } else if (u_print == 2) {
      T = inkjetT(img, pmm, ps.tooth, u_inkAbs, pixMm);
    } else if (u_print == 3) {
      float cell = 25.4 / max(u_lpi, 20.0);
      T = halftoneT(img, img, img, img, pmm, cell, 0.12 + 0.2 * u_inkAbs, 0.0, pixMm);
    } else if (u_print == 4) {
      float cell = 25.4 / max(u_lpi * 0.8, 20.0);
      float mr = 0.09 / mmPerTex;
      vec3 iC = toLin(albedoAt(v_tex + vec2(mr, -0.6 * mr), pixTex, blur + 0.5).rgb);
      vec3 iM = toLin(albedoAt(v_tex + vec2(-0.7 * mr, 0.4 * mr), pixTex, blur + 0.5).rgb);
      vec3 iY = toLin(albedoAt(v_tex + vec2(0.3 * mr, 1.1 * mr), pixTex, blur + 0.5).rgb);
      T = halftoneT(iC, iM, iY, img, pmm, cell, 0.3, 0.22, pixMm);
      T = mix(T, vec3(luma(T)), 0.12);
    } else if (u_print == 5) {
      T = photocopyT(img, pmm, pixMm);
    } else {
      float mr = 0.28 / mmPerTex;
      vec3 iA = toLin(albedoAt(v_tex + vec2(mr, 0.3 * mr), pixTex, blur).rgb);
      vec3 iB = toLin(albedoAt(v_tex + vec2(-0.5 * mr, -0.8 * mr), pixTex, blur).rgb);
      T = risoT(iA, iB, img, pmm, pixMm);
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

  // ---------------- show-through of the back side ----------------
  if (u_showThr > 0.001 && u_backPrint > 0) {
    vec3 bt = backPrintT(pmm, max(pixMm, 0.2), u_backPrint);
    col *= mix(vec3(1.0), bt, u_showThr * (1.0 - flap));
  }

  // ---------------- crumple / creases ----------------
  if (u_wrinkle > 0.002) {
    // reflattened crumple: big planar facets (2-4 cm), secondary creases, fine wrinkles
    float cell = mix(11.0, 20.0, u_stiff);
    vec3 c1 = crumple(pmm, cell, u_wrinkle * 0.36, pixMm);
    vec3 c2 = crumple(pmm + 31.0, cell * 0.42, u_wrinkle * 0.22, pixMm);
    vec3 c3 = crumple(pmm + 57.0, cell * 0.16, u_wrinkle * u_wrinkle * 0.1, pixMm);
    grad += c1.xy + c2.xy + c3.xy;
    float cl = c1.z + 0.4 * c2.z;
    // ink cracks on sharp ridges of printed paper show the white core a little
    if (!dyedLook) col = mix(col, toLin(u_coreC), max(cl, 0.0) * 0.18 * u_wrinkle * u_wrinkle);
    col *= 1.0 - max(-cl, 0.0) * 0.05 * u_wrinkle;
  }
  if (u_crinkle > 0.0) {
    // foil crinkles into small planar facets that each mirror a different part of the room
    // (high-contrast mosaic, cf. references/08 metallic-foil); wrinkling the sheet deepens them
    float ck = u_crinkle * (1.0 + u_metal * (0.6 + 2.5 * u_wrinkle));
    vec3 c3 = crumple(pmm + 7.0, mix(1.4, 2.6, u_metal), ck * mix(0.22, 0.3, u_metal), pixMm);
    vec3 c4 = crumple(pmm + 19.0, mix(0.55, 0.8, u_metal), ck * 0.12, pixMm);
    grad += c3.xy + c4.xy;
  }

#ifndef CARD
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
      float c0 = w0 * cockleH(pmm, u_wet);
      float cx = wx * cockleH(pmm + vec2(cs, 0.0), u_wet);
      float cy = wy * cockleH(pmm + vec2(0.0, cs), u_wet);
      grad += vec2(cx - c0, cy - c0) / cs * amp;
      hgt += c0 * amp;
      // wet glue darkens thin, absorbent paper a touch (dried: faint mottled patches)
      col *= 1.0 - w0 * u_wet * 0.07 * (1.0 - u_stiff) * (0.6 + 0.8 * vnoise(pmm / 3.0 + 9.0));
    }
  }
#endif

  // ---------------- lift, creases/slits, flaps ----------------
  hgt += F.a * u_liftMm;
  grad += vec2(gX.a, gY.a) / mmPerTex * u_liftMm;
  grad -= vec2(gX.b, gY.b) / mmPerTex * 0.06;
  col *= 1.0 - clamp(F.b, 0.0, 1.0) * 0.35;
  if (flap > 0.001) {
    vec3 backLin = toLin(u_backC) * (1.0 + (form - 0.5) * u_surfA.x);
    if (u_backPrint > 0) backLin *= backPrintT(pmm, pixMm, u_backPrint);
    col = mix(col, backLin, flap);
    hgt += flap * u_thick;
    grad += vec2(gX.g, gY.g) / mmPerTex * (u_thick * 2.0);
  }

  // ---------------- aging ----------------
  col = applyAging(col, pmm, e, u_aging);

  // ---------------- cut edge ----------------
  vec3 coreLin = dyedLook ? mix(col, vec3(1.0), 0.16) : toLin(u_coreC) * (1.0 - u_aging * 0.15 * vec3(0.0, 0.1, 0.25));
  float alpha = 1.0, bevel = 0.0, sheen = 0.0;
#ifdef CARD
  if (u_edgeOn > 0.5) cutEdge(u_tool, e, pmm, nOut, pixMm, ps.tooth, coreLin, col, alpha, grad, hgt, bevel, sheen);
#else
  cutEdge(u_tool, e, pmm, nOut, pixMm, ps.tooth, coreLin, col, alpha, grad, hgt, bevel, sheen);
#endif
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
  float rough = u_rough;
  gloss = max(gloss, sheen * 0.25);
  vec3 lit = shade(col, N, P, gloss, rough, u_metal * (1.0 - flap));
  if (u_sparkle > 0.0) {
    float fs = max(0.32, pixMm * 1.1);
    vec2 ca, cb;
    vec4 v = voronoiB(pmm / fs, ca, cb);
    vec4 h = hash42(ca + 13.0);
    vec3 fn = normalize(N + vec3((h.xy - 0.5) * 1.4, 0.0));
    vec3 V = normalize(u_cam - P);
    vec3 H = normalize(u_L + V);
    // each flake is a tiny tilted mirror: most are dark-ish or tinted, a few glint hard
    float sp = pow(max(dot(fn, H), 0.0), 120.0 + 400.0 * h.z);
    float edgeF = smoothstep(0.0, 0.08, v.y);
    vec3 flakeC = clamp(col * 2.2, 0.0, 1.0);
    vec3 tint = mix(flakeC, vec3(1.0), smoothstep(0.6, 1.0, sp) * 0.6);
    lit *= 0.55 + 0.8 * h.w * h.w;
    lit += tint * min(sp * 9.0, 6.0) * u_int * edgeF * u_sparkle * (1.0 - flap) * u_lnorm;
  }
  if (fibA > 0.0) {
    vec3 fibCol = shade(dyedLook ? mix(coreLin, vec3(0.9), 0.3) : coreLin * 0.96, vec3(0.0, 0.0, 1.0), P, 0.0, 1.0, 0.0);
    float outA = alpha + fibA;
    lit = (lit * alpha + fibCol * fibA) / max(outA, 1e-4);
    alpha = outA;
  }

#ifndef CARD
  if (u_clip.z > 0.5) {
    float cs = cardSdfAt(v_canvas, u_clip.xy, int(u_clip.w + 0.5), true);
    float cm = clamp(cs / pixMm + 0.5, 0.0, 1.0);
    alpha *= cm;
    geomA *= cm;
  }
#endif
  // ---------------- output ----------------
  float tr = u_transl * 0.82 * (1.0 - flap * 0.5);
#ifdef FROST
  // what is below shows through, diffused by the sheet (more when the sheet sits higher above it)
  // and filtered twice by the dye/print; the sheet's own scatter supplies the rest
  vec2 fuv = gl_FragCoord.xy / u_targetSize;
  vec4 hbr = textureLod(u_hread, fuv, 0.0);
  float gap = clamp(u_baseH - hbr.r / max(hbr.a, 1e-3), 0.0, 20.0);
  float rmm = min(u_frostMax, 0.18 + u_transl * 0.25 + 0.3 * gap);
  vec3 below = toLin(belowBlur(fuv, rmm * u_pxPerMm * u_scale));
  vec3 dye = clamp(mix(sqrt(max(col, 0.0)), col, 0.4) * 1.08, 0.0, 1.0);
  lit = lit * (1.0 - tr) + below * tr * dye;
  float aOut = clamp(alpha * u_opacity, 0.0, 1.0);
#else
  float aOut = clamp(alpha * (1.0 - tr) * u_opacity, 0.0, 1.0);
#endif
  if (aOut < 0.002 && geomA < 0.002) discard;
  vec3 srgb = toSrgb(lit);
  o_color = vec4(srgb * aOut, aOut);
  o_height = vec4(hTop * geomA, 0.0, 0.0, geomA);
}`;
}
