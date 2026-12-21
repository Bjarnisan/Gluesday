/**
 * How a clear sticker film touches the paper under it (GLU-128; owner review 22 Dec 2026). The adhesive wets out the high
 * points of the sheet: there the film is clear and the paper's colour looks deeper. Over the valleys a thin film of air
 * scatters light, so the film looks milky and paler. Pressing harder reaches further down. Where the film bridges a step
 * (the edge of a piece under it) a pale air line stays.
 *
 * The height is the card sheet's own: the same two taps of u_paperTex with the card paper's amplitudes, offset and grain as
 * the card draw (PAPER_SURFACE paperSurf), so the clear spots sit on the bumps one sees. Over another piece the height is
 * the card's, not that piece's (same statistics).
 */
import { getPaperSurface, getPaperType } from '../model/papers';
import type { PaperParams } from '../model/types';
import type { Program } from '../render/glkit';

/** Needs PAPER_UNIFORMS (u_paperTex, u_paperTex2) before it, and u_pxPerMm, u_scale, u_hread, u_targetSize. */
export const FILM_CONTACT = /* glsl */ `
uniform vec4 u_filmU;   // the sheet under: seed offset (mm), fibre scale, roughness 0 (smooth) .. 1
uniform vec4 u_filmH;   // its height amplitudes (mm)
uniform vec3 u_filmG;   // its grain direction, and how hard the sticker was rubbed down 0..1
/** x: film strength where there is no ink (0 clear .. 1 white vinyl), y: how much deeper the colour below looks. */
vec2 filmContact(vec2 canvasMm, float pixMm) {
  vec2 v = canvasMm + u_filmU.xy;
  vec2 q = vec2(dot(v, u_filmG.xy), dot(v, vec2(-u_filmG.y, u_filmG.x)));
  float tile = u_filmU.z * 48.0;
  float tile2 = tile * 0.77;
  vec4 a = textureGrad(u_paperTex, q / tile, vec2(pixMm / tile, 0.0), vec2(0.0, pixMm / tile));
  vec4 b = textureGrad(u_paperTex, mat2(0.9945, 0.1045, -0.1045, 0.9945) * q / tile2 + vec2(0.31, 0.57), vec2(pixMm / tile2, 0.0), vec2(0.0, pixMm / tile2));
  float h = dot(a - vec4(0.5, 0.0, 0.0, 0.5), u_filmH) + 0.8 * dot(b - vec4(0.5, 0.0, 0.0, 0.5), u_filmH);
  // the sheet's uneven formation (a few mm) lifts whole patches into contact: this is what reads at normal size
  float floc = textureGrad(u_paperTex2, q / 34.0, vec2(pixMm / 34.0, 0.0), vec2(0.0, pixMm / 34.0)).r;
  float n = h / max(0.2 * (abs(u_filmH.x) + abs(u_filmH.w)), 1e-5) + (floc - 0.5) * 1.8;
  float c = smoothstep(-1.7, 1.7, n + (u_filmG.z - 0.6) * 1.8);
  float film = mix(0.12, mix(0.25, 0.04, c), u_filmU.w);
  // a step under the film (the edge of a piece): air is held along its foot
  vec2 fuv = gl_FragCoord.xy / u_targetSize;
  vec2 r = 0.45 * u_pxPerMm * u_scale / u_targetSize;
  vec4 h0 = textureLod(u_hread, fuv, 0.0);
  float here = h0.r / max(h0.a, 1e-3);
  float top = here;
  for (int i = 0; i < 4; i++) {
    vec2 o = i < 2 ? vec2(float(i * 2 - 1), 0.0) : vec2(0.0, float(i * 2 - 5));
    vec4 s = textureLod(u_hread, fuv + o * r, 0.0);
    top = max(top, s.r / max(s.a, 1e-3));
  }
  film = max(film, 0.4 * smoothstep(0.05, 0.14, top - here));
  return vec2(film, 0.08 * c * u_filmU.w);
}
`;

/** Height amplitude (mm) from which a sheet counts as fully rough, and below which it counts as smooth. */
export const filmRoughness = (reliefMm: number): number => {
  const t = Math.max(0, Math.min(1, (reliefMm - 0.008) / (0.07 - 0.008)));
  return t * t * (3 - 2 * t);
};

export interface FilmUnder {
  paper: PaperParams;
  /** The card draw's seed offset (mm). */
  seedOff: [number, number];
  /** The card draw's grain direction. */
  grain: [number, number];
  /** The project's paper-texture strength. */
  textureStrength: number;
  /** 0..1 how hard the sticker was rubbed down. */
  pressing: number;
}

/** Height amplitudes [tooth, fibres, flecks, cells] of the sheet, as Renderer.setPaper computes u_surfH. */
export function underAmplitudes(paper: PaperParams, textureStrength: number): [number, number, number, number] {
  const t = getPaperType(paper.type);
  const b = getPaperSurface(t.id).bump;
  const fs = t.fiberScaleMm;
  const rs = 1 + (Math.max(0, Math.min(2, textureStrength)) - 1) * 0.7;
  return [b[0] * fs * (0.5 + t.roughness) * rs, b[1] * fs * (0.2 + 0.5 * t.fiberStrength) * rs, b[2] * fs * rs, b[3] * fs * rs];
}

export function setFilmContact(p: Program, u: FilmUnder): void {
  const h = underAmplitudes(u.paper, u.textureStrength);
  p.f('u_filmU', u.seedOff[0], u.seedOff[1], getPaperType(u.paper.type).fiberScaleMm, filmRoughness(h[0] + h[3]))
    .f('u_filmH', h[0], h[1], h[2], h[3])
    .f('u_filmG', u.grain[0], u.grain[1], Math.max(0, Math.min(1, u.pressing)));
}
