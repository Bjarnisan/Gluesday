// Light model for clear, milky and opaque drops and films on paper, from a height map, in one pass.
// PROTOTYPE (rendered, not a photo). Derivation and sources: docs/DROPLETS.md.
// The same GLSL text is kept in app/src/render/shaders/dropLight.ts for the app (unwired).
//
// Frame: x right, y down (image), z up, lengths in mm. The caller supplies:
//   float dlH(vec2 p)    glue thickness in mm at p (0 outside)
//   vec3  dlPaper(vec2 p) linear paper albedo at p (what the card looks like with flat light = 1)
// and the structs below.
window.DROP_LIGHT = /* glsl */ `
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
  dlStencil(q, e, hq, g, lap);
  vec3 Nq = normalize(vec3(-g, 1.0));
  float ci = dot(lt.L, Nq);
  if (ci <= 0.0) return 0.0;                         // the surface there faces away from the lamp
  vec3 t = refract(-lt.L, Nq, eta);
  vec2 tau = t.xy / max(-t.z, 0.2);
  float det = 1.0 + dot(tau, g) + (1.0 - eta) * hq * lap;
  float flux = ci / (Nq.z * lt.L.z);                 // light caught per mm2 of card footprint, relative to flat
  float T = 1.0 - dlFres(ci, pow((m.ior - 1.0) / (m.ior + 1.0), 2.0));
  return min(flux * T / max(abs(det), 0.22), 4.5);
}

/** Lamp and room seen in the glue surface. The lamp is a disc; its radiance follows from its size (a small lamp is a hard, clipped glint). */
vec3 dlMirror(vec3 R, float rough, DlLight lt) {
  float a = lt.lampR + rough * 1.2;
  float c = dot(R, lt.L);
  float disc = smoothstep(cos(a * 1.25), cos(a * 0.75), c);
  float lampRad = lt.key / max(a * a * lt.L.z, 1e-3);   // radiance of the lamp over the radiance of white paper
  // the room: brighter ceiling, a dim floor of walls, and one window (a broad bright patch to one side)
  float up = smoothstep(-0.2, 0.9, R.z);
  vec3 wdir = normalize(vec3(-0.75, 0.25, 0.6));
  float win = smoothstep(0.80 - rough, 0.93 + rough * 0.2, dot(R, wdir));
  // straight up is the camera and whoever holds it: darker, so a flat film seen from above mirrors little
  float self = 1.0 - 0.7 * smoothstep(0.90, 0.985, R.z);
  float room = lt.amb * (0.25 + 1.1 * up * self) + lt.amb * 3.5 * win;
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
  vec3 R = reflect(-V, N);
  float F = dlFres(nv, f0);
  o.col = body + F * dlMirror(R, m.rough, lt);
  return o;
}
`;
