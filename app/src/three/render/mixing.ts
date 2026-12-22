import type { RGB3 } from '../../model/types';
import type { RenderInput } from '../../render/contracts';
import { hexLinear } from '../scene3d';

/** The app lays colours over each other in sRGB; three.js mixes linear light, where the same coverage looks paler or stronger. */
export const toSrgb = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** What films are assumed to lie on: the colour of the card (a middle grey for a picture), linear. */
export const cardLinear = (input: RenderInput): RGB3 => (input.backgroundImage && input.project.background.imageAssetId ? [0.21, 0.21, 0.21] : hexLinear(input.project.background.color));

export const SRGB_MIX = /* glsl */ `
vec3 gmLin(vec3 v) { v = max(v, vec3(0.0)); return mix(v / 12.92, pow((v + 0.055) / 1.055, vec3(2.4)), step(0.04045, v)); }
/** The linear-light coverage that puts c over under (both sRGB) as coverage a does in sRGB; the channels that differ most decide. */
float gmCover(vec3 c, vec3 under, float a) {
  vec3 d = c - under, l0 = gmLin(under), l1 = gmLin(c) - l0;
  vec3 far = step(vec3(0.02), abs(d));
  vec3 q = mix(vec3(a), (gmLin(mix(under, c, a)) - l0) / mix(vec3(1.0), l1, far), far);
  vec3 w = d * d + 1e-4;
  return clamp(dot(q, w) / dot(w, vec3(1.0)), 0.0, 1.0);
}
/** Colour (linear) and coverage for linear light that look on under exactly as c with coverage a does in the app. */
vec4 gmOver(vec3 c, vec3 under, float a) {
  float A = gmCover(c, under, a);
  return vec4(max(gmLin(mix(under, c, a)) - (1.0 - A) * gmLin(under), vec3(0.0)) / max(A, 1e-3), A);
}
`;
