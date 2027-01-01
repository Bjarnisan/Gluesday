/**
 * What the two wooden tables of a photo for cards with `Project.woodAs` share (RND-232): the pale one, glued birch (birch.ts), and the dark
 * one, oiled acacia (acacia.ts). Fibres, hair scratches, and knots that the lines of a log part round. All sizes in mm.
 */

/** What both wooden tables have. Needs WOOD_PARTS. */
export const BOTH = /* glsl */ `
/** Streaks of fibres, three sizes, each many times longer than wide; -0.5..0.5 or so. */
float fibresAt(float x, float v, vec2 seed, float pix) {
  float a = grain(vec2(x * 0.022, v * 0.75) + seed * 900.0) - 0.5;
  float b = (grain(vec2(x * 0.075, v * 2.4) + seed.yx * 700.0) - 0.5) * (1.0 - smoothstep(0.25, 0.7, pix));
  float c = (grain(vec2(x * 0.26, v * 7.5) + seed * 500.0) - 0.5) * (1.0 - smoothstep(0.07, 0.22, pix));
  return 0.5 * a + 0.33 * b + 0.3 * c;
}
/** Hair scratches of years of wiping: they change only how the light glances off. */
float hairs(vec2 p, float pix) {
  return min(1.0, scratch(p, 17.0, 4.0, pix) + scratch(p + 7.0, 23.0, 12.0, pix) + scratch(p + 19.0, 31.0, 21.0, pix) + scratch(p + 3.0, 53.0, 27.0, pix));
}

/**
 * The knot a table in three has, one for the whole of it and well away from the card (it must not draw the eye): where it is on the table,
 * mm, and its radius (0: this table has none).
 */
vec3 tableKnot() {
  vec4 h = hash42(vec2(u_wearSeed, 517.0));
  if (h.x > 0.3) return vec3(0.0);
  float a = -3.14159 * mix(0.15, 0.85, h.y);
  return vec3(laid(u_mid + mix(220.0, 360.0, h.z) * vec2(cos(a), sin(a))), mix(2.4, 4.0, h.w));
}
/** How much of the way to the knot (across) the fibres are drawn together: they part some 30 mm before it and close again behind it. e: from the knot, mm. */
float knotPull(vec2 e) { vec2 q = e / vec2(34.0, 15.0); return 0.82 * exp(-dot(q, q)); }
/** The knot itself, in the same parted wood. x: how much of it is here, y: its own rings, -1..1 (dark in the middle and along its rim), z: the dense wood round it. */
vec3 knotAt(vec2 e, float R, float pix) {
  float q = length(e / vec2(1.4, 1.0)) / R + 0.30 * (vnoise(e * 0.45 + 7.0) - 0.5) + 0.10 * (vnoise(e * 1.7) - 0.5);
  float rings = 0.22 * sin(q * 13.0 + 4.0 * vnoise(e * 0.6)) * smoothstep(0.2, 0.6, q) - 0.5 * (1.0 - smoothstep(0.1, 0.7, q)) - 0.3 * smoothstep(0.65, 0.95, q);
  return vec3(1.0 - smoothstep(0.82, 1.15 + pix / R, q), rings, exp(-q * q * 0.35));
}`;
