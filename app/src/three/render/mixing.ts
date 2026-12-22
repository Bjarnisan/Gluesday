/** The app lays colours over each other in sRGB; three.js mixes linear light, where the same coverage looks paler or stronger. */
export const toSrgb = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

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
`;
