/**
 * An old table of dark stained, varnished wood: the boards and their colour, for every view (surface.ts kind 6; a photo adds pores, varnish and
 * wear, raytrace/photo/places/varnish.ts). The boards run the whole length and are glued without a gap, each of another width, so there is no
 * seam that repeats: one sees where a board ends because the grain does. The stain took more in some places than in others, in long clouds.
 * Needs NOISE.
 */
export const DARK_WOOD = /* glsl */ `
/** Where board k begins, mm. */
float boardAt(float k) { return 140.0 * k + 50.0 * (hash12(vec2(k, 61.0)) - 0.5); }
/**
 * The colour (sRGB) before pores and varnish. g: along the grain, and across it as the fibres wander; board: which one; joint: mm to where
 * two boards meet; tone: 0 dark .. 1 light.
 */
vec3 darkBase(vec2 pmm, out vec2 g, out float board, out float joint, out float tone) {
  board = floor(pmm.y / 140.0);
  if (pmm.y < boardAt(board)) board -= 1.0;
  else if (pmm.y >= boardAt(board + 1.0)) board += 1.0;
  joint = min(pmm.y - boardAt(board), boardAt(board + 1.0) - pmm.y);
  vec4 bh = hash42(vec2(board, 83.0)), bk = hash42(vec2(board, 131.0));
  g = vec2(pmm.x + bh.x * 3000.0, pmm.y - boardAt(board));
  g.y += (fbm3(vec2(g.x * 0.0024, bh.y * 50.0 + g.y * 0.006)) - 0.5) * 34.0 + (vnoise(vec2(g.x * 0.012, bh.w * 40.0 + g.y * 0.02)) - 0.5) * 3.0;
  // the years, cut flat: broad soft bands, no lines
  float deep = mix(18.0, 60.0, bk.y) + (fbm3(vec2(g.x * 0.004, g.y * 0.012) + bh.zw * 30.0) - 0.5) * 40.0;
  float year = length(vec2(g.y - 150.0 * (0.1 + 0.8 * bk.x), deep)) / mix(3.0, 5.5, bh.z);
  float band = vnoise(vec2(year, bh.w * 60.0)) - 0.5;
  float cloud = fbm3(vec2(g.x * 0.0075, g.y * 0.026) + bh.yx * 20.0) - 0.5, patch_ = fbm3(vec2(g.x * 0.032, g.y * 0.13) + bh.xz * 60.0) - 0.5, streak = fbm3(vec2(g.x * 0.009, g.y * 0.24) + bh.zw * 70.0) - 0.5;
  tone = clamp(0.40 + 0.22 * band + 0.95 * cloud + 0.50 * patch_ + 0.30 * streak + 0.16 * (bk.w - 0.5), 0.0, 1.0);
  vec3 c = mix(vec3(0.165, 0.095, 0.068), vec3(0.375, 0.235, 0.155), tone);
  return c * (vec3(1.0) + (bh.w - 0.5) * vec3(0.10, 0.13, 0.16));
}
`;
