/**
 * Height-aware soft shadow of one piece onto everything drawn so far (multiplicative). OWNER: renderer agent
 * (shadow slots / caster transmittance: LIGHTS).
 *
 * One shadow slot per draw (the key light; the renderer draws the one fill that casts a shadow as a
 * second multiplicative pass, Renderer.drawPiece).
 *
 * Stacked pieces: one lamp cannot be blocked twice. The height buffer's G and B hold how much of shadow slot 0's and slot 1's lamp
 * still reaches the topmost surface (1 = all of it; painting a piece writes 1: a new surface). Ordinary paper takes
 * what is left down to its own full shadow and never below (the strongest blocker wins); tissue, vellum and clear film multiply. The colour pass scales
 * the receiver by new light / old light; the same program then stores the new state (u_slot.y 1, drawn into G or B alone).
 *
 * For each receiver pixel p (height hr from the height
 * buffer) the caster point is q = p + L.xy/L.z * (hc - hr), with a per-pixel direction for finite
 * lights: the piece coverage around q, blurred by a penumbra that grows with the height difference,
 * removes that light's share per channel (u_sTint: coloured shadows). Translucent casters let their
 * filtered light through (casterT). Where the paper lifts (fields.A) the ray to the lamp is followed up to the height at which it
 * meets the sheet, so the shadow starts at the edge that lies down and runs out under the edge that stands up. The edge shadow
 * (render/edgeOcclusion.ts, docs/EDGE_OCCLUSION.md) darkens the AMBIENT share around the outline
 * (first pass only; it replaces the old contact-shadow AO).
 */
import { HEADER } from './common';
import { CARD_TEAR } from './cardTear';
import { SHEET_CORNER } from './sheet';
import { edgeOcclusionGlsl, edgeOcclusionTintGlsl } from '../edgeOcclusion';

export const SHADOW_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform mat3 u_view;
uniform mat3 u_piece;
uniform vec2 u_quadMin;
uniform vec2 u_quadMax;
out vec2 v_canvas;
void main() {
  vec2 t = mix(u_quadMin, u_quadMax, a_unit);
  vec3 c = u_piece * vec3(t, 1.0);
  v_canvas = c.xy;
  gl_Position = vec4((u_view * vec3(c.xy, 1.0)).xy, 0.0, 1.0);
}`;

export const SHADOW_FS = /* glsl */ `${HEADER}
in vec2 v_canvas;
out vec4 o;
uniform sampler2D u_cov;      // RG8 mipmapped: R coverage, G lift (render/shadowMap.ts)
uniform sampler2D u_height;   // height buffer (mm), read copy
uniform vec2 u_targetSize;
uniform mat3 u_toTex;         // canvas px -> piece texel
uniform vec2 u_texSize;
uniform float u_pieceScale;   // canvas px per texel
uniform float u_pxPerMm;
uniform float u_casterH;      // mm, top of the (unlifted) piece
uniform float u_liftMm;
uniform float u_liftTop;      // mm, just over the highest lifted part of this piece (0 = it lies flat)
uniform vec4 u_sPos[1];       // this pass's shadow slot: light position mm (w 1) or direction (w 0)
uniform vec4 u_sPar[1];       // x: penumbra slope (tangent of the source's half-angle); y: softness for the edge ring (eoSoft)
uniform vec3 u_sTint[1];      // per-channel fraction of that light a full shadow removes
uniform vec3 u_sOther;        // the other slot's tint (0 when the rig has one shadow lamp)
uniform vec2 u_slot;          // x: this pass's slot (0 / 1); y: 1 = write the lamp's transmission instead of the colour
uniform float u_thru;         // 1 = a sheet that really lets light through (T >= TRANSMIT_MIN_T, clear film): stacked shadows multiply
uniform float u_strength;     // light.ts castShadowStrength: about 1 x opacity
uniform float u_softMul;      // light.ts castShadowSoftTrim: 0.8 .. 1.2
uniform float u_edgeK;        // Edge shadow strength (finish.edgeOcclusion * capture trim * opacity); 0 after the first slot
uniform sampler2D u_albedo;  // piece albedo (mipmapped): colour of the light passing through it
uniform float u_Tw, u_dyeP, u_dyed, u_transmit, u_thick;
uniform float u_clear;        // clear-film sticker: the cast shadow follows the ink (albedo alpha), not the whole die-cut (0 = off, exact)
uniform vec3 u_paperLin;
uniform sampler2D u_below;    // read copy of the colour target (the receiver): the edge shadow takes a little of its colour (eoTint)
uniform float u_tintOn;       // 1 when u_below holds the receiver copy (edge shadow on, slot 0)

uniform vec3 u_clip;          // card w, h (canvas px), on: overhangs are trimmed flush with the card
${SHEET_CORNER}${CARD_TEAR}uniform float u_covPad;       // empty border (texels) around the piece rect in u_cov
uniform float u_maxLod;       // keeps mip blocks inside the empty border
${edgeOcclusionGlsl()}
${edgeOcclusionTintGlsl()}
#define BOUNCE_K 0.6              // share of the light in the crevice that has bounced off the sheet beside it
vec2 covUv(vec2 t) { return (t + u_covPad) / (u_texSize + 2.0 * u_covPad); }
float covTap(vec2 t, float lod) {
  vec2 uv = covUv(t);
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return textureLod(u_cov, uv, lod).r * inside.x * inside.y;
}
/**
 * Disc-filtered coverage around canvasP (radius in canvas px): 12-tap golden-angle spiral plus
 * the centre, sampled from the mip level whose (bilinear) footprint matches the tap spacing,
 * so the kernel is smooth (no ghost copies of the outline in wide penumbrae).
 */
float covAt(vec2 canvasP, float radiusPx) {
  vec2 t = (u_toTex * vec3(canvasP, 1.0)).xy;
  float rT = max(radiusPx / u_pieceScale, 0.35);
  float lod = clamp(log2(rT * 0.5), 0.0, u_maxLod);
  float r = rT * 1.05;
  float s = covTap(t, lod);
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rr = r * sqrt((fi + 0.5) / 12.0);
    float a = fi * 2.39996323;
    s += covTap(t + rr * vec2(cos(a), sin(a)), lod);
  }
  return s / 13.0;
}
/** Coverage, and how far (mm) the paper there stands up (beside the piece: as far as its edge does). */
vec2 sheetAt(vec2 canvasP) {
  return textureLod(u_cov, covUv((u_toTex * vec3(canvasP, 1.0)).xy), 2.0).rg * vec2(1.0, u_liftMm);
}

/** Canvas-px shift of the caster point per mm of height gap, towards light k, for a receiver at (pmm, hr). */
vec2 sDir(int k, vec2 pmm, float hr) {
  vec4 lp = u_sPos[k];
  vec3 d = lp.xyz - vec3(pmm, hr) * lp.w;       // finite lights: per-pixel direction (shadows fan out)
  return d.xy / max(d.z, 0.12 * length(d)) * u_pxPerMm;
}
float clipFade(vec2 q, float pen) {
  if (u_clip.z < 0.5) return 1.0;
  if (u_tearA.x > 0.5) return 1.0 - smoothstep(-pen, pen, cornerIn(q) * u_pxPerMm - cardTearAt(q, u_clip.xy).r);
  vec2 bd = abs(q - u_clip.xy * 0.5) - u_clip.xy * 0.5;
  return 1.0 - smoothstep(-pen, pen, max(bd.x, bd.y) + cornerIn(q) * u_pxPerMm);
}
/** Diffuse transmittance of the caster where its albedo is c (= paper.ts kmT). */
vec3 casterT(vec3 c) {
  vec3 a = pow(c, vec3(2.2));
  vec3 base = u_dyed > 0.5 ? a : u_paperLin;
  vec3 T = u_Tw * pow(clamp(base / 0.9, 0.0, 1.0), vec3(u_dyeP));
  return u_dyed > 0.5 ? T : T * sqrt(clamp(a / max(u_paperLin, vec3(1e-3)), 0.0, 1.0));
}

void main() {
  vec4 hb = texture(u_height, gl_FragCoord.xy / u_targetSize);
  float hr = hb.r / max(hb.a, 1e-3);
  float dh = u_casterH - hr;
  if (dh <= 0.005) discard;
  vec2 pmm = v_canvas / u_pxPerMm;
  // one shadow slot per draw (slot 0; the renderer draws a 2nd slot as a 2nd multiplicative pass
  // with its light in slot 0 and no AO: one call site of the 13-tap filter, compile cost)
  vec2 d = sDir(0, pmm, hr);
  vec2 a = sheetAt(v_canvas + d * dh);                   // y: how far the ray is under the sheet, from its lowest height upwards
  float lift = 0.0, step0 = a.y, best = -1.0, dr = u_liftTop / 8.0;   // lift: where the ray meets the sheet; step0: the lift here
  if (u_liftTop > 0.0) for (float r = 1.0; r < 8.5; r++) {
    vec2 b = sheetAt(v_canvas + d * (dh + r * dr));
    b.y -= r * dr;
    // from under the sheet to over it; where that happens twice the crossing on the paper counts
    float t = a.y / (a.y - b.y), c = mix(a.x, b.x, t);
    if (a.y >= 0.0 && b.y < 0.0 && c > best) { best = c; lift = (r - 1.0 + t) * dr; }
    a = b;
  }
  float dh2 = dh + lift;
  vec2 q = v_canvas + d * dh2;
  float pen = (0.04 + dh2 * u_sPar[0].x * u_softMul) * u_pxPerMm;
  float s = covAt(q, pen) * clipFade(q, pen);            // (strength 0: only the edge shadow draws)
  vec3 Tq = vec3(0.0);                                   // light through the caster (translucent sheets)
  if (max(u_Tw, u_clear) > 0.005 && s > 0.002) {
    vec2 tq = (u_toTex * vec3(q, 1.0)).xy;                // (coarse LOD: the shadow is soft)
    vec4 al = textureLod(u_albedo, tq / u_texSize, log2(max(pen / u_pieceScale, 1.0)));
    if (u_Tw > 0.005) Tq = casterT(al.rgb);
    // clear-film sticker: the film (no ink) passes ~88 % of the light, so the shadow follows the ink, not the die-cut shape
    if (u_clear > 0.0) Tq = max(Tq, vec3(0.88 - 0.88 * al.a));
  }
  // edge shadow (docs/EDGE_OCCLUSION.md 3.2, 3.3): the ambient share of the light, occluded by the step this piece makes
  // over what lies under it, one disc-filtered coverage tap whose centre leans toward the key (slot 0 only: u_edgeK 0 after)
  float ao = 0.0;
  if (u_edgeK > 0.0) {
    float eoH = dh + step0;                                      // step height, lift included
    vec2 eoTau = d / u_pxPerMm;                           // the key's horizontal reach per mm of height (0 overhead)
    float eoShift = eoShiftMm(eoH, eoSoft(u_sPar[0].y), length(eoTau));
    float eoC = covAt(v_canvas + eoDir(eoTau) * (eoShift * u_pxPerMm), eoR(eoH) * u_pxPerMm);
    // omnidirectional floor (owner 20 Dec): the same ring with the centre ON the pixel (symmetric on every side, also the lit one)
    float eoC0 = covAt(v_canvas, eoR(eoH) * u_pxPerMm);
    ao = eoAoFloor(eoAo(eoC, eoH, u_edgeK), eoC0, eoH, u_edgeK);
  }
  ao *= clipFade(v_canvas, 1e-3);
  vec2 t0 = (u_toTex * vec3(v_canvas, 1.0)).xy;
  if (u_transmit > 0.5) {                                // a sheet lying on its backing filters light, it casts no own shadow there
    float own = covTap(t0, 0.0) * (1.0 - smoothstep(0.1, 1.2, max(dh - u_thick, 0.0) + step0));
    s *= 1.0 - own; ao *= 1.0 - own;
  }
  ao *= 1.0 - u_Tw;                                  // ambient light passes through a translucent sheet
  // under a high sheet, light bounced around the room fills the shadow in: by the ambient share of this light, not by a constant
  float fill = (0.5 - 0.5 * u_sTint[0].g) * (1.0 - exp(-dh2 / 14.0));
  vec3 floorT = max(1.0 - (1.0 - Tq) * (u_strength * (1.0 - fill)), 0.0);   // the lamp's light left in this caster's full shadow
  vec2 To = u_slot.x > 0.5 ? hb.bg : hb.gb;              // what still reached this surface: of this lamp, of the other one
  // the caster takes what is left down to ITS full shadow, by its coverage, never below: full shadows do not add up, and two soft
  // edges that cross still blend smoothly (a plain min leaves a light seam between them)
  // (u_thru: relative to what is left, so sheets that let light through multiply)
  vec3 Tn = To.x - s * max(To.x - floorT * mix(1.0, To.x, u_thru), 0.0);
  if (u_slot.y > 0.5) { o = vec4(dot(Tn, vec3(0.2126, 0.7152, 0.0722))); return; }   // the state pass
  vec3 before = 1.0 - u_sTint[0] * (1.0 - To.x) - u_sOther * (1.0 - To.y);
  // the cast shadow removes direct light, the edge shadow only the ambient share (1 - sTint): nothing is counted twice
  // the receiver's colour tints the ring (saturation-limited, exactly 1 on neutral paper); only the ambient term, never the cast shadow
  vec3 aoT = vec3(ao);
  if (u_tintOn > 0.5 && ao > 0.0) aoT *= eoTint(texture(u_below, gl_FragCoord.xy / u_targetSize).rgb);
  // colour bounce (R-07): next to a coloured sheet the light that still reaches the ring has bounced off that sheet, so the ring
  // turns to its colour. Luminance is kept: the ring is as dark as before. (LOD about the ring's radius.)
  if (ao > 0.0) {
    // (squared: near enough to linear light for a tint, and shorter to compile)
    vec3 rc = textureLod(u_albedo, t0 / u_texSize, log2(1.0 + eoR(dh2) * u_pxPerMm / u_pieceScale)).rgb;
    rc *= rc;
    aoT *= 1.0 - BOUNCE_K * (rc - dot(rc, vec3(0.2126, 0.7152, 0.0722)));
  }
  vec3 f = vec3(1.0) - (u_sTint[0] * (To.x - Tn) + (1.0 - u_sTint[0]) * aoT) / max(before, 0.02);
  f = clamp(f, 0.0, 1.0);
  if (min(f.r, min(f.g, f.b)) > 0.999) discard;
  o = vec4(pow(f, vec3(1.0 / 2.2)), 1.0);
}`;