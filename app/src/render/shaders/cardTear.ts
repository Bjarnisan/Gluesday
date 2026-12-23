/**
 * Reads the torn edge of the card (build/cardEdgeField.ts: four strips, one per side) at a place on the card. Every program that has to
 * know where a torn card ends takes it from here: the card itself, the pieces trimmed at it, its shadow on the table.
 * Needs `uniform float u_pxPerMm`. Set by render/cardTearTex.ts; u_tearA.x = 0: the card is not torn, nothing is read.
 */
export const CARD_TEAR = /* glsl */ `
uniform sampler2D u_tear;
uniform vec4 u_tearA;         // 1 = a torn card; card px per texel; card px a strip starts outside the card; mip level
uniform vec3 u_tearSize;      // of the texture; how far (mm) a strip reaches into the card
/** The fields of a torn piece (R, G in canvas px, B; A = 0) for the card at canvas px t. */
vec4 cardTearAt(vec2 t, vec2 sizePx) {
  vec2 c = min(t, sizePx - t);
  float rect = min(c.x, c.y), mm = u_pxPerMm;                    // + inside the card's rectangle
  float deep = u_tearSize.z - 2.0;
  if (rect > deep * mm) return vec4(rect, -1.0, 0.0, 0.0);       // (-1: as far from the second line as the field can say)
  // beyond the strips: from their rim outwards
  float lim = u_tearA.z - 0.8 * mm;
  vec2 q = clamp(t, vec2(-lim), sizePx + lim);
  vec2 f = sizePx - q;
  // the side it is nearest to
  float a = min(q.y, f.y), b = min(q.x, f.x);
  float k = a <= b ? (q.y <= f.y ? 0.0 : 1.0) : (q.x <= f.x ? 2.0 : 3.0);
  // (the strips end on whole texels: the far ones are measured from there)
  vec2 end = ceil(sizePx / u_tearA.y) * u_tearA.y - q;
  float across = k < 0.5 ? q.y : k < 1.5 ? end.y : k < 2.5 ? q.x : end.x;
  vec2 st = (vec2(k < 1.5 ? q.x : q.y, across) + u_tearA.z) / u_tearA.y;
  st.y += k * u_tearSize.y * 0.25;
  vec4 F = textureLod(u_tear, st / u_tearSize.xy, u_tearA.w);
  F.r = mix(F.r, rect, smoothstep(deep - 3.0, deep, rect / mm)) - length(t - q);
  return vec4(F.rgb, 0.0);
}
`;
