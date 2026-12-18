/**
 * The light rig and THE paper shading function (shadePaper), shared by PIECE_FS and TABLE_FS.
 * OWNER: LIGHTS (ENVIRONMENT replaces only the envRefl body).
 *
 * Up to 4 lights (main + fills), each with its flat irradiance at the card centre already through the
 * camera white balance and exposure (u_lCol, CPU: render/light.ts computeRig), a finite-distance falloff
 * tempered so the flat card stays within the unevenness cap (u_lFall.w = tau), a highlight shape, and an
 * ambient SH9 (folded polynomial). A flat, unshadowed sheet at the centre gets exactly its albedo.
 * Classic projects get an exactly equivalent 1-light rig (legacyRig): wrap 0, Nd = N, Tsh = 0 reproduce
 * the old single-lamp shade().
 *
 * Needs COLOR and LIGHT_UNIFORMS (u_L, u_Acol, u_amb, u_cam). Brings the room environment's uniforms and
 * sampler (shaders/environment.ts, ENVIRONMENT) to PIECE_FS and TABLE_FS.
 */
import { ENV_SAMPLE, ENV_UNIFORMS } from './environment';

export const RIG = /* glsl */ `${ENV_UNIFORMS}${ENV_SAMPLE}
#define RIG_N 4
uniform int u_nL;              // lights in use (the slots after them are black: light.ts padLights)
uniform vec4 u_lPos[RIG_N];    // xyz mm (canvas x,y + height) if w = 1; unit direction if w = 0
uniform vec4 u_lCol[RIG_N];    // rgb flat irradiance at the card centre (camera + exposure); a = 1/L.z(centre)
uniform vec4 u_lFall[RIG_N];   // D^2+a^2, a^2, 1/L.z(centre), tau
uniform vec4 u_lShp[RIG_N];    // highlight half-angle, glow k, 0 disc / 1 rect, rect aspect
uniform vec3 u_sh[9];          // ambient irradiance, FOLDED POLYNOMIAL SH9 (x ambient x exposure x camera)
uniform vec4 u_occ;            // photographer: xy mm, 1/(2 sigma^2), depth (0 = off)
uniform float u_roomWin;       // classic fake window panel in envRoom (0 when the rig has a window / baked room)
uniform float u_envGain;       // reflection strength (rig.reflection; classic 1)

vec3 shIrr(vec3 n) {
  vec3 e = u_sh[0] + u_sh[1] * n.y + u_sh[2] * n.z + u_sh[3] * n.x
    + u_sh[4] * (n.x * n.y) + u_sh[5] * (n.y * n.z) + u_sh[6] * (3.0 * n.z * n.z - 1.0)
    + u_sh[7] * (n.x * n.z) + u_sh[8] * (n.x * n.x - n.y * n.y);
  return max(e, u_sh[0] * 0.05);
}
vec3 rigDir(int i, vec3 P, out float F) {
  vec4 lp = u_lPos[i];
  vec4 fa = u_lFall[i];
  vec3 d = lp.xyz - P * lp.w;
  float r2 = dot(d, d);
  vec3 L = d * inversesqrt(r2);
  float f = max(L.z, 1e-3) * fa.z * fa.x / (r2 + fa.y);
  F = exp2(fa.w * log2(f));
  return L;
}
float rigHi(int i, vec3 L, vec3 R, float rough) {
  vec4 s = u_lShp[i];
  float blur = 0.03 + rough * 0.45;
  float c = dot(R, L);
  float disc = smoothstep(cos(s.x + blur), cos(max(s.x - blur, 0.0)), c);
  vec3 T = normalize(vec3(1e-4 - L.y, L.x, 0.0));
  vec2 a = abs(vec2(dot(R, T), dot(R, cross(L, T))));
  float rect = (1.0 - smoothstep(s.x - blur, s.x + blur, max(a.x / s.w, a.y))) * step(0.0, c);
  float glow = exp(-(1.0 - c) * s.y) * 0.45;
  return mix(disc, rect, s.z) * (4.5 / (1.0 + rough * 5.0)) + glow;
}
vec3 envRoom(vec3 R, float rough) {        // classic room WITHOUT emitters
  float blur = 0.03 + rough * 0.45;
  float ceil = smoothstep(-0.25, 1.0, R.z);
  float cam = smoothstep(cos(0.32 + blur), cos(max(0.32 - blur, 0.0) * 0.6), R.z);
  vec3 W = normalize(vec3(-u_L.y, u_L.x, 0.9));
  float win = smoothstep(cos(0.5 + blur), cos(max(0.5 - blur, 0.0)), dot(R, W)) * u_roomWin;
  return u_Acol * (ceil * (0.22 + 0.5 * u_amb) * (1.0 - 0.5 * cam) + win * 0.35 * u_amb);
}
/**
 * Reflection source (ENVIRONMENT): ONE source per path, so no lamp is counted twice.
 *  - classic / 'plain' (u_envOn 0): the analytic lamp highlights + the classic grey room;
 *  - baked room with a texture tap (gloss >= 0.3, metal, glitter): the map, rig lamps painted in it;
 *    facets finer than a pixel (lostSlope) blur the reflection instead of vanishing;
 *  - baked room, matte: the analytic lamp highlights + the room's mean radiance over the upper
 *    hemisphere (u_sh[0] + u_sh[2] / 2 = mean of shIrr over z > 0). A matte sheen is a few % of the
 *    light at most, and a directional shIrr(R) here cost +2 % render-piece compile (measured).
 */
vec3 envRefl(vec3 R, float rough, float lostSlope, vec3 rigSpec) {
  if (u_envOn < 0.5) return rigSpec + envRoom(R, rough);                 // classic / 'plain': unchanged
  if (u_envTap > 0.5) {                                                   // the baked room incl. painted rig lamps
    float s = 0.6 * (0.02 + rough * 0.45);
    return u_envM * envSample(R, sqrt(s * s + 4.0 * lostSlope * lostSlope));
  }
  return rigSpec + (u_sh[0] + 0.5 * u_sh[2]) * u_shRefl;                 // matte: the room, fully blurred
}
/** smooth terminator: Lambert for x >= w, quadratic wrap below (w > 0, per channel) */
vec3 wrapF(vec3 x, vec3 w) {
  vec3 q = clamp(x + w, vec3(0.0), 2.0 * w);
  return mix(q * q / (4.0 * w), x, step(w, x));
}
/** rim: the light falling on the cut walls that face a lamp (flat irradiance x cot(elevation) x the
 *  cosine between the wall's outward normal and the lamp's direction; 0 on walls turned away): the
 *  lit-side lip and the edge glow (PIECE_FS) both scale with it, so a cut edge is never lightened on
 *  both sides (critic paper-E). */
struct Rig { vec3 diff; vec3 back; vec3 eflat; vec3 spec; vec3 rim; };
Rig rigLight(vec3 N, vec3 Nd, vec3 P, vec3 R, float rough, vec2 rimDir, vec3 sc, float wrap) {
  Rig o;
  o.diff = shIrr(Nd);
  o.eflat = shIrr(vec3(0.0, 0.0, 1.0));
  o.back = vec3(0.0); o.spec = vec3(0.0); o.rim = vec3(0.0);
  vec3 w = max(wrap * sc, vec3(1e-3));
  // all RIG_N slots, no break on u_nL: unused slots are black lights (light.ts padLights) that add
  // exactly 0; straight-line code compiles ~50 ms faster on ANGLE / D3D11 (critic regress-F1)
  for (int i = 0; i < RIG_N; i++) {
    float F;
    vec3 L = rigDir(i, P, F);
    vec3 e = u_lCol[i].rgb * F;                                // flat irradiance of light i at P
    float lz = max(L.z, 0.05);
    float xD = dot(Nd, L);
    vec3 x = mix(vec3(dot(N, L)), vec3(xD), sc);               // absorbed channels keep full relief, paper colour sees it smoothed
    o.eflat += e;
    o.diff += e * (wrapF(x, w) / wrapF(vec3(lz), w));          // normalised: flat surface gets exactly e
    o.back += e * (max(-xD, 0.0) / lz);                        // light through the sheet onto faces turned away
    o.rim += e * (max(dot(rimDir, L.xy), 0.0) / lz);
    o.spec += u_lCol[i].rgb * (u_lCol[i].a * rigHi(i, L, R, rough));
  }
  vec2 dp = P.xy - u_occ.xy;
  float occ = 1.0 - u_occ.w * exp(-dot(dp, dp) * u_occ.z);
  o.diff *= occ; o.eflat *= occ; o.rim *= occ; o.back *= occ;
  return o;
}
/** THE shading function. N full relief (normals), Nd diffusion-filtered relief, Ns specular normal (coating peel). */
vec3 shadePaper(vec3 alb, vec3 N, vec3 Nd, vec3 Ns, vec3 P, float gloss, float rough, float metal,
                float lostSlope, vec3 Tsh, float backW, vec2 rimDir, float wrap, out Rig rg) {
  vec3 V = normalize(u_cam - P);
  vec3 R = reflect(-V, Ns);
  vec3 sc = 0.35 + 0.65 * sqrt(clamp(alb / 0.9, 0.0, 1.0));
  rg = rigLight(N, Nd, P, R, rough, rimDir, sc, wrap);
  float nv = clamp(dot(Ns, V), 0.0, 1.0);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  vec3 Fr = F0 + (1.0 - F0) * pow(1.0 - nv, 5.0);
  vec3 spec = Fr * envRefl(R, rough, lostSlope, rg.spec) * (gloss * u_envGain);
  return (alb * rg.diff + Tsh * rg.back * backW) * (1.0 - metal * 0.88) * (1.0 - 0.04 * gloss) + spec;
}
`;
