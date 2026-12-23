/**
 * Procedural table surfaces (wood, cutting mat, linen, kraft desk, felt) + the table pass
 * (surface lit by the light rig, with the card's own coloured shadows). OWNER: renderer agent (lighting: LIGHTS).
 */
import { COLOR, HEADER, NOISE, VORONOI } from './common';
import { LIGHT_UNIFORMS } from './paper';
import { RIG } from './rig';
import { CARD_TEAR } from './cardTear';
import { SHEET_CORNER, SHEET_RIM } from './sheet';

/** Needs NOISE, COLOR. kind: 0 none (studio paper), 1 wood, 2 cutting-mat, 3 linen, 4 kraft-desk, 5 felt. */
export const SURFACES = /* glsl */ `
void surface(int kind, vec2 pmm, float pixMm, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  grad = vec2(0.0);
  gloss = 0.0;
  rough = 0.8;
  if (kind == 1) {
    // ---- lacquered oak/beech table top (cf. references 12/card__homemade-christmas-cards): pale
    //      honey colour, many fine low-contrast growth lines flowing along the board, occasional
    //      cathedral arches, open pores, wide boards with tight seams
    float pw = 150.0;
    float plank = floor(pmm.y / pw);
    float py = pmm.y - plank * pw;
    vec4 ph = hash42(vec2(plank, 3.0));
    float jl = 1100.0 + 700.0 * ph.z;
    float jo = ph.x * 2000.0;
    float joint = floor((pmm.x + jo) / jl);
    float jx = pmm.x + jo - joint * jl;
    vec4 bh = hash42(vec2(plank, joint + 17.0));
    vec2 g = vec2(pmm.x + bh.x * 3000.0, py + bh.y * 400.0);
    // ring coordinate: a slow, large warp makes the lines flow and close into cathedral arches
    float warp = (fbm3(g * vec2(0.0016, 0.0055) + bh.zw * 9.0) - 0.5) * 150.0
               + (fbm3(g * vec2(0.009, 0.03) + 3.0) - 0.5) * 9.0;
    float spacing = 1.5 + 1.9 * bh.z;
    float rc = (g.y + warp) / spacing;
    // growth rings are not evenly spaced: wide and narrow years come in runs
    rc += (fbm3(vec2(g.x * 0.0015 + bh.w * 7.0, rc * 0.11)) - 0.5) * 2.2;
    float rf = fract(rc);
    float ringId = floor(rc);
    vec2 rh = hash22(vec2(ringId, plank * 7.0 + joint));
    float rw = 0.2 + 0.25 * rh.x;
    // latewood: gradual darkening through the ring, soft end at the ring boundary; most rings
    // faint, a few strong
    float lw = smoothstep(1.0 - rw, 1.0 - rw * 0.3, rf) * (1.0 - smoothstep(0.93, 1.0, rf));
    lw *= 0.1 + 0.9 * rh.y * rh.y * rh.y;
    float rVis = 1.0 - smoothstep(0.2, 0.55, pixMm / spacing);
    lw = mix(rw * 0.3, lw, rVis);
    // fine streaks along the grain (follow the warped rings)
    float gy = g.y + warp;
    float streak = fbmLod(vec2(g.x * 0.03, gy * 1.6), pixMm * 1.6, 4);
    // broad soft bands a few rings wide (what reads from afar), fading in and out along the board
    float band = fbm3(vec2(g.x * 0.0035 + 2.0, rc * 0.22 + bh.x * 5.0));
    float figure = fbm3(g * vec2(0.003, 0.012) + 7.0);
    // open pores: dark dashes along the grain, 3 to 15 mm long and 0.2 to 0.5 mm wide, crowded along the year rings;
    // still there at normal zoom (what makes wood read as wood, not as a drawing), but softer and weaker the bigger the pixel,
    // so that they do not shimmer when the view moves (30 to 50 % zoom)
    float poreN = vnoise(vec2(g.x * 0.13 + gy, gy * 1.8) + 11.0);
    float pores = mix(0.22, smoothstep(0.76 - 3.0 * pixMm, 0.84 + pixMm, poreN), 1.0 - smoothstep(0.03, 0.38, pixMm)) * (0.3 + 0.9 * smoothstep(0.35, 0.65, band + 0.3 * (figure - 0.5)));
    // pale lacquered oak: a muted honey-beige, not orange
    vec3 earlyC = vec3(0.8, 0.68, 0.515);
    vec3 lateC = vec3(0.64, 0.505, 0.36);
    vec3 c = mix(earlyC, lateC, clamp(0.12 + lw * 0.42 * smoothstep(0.2, 0.75, band) + (streak - 0.5) * 0.42 + (band - 0.5) * 0.75, 0.0, 1.0));
    c *= 1.0 - pores * vec3(0.17, 0.21, 0.25);
    c *= 0.88 + 0.24 * figure;
    // boards differ a little in tone
    c *= vec3(1.0) + (ph.w - 0.5) * vec3(0.13, 0.16, 0.2) + (bh.w - 0.5) * 0.08;
    // seams between boards and butt joints (tight, slightly darkened, eased edges)
    vec4 sm = smoothstep(0.0, 0.18 + pixMm, vec4(py, pw - py, jx, jl - jx));
    float seam = sm.x * sm.y * sm.z * sm.w;
    float ease = (1.0 - smoothstep(0.0, 0.9 + pixMm, min(py, pw - py))) * 0.12;
    c *= mix(0.35, 1.0, seam) * (1.0 - ease);
    alb = toLin(c);
    float bev = smoothstep(0.0, 0.9, pw - py) - smoothstep(0.0, 0.9, py);
    // raised grain (latewood stands a hair proud of the lacquer)
    grad = vec2(0.0, (streak - 0.5) * 0.02 - bev * 0.07 + (lw - 0.3) * 0.012 * rVis);
    gloss = 0.32;
    rough = 0.28 + 0.12 * figure;
  } else if (kind == 2) {
    // ---- self-healing cutting mat: green with 10 mm grid, 50 mm bold lines, diagonals, knife scars
    vec3 c = vec3(0.17, 0.33, 0.28) * (0.94 + 0.12 * fbmLod(pmm / 18.0, pixMm / 18.0, 3));
    float lw = 0.22;
    vec2 m10 = abs(mod(pmm + 5.0, 10.0) - 5.0);
    vec2 m50 = abs(mod(pmm + 25.0, 50.0) - 25.0);
    float aa = max(pixMm, 0.05);
    float l10 = max(1.0 - smoothstep(lw - aa, lw + aa, m10.x), 1.0 - smoothstep(lw - aa, lw + aa, m10.y));
    float l50 = max(1.0 - smoothstep(0.45 - aa, 0.45 + aa, m50.x), 1.0 - smoothstep(0.45 - aa, 0.45 + aa, m50.y));
    float fadeGrid = min(1.0, (lw * 2.0) / aa);
    vec3 lineC = vec3(0.62, 0.72, 0.52);
    c = mix(c, lineC, max(l10 * 0.55 * fadeGrid, l50 * 0.8));
    float diag = abs(mod(pmm.x - pmm.y + 50.0, 100.0) - 50.0) * 0.7071;
    c = mix(c, lineC, (1.0 - smoothstep(0.15 - aa, 0.15 + aa, diag)) * 0.35);
    // knife scars
    float sc = 0.0;
    for (int k = 0; k < 3; k++) {
      float a = float(k) * 1.7 + 0.4;
      vec2 r = mat2(cos(a), sin(a), -sin(a), cos(a)) * pmm;
      float id = floor(r.y / 7.0);
      float h = hash12(vec2(id, float(k)));
      float seg = step(0.65, vnoise(vec2(r.x / 40.0, id * 3.0 + float(k))));
      float ly = abs(r.y - id * 7.0 - h * 7.0);
      sc = max(sc, (1.0 - smoothstep(0.0, max(0.06, pixMm), ly)) * seg * step(0.5, h) * min(1.0, 0.08 / aa));
    }
    c = mix(c, c * 1.35, sc * 0.6);
    alb = toLin(c);
    gloss = 0.12;
    rough = 0.7;
  } else if (kind == 3) {
    // ---- linen: plain weave of uneven flax threads. Each thread has its own tone and thick/thin
    //      sections (slubs), so from afar it reads as fine irregular streaks along warp AND weft
    //      (not a regular plaid); the weave itself only shows close up.
    float th = 0.55;
    vec2 q = pmm / th;
    vec2 qi = floor(q);
    vec2 f = fract(q) - 0.5;
    float pt = pixMm / th;                                   // pixel size in threads
    float visW = 1.0 - smoothstep(0.12, 0.3, pt);            // weave crossings
    float visT = 1.0 - smoothstep(0.35, 0.9, pt);            // individual thread tones
    // warp (vertical threads, index qi.x) and weft (horizontal, qi.y): each thread's tone drifts
    // along its length (no thread runs one tone across the whole table: that reads as plaid),
    // plus short slubs (thick sections, a few mm long)
    float hW = hash12(vec2(qi.x, 7.0)), hF = hash12(vec2(qi.y, 19.0));
    float warpT = vnoise(vec2(pmm.y / 22.0, hW * 97.0)) - 0.5;
    float weftT = vnoise(vec2(pmm.x / 22.0, hF * 97.0 + 3.0)) - 0.5;
    float slubW = smoothstep(0.72, 0.92, vnoise(vec2(pmm.y / 3.5, hW * 61.0 + 0.5)));
    float slubF = smoothstep(0.72, 0.92, vnoise(vec2(pmm.x / 3.5, hF * 61.0 + 40.5)));
    warpT += slubW * 0.6;
    weftT += slubF * 0.6;
    // what survives sub-thread: band-limited streak noise per direction, fading along the streak
    float sx = fbmLod(vec2(pmm.x / (th * 2.0), pmm.y / 30.0), pt * 0.5, 4) - 0.5;
    float sy = fbmLod(vec2(pmm.x / 30.0 + 7.0, pmm.y / (th * 2.0)), pt * 0.5, 4) - 0.5;
    float over = mod(qi.x + qi.y, 2.0);
    float wx = 1.0 - smoothstep(0.18, 0.5, abs(f.y));
    float wy = 1.0 - smoothstep(0.18, 0.5, abs(f.x));
    float weave = over > 0.5 ? wx : wy;
    float tone = over > 0.5 ? weftT : warpT;
    float avgTone = 0.5 * (warpT + weftT);
    vec3 c = vec3(0.71, 0.655, 0.55);
    c *= 1.0 + 0.08 * (fbm3(pmm / 45.0) - 0.5);
    c *= 1.0 + 0.14 * mix(0.0, mix(avgTone, tone, visW), visT) + 0.07 * (sx + sy) * (1.0 - visT * 0.6);
    c *= mix(1.0, 0.82 + 0.26 * weave, visW);
    // flax: a few darker fleck-like slubs
    c *= 1.0 - 0.12 * smoothstep(0.86, 0.95, vnoise(pmm * vec2(0.4, 2.5) + 3.0)) * visT;
    alb = toLin(c);
    grad = visW * (over > 0.5 ? vec2(0.0, -f.y) : vec2(-f.x, 0.0)) * 0.45;
    rough = 0.95;
  } else if (kind == 4) {
    // ---- kraft paper spread on the desk: once crumpled, flattened again -> planar facets with
    //      soft creases, long fibres, darker blotches
    vec3 c = vec3(0.66, 0.50, 0.33) * (0.92 + 0.16 * fbmLod(pmm / 7.0, pixMm / 7.0, 4));
    c *= 1.0 - 0.06 * smoothstep(0.55, 0.8, fbm3(pmm / 30.0 + 4.0));
    float fibVis = 1.0 - smoothstep(0.05, 0.15, pixMm);
    float fib = vnoise(vec2(pmm.x / 1.6, pmm.y / 0.07));
    float fib2 = smoothstep(0.75, 0.9, vnoise(vec2(pmm.x / 3.0, pmm.y / 0.05) + 9.0));
    c *= mix(1.0, (0.93 + 0.14 * fib) * (1.0 - 0.12 * fib2), fibVis);
    vec2 ca, cb;
    vec2 qk = pmm / 28.0;
    qk += (vnoise4(qk * 0.6 + 2.0).xy - 0.5) * 0.9;
    vec4 v = voronoiB(qk, ca, cb);
    vec2 tA = hash22(ca + 3.0) - 0.5, tB = hash22(cb + 3.0) - 0.5;
    float bnd = smoothstep(0.0, 0.05 + pixMm / 28.0, v.y);
    grad = mix(0.5 * (tA + tB), tA, bnd) * 0.16 + (vnoise4(pmm / 9.0).xy - 0.5) * 0.04;
    // creases: thin light/dark lines where facets meet
    float cl = (1.0 - smoothstep(0.0, 0.012 + pixMm / 28.0, v.y)) * (v.w > 0.5 ? 1.0 : -1.0);
    c *= 1.0 + cl * 0.035 * smoothstep(0.3, 0.7, vnoise(pmm / 14.0 + 6.0));
    alb = toLin(c);
    rough = 0.8;
  } else if (kind == 5) {
    // ---- felt: matted fuzzy fibres (deep red), cloudy density, stray light fibres
    float n = fbmLod(pmm / 0.35, pixMm / 0.35, 4);
    float n2 = fbmLod(pmm / 3.0 + 3.0, pixMm / 3.0, 4);
    float n3 = fbm3(pmm / 25.0 + 9.0);
    vec2 r1 = mat2(0.8, 0.6, -0.6, 0.8) * pmm;
    vec2 r2 = mat2(0.28, -0.96, 0.96, 0.28) * pmm;
    float fibre = max(smoothstep(0.8, 0.9, vnoise(r1 * vec2(0.7, 9.0))), smoothstep(0.8, 0.9, vnoise(r2 * vec2(0.7, 9.0) + 4.0)));
    fibre *= 1.0 - smoothstep(0.04, 0.12, pixMm);
    vec3 c = vec3(0.36, 0.06, 0.07) * (0.72 + 0.42 * n + 0.22 * (n2 - 0.5) + 0.12 * (n3 - 0.5));
    c = mix(c, c * 1.6, fibre * 0.6);
    alb = toLin(c);
    grad = (vec2(vnoise(pmm / 0.5), vnoise(pmm / 0.5 + 9.0)) - 0.5) * 0.25 * (1.0 - smoothstep(0.1, 0.4, pixMm));
    rough = 1.0;
  } else {
    // ---- studio backdrop: plain warm grey paper
    vec3 c = vec3(0.56, 0.55, 0.53) * (0.97 + 0.06 * fbmLod(pmm / 20.0, pixMm / 20.0, 3));
    alb = toLin(c);
    rough = 0.9;
  }
}
`;

export const TABLE_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
uniform vec4 u_rect;  // canvas px rect x0,y0,x1,y1 covered
uniform mat3 u_view;
out vec2 v_canvas;
void main() {
  vec2 c = mix(u_rect.xy, u_rect.zw, a_unit);
  v_canvas = c;
  gl_Position = vec4((u_view * vec3(c, 1.0)).xy, 0.0, 1.0);
}`;

/** The card's shadow on the table: coverage 0..1 for the lamp lp (slot position / direction) with penumbra slope sl. */
const CARD_SHADOW = /* glsl */ `
${SHEET_RIM}${CARD_TEAR}
float boxSd(vec2 pmm) {
  if (u_tearA.x > 0.5) return -cardTearAt(pmm * u_pxPerMm, u_cardSize).r / u_pxPerMm;
  vec2 hm = u_cardSize * 0.5 / u_pxPerMm;
  vec2 d = abs(pmm - hm) - hm;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); // + outside
}
/** Height (mm) of the card's edge nearest to pmm: where the sheet bends up, its shadow opens (sheet/sheet.ts). */
float cardLift(vec2 pmm) {
  return u_cardH + sheetRim(clamp(pmm * u_pxPerMm / u_cardSize, 0.0, 1.0));
}
float cardShadow(vec2 pmm, float h, vec4 lp, float sl) {
  vec3 d = lp.xyz - vec3(pmm, 0.0) * lp.w;
  vec2 dir = d.xy / max(d.z, 0.12 * length(d));
  float pen = 0.12 + h * (0.1077 + 1.538 * sl);
  return 1.0 - smoothstep(-pen, pen, boxSd(pmm + dir * h));
}`;

/** A new surface (a tape strip) gets all of both shadow lamps: 1 into the height buffer's G and B. */
export const LIT_FS = /* glsl */ `${HEADER}
out vec4 o;
void main() { o = vec4(1.0); }`;

/** How much of the two shadow lamps still reaches the table beside the card, into the height buffer's G and B (shaders/shadow.ts). */
export const TABLE_LIT_FS = /* glsl */ `${HEADER}
in vec2 v_canvas;
out vec4 o;
uniform vec2 u_cardSize;
uniform float u_pxPerMm;
uniform float u_cardH;
uniform float u_shadowStr;
uniform float u_low;
uniform int u_nS;
uniform vec4 u_sPos[2];
uniform vec4 u_sPar[2];
${CARD_SHADOW}
${SHEET_CORNER}
void main() {
  // (with a corner: only the table that shows because the outline is drawn back there)
  if (u_corner.w > 0.0) { vec2 e = min(v_canvas, u_cardSize - v_canvas); if (min(e.x, e.y) > cornerIn(v_canvas) * u_pxPerMm) discard; }
  // (a card with a shape: only what is beside it)
  if (u_tearA.x > 1.5 && cardTearAt(v_canvas, u_cardSize).r > 0.0) discard;
  vec2 p = v_canvas / u_pxPerMm;
  float h = cardLift(p);
  float a = cardShadow(p, h, u_sPos[0], u_sPar[0].x) * u_shadowStr;
  float b = u_nS > 1 ? cardShadow(p, h, u_sPos[1], u_sPar[1].x) * u_shadowStr : 0.0;
  o = vec4(1.0, 1.0 - a, 1.0 - b, 1.0);
  o.r = u_low;   // the height of what lies beside the card (the table: 0), written only where the card does not fill its rectangle
}`;

export const TABLE_FS = /* glsl */ `${HEADER}
in vec2 v_canvas;
// (single output: the table's height, 0, is a clear; see piece.ts HEIGHT_FS for why no MRT)
layout(location=0) out vec4 o_color;
uniform int u_surface;
uniform vec2 u_cardSize;    // canvas px
uniform float u_pxPerMm;
uniform float u_scale;
uniform float u_cardH;      // mm: the card's top where its edge rests on the table
uniform vec4 u_turn;        // the table under the card: cos, sin, shift mm (render/tablePlace.ts)
uniform float u_shadowStr;
uniform int u_nS;           // shadow slots (key + one fill), Renderer.setShadowSlots
uniform vec4 u_sPos[2];     // light position mm (w 1) or direction (w 0)
uniform vec4 u_sPar[2];     // x: penumbra slope
uniform vec3 u_sTint[2];    // per-channel fraction of the light a full shadow of that slot removes
${COLOR}
${NOISE}
${VORONOI}
${LIGHT_UNIFORMS}
${RIG}
${SURFACES}
${CARD_SHADOW}
void main() {
  vec2 pmm = v_canvas / u_pxPerMm;
  float pixMm = 1.0 / (u_scale * u_pxPerMm);
  vec3 alb; vec2 grad; float gloss, rough;
  mat2 turn = mat2(u_turn.x, u_turn.y, -u_turn.y, u_turn.x);
  vec2 mid = u_cardSize * 0.5 / u_pxPerMm;
  surface(u_surface, turn * (pmm - mid) + mid + u_turn.zw, pixMm, alb, grad, gloss, rough);
  grad = grad * turn;
  vec3 N = normalize(vec3(-grad, 1.0));
  vec3 P = vec3(pmm, 0.0);
  Rig rg;
  vec3 lit = shadePaper(alb, N, N, N, P, gloss, rough, 0.0, 0.0, vec3(0.0), 0.0, vec2(0.0), 0.0, rg);
  // card shadows, one per shadow slot (the card is never perfectly flat: it lifts a little)
  float h = cardLift(pmm);
  vec3 f = vec3(1.0);
  for (int k = 0; k < 2; k++) {
    if (k >= u_nS) break;
    f -= u_sTint[k] * (cardShadow(pmm, h, u_sPos[k], u_sPar[k].x) * u_shadowStr);
  }
  // contact shade: deep where the edge rests on the table, light gets in where it is lifted
  float ao = 1.0 - smoothstep(0.0, 0.7 + 0.5 * h, boxSd(pmm));
  f *= 1.0 - ao * 0.32 / (1.0 + 0.7 * h) * u_shadowStr;
  // lacquer: one wide soft shine on the side of the window
  vec2 toKey = u_sPos[0].xy - mid * u_sPos[0].w;
  f *= 1.0 + 0.4 * gloss * clamp(dot(pmm - mid, toKey) / max(length(toKey) * length(mid), 1.0), -0.6, 1.0);
  lit *= f;
  o_color = vec4(toSrgb(lit), 1.0);
}`;
