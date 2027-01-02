/**
 * How a clear adhesive film (a clear sticker; clear tape can use the same) touches what is under it (GLU-128; owner reviews
 * 22 Dec 2026). The adhesive wets out the high points of the sheet: there the film is clear and the paper's colour looks
 * deeper. Over the valleys a thin film of air scatters light, so the film looks milky and paler.
 *
 *   - rubbing it down follows finger strokes; the better the maker (skill ladder, 0 Daycare .. 1 God-like) the more of
 *     the film is reached and the harder. God-like leaves only the deepest hollows, Weekend crafter is the middle look
 *   - Kindergarten and Daycare leave unstuck pockets (middle, one edge, elsewhere): cloudy, soft edged, slightly raised so
 *     the lamp catches them; Daycare more and larger, one of them creased
 *   - where the film crosses the edge of a piece under it, it drapes over the step: a thin raised line with a highlight and
 *     a small shade, sharper the thinner the film and stronger the thicker the piece, and a strip of trapped air along the
 *     low side, narrower the better the maker
 *
 * Everything is placed by the seed and measured from the film's centre, so a level only changes how much, never where.
 * The paper height is the card sheet's own: the same two taps of u_paperTex with the card paper's amplitudes, offset and
 * grain as the card draw (PAPER_SURFACE paperSurf). Over another piece the mottle is the card's (same statistics).
 */
import { standardTileScale } from '../three/material/paperTiles';
import { getPaperSurface, getPaperType } from '../model/papers';
import type { PaperParams } from '../model/types';
import type { Program } from '../render/glkit';

/** Needs PAPER_UNIFORMS and LIGHT_UNIFORMS (u_paperTex, u_paperTex2, u_L) before it, and u_pxPerMm, u_scale, u_hread, u_targetSize. */
export const FILM_CONTACT = /* glsl */ `
uniform vec4 u_filmU;   // the sheet under: seed offset (mm), fibre scale, roughness 0 (smooth) .. 1
uniform vec4 u_filmH;   // its height amplitudes (mm)
uniform vec4 u_filmG;   // its grain direction, the maker's skill 0..1, the film's thickness (mm)
uniform vec4 u_filmS;   // the film's centre and half size (canvas mm)
uniform float u_filmK;  // its seed, 0..1
/** Height under this pixel, offset by d canvas mm. */
float filmH(vec2 d) {
  vec4 s = textureLod(u_hread, (gl_FragCoord.xy + d * u_pxPerMm * u_scale) / u_targetSize, 0.0);
  return s.r / max(s.a, 1e-3);
}
/** Smooth value noise, 0..1, one cell per unit. */
float filmNoise(vec2 v) {
  vec2 i = floor(v), t = fract(v);
  t = t * t * (3.0 - 2.0 * t);
  vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43.758545);
  return mix(mix(h.x, h.y, t.x), mix(h.z, h.w, t.x), t.y);
}
vec4 filmRand(float i) { return fract(sin(vec4(1.0, 2.0, 3.0, 4.0) * (i * 17.31 + u_filmK * 43.7)) * 437.585); }
/**
 * x: film strength where there is no ink (0 clear .. 1 white), y: how much deeper the colour below looks,
 * z: how much brighter the bent film makes what is seen through it (a factor, so it keeps that colour), w: how much
 * darker. glint: the near-white reflection where a bend happens to mirror the lamp. z, w and glint lie over ink too.
 */
vec4 filmContact(vec2 p, float pixMm, out float glint) {
  glint = 0.0;
  float s = u_filmG.z;
  vec2 v = p + u_filmU.xy;
  vec2 q = vec2(dot(v, u_filmG.xy), dot(v, vec2(-u_filmG.y, u_filmG.x)));
  float tile = u_filmU.z * 48.0;
  float tile2 = tile * 0.77;
  vec4 a = textureGrad(u_paperTex, q / tile, vec2(pixMm / tile, 0.0), vec2(0.0, pixMm / tile));
  vec4 b = textureGrad(u_paperTex, mat2(0.9945, 0.1045, -0.1045, 0.9945) * q / tile2 + vec2(0.31, 0.57), vec2(pixMm / tile2, 0.0), vec2(0.0, pixMm / tile2));
  float h = dot(a - vec4(0.5, 0.0, 0.0, 0.5), u_filmH) + 0.8 * dot(b - vec4(0.5, 0.0, 0.0, 0.5), u_filmH);
  // the sheet's uneven formation (a few mm) lifts whole patches into contact: this is what reads at normal size
  float floc = textureGrad(u_paperTex2, q / 34.0, vec2(pixMm / 34.0, 0.0), vec2(0.0, pixMm / 34.0)).r;
  float n = h / max(0.2 * (abs(u_filmH.x) + abs(u_filmH.w)), 1e-5) + (floc - 0.5) * 1.8;

  // finger strokes from around the middle outwards: rubbed there, less between them; wider the better the maker
  vec2 half_ = max(u_filmS.zw, vec2(1.0));
  vec2 o = p - u_filmS.xy;
  vec2 uvf = o / half_;
  float rubbed = 0.0;
  float turn = filmRand(0.0).x * 6.2831853;
  for (int i = 0; i < 5; i++) {
    vec4 r = filmRand(float(i) + 1.0);
    float ang = turn + float(i) * 1.2566 + (r.x - 0.5) * 0.7;
    vec2 from = (r.yz - 0.5) * 0.35;
    vec2 ab = vec2(cos(ang), sin(ang)) * (0.75 + 0.3 * r.w);
    vec2 ap = uvf - from;
    float t = clamp(dot(ap, ab) / dot(ab, ab), 0.0, 1.0);
    float wid = 0.1 + 0.36 * s;
    rubbed = max(rubbed, 1.0 - smoothstep(wid * 0.55, wid * 1.3, length(ap - ab * t) + (floc - 0.5) * 0.12));
  }
  rubbed = mix(rubbed, 1.0, smoothstep(0.8, 1.0, s));
  float bias = s < 0.5 ? mix(-0.25, 0.1, s * 2.0) : s < 0.75 ? mix(0.1, 0.9, s * 4.0 - 2.0) : mix(0.9, 2.8, s * 4.0 - 3.0);
  bias += (rubbed - 0.6) * 2.1 * (1.0 - 0.7 * smoothstep(0.75, 1.0, s));
  float c = smoothstep(-1.7, 1.7, n + bias);
  float film = mix(0.12, mix(0.29 - 0.06 * s, 0.035, c), u_filmU.w);
  // smooth sheets too show where nobody rubbed
  film += 0.13 * (1.0 - rubbed) * (1.0 - s);

  vec2 ld = normalize(u_L.xy + vec2(1e-4));
  vec3 lamp = normalize(u_L);
  vec3 halfway = normalize(lamp + vec3(0.0, 0.0, 1.0));
  float light = 0.0;
  float shade = 0.0;
  // unstuck pockets (careless hands only): always the same places, the level sets how many and how large
  float loose = 1.0 - smoothstep(0.27, 0.46, s);
  float pocket = 0.0;   // how far inside an unstuck pocket
  if (loose > 0.0) {
    int count = s < 0.12 ? 6 : 4;
    float size = mix(1.15, 0.95, clamp(s * 4.0, 0.0, 1.0)) * min(half_.x, half_.y);
    for (int i = 0; i < 6; i++) {
      if (i >= count) break;
      vec4 r = filmRand(float(i) + 11.0);
      float ang = turn + float(i) * 2.4 + (r.x - 0.5) * 0.8;   // spread around, never in one heap
      // 0: in the middle; 1: at one edge; the rest anywhere
      float far = i == 0 ? 0.3 * r.y : i == 1 ? 0.85 : 0.6 + 0.25 * r.y;
      vec2 c0 = vec2(cos(ang), sin(ang)) * far * half_;
      float rad = (0.15 + 0.1 * r.z) * size * (i < 2 ? 1.2 : 1.0);
      float an = r.w * 3.1415927;
      vec2 ax = vec2(cos(an), sin(an));
      vec2 d = o - c0;
      vec2 e = vec2(dot(d, ax) * 0.75, dot(d, vec2(-ax.y, ax.x)) * 1.25);
      float dist = length(e) / rad * (1.0 + 0.3 * (filmNoise(q / 3.0 + 77.0) - 0.5)) + 0.06 * (filmNoise(q / 0.9) - 0.5);
      float cl = (1.0 - smoothstep(0.66, 1.16, dist)) * loose;
      pocket = max(pocket, (1.0 - smoothstep(0.95, 1.6, dist)) * loose);
      if (cl <= 0.0) continue;
      film = mix(film, max(film, 0.5 + 0.06 * (1.0 - c) * u_filmU.w), cl);
      // a low dome over the pocket: only its shine changes, softly, brightest where it faces the lamp, and in broken patches
      float wide_ = smoothstep(0.35, 0.95, dist) * (1.0 - smoothstep(0.95, 1.35, dist)) * loose;
      float face = dot(d / max(length(d), 1e-3), ld);
      float patchy = smoothstep(0.38, 0.72, filmNoise(q / 2.4 + 9.0 * r.xy));
      light = max(light, wide_ * pow(max(face, 0.0), 2.0) * patchy * 0.17 + cl * max(face * min(dist, 1.0), 0.0) * 0.05);
      shade = max(shade, wide_ * pow(max(-face, 0.0), 2.0) * patchy * 0.12 + cl * max(-face * min(dist, 1.0), 0.0) * 0.04);      if (i == 0 && s < 0.12) {
        // a crease across the middle pocket: a sharp fold, lit on one flank, dark on the other
        float dl = dot(d, vec2(-ax.y, ax.x)) + (floc - 0.5) * 0.3;
        float along = 1.0 - smoothstep(0.7, 1.5, abs(dot(d, ax)) / rad);
        float w = max(0.22, pixMm);
        float broken = filmNoise(q / 1.6 + 5.0);
        light = max(light, 0.3 * along * exp(-dl * dl / (w * w)) * smoothstep(0.3, 0.7, broken));
        glint = max(glint, 0.3 * along * exp(-dl * dl / (w * w * 0.25)) * smoothstep(0.55, 0.72, broken));
        shade = max(shade, 0.2 * along * exp(-(dl - 2.0 * w) * (dl - 2.0 * w) / (w * w)));
      }
    }
  }

  // the edge of a piece under the film: the film drapes over it. It is stiffer than the edge is straight, so the step is
  // read through a disc of taps about a millimetre wide: one smooth line, whatever wobbles the edge or its glue have
  // how tightly it spans the step varies along the edge, and with the hand: loose film spans wide and soft
  float tight = filmNoise(q / 4.5);
  float R = max((1.05 + 0.6 * (1.0 - s) + 4.0 * u_filmG.w) * (0.85 + 0.45 * smoothstep(0.35, 0.65, tight)), 4.0 * pixMm);
  // Everything below is a weighted SUM of heights, never a minimum or a maximum, so it cannot jump from pixel to pixel
  float mean = 0.0;
  vec2 g = vec2(0.0);
  for (int i = 0; i < 32; i++) {
    float t = float(i) * 2.399963;
    vec2 o_ = vec2(cos(t), sin(t)) * sqrt((float(i) + 0.5) / 32.0);
    float h_ = filmH(o_ * R);
    mean += h_ / 32.0;
    g += h_ * o_;
  }
  vec2 dn = -g / max(length(g), 1e-4);              // downhill
  float w = (0.22 + 0.12 * (1.0 - s)) * R;
  // the slope of the draped film: the height smoothed long along the edge (a stiff film follows no small kink or bead of
  // glue) and differentiated across it, at the bend, at the low lip before it (+1.5 w) and at its foot (-1.3 w)
  vec3 d3 = vec3(0.0), norm3 = vec3(0.0);
  if (length(g) > 0.05) {
    vec2 along_ = vec2(-dn.y, dn.x);
    float sg = 0.75 * w, step_ = 8.5 * w / 12.0;
    for (int j = 0; j < 7; j++) {
      float a_ = float(j) - 3.0;
      float wt = 1.0 - abs(a_) / 4.0;
      for (int i = 0; i < 12; i++) {
        float o_ = -4.25 * w + (float(i) + (float(j) + 0.5) / 7.0) * step_;
        vec3 u = (vec3(o_) - vec3(0.0, 1.5 * w, -1.3 * w)) / sg;
        vec3 k_ = -u * exp(-0.5 * u * u) * wt;
        float h_ = filmH(along_ * a_ * 0.75 + dn * o_);
        d3 += k_ * h_;
        norm3 += max(k_, 0.0);
      }
    }
    d3 = clamp(d3 / max(norm3, vec3(1e-4)) / 0.18, 0.0, 1.0);   // 1: a step of a thick paper, or more
  }
  // the bend has no colour of its own: tilt the film across the step and light that
  float vary = filmNoise(q / 2.2 + 17.0);
  // (rubbed flat by a hand that misses nothing, it is the same all the way: a clean, thin change of tone)
  float even_ = smoothstep(0.75, 1.0, s);
  float amp = mix(0.12 + 0.8 * smoothstep(0.28, 0.72, vary), 0.34, even_);
  float slope = amp * (d3.x - 0.75 * d3.y);        // the lip's one flank faces the lamp on any edge
  vec3 N = normalize(vec3(dn * slope, 1.0));
  float dif = dot(N, lamp) - lamp.z;
  light = max(light, max(dif, 0.0) * 1.2);
  // (inside a pocket the film is off the paper: its own soft shape is all the shade there is)
  // (a loose film spans wide and soft: its dark side never gets deep, or it reads as a smudge)
  shade = max(shade, min(max(-dif, 0.0) * 0.95, mix(0.2, 0.55, smoothstep(0.25, 0.6, s))) * (1.0 - 0.8 * pocket));
  // and the air under the foot of the bend greys what lies there a little
  shade = max(shade, d3.z * (0.03 + 0.09 * vary) * (1.0 - pocket));
  float shine = filmNoise(q / 1.3 + 41.0);
  glint = max(glint, smoothstep(0.02, 0.1, abs(slope)) * pow(max(dot(N, halfway), 0.0), 90.0) * smoothstep(0.46, 0.66, shine) * (0.55 - 0.4 * even_));
  // trapped air along the low side, past the foot of the ridge
  float wide = R + (0.1 + 0.9 * pow(1.0 - s, 1.4)) * (0.5 + floc);
  float top = 0.0;
  for (int i = 0; i < 24; i++) top += filmH(-dn * wide * (0.45 + 0.025 * float(i))) / 24.0;   // uphill: a fine average, no hard bands
  // (far from any step the downhill direction means nothing: fade the strip out there, no jumps)
  float air = smoothstep(0.0, 0.2, top - mean) * (1.0 - d3.x) * smoothstep(0.2, 2.5, length(g));
  film = mix(film, max(film, 0.46 - 0.3 * s), air);  return vec4(film, 0.08 * c * u_filmU.w, light, shade);
}
`;

/** Height amplitude (mm) from which a sheet counts as fully rough, and below which it counts as smooth. */
export const filmRoughness = (reliefMm: number): number => {
  const t = Math.max(0, Math.min(1, (reliefMm - 0.008) / (0.07 - 0.008)));
  return t * t * (3 - 2 * t);
};

export interface FilmContactParams {
  /** The sheet under the film (the card's paper). */
  paper: PaperParams;
  /** That sheet's draw: seed offset (mm) and grain direction, and the project's paper-texture strength. */
  seedOff: [number, number];
  grain: [number, number];
  textureStrength: number;
  /** The maker's skill, 0 Daycare .. 1 God-like. */
  skill: number;
  /** The film's thickness in mm (vinyl sticker about 0.1, clear tape about 0.05). */
  filmMm: number;
  /** The film's centre and half size in canvas mm. */
  centre: [number, number];
  half: [number, number];
  /** 0..1, places the strokes and pockets; the same seed puts them in the same places at every skill. */
  seed: number;
}

/** Height amplitudes [tooth, fibres, flecks, cells] of the sheet, as Renderer.setPaper computes u_surfH. */
export function underAmplitudes(paper: PaperParams, textureStrength: number): [number, number, number, number] {
  const t = getPaperType(paper.type);
  const b = getPaperSurface(t.id).bump;
  const fs = t.fiberScaleMm;
  const rs = 1 + (Math.max(0, Math.min(2, textureStrength)) - 1) * 0.7;
  return [b[0] * fs * (0.5 + t.roughness) * rs, b[1] * fs * (0.2 + 0.5 * t.fiberStrength) * rs, b[2] * fs * rs, b[3] * fs * rs];
}

/** Sets FILM_CONTACT's uniforms. The program must have u_hread bound to the height of what is below. */
export function setFilmContact(p: Program, u: FilmContactParams): void {
  const h = underAmplitudes(u.paper, u.textureStrength);
  p.f('u_filmU', u.seedOff[0], u.seedOff[1], standardTileScale(getPaperType(u.paper.type).id), filmRoughness(h[0] + h[3]))
    .f('u_filmH', h[0], h[1], h[2], h[3])
    .f('u_filmG', u.grain[0], u.grain[1], Math.max(0, Math.min(1, u.skill)), u.filmMm)
    .f('u_filmS', u.centre[0], u.centre[1], u.half[0], u.half[1])
    .f('u_filmK', u.seed);
}
