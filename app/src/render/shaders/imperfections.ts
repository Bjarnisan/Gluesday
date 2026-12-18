/**
 * Handling & wear: the slight imperfections of real, handled paper (bow, soft bends, dents, dust and
 * lint, fingerprints, micro-scratches, rubbed patches, ink chipped at printed edges, kids' traced
 * template lines, sheet-to-sheet colour). IMPERF is included in PIECE_FS; render/imperfections.ts
 * computes the per-piece uniforms. With u_handling = 0 every addition is skipped (bit-exact old render).
 * Calibrated against real photos only (see the design notes). OWNER: renderer agent.
 */
import { HEADER } from './common';

/** mm per wear-texture tile (1024 texels: 0.078 mm per texel). */
export const WEAR_TILE_MM = 80;

/** Needs NOISE (u_noise), COLOR. */
export const IMPERF = /* glsl */ `
uniform sampler2D u_wearTex;  // baked tileable wear (WEAR_BAKE_FS): R specks (+ light lint/dust, - dark dirt, around
                              // 128/255), G micro-scratch coverage, BA dent slope x/y (128/255 = flat, 0.4 per unit)
uniform float u_handling;     // 0: everything below is skipped (bit-exact old render)
uniform vec4 u_imp;           // amounts 0..1: dust, scratches, fingerprints, dents
uniform vec4 u_imp2;          // amounts: scuffs (dark dyed paper), edge wear (printed), ink mottle, trace line (0/1)
uniform vec4 u_imp3;          // trace line: width mm, wander mm, bias, 1 = felt-tip marker (0 = pencil)
uniform vec4 u_bow;           // whole-piece bow: curvature tensor K11, K12, K22 (1/mm), piece texel axes;
                              // w: scratch glint (render/imperfections.ts scratchGlint: swipe vs light, per draw)
uniform vec4 u_bend;          // soft handling bend: line normal xy, offset mm from the piece centre, slope amplitude
uniform vec4 u_wear;          // wear texture rotation cos/sin, bend half-width mm, fingerprint cell seed
uniform vec3 u_dyeMul;        // sheet-to-sheet colour (dye lot / print run), linear multiplier

const float WEAR_TILE = ${WEAR_TILE_MM.toFixed(1)};
const float WEAR_MID = 0.5019608;                // 128/255: "nothing here" in R, B, A
// (the dominant scratch direction of the bake, 0.35 rad, is WEAR_SWIPE_RAD in render/imperfections.ts)

mat2 wearRot() { return mat2(u_wear.x, u_wear.y, -u_wear.y, u_wear.x); }

/** One textureGrad tap of the wear texture, rotated per piece (pmm already carries the per-piece
 *  offset). Mip-filtered: specks, scratches and dents smaller than a pixel fade to their average. */
vec4 wearTex(vec2 pmm, float pixMm) {
  mat2 R = wearRot();
  float s = 1.0 / WEAR_TILE;
  return textureGrad(u_wearTex, R * pmm * s + vec2(0.37, 0.61), R * vec2(pixMm * s, 0.0), R * vec2(0.0, pixMm * s));
}

/** Whole-piece bow, a soft handling bend and dents, into grad (slope per mm, texel axes) and hgt (mm).
 *  x: mm from the piece texture centre. Mean slope over the piece is ~0: lighting normalisation holds. */
void impGeom(vec2 x, vec4 W, inout vec2 grad, inout float hgt) {
  // bow: h = 0.5 x.Kx (nearly cylindrical; slightly dome / saddle), edge slope <= 0.035
  mat2 K = mat2(u_bow.x, u_bow.y, u_bow.y, u_bow.z);
  vec2 kx = K * x;
  grad += kx;
  hgt += 0.5 * dot(x, kx);
  // bent once while handled, flattened again by the glue: both sides tilt +-a near the line, the
  // tilt dies out over ~15 mm (no branch: amplitude u_bend.w = 0 adds exactly 0; half-width >= 1 mm)
  float d = dot(x, u_bend.xy) - u_bend.z;
  float w = u_wear.z;
  float q = sqrt(d * d + w * w);
  float f = exp(-d * d * (1.0 / 225.0));
  grad += u_bend.xy * (u_bend.w * d / q * f);
  hgt += u_bend.w * (q - w) * f;
  // dimples and fingernail crescents (baked slopes, wear-texture axes -> texel axes)
  grad += transpose(wearRot()) * ((W.ba - WEAR_MID) * (0.4 * u_imp.w));
}

/** Fingerprint oil 0..1: at most one print per 30 mm cell (probability 0.6 x amount), centred in the
 *  cell's inner 40 % so no neighbour search, oval 13 x 17 mm, ridges 0.45 mm apart that fade to their
 *  average below ~2 px. Stronger near the cut edge, where pieces are held. */
float fingerprint(vec2 pmm, float e, float pixMm) {
  // (straight-line code, no early outs: it compiles faster; outside the oval m is exactly 0)
  vec2 cid = floor(pmm / 30.0);
  // per-cell random numbers: one texel of the white-noise texture (cheaper to compile than hash42)
  vec4 h = texelFetch(u_noise, (ivec2(cid) + ivec2(int(u_wear.w), 101)) & 255, 0);
  vec2 c = (cid + 0.3 + 0.4 * h.xy) * 30.0;
  float a = h.z * 6.2832;
  float ca = cos(a), sa = sin(a);
  vec2 q = mat2(ca, sa, -sa, ca) * (pmm - c);
  vec2 qe = q / vec2(6.5, 8.5);
  float m = (1.0 - smoothstep(0.45, 1.0, length(qe))) * (0.75 + 0.25 * qe.y);
  // a plain oval: the 0.45 mm ridges were only resolved above ~8 px/mm (plan cut #4: compile cost,
  // critic regress-F1); 0.75 = their mean at viewing scale
  float strength = (h.w < u_imp.z * 0.6 ? 1.0 : 0.0) * (0.45 + 0.55 * fract(h.w * 91.7));
  return m * strength * 0.75 * (0.35 + 0.65 * exp(-max(e, 0.0) * 0.1));
}
// (the kids' traced template line is drawn inline in PIECE_FS, together with the printed-edge ink
// chips: one line term along the cut)
`;

/**
 * Tileable 1024^2 wear texture (WEAR_TILE_MM per tile), baked once like the paper / crumple textures:
 * R specks (128/255 + 0.49 x (light - dark) coverage), G micro-scratch coverage (+ faint haze),
 * BA dent slope per mm x 2.5 around 128/255. Lines are box-filtered over a texel, so their mips fade
 * them in proportion. Loops only here (bake, once).
 */
export const WEAR_BAKE_FS = /* glsl */ `${HEADER}
out vec4 o;
uniform float u_res;
const float TILE = ${WEAR_TILE_MM.toFixed(1)};
const float WEAR_MID = 0.5019608;   // 128/255
uint uhash2(uvec2 v) {
  uint h = v.x * 0x8da6b343u ^ v.y * 0xd8163841u;
  h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; h ^= h >> 16;
  return h;
}
uvec2 cellU(vec2 p) { return uvec2(ivec2(floor(p)) + ivec2(1048576)); }
float hash12(vec2 p) { return float(uhash2(cellU(p))) * 2.3283064e-10; }
vec4 hash42(vec2 p) {
  uint h = uhash2(cellU(p));
  uint g = h * 0x9e3779b9u + 0x7f4a7c15u; g ^= g >> 15; g *= 0x2c1b3c6du; g ^= g >> 12; g *= 0x297a2d39u; g ^= g >> 15;
  return vec4(float(h & 0xffffu), float(h >> 16), float(g & 0xffffu), float(g >> 16)) * (1.0 / 65535.0);
}
float pnoise(vec2 p, float per, float seed) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(mod(i, per) + seed), b = hash12(mod(i + vec2(1.0, 0.0), per) + seed);
  float c = hash12(mod(i + vec2(0.0, 1.0), per) + seed), d = hash12(mod(i + vec2(1.0, 1.0), per) + seed);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
/** Coverage of a line w mm wide whose centre is d mm away, box-filtered over one texel tx (keeps the
 *  energy of sub-texel lines: their mip levels fade them in proportion). */
float lineCov(float d, float w, float tx) {
  float hw = 0.5 * max(w, tx);
  return clamp((hw + 0.5 * tx - d) / tx, 0.0, 1.0) * min(1.0, w / tx);
}
void main() {
  float tx = TILE / u_res;          // 0.078 mm per texel
  vec2 p = gl_FragCoord.xy * tx;    // mm in the tile

  // ---- R: specks. Dust / dirt dots 0.1-0.4 mm (7 % of 2.5 mm cells, 64 % light), lint fibres
  //      0.8-3 mm x 0.03-0.05 mm, slightly curved (a quarter of the 8 mm cells). All stay inside their
  //      cell: no neighbour search.
  float lite = 0.0, dark = 0.0;
  {
    float cs = 2.5;
    vec2 c = floor(p / cs);
    vec4 h = hash42(mod(c, TILE / cs) + 3.0);
    if (h.w < 0.07) {
      // size-graded: most specks under 0.15 mm across, a few up to 0.34 mm; light ones semi-transparent
      float r = mix(0.03, 0.17, h.z * h.z * h.z);
      float d = length(p - (c + 0.2 + 0.6 * h.xy) * cs);
      float cov = clamp((r + 0.5 * tx - d) / tx, 0.0, 1.0) * min(1.0, 3.1416 * r * r / (tx * tx));
      if (h.w < 0.045) lite = cov * 0.75; else dark = cov;
    }
  }
  {
    float cs = 8.0;
    vec2 c = floor(p / cs);
    vec2 cw = mod(c, TILE / cs);
    vec4 h = hash42(cw + 11.0);
    if (h.w < 0.25) {
      vec4 g = hash42(cw + 47.0);
      vec2 q = p - (c + 0.3 + 0.4 * h.xy) * cs;
      float a = h.z * 6.2832;
      vec2 u = vec2(cos(a), sin(a));
      float al = dot(q, u);
      float ac = dot(q, vec2(-u.y, u.x)) - (g.x - 0.5) * 0.5 * al * al;
      float d = length(vec2(max(abs(al) - 0.5 * mix(0.8, 3.0, g.y), 0.0), ac));
      lite = max(lite, lineCov(d, mix(0.03, 0.05, g.z), tx) * 0.6);
    }
  }

  // ---- G: micro-scratches 2-16 mm long, 0.02-0.06 mm wide, tapered, with skips; clustered in
  //      ~20 mm patches; 55 % follow one swipe direction (0.35 rad +-20 deg). Plus a faint haze of
  //      sub-resolution scuffing where they cluster.
  float scr = 0.0;
  {
    float cs = 8.0, P = TILE / cs;
    vec2 c0 = floor(p / cs);
    for (int j = -2; j <= 2; j++)
      for (int i = -2; i <= 2; i++) {
        vec2 c = c0 + vec2(float(i), float(j));
        vec2 cw = mod(c, P);
        float cl = pnoise(cw * 0.5, P * 0.5, 41.0);
        cl *= cl;
        for (int k = 0; k < 2; k++) {
          float fk = float(k);
          vec4 h = hash42(cw * 3.0 + vec2(fk * 17.0 + 5.0, 1.0));
          if (h.w > cl * 0.8 - fk * 0.3) continue;
          vec4 g = hash42(cw * 5.0 + vec2(fk * 29.0 + 61.0, 3.0));
          float a = g.z < 0.55 ? 0.35 + (fract(g.z * 31.7) - 0.5) * 0.7 : fract(g.z * 7.3) * 3.1416;
          vec2 u = vec2(cos(a), sin(a));
          float len = mix(2.0, 16.0, g.x * g.x);
          vec2 pa = (c + h.xy) * cs - u * (0.5 * len);
          float t = clamp(dot(p - pa, u) / len, 0.0, 1.0);
          float d = length(p - pa - u * (len * t));
          float taper = sqrt(max(sin(3.1416 * t), 0.0));
          float brk = step(0.1, hash12(vec2(floor(t * len / 2.5), g.y * 977.0 + fk * 13.0)));
          scr = max(scr, lineCov(d, mix(0.02, 0.06, g.y), tx) * taper * mix(0.6, 1.0, h.z) * brk);
        }
      }
    float clp = pnoise(p / cs * 0.5, P * 0.5, 41.0);
    scr += 0.05 * smoothstep(0.45, 0.8, clp) * pnoise(p / tx * 0.25, u_res * 0.25, 3.0);
  }

  // ---- BA: dent slopes (per mm). Dimples: soft round pressure dents, sigma 0.5-2 mm, depth
  //      0.04-0.08 sigma (max slope ~0.05), 6 % of 5 mm cells. Fingernail crescents: radius
  //      4-6.5 mm, 60-100 deg arc, groove sigma 0.12-0.2 mm, max slope ~0.12, 25 % of 16 mm cells.
  vec2 sl = vec2(0.0);
  {
    float cs = 5.0, P = TILE / cs;
    vec2 c0 = floor(p / cs);
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec2 c = c0 + vec2(float(i), float(j));
        vec4 h = hash42(mod(c, P) + 91.0);
        if (h.w > 0.06) continue;
        vec2 r = p - (c + 0.25 + 0.5 * h.xy) * cs;
        float s = mix(0.5, 2.0, h.z);
        float D = 0.082 * s * (0.5 + 0.5 * fract(h.w * 37.0));
        sl += r * (D / (s * s)) * exp(-dot(r, r) / (2.0 * s * s));
      }
  }
  {
    float cs = 16.0;
    vec2 c = floor(p / cs);
    vec4 h = hash42(mod(c, TILE / cs) + 131.0);
    if (h.w < 0.25) {
      vec2 r = p - (c + 0.48 + 0.04 * h.xy) * cs;
      float R = mix(4.0, 6.5, h.z);
      float rl = max(length(r), 1e-4);
      float a0 = fract(h.w * 53.0) * 6.2832;
      float span = mix(1.05, 1.75, fract(h.w * 17.0));
      float da = abs(mod(atan(r.y, r.x + 1e-6) - a0 + 3.1416, 6.2832) - 3.1416);
      float endF = 1.0 - smoothstep(0.5 * span - 0.3, 0.5 * span, da);
      float s = mix(0.12, 0.2, fract(h.w * 7.0));
      float rho = rl - R;
      sl += (r / rl) * (0.2 * rho / s) * exp(-rho * rho / (2.0 * s * s)) * endF;
    }
  }
  o = vec4(WEAR_MID + 0.49 * (lite - dark), clamp(scr, 0.0, 1.0), clamp(vec2(WEAR_MID) + sl * 2.5, 0.0, 1.0));
}`;
