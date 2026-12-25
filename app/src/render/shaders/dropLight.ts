/**
 * Light model for clear, milky and opaque drops and films of glue on paper, from a height map, in one pass.
 * Used by the hot glue (glue/hotGlueShader.ts, HOT_DROP_LIGHT). Physics, sources and the per-glue table:
 * docs/DROPLETS.md. Prototype that uses the same GLSL text: references/prototypes/droplets/ (keep the two in step).
 *
 * What it does that the glue shaders do not: the key lamp is focused by the glue's surface (a bright patch under the crest
 * and a little away from the lamp, darker steep edges, no bright outline), a thin film darkens the card by trapped light
 * while a tall bead does not, milkiness is one scattering number, and the lamp's glint gets its strength from the lamp's size.
 *
 * To use it in a glue program: define `float dlH(vec2 pMm)` (thickness in mm; with the 0.25 mm glue map use
 * min(H, D * tan(contact angle)) so the edge is sharp) and `vec3 dlPaper(vec2 pMm)` (linear backdrop colour divided by the
 * flat light level), include DROP_LIGHT, then call dlShade(p, V, e, mat, light, shadow) with e >= 0.5 mm for the 0.25 mm
 * map. Frame: x right, y down, z up, mm. Cost, measured in the prototype on the same height map against the rim-line
 * hot-glue lighting it replaced: about 2.1 times per covered pixel (0.20 against 0.095 ms per megapixel, RTX 3080, 22 Dec).
 */

/** Material numbers per glue (docs/DROPLETS.md section 5; most are estimates, tagged there). Lengths in mm. */
export interface DropMaterial {
  /** index of refraction */
  ior: number;
  /** absorption per mm, linear RGB */
  sigA: [number, number, number];
  /** scattering per mm (0 clear, > 20 opaque) */
  sigS: number;
  /** colour of the scattered light */
  scatCol: [number, number, number];
  /** surface roughness 0..1 */
  rough: number;
  /** optical contact with the card 0..1 */
  contact: number;
  /** edge (contact) angle in degrees */
  edgeDeg: number;
  /** how much the glue darkens paper it soaks into, 0..1: rho' = rho (1 - k) / (1 - k rho) */
  soakK: number;
}

export const DROP_MATERIALS: Record<string, DropMaterial> = {
  water: { ior: 1.333, sigA: [0, 0, 0], sigS: 0, scatCol: [1, 1, 1], rough: 0.02, contact: 0.4, edgeDeg: 75, soakK: 0.5 },
  oil: { ior: 1.47, sigA: [0.004, 0.02, 0.11], sigS: 0, scatCol: [1, 1, 1], rough: 0.02, contact: 0.4, edgeDeg: 22, soakK: 0.62 },
  'pva-wet': { ior: 1.4, sigA: [0, 0, 0], sigS: 45, scatCol: [0.9, 0.9, 0.885], rough: 0.035, contact: 1, edgeDeg: 62, soakK: 0.3 },
  pva: { ior: 1.47, sigA: [0.004, 0.008, 0.03], sigS: 0.08, scatCol: [0.93, 0.93, 0.9], rough: 0.09, contact: 1, edgeDeg: 20, soakK: 0.12 },
  'glue-stick': { ior: 1.52, sigA: [0, 0, 0], sigS: 0.3, scatCol: [0.95, 0.95, 0.93], rough: 0.3, contact: 1, edgeDeg: 10, soakK: 0.1 },
  'rubber-cement': { ior: 1.52, sigA: [0.02, 0.06, 0.25], sigS: 0.3, scatCol: [0.9, 0.85, 0.7], rough: 0.2, contact: 0.9, edgeDeg: 30, soakK: 0.15 },
  spray: { ior: 1.48, sigA: [0, 0, 0], sigS: 0.1, scatCol: [0.95, 0.95, 0.95], rough: 0.05, contact: 0.8, edgeDeg: 75, soakK: 0 },
  'glitter-glue': { ior: 1.48, sigA: [0, 0, 0], sigS: 0.1, scatCol: [0.95, 0.95, 0.95], rough: 0.05, contact: 1, edgeDeg: 25, soakK: 0.2 },
  'hot-glue': { ior: 1.49, sigA: [0.01, 0.03, 0.1], sigS: 0.02, scatCol: [0.95, 0.93, 0.86], rough: 0.05, contact: 0.8, edgeDeg: 78, soakK: 0 },
};
export const DROP_LIGHT = /* glsl */ `
// (a program may smooth its dlH while the focus is worked out)
#ifndef DL_FOCUS_BEGIN
#define DL_FOCUS_BEGIN
#define DL_FOCUS_END
#endif
// (the most the surface may focus the lamp at a point; a program with steps under its glue may set it lower there)
#ifndef DL_GAIN_MAX
#define DL_GAIN_MAX(q) 4.5
#endif
struct DlMat {
  float ior;      // index of refraction of the glue
  vec3 sigA;      // absorption per mm (Beer law)
  float sigS;     // scattering per mm (0 clear, ~0.1 faint milk, > 20 opaque white)
  vec3 scatCol;   // colour of the scattered light (albedo of the milky body)
  float rough;    // surface roughness, 0.02 liquid .. 0.3 satin
  float contact;  // 0..1 optical contact with the paper (1 = wets the fibres: deeper, darker card)
};
struct DlLight {
  vec3 L;         // unit vector towards the key lamp
  float key;      // share of the flat card's light that is the key lamp (0..1)
  float amb;      // share that is the room (key + amb = 1)
  float lampR;    // angular radius of the lamp in radians (0.05 bulb .. 0.35 soft box)
};
struct DlOut {
  vec3 col;       // linear colour of the glue pixel (before coverage)
  float gain;     // key-lamp irradiance on the card under this pixel, relative to the flat card
  vec2 seen;      // the card point seen through the glue (mm)
};

float dlFres(float c, float f0) { float m = 1.0 - clamp(c, 0.0, 1.0); float m2 = m * m; return f0 + (1.0 - f0) * m2 * m2 * m; }

/** Height, gradient and Laplacian from 5 taps e mm apart. */
void dlStencil(vec2 p, float e, out float h, out vec2 g, out float lap) {
  float c = dlH(p), l = dlH(p - vec2(e, 0.0)), r = dlH(p + vec2(e, 0.0)), u = dlH(p - vec2(0.0, e)), d = dlH(p + vec2(0.0, e));
  h = c; g = vec2(r - l, d - u) / (2.0 * e); lap = (l + r + u + d - 4.0 * c) / (e * e);
}

/**
 * Key-lamp light reaching the card at pc under the glue, relative to the flat card (1 = same as bare card).
 * The light that lands on pc entered the surface at q (towards the lamp from pc). At q the surface turns the beam
 * (refraction) and squeezes or spreads it: the area ratio of the map q -> landing point is, to first order,
 *   det = 1 + tau . grad h + kappa * h * laplace h      (tau = sideways travel per mm of depth, kappa = (n-1)/n)
 * so a dome (laplace h < 0) focuses and a steep edge (large |grad h|) spreads. 5 taps.
 */
float dlKeyGain(vec2 pc, float hGuess, float e, DlMat m, DlLight lt, out float hq) {
  float eta = 1.0 / m.ior;
  vec3 tf = refract(-lt.L, vec3(0.0, 0.0, 1.0), eta);
  vec2 q = pc + tf.xy / tf.z * hGuess;
  vec2 g; float lap;
  DL_FOCUS_BEGIN
  dlStencil(q, e, hq, g, lap);
  DL_FOCUS_END
  vec3 Nq = normalize(vec3(-g, 1.0));
  float ci = dot(lt.L, Nq);
  if (ci <= 0.0) return 0.0;                         // the surface there faces away from the lamp
  vec3 t = refract(-lt.L, Nq, eta);
  vec2 tau = t.xy / max(-t.z, 0.2);
  float det = 1.0 + dot(tau, g) + (1.0 - eta) * hq * lap;
  float flux = ci / (Nq.z * lt.L.z);                 // light caught per mm2 of card footprint, relative to flat
  float T = 1.0 - dlFres(ci, pow((m.ior - 1.0) / (m.ior + 1.0), 2.0));
  return min(flux * T / max(abs(det), 0.22), DL_GAIN_MAX(q));
}

/** Lamp and room seen in the glue surface. The lamp is a disc; its radiance follows from its size (a small lamp is a hard, clipped glint). */
vec3 dlMirror(vec3 R, float rough, DlLight lt) {
  float a = lt.lampR + rough * 1.2;
  float c = dot(R, lt.L);
  // (the glint clips to white long before the disc is full, so its visible edge is a small part of the soft edge: where the
  // reflected ray turns fast, as on a steep flank, the soft edge is widened over several pixels or it ends in stair steps)
  float cw = min(fwidth(c), 0.04);
  // (a wide soft edge, so that the image of the lamp fades at both ends instead of stopping)
  float disc = smoothstep(cos(a * 1.5) - cw, cos(a * 0.5) + cw, c);
  float lampRad = min(lt.key / max(a * a * lt.L.z, 1e-3), 40.0);   // radiance of the lamp over the radiance of white paper
  // the room: brighter ceiling, a dim floor of walls, and one window (a broad bright patch to one side)
  float up = smoothstep(-0.2, 0.9, R.z);
  vec3 wdir = normalize(vec3(-0.75, 0.25, 0.6));
  float win = smoothstep(0.80 - rough, 0.93 + rough * 0.2, dot(R, wdir));
  // straight up is the camera and whoever holds it: darker, so a flat film seen from above mirrors little
  float self = 1.0 - 0.7 * smoothstep(0.90, 0.985, R.z);
  float room = lt.amb * (0.25 + 1.1 * up * self) + lt.amb * 2.8 * win;
  return vec3(lampRad * disc + room);
}

/**
 * Colour of a glue pixel. p = pixel on the card (mm), V = unit vector to the camera, e = tap spacing (mm, >= 1 px),
 * shadow = 0..1 how much of the key lamp other glue blocks on its way in (0 = none).
 */
DlOut dlShade(vec2 p, vec3 V, float e, DlMat m, DlLight lt, float shadow) {
  DlOut o;
  float h, lap; vec2 g;
  dlStencil(p, e, h, g, lap);
  vec3 N = normalize(vec3(-g, 1.0));
  float nv = max(dot(N, V), 0.0);
  float f0 = pow((m.ior - 1.0) / (m.ior + 1.0), 2.0);
  float eta = 1.0 / m.ior;

  // 1. the card seen through the surface (a dome is a magnifier: the point seen lies uphill)
  vec3 tv = refract(-V, N, eta);
  vec2 off = tv.xy / max(-tv.z, 0.25) * h;
  vec2 pc = p + off;
  o.seen = pc;
  // a little dispersion: blue bends more
  vec3 rho = vec3(dlPaper(p + off * 0.97).r, dlPaper(pc).g, dlPaper(p + off * 1.03).b);

  // 2. the light on that bit of card: focused key lamp plus the room
  float hq;
  float gain = dlKeyGain(pc, h, e, m, lt, hq) * (1.0 - shadow);
  // scattering inside the glue blurs the focus
  float pathV = h / max(-tv.z, 0.25);
  float tauS = m.sigS * (pathV + h);
  float clear = exp(-tauS);
  gain = mix(1.0 - shadow, gain, clear);
  o.gain = gain;
  float fdiff = f0 * 2.3;                               // Fresnel loss for diffuse room light, about 0.09 at n 1.5
  float E = lt.key * gain + lt.amb * (1.0 - fdiff);

  // 3. glue in optical contact with the paper: light scattered back by the card is partly trapped by total internal
  //    reflection and goes into the card again. Darker and more saturated (the "wet look").
  //    That holds for a flat film (inner reflectance about 0.6 at n 1.5). Under a dome the light from the card meets
  //    the surface nearly square on and gets out: a tall bead does not darken the card, a thin film does.
  float dome = clamp(-h * lap * 0.6, 0.0, 1.0);
  float fi = (1.0 - (1.0 - fdiff) * eta * eta) * (1.0 - 0.85 * dome);
  float exitT = (1.0 - dlFres(nv, f0)) / (1.0 - f0);
  vec3 wet = rho * (1.0 - fi) / (1.0 - fi * rho);
  vec3 dry = rho * (1.0 - f0);                          // an air gap: only the surface losses
  vec3 body = mix(dry, wet, m.contact) * E * exitT;

  // 4. absorption along the way in and out
  body *= exp(-m.sigA * (pathV + h * 1.15));

  // 5. milk: light scattered inside the glue. Lit like a soft solid (the terminator wraps round).
  float nl = dot(N, lt.L);
  float wrap = max((nl + 0.35) / 1.35, 0.0);
  vec3 scatL = m.scatCol * (lt.key * wrap * 1.35 / (lt.L.z + 0.35) * (1.0 - 0.8 * shadow) + lt.amb * (0.62 + 0.38 * N.z));
  body = body * clear + scatL * (1.0 - clear) * (1.0 - f0);

  // 6. the lamp and the room mirrored in the surface
  // (the mirror image reads the slope over a little more of the surface: a ripple finer than that breaks the glint into a
  // thread and a sliver of dark that no pixel grid can draw smoothly)
  float hm, lm; vec2 gm;
  dlStencil(p, e * 1.6, hm, gm, lm);
  vec3 R = reflect(-V, normalize(vec3(-gm, 1.0)));
  float F = dlFres(nv, f0);
  // (a soft shoulder: the glint comes up to white gradually instead of clipping with a hard outline)
  vec3 shine = F * dlMirror(R, m.rough, lt);
  vec3 over = max(shine - 0.35, vec3(0.0));
  o.col = body + min(shine, vec3(0.35)) + over / (1.0 + over / 0.65);
  return o;
}
`;
