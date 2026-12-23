/** GLSL of the candle behind the card. Small programs with one colour output each, compiled on first use. */
import { CARD_TEAR } from '../render/shaders/cardTear';
import { COLOR, HEADER } from '../render/shaders/common';

/** The night: what is left of the daylight, and the colour of a flame behind paper (about 1900 K seen by an eye used to lamps). */
const NIGHT = /* glsl */ `
const vec3 DARK = vec3(0.017, 0.018, 0.023);
const vec3 WARM = vec3(1.0, 0.56, 0.22);
/** Light of the flame around the card, on whatever it lies on: falls off from the card's edge (mm outside it). */
vec3 around(float mm) { return DARK + WARM * 0.95 * exp(-max(mm, 0.0) / 11.0) + WARM * 0.22 * exp(-max(mm, 0.0) / 60.0); }
float outsideOf(vec2 c, vec2 card) { return length(max(abs(c - card * 0.5) - card * 0.5, 0.0)); }
`;

/** Clouds of fibres (canvas mm): what makes a lit sheet look like paper. */
const CLOUDS = /* glsl */ `
uniform sampler2D u_noise;
uniform vec2 u_seed;
float clouds(vec2 mm, float cv) {
  vec2 p = (mm + u_seed) / 256.0;
  float n = 0.5 * texture(u_noise, p / 5.0).r + 0.3 * texture(u_noise, p / 1.4 + 0.31).g + 0.2 * texture(u_noise, p / 0.4 + 0.77).b;
  return max(1.0 + cv * 3.6 * (n - 0.5), 0.2);
}
// laid paper (three/material/paperTiles.ts laid): the way of its grain, how much its lines show
uniform vec3 u_laid;
float laidLines(vec2 mm) {
  if (u_laid.z <= 0.0) return 1.0;
  float a = dot(mm, u_laid.xy), c = (fract(dot(mm, vec2(-u_laid.y, u_laid.x)) / 25.2) - 0.5) * 25.2, w = fwidth(a);
  float wander = texture(u_noise, mm / 90.0).r - 0.5;
  float lines = cos(6.2831853 * a / 0.9 + 1.2 * wander) * (0.75 + wander) * (1.0 - smoothstep(0.2, 0.5, w / 0.9));
  float chain = exp(-c * c / 0.1), beside = exp(-c * c / 2.6);
  return 1.0 + u_laid.z * (lines + 1.8 * chain - 0.5 * beside);
}
`;

/** One sheet of paper as a light filter (multiplied into the light that has come this far). */
export const SHEET_FS = /* glsl */ `${HEADER}
${COLOR}
${CLOUDS}
in vec2 v_tex;
in vec2 v_canvas;
out vec4 o;
uniform vec2 u_texSize;
uniform sampler2D u_albedo;
uniform sampler2D u_fields;
uniform sampler2D u_glue;
uniform float u_k;          // target px per texel
uniform float u_pxPerMm;
uniform vec4 u_paper;       // T, dye exponent, cloudiness, opacity
uniform vec4 u_base;        // linear paper colour; w = 1: nothing is printed on it
uniform vec3 u_tint;        // linear colour under the print
uniform float u_glueGain;   // glue fills the pores: the sheet lets more through there
uniform vec2 u_card;
void main() {
  vec2 uv = v_tex / u_texSize;
  vec4 F = texture(u_fields, uv);
  float cov = clamp(F.r * u_k + 0.5, 0.0, 1.0) * u_paper.w;
  if (cov < 0.004 || any(lessThan(v_canvas, vec2(0.0))) || any(greaterThan(v_canvas, u_card))) discard;
  vec3 c = u_base.w > 0.5 ? u_base.rgb : toLin(texture(u_albedo, uv).rgb) * u_tint;
  vec3 t = u_paper.x * pow(min(c / 0.9, vec3(1.0)), vec3(u_paper.y)) * clouds(v_canvas / u_pxPerMm, u_paper.z) * laidLines(v_canvas / u_pxPerMm);
  t *= 1.0 + u_glueGain * texture(u_glue, uv).r;
  // a fold that was opened out again: a thin line of broken, matted fibres
  t *= 1.0 - 0.38 * (1.0 - exp(-max(F.b, 0.0) / 0.05));
  // folded over: twice the paper
  t = mix(t, t * u_paper.x, clamp(F.g, 0.0, 1.0));
  o = vec4(mix(vec3(1.0), min(t, vec3(1.0)), cov), 1.0);
}`;

/** The card itself, with what is printed on it (written, not multiplied: it is the first filter). */
export const CARD_FS = /* glsl */ `${HEADER}
${COLOR}
${CLOUDS}
in vec2 v_canvas;
out vec4 o;
uniform sampler2D u_img;
uniform float u_hasImg;
uniform vec4 u_imgMap;      // canvas px -> uv: (c - xy) * zw
uniform vec4 u_paper;
uniform vec4 u_base;
uniform float u_pxPerMm;
void main() {
  vec3 c = u_base.rgb;
  if (u_hasImg > 0.5) c *= toLin(texture(u_img, (v_canvas - u_imgMap.xy) * u_imgMap.zw).rgb);
  o = vec4(u_paper.x * pow(min(c / 0.9, vec3(1.0)), vec3(u_paper.y)) * clouds(v_canvas / u_pxPerMm, u_paper.z) * laidLines(v_canvas / u_pxPerMm), 1.0);
}`;

/** The creases of a crumpled card, in the light that comes through it (multiplied into the card's own filter). */
export const CREASES_FS = /* glsl */ `${HEADER}
in vec2 v_canvas;
out vec4 o;
uniform sampler2D u_map;     // slope x, slope y (mm per mm, y down), height mm, distance to a crack mm (crumple/bake.ts)
uniform mat3 u_toMap;
uniform vec4 u_turn;         // slope of the map -> slope on the canvas (2x2, by columns)
uniform vec2 u_flame;
uniform float u_relief, u_pxPerMm;
in vec2 v_tex;
uniform sampler2D u_fields;  // only for a piece that was moved: its outline (u_k > 0), so it takes its own creases along
uniform vec2 u_texSize;
uniform float u_k;
void main() {
  float cov = u_k > 0.0 ? clamp(texture(u_fields, v_tex / u_texSize).r * u_k + 0.5, 0.0, 1.0) : 1.0;
  if (cov < 0.004) discard;
  vec2 uv = (u_toMap * vec3(v_canvas, 1.0)).xy;
  vec4 m = texture(u_map, uv);
  vec2 g = (m.x * u_turn.xy + m.y * u_turn.zw) * u_relief;
  // a facet turned to the flame catches more of it than one turned away (part of the light comes from everywhere behind)
  float turned = clamp(1.0 - 0.75 * dot(g, (v_canvas - u_flame) / u_pxPerMm) / 80.0, 0.45, 1.6);
  // where the paper is bent sharply its fibres are broken and matted: a thin dark line
  float bend = abs(textureLod(u_map, uv, 3.0).z - m.z) * abs(u_relief);
  // where the print has cracked off there is only bare paper in the way
  float crack = smoothstep(0.08, -0.08, m.w);
  o = vec4(mix(vec3(1.0), vec3(turned * (1.0 - 0.45 * (1.0 - exp(-bend / 0.12))) * (1.0 + 0.5 * crack)), cov), 1.0);
}`;

/** What fire left on the card, in the light that comes through (burn/): pass 0 multiplies the brown rim in, pass 1 opens the
 *  holes wide, as wide as a window with nothing behind it. */
export const BURN_FS = /* glsl */ `${HEADER}
in vec2 v_canvas;
out vec4 o;
uniform sampler2D u_burn;    // the card's burn as the day picture has it (render/burnCard.ts): rgb = how brown, a = hole
uniform vec2 u_card;
uniform float u_pass;
void main() {
  vec4 m = texture(u_burn, v_canvas / u_card);
  // (light goes through brown paper and is taken twice over on the way: far darker than it looks by day)
  o = u_pass < 0.5 ? vec4(pow(m.rgb, vec3(2.6)), 1.0) : vec4(m.a);
}`;

/** Ink: a felt tip colours the light, crayon and paint stop most of it. */
export const INK_FS = /* glsl */ `${HEADER}
${COLOR}
in vec2 v_tex;
out vec4 o;
uniform vec2 u_texSize;
uniform sampler2D u_ink;
uniform float u_soaks, u_opacity;
void main() {
  vec4 i = texture(u_ink, v_tex / u_texSize);
  o = vec4(mix(vec3(1.0), u_soaks > 0.5 ? toLin(i.rgb) : vec3(1.0 - 0.9 * i.a), u_opacity), 1.0);
}`;

/** Things without a paper outline (tape, craft things), painted flat on the card beforehand (flat.ts). */
export const FLAT_FS = /* glsl */ `${HEADER}
in vec2 v_tex;
out vec4 o;
uniform vec2 u_texSize;
uniform sampler2D u_flat;
void main() { vec4 v = texture(u_flat, v_tex / u_texSize); o = vec4(v.rgb * v.rgb, v.r); }`;

/** A smear of glue, from its own map (glue/strokes.ts): how much more light the soaked paper lets through (added). */
export const SMEAR_FS = /* glsl */ `${HEADER}
in vec2 v_tex;
in vec2 v_canvas;
out vec4 o;
uniform vec2 u_texSize;
uniform sampler2D u_map;
uniform float u_gain, u_heightMm;
uniform vec2 u_card;
void main() {
  if (any(lessThan(v_canvas, vec2(0.0))) || any(greaterThan(v_canvas, u_card))) discard;
  vec4 g = texture(u_map, v_tex / u_texSize);
  // the film and the ridges the brush left, mm: a thin film has soaked in only half, a ridge all the way
  float mm = 0.05 * g.g + u_heightMm * g.b;
  o = vec4(vec3(u_gain * smoothstep(0.02, 0.6, g.g) * (0.12 + 1.7 * (1.0 - exp(-mm / 0.16)))), 1.0);
}`;

/** A window resets the light to what the flame gives; also used to hide a window under the pieces above it (alpha only). */
export const HOLE_FS = /* glsl */ `${HEADER}
in vec2 v_tex;
in vec2 v_canvas;
out vec4 o;
uniform vec2 u_texSize;
uniform sampler2D u_fields;
uniform float u_k;
uniform vec2 u_card;
void main() {
  float cov = clamp(texture(u_fields, v_tex / u_texSize).r * u_k + 0.5, 0.0, 1.0);
  if (cov < 0.004 || any(lessThan(v_canvas, vec2(0.0))) || any(greaterThan(v_canvas, u_card))) discard;
  o = vec4(vec3(cov), cov);
}`;

/** The scrap of tissue paper: as a light filter (u_day = 0) and as the paper seen in the hole by day. */
export const TISSUE_FS = /* glsl */ `${HEADER}
${COLOR}
${CLOUDS}
in vec2 v_tex;
in vec2 v_canvas;
out vec4 o;
uniform vec4 u_paper;
uniform vec4 u_base;
uniform float u_pxPerMm, u_day;
uniform vec2 u_texSize;
uniform sampler2D u_cut;     // the scrap as it was cut (coverage)
void main() {
  float cov = texture(u_cut, v_tex / u_texSize).r;
  if (cov < 0.004) discard;
  vec2 mm = v_canvas / u_pxPerMm + u_seed;
  // tissue is never quite flat: long soft creases
  float w = texture(u_noise, mm / (256.0 * 7.0)).r * 7.0 + texture(u_noise, mm.yx / (256.0 * 17.0)).g * 9.0;
  float crease = pow(1.0 - abs(fract(w) - 0.5) * 2.0, 14.0);
  float cl = clouds(v_canvas / u_pxPerMm, u_paper.z);
  if (u_day > 0.5) {
    vec3 c = u_base.rgb * (0.86 + 0.14 * cl) * (1.0 + 0.10 * crease);
    o = vec4(toSrgb(c), 1.0) * 0.86 * cov;
    return;
  }
  o = vec4(mix(vec3(1.0), min(u_paper.x * pow(min(u_base.rgb / 0.9, vec3(1.0)), vec3(u_paper.y)) * cl * (1.0 - 0.16 * crease), vec3(1.0)), cov), 1.0);
}`;

/** A piece behind the card as it is seen in an open window by day. */
export const SEEN_FS = /* glsl */ `${HEADER}
${COLOR}
in vec2 v_tex;
out vec4 o;
uniform vec2 u_texSize;
uniform sampler2D u_albedo;
uniform sampler2D u_fields;
uniform float u_k, u_opacity;
uniform vec4 u_base;
void main() {
  vec2 uv = v_tex / u_texSize;
  float cov = clamp(texture(u_fields, uv).r * u_k + 0.5, 0.0, 1.0) * u_opacity;
  if (cov < 0.004) discard;
  vec3 c = u_base.w > 0.5 ? toSrgb(u_base.rgb) : texture(u_albedo, uv).rgb;
  o = vec4(c * cov, cov);
}`;

/** The hole itself by day: what lies behind (u_see), in the shade of the card's edge. */
export const WINDOW_FS = /* glsl */ `${HEADER}
${COLOR}
in vec2 v_tex;
in vec2 v_canvas;
out vec4 o;
uniform vec2 u_texSize;
uniform sampler2D u_fields;
uniform sampler2D u_see;
uniform float u_k;
uniform float u_mmPerTex;
uniform vec2 u_toLamp;      // texels: where the card's edge would have to be to shade this spot
uniform float u_deepMm;     // how far below the card's face lies what is seen
uniform float u_print;
uniform vec2 u_card;
void main() {
  vec2 uv = v_tex / u_texSize;
  float d = texture(u_fields, uv).r;
  vec4 see = texelFetch(u_see, ivec2(gl_FragCoord.xy), 0);
  float cov = clamp(d * u_k + 0.5, 0.0, 1.0) * see.a;
  if (cov < 0.004 || any(lessThan(v_canvas, vec2(0.0))) || any(greaterThan(v_canvas, u_card))) discard;
  float mm = d * u_mmPerTex;
  vec3 c;
  if (u_print > 0.5) {
    // paper for a printer: a white hole with a thin line to cut along
    c = mix(vec3(0.18), vec3(1.0), smoothstep(0.16, 0.30, mm));
  } else {
    float open = clamp(texture(u_fields, uv + u_toLamp / u_texSize).r * u_mmPerTex / max(0.35 * u_deepMm, 0.12) + 0.5, 0.0, 1.0);
    float sky = 0.62 + 0.38 * smoothstep(0.0, 1.1 * u_deepMm + 0.15, mm);
    c = toLin(see.rgb) * mix(0.42, 1.0, open) * sky;
  }
  o = vec4(toSrgb(c) * cov, cov);
}`;

/** The night picture: the day's, nearly dark, and the flame through everything. */
export const LIGHT_FS = /* glsl */ `${HEADER}
precision highp float;
${COLOR}
${NIGHT}
out vec4 o;
uniform sampler2D u_day;
uniform sampler2D u_T;
uniform vec4 u_map;         // canvas px of the target's pixel 0; canvas px per target px
uniform vec2 u_card;
uniform float u_pxPerMm;
${CARD_TEAR}
uniform vec4 u_flame;       // canvas px; brightness; lean of the tip (mm)
uniform float u_mip;        // mip whose texel is about 1.5 mm
uniform float u_expo;       // how much longer the camera looks at a card that lets little through (pass.ts nightExposure)
uniform vec3 u_waver;       // how far the flame stands from its resting place (mm), and how high it burns (1 = steady)
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 d4 = texelFetch(u_day, p, 0);
  vec3 day = toLin(d4.rgb);
  vec2 c = u_map.xy + gl_FragCoord.xy * u_map.zw;
  float out_ = outsideOf(c, u_card);
  if (u_tearA.x > 1.5) out_ = max(0.0, -cardTearAt(c, u_card).r);
  if (out_ > 0.0) {
    o = vec4(toSrgb(day * around(out_ / u_pxPerMm)), d4.a);
    return;
  }
  vec3 T = texelFetch(u_T, p, 0).rgb;
  vec2 q = (c - u_flame.xy) / u_pxPerMm;
  float r = 0.5 * u_card.x / u_pxPerMm;
  float d2 = dot(q, q) / (r * r);
  float E = u_flame.z * (0.28 + 0.82 * pow(1.0 / (1.0 + d2), 1.5) + 0.55 * exp(-d2 * 9.0));
  // a flame is a tall narrow body: brightest to the sides, a little less straight up, and below it the wax and its pool
  // take a broad soft share (no edge, no shape of a candle). How far down that reaches follows how high the flame stands.
  float tall = 0.5 * max(u_card.y - u_flame.y, 0.2 * u_card.y) / u_pxPerMm;
  float down = q.y / length(vec3(q, tall));
  E *= (1.0 - 0.34 * smoothstep(0.15, 0.95, down)) * (1.0 - 0.1 * smoothstep(0.55, 1.0, -down));
  // every hole looks at the flame from its own side: as the flame moves, one brightens while its neighbour dims, and the
  // spot of light in it shifts a hair
  float hole = 1.0 - texelFetch(u_T, p, 0).a;
  vec2 mm = c / u_pxPerMm;
  vec2 way = vec2(sin(1.9 * mm.x + 1.1 * mm.y), sin(1.6 * mm.y - 0.9 * mm.x + 2.0));
  if (u_waver.x != 0.0 || u_waver.y != 0.0) {
    vec2 step_ = vec2(u_waver.x, -u_waver.y) * 0.14 * u_pxPerMm / u_map.zw / vec2(textureSize(u_T, 0));
    float moved = 1.0 - textureLod(u_T, (vec2(p) + 0.5) / vec2(textureSize(u_T, 0)) - step_, 0.0).a;
    T = max(T + moved * moved - hole * hole, T * 0.5);
    hole = max(hole, moved);
  }
  vec3 L = T * E * 7.0 * WARM;
  L *= 1.0 + min(2.0 * hole, 1.0) * 0.085 * dot(way, u_waver.xy);
  // whiter close to the flame, more orange further out and where there is more paper in the way; a low flame burns redder
  float near_ = exp(-d2 * 5.0);
  float thick = 1.0 - smoothstep(0.01, 0.09, T.r);
  float low = clamp(1.0 - u_waver.z, 0.0, 0.2);
  L *= vec3(1.0, 1.0 + 0.09 * near_ - 0.05 * min(d2, 1.5) - 0.06 * thick - 0.6 * low, 1.0 + 0.28 * near_ - 0.1 * min(d2, 1.5) - 0.12 * thick - 1.3 * low);
  // the longer look at a thick card; what is bright already (a window) holds its colour, as a phone does at night
  float longer = 1.0 + (u_expo - 1.0) * exp(-L.r * L.r); // (rises all the way: no tone turns round)
  // (light that wandered a long way through thick paper comes out warmer: the fibres take the blue first)
  L *= longer * vec3(1.0, pow(longer, -0.16), pow(longer, -0.5));
  // the darkest light drowns in the dark of the room
  float m = max(L.r, 1e-5);
  L *= m * m / (m * m + 0.24 / u_expo);
  // the flame itself, where nothing is in front of it
  float open = smoothstep(0.66, 0.80, min(T.r, min(T.g, T.b)));
  if (open > 0.0) {
    float y = clamp((q.y + 15.0) / 22.0, 0.0, 1.0);   // 0 tip, 1 foot
    float x = abs(q.x - u_flame.w * (1.0 - y));
    float w = 4.4 * pow(y, 0.75) * sqrt(max(1.0 - pow(y, 3.0), 0.0));
    float body = 1.0 - smoothstep(w - 1.6, w + 0.5, x);
    body *= smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.93, 1.0, y));
    // the air behind the card: bright round the flame, amber further away
    vec3 air = vec3(1.7, 0.62, 0.12) * T * u_flame.z * (0.85 + 1.2 * exp(-dot(q, q) / 420.0));
    // (the breath of blue at the very foot of a flame)
    vec3 fire = mix(vec3(3.4, 2.6, 1.3), vec3(0.9, 1.3, 2.6), smoothstep(0.84, 0.99, y));
    L = mix(L, air + fire * body * u_flame.z * mix(1.0, 0.45, smoothstep(0.7, 0.95, y)), open);
  }
  // round every opening a little of it catches the paper, and the front is not quite dark
  vec2 px = 1.0 / vec2(textureSize(u_T, 0)), uv = gl_FragCoord.xy * px;
  float s = exp2(u_mip);
  vec3 near = 0.25 * (textureLod(u_T, uv + px * s * vec2(0.7, 0.3), u_mip).rgb + textureLod(u_T, uv + px * s * vec2(-0.3, 0.7), u_mip).rgb
    + textureLod(u_T, uv + px * s * vec2(-0.7, -0.3), u_mip).rgb + textureLod(u_T, uv + px * s * vec2(0.3, -0.7), u_mip).rgb);
  L += near * WARM * E * (0.02 + 0.13 * day);
  L += day * (DARK * 0.65 + WARM * 0.022 * E);
  o = vec4(toSrgb(vec3(1.0) - exp(-1.2 * L)), 1.0);
}`;

/** The same over a picture that shows a crumpled card with its wavy edge already (3D paper, Ray traced): the light comes from where the paper was. */
export const LIGHT_BENT_FS = LIGHT_FS
  .replace('uniform vec2 u_card;', `uniform vec2 u_card;
uniform sampler2D u_edge;    // the way back (crumple/edge.ts), mm
uniform vec2 u_cardMm;
uniform float u_outMm;`)
  .replace('float out_ = outsideOf(c, u_card);', `c += textureLod(u_edge, (c / u_pxPerMm + u_outMm) / (u_cardMm + 2.0 * u_outMm), 0.0).xy * u_pxPerMm;
  float out_ = outsideOf(c, u_card);
  p = clamp(ivec2((clamp(c, vec2(1.0), u_card - 1.0) - u_map.xy) / u_map.zw), ivec2(0), textureSize(u_T, 0) - 1);`)
  .replace('uv = gl_FragCoord.xy * px;', 'uv = (vec2(p) + 0.5) * px;');

/** The table round the card on screen: multiplied over the desk that is already there. */
export const DESK_FS = /* glsl */ `${HEADER}
${COLOR}
${NIGHT}
out vec4 o;
uniform vec2 u_vp;
uniform vec4 u_view;        // pan (css px), zoom, dpr
uniform vec2 u_card;
uniform float u_pxPerMm;
${CARD_TEAR}
uniform float u_add;        // 0: what the darkness leaves of the desk (multiply); 1: the glow round the card (add)
void main() {
  vec2 c = (vec2(gl_FragCoord.x, u_vp.y - gl_FragCoord.y) / u_view.w - u_view.xy) / u_view.z;
  float mm = (u_tearA.x > 1.5 ? max(0.0, -cardTearAt(c, u_card).r) : outsideOf(c, u_card)) / u_pxPerMm;
  o = u_add > 0.5 ? vec4(vec3(0.24, 0.125, 0.03) * exp(-mm / 9.0) + vec3(0.07, 0.036, 0.008) * exp(-mm / 38.0), 0.0) : vec4(toSrgb(around(mm)), 1.0);
}`;
