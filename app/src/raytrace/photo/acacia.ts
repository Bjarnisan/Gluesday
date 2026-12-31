/**
 * The dark wooden table of a photo for cards with `Project.woodAs` (RND-232; places/varnish.ts is what older cards keep): oiled acacia, strips
 * some 5 cm wide glued side by side, each from its own tree and so clearly of its own tone. The year rings are cylinders round the pith of a
 * log that lies askew and wavers, so that where the saw meets them they are broad soft bands of colour (pale brown, red brown, nearly black)
 * and, in them, bundles of dark lines with frayed edges: close and thin at the sides of an arch, far apart in its middle. The pores are short
 * dark dashes, very many, each lying along the line it is in and turning with it round an arch or a knot. Now and then a streak of cream
 * sapwood along one side of a strip, a small knot, fine pale scratches. Matt. The pattern is kept below the strength of the real thing, so
 * that the card is looked at first. All sizes in mm; on the whole as dark as the table of places/varnish.ts.
 */
import { BOTH } from './boards';
import { WOOD_PARTS } from './wood';

/** How much of the contrast of a real oiled board is kept. */
export const STRENGTH = 0.65;

export const OLD_BOARDS = /* glsl */ `${WOOD_PARTS}${BOTH}
/** Where strip i begins, across the table: strips of 40 to 60 mm. */
float stripAt(float i) { return 50.0 * i + 10.0 * (hash42(vec2(i, 83.0)).x - 0.5); }
void photoOldBoards(vec2 pmm, vec2 pc, float pixMm, out vec3 alb, out vec2 grad, out float gloss, out float rough) {
  // ---- which piece of which strip
  float i = floor(pmm.y / 50.0);
  if (pmm.y < stripAt(i)) i -= 1.0;
  else if (pmm.y >= stripAt(i + 1.0)) i += 1.0;
  float sw = stripAt(i + 1.0) - stripAt(i), py = pmm.y - stripAt(i);
  float along = pmm.x + hash42(vec2(i, 131.0)).x * 4000.0, joint = floor(along / 900.0), jx = along - joint * 900.0, xx = jx - 450.0;
  vec4 h = hash42(vec2(i * 1.0 + 19.0, joint * 7.0 + 3.0)), k = hash42(vec2(joint * 5.0 + 2.0, i + 61.0)), m = hash42(vec2(i + 5.0, joint + 41.0));
  float x = pmm.x + m.x * 3000.0;
  // ---- a small knot here and there, the lines swirling round it; none near the card
  vec4 n = hash42(vec2(joint + 97.0, i * 3.0 + 11.0));
  vec2 e = pmm - vec2(pmm.x - jx + mix(120.0, 780.0, n.y), stripAt(i) + mix(0.3, 0.7, n.z) * sw);
  float R = mix(2.0, 4.5, n.w);
  float here = n.x < 0.16 && length(pmm - e - laid(u_mid)) > 190.0 ? 1.0 : 0.0;
  // ---- the log: half the strips flat sawn (arches), half quarter sawn (close lines that run on, a little aslant)
  float y = py - here * e.y * knotPull(e);
  float v = y + (fbm3(vec2(x * 0.006 + h.x * 40.0, y * 0.014 + h.y * 9.0)) - 0.5) * 7.0 + (vnoise(vec2(x * 0.024, y * 0.05 + h.z * 30.0)) - 0.5) * 2.0 + (vnoise(vec2(x * 0.11, y * 0.4 + h.w * 30.0)) - 0.5) * 0.7 + (k.z - 0.5) * 0.09 * xx;
  bool flatSawn = h.y < 0.36;
  float pith = flatSawn ? sw * mix(0.2, 0.8, h.x) : (h.x < 0.5 ? -mix(20.0, 90.0, h.z) : sw + mix(20.0, 90.0, h.z));
  // (how far under the face the pith lies grows one way along the strip: long arches)
  float way = h.w < 0.5 ? jx / 900.0 : 1.0 - jx / 900.0;
  float deep = flatSawn ? mix(6.0, 95.0, way) + (vnoise(vec2(xx * 0.014, h.y * 70.0)) - 0.5) * 6.0 : mix(8.0, 40.0, k.x);
  float rad = length(vec2(v - pith, deep));
  // ---- broad bands of colour, a ring or a few wide each
  float broad = rad / mix(7.0, 13.0, k.y) + (vnoise(vec2(x * 0.02, v * 0.07) + m.zw * 50.0) - 0.5) * 0.22;
  float band = vnoise(vec2(broad * 1.15, i * 7.3 + joint + 0.5)), band2 = vnoise(vec2(broad * 2.7 + 11.0, i * 3.1 + joint + 0.5));
  // ---- the dark lines, in bundles, their edges pulled out like wool
  float frayed = rad + (grain(vec2(x * 0.16, v * 1.7) + h.zw * 90.0) - 0.5) * 1.5 + (grain(vec2(x * 0.5, v * 4.0) + h.xy * 90.0) - 0.5) * 0.6;
  float rc = frayed / 2.6 + (vnoise(vec2(frayed * 0.21, h.w * 60.0)) - 0.5) * 2.2;
  float f = fract(rc);
  float bundle = smoothstep(0.38, 0.62, vnoise(vec2(broad * 2.1, i * 5.7 + joint + 0.5)));
  float aa = clamp(pixMm * max(abs(v - pith) / max(rad, 1.0), 0.1) / 2.6, 0.012, 0.5);
  float line = smoothstep(0.35, 0.75 + aa, f) * (1.0 - smoothstep(0.95 - 1.4 * aa, 1.0, f));
  line = mix(line, 0.3, smoothstep(0.22, 0.5, aa)) * bundle * (0.35 + 0.65 * hash12(vec2(floor(rc), i + 7.0)));
  // ---- the pores: short dark dashes, lying along the rings (their place across is the distance to the pith, so they turn with an arch)
  vec3 knot = here > 0.5 ? knotAt(e, R, pixMm) : vec3(0.0);
  float rich = 0.3 + 1.0 * fbm3(vec2(x * 0.012, v * 0.06) + m.wx * 90.0) + 0.45 * bundle + 0.55 * (1.0 - smoothstep(0.12, 0.5, f)), e1, e2;
  // (a vessel runs with the trunk; where the lines turn round an arch it turns only part of the way with them, or it would stand like a stitch)
  float flow = v + 0.4 * (rad - abs(v - pith)) * sign(v - pith);
  float p1 = vessels(vec2(x, flow), vec2(4.6, 0.44), vec2(0.14, 0.26), 3.0 + m.x * 50.0, 0.85 * rich, pixMm, e1);
  float p2 = vessels(vec2(x + 1.7, flow + 0.23), vec2(3.0, 0.31), vec2(0.09, 0.18), 9.0 + m.y * 50.0, 0.8 * rich, pixMm, e2);
  float pores = mix(0.16 * rich, min(1.0, 1.35 * max(p1, 0.85 * p2)), 1.0 - smoothstep(0.18, 0.6, pixMm)) * (1.0 - knot.x);
  float fib = fibresAt(x, v, m.zw, pixMm);
  // ---- colour: each strip its own tone, and in it the bands from pale brown through red brown to nearly black
  float own = hash42(vec2(i + 29.0, joint + 3.0)).x;
  float t = clamp((own - 0.5) * 0.9 + (band - 0.5) * 1.5 + (band2 - 0.5) * 0.55 + 0.5, 0.0, 1.0);
  vec3 c = t < 0.5 ? mix(vec3(0.115, 0.070, 0.050), vec3(0.265, 0.150, 0.092), smoothstep(0.0, 0.5, t)) : mix(vec3(0.265, 0.150, 0.092), vec3(0.420, 0.295, 0.190), smoothstep(0.5, 1.0, t));
  c *= 1.0 - 0.48 * line;
  c *= 1.0 + 0.30 * fib + (grain(vec2(x * 1.2, v * 6.0) + h.zy * 300.0) - 0.5) * 0.16 * (1.0 - smoothstep(0.07, 0.22, pixMm));
  // ---- cream sapwood along one side of a strip, seldom: one in nine; its edge wanders and is soft over a few mm
  if (m.z < 0.11) {
    float side = m.w < 0.5 ? py : sw - py;
    float wide = sw * mix(0.2, 0.42, fract(m.w * 7.0)) + 9.0 * (vnoise(vec2(x * 0.02, i * 3.0)) - 0.5) + 2.5 * (vnoise(vec2(x * 0.14, i * 5.0)) - 0.5);
    float sap = 1.0 - smoothstep(wide - 2.5, wide + 2.5, side);
    c = mix(c, vec3(0.56, 0.42, 0.27) * (1.0 + 0.10 * fib - 0.12 * line), sap * 0.9);
  }
  c *= 1.0 - pores * vec3(0.50, 0.55, 0.60);
  c = mix(c, vec3(0.105, 0.062, 0.042) * (1.0 + 0.5 * knot.y), 0.88 * knot.x);
  // ---- the joints: tight, here and there a faint dark line
  float boundary = py < 0.5 * sw ? i : i + 1.0;
  float seam = (1.0 - smoothstep(0.02, 0.12 + pixMm, min(py, sw - py))) * clamp(0.35 / (0.1 + pixMm), 0.3, 1.0) * smoothstep(0.4, 0.8, vnoise(vec2(pmm.x * 0.007, boundary * 13.7 + 0.5)));
  c *= 1.0 - 0.3 * seam;
  // (less contrast than the real board has, round the middle tone of this table)
  c = mix(vec3(0.252, 0.155, 0.105), c, ${STRENGTH.toFixed(2)});
  c *= vec3(1.001, 0.949, 0.996); // (on the whole as dark as the older table)
  // ---- oiled, nearly matt; fine pale scratches every way, hardly seen
  float hair = hairs(pmm, pixMm);
  float fine = min(1.0, scratch(pmm + 41.0, 9.0, 61.0, pixMm) + scratch(pmm + 13.0, 14.0, 67.0, pixMm) + scratch(pmm + 29.0, 11.0, 73.0, pixMm));
  c += vec3(0.050, 0.040, 0.028) * min(1.0, hair + 0.6 * fine);
  grad = vec2(0.0, (e1 * 0.05 + e2 * 0.03) + fib * 0.02);
  grad += (vnoised(pmm / 61.0).yz * vec2(0.7, 1.0) + vnoised(pmm / 17.0 + 7.0).yz * 0.4 + vnoised(pmm / 4.3 + 3.0).yz * 0.22) * 0.012;
  float wiped = fbm3(pmm * vec2(0.012, 0.02) + 12.0 + u_wearSeed) - 0.5;
  gloss = 0.34 * (1.0 - 0.5 * pores) * (1.0 + 0.3 * wiped);
  rough = 0.60 + 0.14 * wiped + 0.10 * pores - 0.05 * fib;
  if (u_lived > 0.5) {
    vec3 was = c;
    livedIn(pmm, pc, vec4(1e3), i, pixMm, c, grad, gloss, rough);
    c = mix(was, c, 0.3);
  }
  // (tilt and roughness are kept in steps of 1/255: without this the shine has contours like a map)
  vec4 even = hash42(pmm / pixMm) - 0.5;
  grad += 0.0078 * even.xy;
  rough += 0.005 * even.z;
  alb = toLin(max(c, vec3(0.02)));
}
`;
