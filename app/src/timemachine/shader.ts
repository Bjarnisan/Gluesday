/**
 * The ageing shader. One program, three kinds of draw: the surface with the card on it (mode 0), one piece that has let
 * go (mode 1, and its shadow, mode 2), and the things of the story that hold the card (mode 3: magnet, paper clip).
 *
 * The maps are made once (maps.ts); only `u_t` changes while the slider moves, so a frame costs a few milliseconds.
 * The colour that is drawn is the card as it was lit, plus (aged colour - colour it was made with) times the light on it:
 * at year 0 it is the user's card exactly.
 */
import { INKS, MATERIALS } from './model';

export const MAX_FALLERS = 63;

export const VERT = `#version 300 es
in vec2 a_pos;
uniform vec4 u_quad; // output px: x0 y0 x1 y1
uniform vec2 u_out;
out vec2 v_px;
void main() {
  vec2 p = mix(u_quad.xy, u_quad.zw, a_pos);
  v_px = p;
  gl_Position = vec4(p.x / u_out.x * 2.0 - 1.0, 1.0 - p.y / u_out.y * 2.0, 0.0, 1.0);
}`;

const M = (id: string): number => MATERIALS.findIndex((m) => m.id === id);
const I = (id: string): number => INKS.findIndex((m) => m.id === id);

export const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 v_px;
out vec4 o;

uniform int u_mode;
uniform vec3 u_view;      // card px of output (0,0), card px per output px
uniform vec2 u_card;      // card size, px
uniform float u_pxmm;
uniform float u_t;        // years
uniform int u_story;      // 0 fridge, 1 shoebox, 2 wallet, 3 table
uniform float u_light, u_warmth, u_dust, u_fox, u_wear, u_oil, u_coffee, u_folds;
uniform vec4 u_mat[${MATERIALS.length}];  // fade, yellow, amount, wear
uniform vec4 u_ink[${INKS.length}];   // fade, r, g, b
uniform float u_inkWear[${INKS.length}];
uniform vec4 u_fall[${MAX_FALLERS + 1}]; // year it lets go, class of its fixing, class of the thing, rate of its skill
uniform int u_id;         // mode 1 / 2: which piece
uniform vec4 u_pose;      // mode 1 / 2: centre x y (card px), offset x y (card px), already scaled by how far it is
uniform vec2 u_turn;      // mode 1 / 2: angle (rad), lift (mm)
uniform float u_cardRate;
uniform float u_shed;
uniform int u_shaped;     // the card is no rectangle: where it is, the picture's alpha says
uniform vec2 u_hold;      // how far from the rectangle's edge its paper begins, where the magnet or the clip holds it (px)
const int GLITTER = ${M('glitter-flakes')};
uniform vec3 u_glint;
uniform vec4 u_own;      // mode 1: the piece's own colour and how solid it is (a = 0: as pictured)

uniform sampler2D u_c, u_a, u_m, u_k, u_c2, u_a2, u_m2, u_k2, u_b;
uniform sampler2D u_s, u_s2;     // what spilt cocoa multiplies the colour by (top, under)

uniform sampler2D u_noise;
// ---- noise (a seeded 256 x 256 table: the same on every run, and cheap to compile) ------------
float h(ivec2 c, int k) { return texelFetch(u_noise, (c + ivec2(k * 37, k * 17)) & 255, 0).g; }
float soft(vec2 q) {
  vec2 i = floor(q), f = q - i;
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(u_noise, (i + f + 0.5) / 256.0, 0.0).r;
}
float vn(vec2 p, int k) {
  vec2 q = p + vec2(float(k * 37), float(k * 17));
  float v = 0.62 * soft(mat2(0.80, 0.60, -0.60, 0.80) * q) + 0.38 * soft(mat2(0.45, -0.89, 0.89, 0.45) * q * 2.17 + 19.5);
  return clamp((v - 0.5) * 1.3 + 0.5, 0.0, 1.0);
}
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float sat01(float v) { return clamp(v, 0.0, 1.0); }

float roundBox(vec2 p, vec2 half_, float r) {
  vec2 q = abs(p) - half_ + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// ---- the story's hardware ------------------------------------------------------------------------
vec2 magnetAt() { return vec2(u_card.x * 0.5, 9.0 * u_pxmm) + u_hold; }
const float MAGNET_MM = 8.0;
// a paper clip over the top edge: two rounded loops of wire, distance in mm
float clipMm(vec2 p) {
  vec2 q = (p - u_hold) / u_pxmm - vec2(u_card.x / u_pxmm * 0.82, 11.0);
  float outer = abs(roundBox(q, vec2(4.6, 17.0), 4.6));
  float inner = abs(roundBox(q - vec2(-0.4, -1.5), vec2(2.6, 12.5), 2.6));
  return min(outer, inner);
}

// ---- ageing one point of one surface -----------------------------------------------------------
/**
 * a: the colour it was made with. p: where on the card (px), r: where on the surface itself (for things that travel with
 * it). cls: material, ink: what lies on it, rate: how fast this skill's materials age, edge: mm from its own cut edge,
 * halo: how near a raised edge, covered: years it was kept from the light.
 */
vec3 age(vec3 a, vec2 p, int cls, int ink, float rate, float edge, float halo, float covered) {
  float t = u_t;
  if (t <= 0.0) return a;
  vec2 mm = p / u_pxmm;
  float bl = vn(mm / 18.0, 11), mi = vn(mm / 2.6, 12), gr = vn(mm / 0.14, 13), oi = vn(mm / 14.0, 14);
  vec4 mat = u_mat[cls];
  vec4 ik = u_ink[ink];
  float td = t * u_warmth * rate;
  float light = u_light * (1.3 - 0.55 * p.x / u_card.x - 0.2 * p.y / u_card.y);
  float d = (light * max(0.0, t - covered) + 0.03 * t) * (0.82 + 0.36 * bl) * rate;
  float lu = lum(a);
  float chroma = max(a.r, max(a.g, a.b)) - min(a.r, min(a.g, a.b));
  float colourful = sat01(chroma * 2.2 + (1.0 - lu) * 0.75);
  bool isPaint = ink > 0;

  // ---- light fading: a first-order loss, channel by channel ---------------------------------
  float half_ = isPaint ? ik.x : mat.x;
  if (half_ > 0.0) {
    vec3 k = ik.yzw;
    vec3 pale = isPaint ? vec3(0.90, 0.86, 0.77) : vec3(0.79, 0.72, 0.62);
    if (!isPaint) {
      // green dye loses its yellow first and turns blue-grey; blue goes a little early
      if (a.g > a.r && a.g > a.b) k = vec3(1.0, 1.0, 2.4);
      else if (a.b > a.r && a.b > a.g) k = vec3(1.0, 1.25, 1.0);
      pale = mix(pale, vec3(lum(pale)), 0.15);
    }
    vec3 f = 0.9 * (1.0 - exp2(-d * k / half_));
    // black (carbon) in a print stays when the colours go
    float black = (ink == ${I('offset')} || ink == ${I('riso')}) ? smoothstep(0.28, 0.08, lu) : 0.0;
    a = mix(a, pale, f * colourful * (1.0 - 0.85 * black));
    a += (gr - 0.5) * 0.11 * f.g * colourful;
  }
  if (ink == ${I('photo')}) {
    // in the dark the cyan dye goes first: the print turns warm and flat
    float dk = 1.0 - exp(-td / 90.0);
    a += (1.0 - a) * vec3(0.30, 0.08, 0.0) * dk;
    a = mix(a, lum(a) * vec3(1.08, 0.96, 0.74) + vec3(0.03, 0.0, 0.0), 0.35 * dk);
  }
  if (ink == ${I('poster')} && lu < 0.82) {
    // chalky paint cracks and flakes off
    float fl = vn(mm / 0.9, 21) * 0.7 + vn(mm / 0.3, 22) * 0.3;
    float gone = smoothstep(0.02, -0.02, fl - (0.34 * (1.0 - exp(-td / 45.0)) + 0.12 * u_wear * (1.0 - exp(-t / 8.0))));
    a = mix(a, vec3(0.84, 0.79, 0.69), gone);
  }
  if (ink == ${I('crayon')}) {
    // wax bloom: a pale haze, and it rubs away in the pocket
    a = mix(a, vec3(0.86), 0.16 * sat01(1.0 - exp(-td / 30.0)) * smoothstep(0.35, 0.8, vn(mm / 1.6, 23)) * colourful);
  }
  if ((ink == ${I('pencil')} || ink == ${I('crayon')}) && lu < 0.75) {
    a = mix(a, vec3(0.84, 0.80, 0.71), sat01(u_wear * (1.0 - exp(-t / 12.0)) * smoothstep(0.3, 0.75, mi) * 0.75));
  }

  // ---- yellowing and browning ----------------------------------------------------------------
  if (mat.y > 0.0) {
    float y = mat.z * (1.0 - exp(-(td + 0.25 * d) / mat.y));
    float e = exp(-max(edge, 0.0) / 3.0);
    float yy = min(1.4, y * (0.7 + 0.6 * bl) + y * e * 0.55);
    bool seeThrough = cls >= ${M('tape-clear')} && cls <= ${M('glue-hot')};
    if (cls == ${M('newspaper')}) a *= 1.0 - yy * vec3(0.09, 0.22, 0.44);
    else if (cls == ${M('tape-clear')} || cls == ${M('glue-rubber')}) a *= 1.0 - yy * vec3(0.06, 0.22, 0.50);
    else if (cls == ${M('tape-masking')}) a *= 1.0 - yy * vec3(0.10, 0.23, 0.45);
    else a *= 1.0 - yy * vec3(0.045, 0.125, 0.31) * (seeThrough ? 1.2 : 1.0);
    float rim = y * exp(-max(edge, 0.0) / 1.3) * mi;
    a *= 1.0 - rim * vec3(0.12, 0.22, 0.32);
  }
  if (cls == ${M('tape-clear')} || cls == ${M('tape-masking')}) {
    // old tape goes milky and crazed where it has dried out
    float dry = 1.0 - exp(-td / 14.0);
    float craze = smoothstep(0.14, 0.0, abs(vn(mm / 1.1, 31) - 0.5)) * vn(mm / 6.0, 32);
    a = mix(a, vec3(0.80, 0.70, 0.46), dry * (0.10 + 0.45 * craze));
  }
  if (cls == ${M('foil')}) {
    float tn = (1.0 - exp(-td / 18.0)) * smoothstep(0.3, 0.8, vn(mm / 7.0, 33) * 0.7 + mi * 0.3);
    a = mix(a, a * vec3(0.66, 0.60, 0.48) + 0.04, tn);
  }
  if (cls == ${M('eyes')}) {
    // the clear plastic dome yellows and clouds
    float c = 1.0 - exp(-td / 28.0);
    a = mix(a, vec3(0.74, 0.69, 0.52), c * (0.16 + 0.2 * smoothstep(0.4, 0.8, vn(mm / 0.7, 34))));
  }
  if (cls == ${M('cotton')}) {
    float c = 1.0 - exp(-td * (0.3 + u_dust) / 22.0);
    a = mix(a, vec3(0.58, 0.54, 0.47), c * (0.25 + 0.45 * mi));
  }
  if (cls == ${M('glitter')}) {
    // flakes leave glitter paper and show the dull glue bed
    float g = step(h(ivec2(floor(mm / 0.45)), 35), u_shed * 0.55 * sat01(t / 50.0) * (1.0 + u_wear));
    a = mix(a, vec3(0.50, 0.45, 0.36), g * 0.85);
  }
  bool solid = cls < ${M('glitter-flakes')};

  // ---- what has happened to the card ------------------------------------------------------------
  // dust and grime, most against raised edges
  float grime = u_dust * smoothstep(2.0, 40.0, t) * (halo * (0.45 + 1.1 * gr) * (0.5 + mi) * 0.75 + max(0.0, gr - 0.82) * mi * 1.6);
  a = mix(a, vec3(0.43, 0.39, 0.34), sat01(grime));

  // foxing: small rusty-brown spots that turn up over the years, where damp settled
  if (u_fox > 0.0 && solid) {
    float fox = 0.0;
    ivec2 first = ivec2(floor(mm / 12.0 - 0.5));
    for (int n = 0; n < 4; n++) {
      ivec2 c = first + ivec2(n & 1, n >> 1);
      if (h(c, 41) > u_fox * (0.4 + rate)) continue;
      vec2 at = (vec2(c) + vec2(h(c, 42), h(c, 43))) * 12.0;
      float when = 5.0 + 34.0 * h(c, 44);
      if (t < when) continue;
      float rad = 0.25 + 1.5 * h(c, 45) * h(c, 46);
      float ds = length(mm - at) / rad + (vn(mm / 0.6, 47) - 0.5) * 1.1;
      float s = (smoothstep(1.1, 0.5, ds) * 0.8 + smoothstep(2.4, 0.7, ds) * 0.28) * smoothstep(when, when + 14.0, t) * (0.35 + 0.65 * h(c, 48));
      vec2 sat_ = at + (vec2(h(c, 49), h(c, 50)) - 0.5) * 8.0;
      s = max(s, smoothstep(1.2, 0.5, length(mm - sat_) / (0.25 + 0.4 * h(c, 51))) * 0.55 * smoothstep(when + 6.0, when + 16.0, t));
      fox = max(fox, s);
    }
    a *= 1.0 - fox * vec3(0.28, 0.50, 0.70);
  }

  // coffee: one full ring, part of a second, and drops
  if (u_coffee > 0.0 && t > u_coffee - 0.3) {
    float on = smoothstep(u_coffee - 0.3, u_coffee + 0.3, t);
    float s = 0.0;
    for (int n = 0; n < 2; n++) {
      vec2 c = (n == 0 ? vec2(0.66, 0.68) : vec2(0.50, 0.63)) * u_card / u_pxmm + (vec2(h(ivec2(n, 7), 61), h(ivec2(n, 8), 62)) - 0.5) * 16.0;
      float R = min(27.0, 0.24 * u_card.x / u_pxmm);
      vec2 q = mm - c;
      float ds = length(q) + (bl - 0.5) * 2.4 + (mi - 0.5) * 0.9;
      float ang = fract(atan(q.y, q.x) / 6.28318 + h(ivec2(n, 9), 63));
      float arc = n == 0 ? 1.0 : smoothstep(0.0, 0.06, ang) * smoothstep(0.45, 0.36, ang) * 0.55;
      float rimC = smoothstep(R - 2.4, R - 0.3, ds) * smoothstep(R + 0.45, R, ds) * (0.55 + 0.9 * vn(mm / 2.0, 64));
      s += arc * (rimC + smoothstep(R, R - 1.0, ds) * 0.14);
    }
    ivec2 dc = ivec2(floor(mm / 7.0));
    if (h(dc, 65) < 0.16 && mm.x > 0.4 * u_card.x / u_pxmm && mm.y > 0.45 * u_card.y / u_pxmm) {
      vec2 at = (vec2(dc) + 0.2 + 0.6 * vec2(h(dc, 66), h(dc, 67))) * 7.0;
      float rad = 0.3 + 1.6 * h(dc, 68) * h(dc, 69);
      float ds = length(mm - at) / rad + (mi - 0.5) * 0.4;
      s = max(s, smoothstep(1.1, 0.85, ds) * (0.3 + 0.45 * smoothstep(0.55, 0.95, ds)));
    }
    s = sat01(s * (1.0 + 1.6 * halo)) * on;
    a = mix(a, a * vec3(0.80, 0.62, 0.45) + vec3(0.085, 0.045, 0.012), sat01(s * 0.85));
  }

  // the rust of the paper clip in the box
  if (u_story == 1 && solid) {
    float s = sat01(smoothstep(2.2, 0.0, clipMm(p + vec2(1.2, -1.0) * u_pxmm)) * (0.4 + 0.9 * mi) * smoothstep(4.0, 32.0, t));
    a *= 1.0 - s * vec3(0.28, 0.56, 0.78);
  }

  // greasy hands
  if (u_oil > 0.0) {
    float s = u_oil * 0.6 * (1.0 - exp(-t / 20.0)) * smoothstep(0.45, 0.85, oi);
    a *= 1.0 - s * vec3(0.16, 0.24, 0.36);
  }

  // rubbed corners, edges and high spots: the fibre shows
  if (u_wear > 0.0) {
    float w = u_wear * (1.0 - exp(-t / 16.0)) * mat.w * (isPaint ? u_inkWear[ink] : 1.0) * (0.55 + 0.45 * rate);
    float rub = w * sat01(exp(-max(edge, 0.0) / 1.1) * 1.1 * smoothstep(0.3, 0.7, mi) + smoothstep(0.62, 0.92, bl * 0.5 + mi * 0.5) * 0.28) * (0.55 + 0.9 * gr);
    a = mix(a, vec3(0.83, 0.79, 0.71), sat01(rub));
  }

  // wallet creases: the colour rubbed off along a soft, wandering line, with grey dirt in and beside it
  if (u_folds > 0.0) {
    float on = smoothstep(0.2, 1.0, t) * (0.4 + 0.6 * (1.0 - exp(-t / 14.0)));
    vec2 line = vec2(0.515, 0.49) * u_card / u_pxmm;
    vec2 wob = vec2(vn(vec2(mm.y / 9.0, 0.5), 71), vn(vec2(mm.x / 9.0, 1.5), 72)) - 0.5;
    vec2 dd = mm - line + wob * 1.1 + (vn(mm / 0.7, 73) - 0.5) * 0.35;
    vec2 size = u_card / u_pxmm;
    for (int n = 0; n < 2; n++) {
      float x = n == 0 ? dd.x : dd.y;
      float ad = abs(x);
      if (ad > 9.0) continue;
      float along = n == 0 ? mm.y : mm.x, len = n == 0 ? size.y : size.x, other = n == 0 ? abs(dd.y) : abs(dd.x);
      // worst at the card's edges and where the two creases cross
      float hard = 0.62 + 0.55 * exp(-min(along, len - along) / 9.0) + 0.6 * exp(-other / 7.0) + 0.5 * (vn(vec2(along / 7.0, float(n) * 9.0), 74) - 0.5);
      // the paper is bent: one side catches a little more light than the other
      a *= 1.0 + (x > 0.0 ? 0.075 : -0.085) * (x / (x * x * 0.5 + 0.6)) * sign(x) * exp(-ad / 3.5) * on;
      // lost colour: fibres along the crease, never a flat line
      float fib = vn(n == 0 ? mm / vec2(0.22, 1.3) : mm / vec2(1.3, 0.22), 75) * 0.65 + gr * 0.35;
      float lost = exp(-ad * ad / (0.55 * hard)) * smoothstep(0.30, 0.78, fib + 0.18 * hard - 0.1) * on * min(1.0, hard) * (cls == ${M('foil')} ? 0.5 : 1.0);
      float grey = lum(a);
      a = mix(a, vec3(grey), 0.5 * exp(-ad * ad / 5.0) * on);
      a = mix(a, vec3(0.74, 0.70, 0.62), 0.78 * lost);
      // dirt
      float dirt = exp(-ad * ad / (5.0 * hard)) * smoothstep(0.25, 0.8, vn(mm / 2.2, 76) * 0.7 + gr * 0.3) * on * hard;
      float valley = exp(-ad * ad / 0.04) * smoothstep(0.3, 0.7, mi);
      a = mix(a, a * vec3(0.55, 0.52, 0.48), sat01(0.55 * dirt + 0.45 * valley * on));
    }
  }
  return a;
}

/** What old glue leaves where a thing has come off. */
vec3 residue(vec3 a, vec2 p, int fix, float since) {
  if (fix >= ${M('nothing')}) return a;
  vec2 mm = p / u_pxmm;
  float mi = vn(mm / 2.6, 12), bl = vn(mm / 18.0, 11), oi = vn(mm / 9.0, 81);
  float s = 0.45 + 0.55 * smoothstep(0.0, 9.0, since);
  float swirl = smoothstep(0.55, 1.0, 1.0 - abs(sin(mi * 9.0 + bl * 8.0))) * smoothstep(0.3, 0.6, oi) * 0.7;
  if (fix >= ${M('tape-clear')} && fix <= ${M('tape-electrical')}) return a * (1.0 - s * (0.45 + 0.55 * mi) * vec3(0.20, 0.42, 0.70));
  if (fix == ${M('glue-rubber')}) return a * (1.0 - s * (0.35 + 0.65 * swirl) * vec3(0.20, 0.45, 0.72));
  if (fix == ${M('glue-hot')}) return mix(a, vec3(0.80, 0.74, 0.54), s * 0.42 * smoothstep(0.42, 0.55, vn(mm / 6.0, 82)));
  if (fix == ${M('glue-white')}) return mix(a, a * 0.93 + 0.07, s * smoothstep(0.35, 0.6, oi)) * (1.0 - s * 0.3 * swirl * vec3(0.1, 0.18, 0.34));
  return a * (1.0 - s * (0.16 + 0.55 * swirl) * vec3(0.08, 0.20, 0.44));
}

// ---- the surface behind -----------------------------------------------------------------------
vec3 surface(vec2 p) {
  vec2 mm = p / u_pxmm;
  float mid = vn(mm / 0.8, 91), fine = vn(mm / 0.14, 92), big = vn(mm / 16.0, 93);
  vec2 n = p / u_card;
  vec3 c;
  if (u_story == 0) {
    float v = 0.84 + (big - 0.5) * 0.03 + (mid - 0.5) * 0.012 - n.x * 0.11;
    float sun = smoothstep(1.05, 0.2, n.x + n.y * 0.55) * 0.095;
    c = vec3(v) + vec3(sun, sun * 0.92 + 0.004, sun * 0.66 - 0.004);
  } else if (u_story == 1) {
    float v = (mid - 0.5) * 0.085 + (fine - 0.5) * 0.08 + (big - 0.5) * 0.1;
    c = vec3(0.47, 0.37, 0.26) + v * vec3(1.0, 0.9, 0.7);
  } else if (u_story == 2) {
    float v = (vn(mm / 0.55, 94) - 0.5) * 0.065 + (mid - 0.5) * 0.04 + (big - 0.5) * 0.11;
    c = vec3(0.25, 0.165, 0.12) + v * vec3(1.0, 0.75, 0.6);
  } else {
    float s = vn(vec2(mm.y / 1.3 + vn(mm / 30.0, 95) * 4.0, mm.x / 90.0), 96);
    float v = (s - 0.5) * 0.22 + (vn(vec2(mm.y / 0.35, mm.x / 12.0), 97) - 0.5) * 0.08 + (mid - 0.5) * 0.02;
    c = vec3(0.58, 0.41, 0.27) + v * vec3(1.0, 0.8, 0.55);
  }
  return c * (1.0 - 0.28 * pow(length(n - vec2(0.42, 0.4)), 2.0));
}

// ---- the card --------------------------------------------------------------------------------
/** How far outside the card (mm) a point is: corners wear round and the edges stop being straight. */
float outsideMm(vec2 p) {
  vec2 mm = p / u_pxmm, size = u_card / u_pxmm;
  float wear = u_wear * (1.0 - exp(-u_t / 14.0));
  float rad = u_t <= 0.0 ? 0.0 : (0.3 + 5.5 * wear + 1.4 * smoothstep(5.0, 50.0, u_t)) * smoothstep(0.0, 3.0, u_t);
  rad *= 0.7 + 0.6 * h(ivec2(mm.x > size.x * 0.5, mm.y > size.y * 0.5), 99);
  float ragged = (0.5 * wear + 0.16 * smoothstep(10.0, 50.0, u_t)) * smoothstep(0.0, 3.0, u_t);
  return roundBox(mm - size * 0.5, size * 0.5, rad) + (vn(mm / 1.7, 98) * 0.7 + vn(mm / 0.4, 99) * 0.3) * ragged * 2.0 - ragged * 0.4;
}

/** The shadow of a card with a shape: how much of it is over a small round spot. */
float overhead(vec2 p) {
  float near_ = 0.0, turn = 6.2832 * vn(p / u_pxmm * 7.0, 106);
  for (int i = 0; i < 40; i++) {
    float r = 2.6 * sqrt((float(i) + 0.5) / 40.0), w = turn + float(i) * 2.39996;
    vec2 q = (p + r * u_pxmm * vec2(cos(w), sin(w))) / u_card;
    if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) near_ += texture(u_c, q).a;
  }
  return near_ / 40.0;
}

vec3 lit(vec3 c, vec3 a, vec3 aged) {
  float sh = clamp((lum(c) + 0.03) / (lum(a) + 0.03), 0.2, 1.5);
  return clamp(c + (aged - a) * sh, 0.0, 1.0);
}

int byte_(float v) { return int(v * 255.0 + 0.5); }
bool gone(int id) { return id > 0 && u_t > 0.0 && u_t >= u_fall[id].x; }

// ---- what holds the card (drawn over everything) ----------------------------------------------
vec4 hardware(vec2 p, float aa) {
  vec4 r = vec4(0.0);
  if (u_story == 0) {
    float R = MAGNET_MM * u_pxmm;
    vec2 q = p - magnetAt();
    r = vec4(0.0, 0.0, 0.0, 0.5 * smoothstep(3.0, -2.0, (length(q - vec2(2.0, 3.0) * u_pxmm) - R) / u_pxmm));
    float d = (length(q) - R) / u_pxmm;
    if (d < aa) {
      float k = length(q - vec2(-0.4, -0.45) * R) / R;
      vec3 c = k < 0.45 ? mix(vec3(0.44, 0.66, 0.91), vec3(0.14, 0.35, 0.62), k / 0.45) : mix(vec3(0.14, 0.35, 0.62), vec3(0.06, 0.19, 0.36), sat01((k - 0.45) / 0.9));
      c += 0.45 * smoothstep(1.0, 0.6, length((q - vec2(-0.38, -0.45) * R) / vec2(0.25 * R, 0.15 * R)));
      float a = sat01(0.5 - d / aa);
      r = vec4(c * a, a) + r * (1.0 - a);
    }
  } else if (u_story == 1) {
    float d = clipMm(p);
    r = vec4(0.0, 0.0, 0.0, 0.4 * smoothstep(1.3, 0.2, clipMm(p - vec2(0.7, 0.9) * u_pxmm)));
    float rust = smoothstep(4.0, 35.0, u_t);
    vec3 wire = vec3(150.0 - 20.0 * rust, 154.0 - 70.0 * rust, 160.0 - 115.0 * rust) / 255.0;
    wire += (0.35 - 0.25 * rust) * smoothstep(0.3, 0.0, clipMm(p + vec2(0.2, 0.25) * u_pxmm));
    wire *= 1.0 - 0.3 * rust * vn(p / u_pxmm / 0.5, 105);
    float a = sat01(0.5 - (d - 0.55) / aa);
    r = vec4(wire * a, a) + r * (1.0 - a);
  }
  return r;
}
/** One point of a surface, to be aged: there is one place that does it, so the shader compiles quickly. */
struct Spot {
  vec3 c;        // as lit now
  vec3 a;        // as made
  vec2 p;        // where on the card
  int cls, ink;
  float rate, edge, halo, covered;
  int fix;       // old glue left there (a material), or none
  float since;
  vec3 stain;    // cocoa on it: it is not the ink, and does not fade with it
};

Spot bare(vec3 a, vec2 p, int cls, float rate) { return Spot(a, a, p, cls, 0, rate, 6.0, 0.0, 0.0, 99, 0.0, vec3(1.0)); }

Spot fromMaps(sampler2D c, sampler2D a, sampler2D m_, sampler2D k_, sampler2D s_, vec2 uv, vec2 p, float covered) {
  vec4 m = texture(m_, uv), k = texture(k_, uv);
  return Spot(texture(c, uv).rgb, texture(a, uv).rgb, p, byte_(m.r), byte_(k.b), m.a * 2.0, k.r * 10.0, k.g, covered, 99, 0.0, max(texture(s_, uv).rgb, vec3(0.08)));
}

/** What shows of the card at p (card px). tint: applied after ageing. */
Spot face(vec2 p, out vec3 tint, out float stray) {
  tint = vec3(1.0);
  stray = 0.0;
  vec2 uv = p / u_card;
  vec4 m = texture(u_m, uv), b = texture(u_b, uv);
  int tight = byte_(m.g), near_ = byte_(m.b), below = byte_(b.a);
  float covered = 0.0;
  if (u_story == 0 && length(p - magnetAt()) < MAGNET_MM * u_pxmm) covered = u_t;
  bool off = gone(tight);
  // the second piece down (partly hidden under the one that let go) is still there
  if (off && below > 0 && !gone(below)) {
    vec3 c2 = texture(u_c2, uv).rgb, a2 = texture(u_a2, uv).rgb;
    Spot s = bare(b.rgb, p, int(u_fall[below].z), u_fall[below].w);
    s.c = b.rgb * clamp((lum(c2) + 0.03) / (lum(a2) + 0.03), 0.3, 1.3);
    s.covered = max(covered, u_fall[tight].x);
    s.fix = int(u_fall[tight].y);
    s.since = u_t - u_fall[tight].x;
    return s;
  }
  bool under = off || (tight == 0 && gone(near_));
  // loose glitter lets go flake by flake; where one has left, the glue and card under it show
  bool shed = !under && byte_(m.r) == GLITTER && u_t > 0.0 && h(ivec2(floor(p / u_pxmm / 0.4)), 101) < u_shed * (1.0 - exp(-u_t / 16.0)) * (1.0 + u_wear * 0.5);
  if (under || shed) {
    int was = under ? byte_(texture(u_m2, uv).g) : 0;
    Spot s = fromMaps(u_c2, u_a2, u_m2, u_k2, u_s2, uv, p, max(covered, was > 0 ? u_fall[was].x : 0.0));
    if (was > 0) {
      s.fix = int(u_fall[was].y);
      s.since = u_t - u_fall[was].x;
    }
    if (shed) tint = vec3(0.96, 0.93, 0.86);
    return s;
  }
  float kA = texture(u_k, uv).a;
  // strays: flakes that left and stuck somewhere near
  if (kA < 0.999 && u_t > 0.0) {
    ivec2 cell = ivec2(floor(p / u_pxmm / 0.55));
    if (h(cell, 102) < u_shed * 0.09 * (1.0 - exp(-u_t / 16.0)) * (1.0 - kA)) stray = 0.6 + 0.8 * h(cell, 103);
  }
  return fromMaps(u_c, u_a, u_m, u_k, u_s, uv, p, covered);
}

/** Back from where a loose piece has got to, to where it was made. */
vec2 sourceOf(vec2 p) {
  vec2 centre = u_pose.xy;
  float cs = cos(u_turn.x), sn = sin(u_turn.x);
  vec2 q = p - centre - u_pose.zw;
  return vec2(cs * q.x + sn * q.y, -sn * q.x + cs * q.y) + centre;
}
/** How much of this output pixel the piece covers: seen itself, or partly under another loose one. */
vec2 pieceCover(vec2 src) {
  vec2 got = vec2(0.0);
  if (src.x < 0.0 || src.y < 0.0 || src.x >= u_card.x || src.y >= u_card.y) return got;
  for (int i = 0; i < 4; i++) {
    vec2 s = (src + vec2((i & 1) == 0 ? -0.6 : 0.6, i < 2 ? -0.6 : 0.6)) / u_card;
    if (byte_(texture(u_m, s).g) == u_id) got.x += 0.25;
    else if (byte_(texture(u_b, s).a) == u_id) got.y += 0.25;
  }
  return got;
}

void main() {
  vec2 p = u_view.xy + v_px * u_view.z;
  float aa = u_view.z / u_pxmm; // mm per output px
  if (u_mode == 3) {
    o = hardware(p, aa);
    return;
  }
  if (u_mode == 2) {
    vec2 g = pieceCover(sourceOf(p - vec2(0.6, 0.9) * (1.0 + u_turn.y) * u_pxmm));
    o = vec4(0.0, 0.0, 0.0, min(1.0, g.x + g.y) * 0.34 / (1.0 + u_turn.y * 0.12));
    return;
  }

  // the one spot to age: of the card (mode 0) or of a loose piece (mode 1)
  Spot s;
  vec3 tint = vec3(1.0), ground = vec3(0.0);
  float stray = 0.0, cover = 1.0, dist = 0.0;
  vec2 inside = vec2(0.0);
  if (u_mode == 0) {
    ground = surface(p);
    dist = outsideMm(p);
    // the card's shadow on what it lies on
    vec2 under = p - vec2(1.6, 2.2) * u_pxmm;
    ground *= 1.0 - 0.42 * (u_shaped == 1 ? overhead(under) : smoothstep(u_story == 0 ? 2.6 : 4.0, -1.0, outsideMm(under)));
    if (dist >= aa) {
      o = vec4(ground, 1.0);
      return;
    }
    inside = clamp(p, vec2(0.5), u_card - 0.5);
    s = face(inside, tint, stray);
  } else {
    vec2 src = sourceOf(p);
    vec2 g = pieceCover(src);
    cover = min(1.0, g.x + g.y);
    if (cover <= 0.0) {
      o = vec4(0.0);
      return;
    }
    vec2 uv = src / u_card;
    if (u_own.a > 0.0) {
      // see-through or not all there is to see: its own colour, not what was behind it
      s = bare(u_own.rgb, src, int(u_fall[u_id].z), u_fall[u_id].w);
      cover *= u_own.a;
    } else if (g.x >= g.y) {
      s = fromMaps(u_c, u_a, u_m, u_k, u_s, uv, src, 0.0);
      s.halo *= 0.3;
    } else {
      s = bare(texture(u_b, uv).rgb, src, int(u_fall[u_id].z), u_fall[u_id].w);
      s.covered = u_fall[u_id].x;
    }
  }

  vec3 v = age(min(s.a / s.stain, vec3(1.0)), s.p, s.cls, s.ink, s.rate, s.edge, s.halo, s.covered) * s.stain;
  if (s.fix < 99) v = residue(v, s.p, s.fix, s.since);
  vec3 col = lit(s.c, s.a, v * tint);

  if (u_mode == 1) {
    o = vec4(col * cover, cover);
    return;
  }
  if (stray > 0.0) col = u_glint * stray;
  float fibre = u_t <= 0.0 ? 0.0 : (0.2 + 0.6 * u_wear) * smoothstep(0.0, 12.0, u_t) * exp(min(dist, 0.0) / (0.3 + 0.7 * u_wear));
  col = mix(col, vec3(0.90, 0.85, 0.74), fibre * (0.55 + 0.7 * vn(p / u_pxmm / 0.3, 104)));
  o = vec4(mix(ground, col, sat01(0.5 - dist / aa) * texture(u_c, inside / u_card).a), 1.0);
}`;
