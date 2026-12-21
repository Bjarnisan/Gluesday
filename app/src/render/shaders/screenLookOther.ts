/**
 * The looks of the composite beyond VHS and CRT: 90s computer art (kind 3), Studio render (4), old photo (5). GLSL over
 * lookTap() in frame uv, so the viewport and the export (any size) draw the same picture. Appended to the look programs
 * of screenLook.ts. OWNER: renderer agent.
 *
 *   90s art  a = (palette id, dither 0 none | 1 ordered | 2 diffusion-like, amount, outlines)  b = (pixel aspect)
 *            lines = native pixels on the frame's long side. 'diffusion' is a scattered (interleaved gradient noise)
 *            threshold: true error diffusion is sequential and cannot run in one fragment pass.
 *   render   a = (cleanliness, backdrop 0 cove | 1 colour | 2 none)  b = (backdrop rgb)
 *   old      a = (process 0 sepia | 1 cyanotype | 2 tintype, toning, age, marks)  b = (vignette, sensitivity, seed)
 */

/** sRGB hex palettes of the fixed-palette looks. */
export const FIXED_PALETTES = {
  // the 16 colours of an early desktop
  desktop16: ['000000', '800000', '008000', '808000', '000080', '800080', '008080', 'c0c0c0', '808080', 'ff0000', '00ff00', 'ffff00', '0000ff', 'ff00ff', '00ffff', 'ffffff'],
  // the 16 colours of an early home-computer graphics card
  classic16: ['000000', '0000aa', '00aa00', '00aaaa', 'aa0000', 'aa00aa', 'aa5500', 'aaaaaa', '555555', '5555ff', '55ff55', '55ffff', 'ff5555', 'ff55ff', 'ffff55', 'ffffff'],
  // an old paint program's box of 28
  paintbox28: ['000000', '808080', '800000', '808000', '008000', '008080', '000080', '800080', '408040', '004040', '0080ff', '004080', '8000ff', '804000', 'ffffff', 'c0c0c0', 'ff0000', 'ffff00', '00ff00', '00ffff', '0000ff', 'ff00ff', 'ffff80', '00ff80', '80ffff', '8080ff', 'ff0080', 'ff8040'],
} as const;

const vec3Of = (hex: string): string => `vec3(${[0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)).join(', ')})`;
const ALL: readonly string[] = [...FIXED_PALETTES.desktop16, ...FIXED_PALETTES.classic16, ...FIXED_PALETTES.paintbox28];

export const LOOK_OTHER = /* glsl */ `
const vec3 PALETTE[${ALL.length}] = vec3[${ALL.length}](${ALL.map(vec3Of).join(', ')});

float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer8(vec2 a) { return bayer2(0.25 * a) * 0.0625 + bayer2(0.5 * a) * 0.25 + bayer2(a) + 0.0078125; }
float lum3(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

vec3 retroQuant(vec3 c, vec2 cell) {
  int pid = int(u_lookA.x + 0.5);
  float kind = u_lookA.y, amt = u_lookA.z;
  c = clamp(c * 1.06 - 0.008, 0.0, 1.0);       // auto levels of the converters: paper white becomes white
  float t = 0.5;
  // scattered dots: white noise minus its neighbourhood (blue-noise like, no visible weave)
  if (kind > 1.5) t = clamp(0.5 + 0.6 * (lkHash(cell) - 0.25 * (lkHash(cell + vec2(1.0, 0.0)) + lkHash(cell - vec2(1.0, 0.0)) + lkHash(cell + vec2(0.0, 1.0)) + lkHash(cell - vec2(0.0, 1.0)))), 0.0, 1.0);
  else if (kind > 0.5) t = bayer8(cell);
  float d = (t - 0.5) * amt;
  // hundreds of colours need little dithering, and near-white paper none: flats stay clean
  if (pid <= 2) d *= 0.65 * smoothstep(0.03, 0.14, 1.0 - min(c.r, min(c.g, c.b)));
  if (pid <= 2 || pid == 8) {
    vec3 n = pid == 0 ? vec3(6.0, 7.0, 6.0) : pid == 1 ? vec3(8.0, 8.0, 4.0) : pid == 2 ? vec3(6.0) : vec3(8.0);   // 16-bit console: 3 bits a channel
    return clamp(floor(c * (n - 1.0) + 0.5 + d) / (n - 1.0), 0.0, 1.0);
  }
  if (pid == 6 || pid == 7) {
    float v = step(0.5, pow(lum3(c), 0.75) + d * 0.999);   // lifted mids keep dark flats readable
    return pid == 6 ? vec3(v) : mix(vec3(0.11), vec3(0.79, 0.78, 0.73), v);
  }
  if (pid == 9) {
    float q = clamp(floor(lum3(c) * 3.0 + 0.5 + d), 0.0, 3.0);
    return q < 0.5 ? vec3(0.059, 0.22, 0.059) : q < 1.5 ? vec3(0.188, 0.384, 0.188) : q < 2.5 ? vec3(0.545, 0.675, 0.059) : vec3(0.608, 0.737, 0.059);
  }
  int off = pid == 3 ? 0 : pid == 4 ? 16 : 32;
  int cnt = pid == 5 ? 28 : 16;
  vec3 v = c + d * 0.42;
  vec3 best = vec3(0.0);
  float bd = 1e9;
  for (int i = 0; i < 28; i++) {
    if (i >= cnt) break;
    vec3 p = PALETTE[off + i];
    vec3 e = v - p;
    float dd = dot(e * e, vec3(0.3, 0.59, 0.11)) + 0.4 * (lum3(e) * lum3(e));
    if (dd < bd) { bd = dd; best = p; }
  }
  return best;
}

// One native pixel: the area average of its square (4 x 4 taps), quantised, with the optional 1 px outline
vec3 retroPixel(vec2 ij, vec2 grid) {
  vec3 s = vec3(0.0);
  for (int k = 0; k < 16; k++) s += lookTap((ij + (vec2(float(k & 3), float(k >> 2)) + 0.5) / 4.0) / grid);
  s /= 16.0;
  if (u_lookA.w > 0.5) {
    float edge = 0.0;
    for (int k = 0; k < 2; k++) {
      vec2 n = min(ij + (k == 0 ? vec2(1.0, 0.0) : vec2(0.0, 1.0)), grid - 1.0);
      edge = max(edge, distance(s, lookTap((n + 0.5) / grid)));
    }
    if (edge > 0.27) return vec3(0.0);
  }
  return retroQuant(s, ij);
}

vec3 lookRetro(vec2 f, vec2 px) {
  float L = u_lookLines, par = max(u_lookB.x, 1.0), asp = px.x / max(px.y, 1.0);
  vec2 grid = asp >= 1.0 ? vec2(L, floor(L / (asp * par) + 0.5)) : vec2(floor(L * asp + 0.5), floor(L / par + 0.5));
  lookFootprint(0.25 / grid);
  // nearest upscale, area-exact at pixel boundaries so a non-integer zoom does not moire
  vec2 p = f * grid, w = min(grid / px, vec2(1.0));
  vec2 lo = p - 0.5 * w, hi = p + 0.5 * w;
  vec2 i0 = clamp(floor(lo), vec2(0.0), grid - 1.0), i1 = clamp(floor(hi), vec2(0.0), grid - 1.0);
  vec2 fr = clamp(vec2(i1.x > i0.x ? (hi.x - i1.x) / w.x : 0.0, i1.y > i0.y ? (hi.y - i1.y) / w.y : 0.0), 0.0, 1.0);
  vec3 c = vec3(0.0);
  float got = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 sel = vec2(float(k & 1), float(k >> 1));
    vec2 wg = mix(1.0 - fr, fr, sel);
    float ww = wg.x * wg.y;
    if (ww > 0.004) { c += ww * retroPixel(mix(i0, i1, sel), grid); got += ww; }
  }
  return c / got;
}

// Studio render: paper smoothed by cleanliness, a little more chroma, the flat margin replaced by a seamless sweep
vec3 lookStudio(vec2 f, vec2 px) {
  float cln = u_lookA.x, mode = u_lookA.y;
  float side = min(px.x, px.y);
  vec2 r = vec2(side * 0.0016) / px;
  lookFootprint(r * 0.6);
  vec3 c0 = lookTap(f);
  vec3 sum = c0;
  float ws = 1.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.7853982;
    vec3 s = lookTap(f + r * ((k & 1) == 0 ? 1.0 : 1.7) * vec2(cos(a), sin(a)));
    vec3 e = s - c0;
    float w = exp(-dot(e, e) / 0.006);
    sum += w * s;
    ws += w;
  }
  vec3 c = mix(c0, sum / ws, cln);
  c = clamp(mix(vec3(lum3(c)), c, 1.0 + 0.1 * cln), 0.0, 1.0);
  if (mode > 1.5) return c;
  float m = side * (0.09 / 1.18);
  vec2 p = f * px;
  vec2 q = max(vec2(m) - p, p - (px - m));
  float outside = length(max(q, 0.0));
  if (outside <= 0.0) return c;
  // the margin is the flat clear colour: its corner is the reference, so anything overhanging the card stays
  vec3 ref = lookTap(vec2(0.003));
  // (a shaded margin is the same colour darker: the card's own edge shadow goes with the backdrop)
  float bg = 1.0 - smoothstep(0.02, 0.07, distance(c0, ref * clamp(dot(c0, ref) / max(dot(ref, ref), 1e-4), 0.35, 1.25)));
  vec3 base = mode > 0.5 ? u_lookB.xyz : vec3(0.847, 0.867, 0.89);
  vec2 lamp = f - vec2(0.25, 0.1);
  float light = 1.06 - 0.17 * f.y + 0.07 * exp(-dot(lamp, lamp) * 3.0);
  vec2 ps = p - m * vec2(0.22, 0.32);
  float dsh = length(max(max(vec2(m) - ps, ps - (px - m)), 0.0));
  float shade = 0.2 * exp(-dsh * dsh / (0.2 * m * m)) + 0.16 * exp(-outside / (0.07 * m));
  vec3 back = clamp(base * light * (1.0 - shade), 0.0, 1.0);
  back += (lkHash(floor(p)) - 0.5) / 255.0;
  return mix(c, back, bg * clamp(outside, 0.0, 1.0));
}

float lkNoise(vec2 p) {
  vec2 i = floor(p), u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(lkHash(i), lkHash(i + vec2(1.0, 0.0)), u.x), mix(lkHash(i + vec2(0.0, 1.0)), lkHash(i + 1.0), u.x), u.y);
}

// Old photo: sepia print, cyanotype or tintype, with vignette, uneven ageing, specks and scratches (all seeded)
vec3 lookOld(vec2 f, vec2 px) {
  float proc = u_lookA.x, toning = u_lookA.y, age = u_lookA.z, marks = u_lookA.w;
  float vig = u_lookB.x, sens = u_lookB.y, seed = u_lookB.z;
  lookFootprint(0.5 / px);
  vec3 c = lookTap(f);
  float v = lum3(c);
  if (proc > 1.5) v = mix(v, c.b * 0.9 + c.g * 0.1, sens);        // wet plate: blue sensitive, reds turn black
  v = smoothstep(-0.05, 1.05, v);
  vec2 asp = px / min(px.x, px.y);
  vec2 u = f * asp;                                                // short side = 1
  float blot = lkNoise(u * 4.0 + seed) * 0.6 + lkNoise(u * 11.0 + seed * 1.7) * 0.4;
  v = mix(v, 0.16 + 0.68 * v, age * 0.8) + (blot - 0.5) * age * 0.16;
  v *= 1.0 - vig * 0.55 * smoothstep(0.55, 1.45, length((f - 0.5) * 2.0));
  vec3 dk = proc < 0.5 ? vec3(0.17, 0.1, 0.055) : proc < 1.5 ? vec3(0.03, 0.14, 0.31) : vec3(0.045, 0.04, 0.035);
  vec3 lt = proc < 0.5 ? vec3(0.95, 0.89, 0.76) : proc < 1.5 ? vec3(0.89, 0.92, 0.9) : vec3(0.76, 0.73, 0.66);
  bool cyan = proc > 0.5 && proc < 1.5;
  vec3 o = mix(mix(vec3(0.05), vec3(0.93), v), mix(dk, lt, v), cyan ? 1.0 : toning);   // a cyanotype is always blue
  if (cyan) o = mix(o, o * vec3(1.12, 1.0, 0.82), toning * 0.5);
  o = mix(o, o * vec3(1.04, 0.98, 0.84), age * smoothstep(0.3, 0.8, blot));
  // specks (dark and light) and a few hair scratches
  vec2 cell = floor(u * 38.0);
  if (lkHash(cell + seed) < marks * 0.09) {
    vec2 at = (cell + 0.2 + 0.6 * vec2(lkHash(cell + 3.1), lkHash(cell + 8.7))) / 38.0;
    float rad = 0.0007 + 0.0028 * lkHash(cell + 5.3);
    float spot = 1.0 - smoothstep(rad * 0.5, rad, length(u - at));
    o = mix(o, lkHash(cell + 1.9) < 0.6 ? dk * 0.7 : lt * 1.04, spot * 0.85);
  }
  for (int k = 0; k < 3; k++) {
    float fk = float(k) * 7.31 + seed;
    float x = lkHash(vec2(fk, 1.0)) * asp.x + (lkNoise(vec2(u.y * 3.0, fk)) - 0.5) * 0.03;
    float along = smoothstep(0.35, 0.55, lkNoise(vec2(u.y * 2.2, fk + 4.0)));
    float hair = 1.0 - smoothstep(0.0, max(1.2 / min(px.x, px.y), 0.0008), abs(u.x - x));
    o = mix(o, lt, hair * along * marks * 0.55);
  }
  o += (lkHash(floor(u * 700.0) + seed) - 0.5) * (0.02 + 0.05 * age);
  return clamp(o, 0.0, 1.0);
}
`;
