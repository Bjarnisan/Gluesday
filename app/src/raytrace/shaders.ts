/**
 * WGSL of the ray tracer. One compute kernel: camera ray, up to `bounces` surface hits, one lamp sample per hit with
 * multiple importance sampling against the scattered ray, room light when a ray leaves the scene.
 *
 * THE PAPER MODEL. A sheet reflects diffusely (R), lets light through diffusely (T) and has a rough surface sheen
 * (GGX). R is solved so that a pile of the same sheet shows exactly the material colour. Light that goes through
 * continues from the other face, `thickness` mm further along the inward normal, so a 0.1 mm sheet costs one hit and
 * the tracer never bounces around inside it.
 *
 * STARTING RAYS (no epsilon). Sheets touch, and the meshes of touching sheets may even dip into each other by some
 * hundredths of a mm, so the usual "start a little outside the surface" would start inside the next sheet and leak.
 * Faces are therefore one-sided: a ray only meets faces that look towards it. A new ray starts INSIDE its own sheet,
 * `sink` mm under the face (half the sheet at most), leaves it unseen and still meets a neighbour that touches or
 * dips in by up to `sink`. Light going through starts in the middle of the sheet for the same reason. This also ends
 * the shadow-terminator facets on curved sheets: a sheet cannot shade itself through its own back.
 */

/** Bytes of the uniform block. */
export const PARAMS_BYTES = 192;
export const LIGHT_FLOATS = 20;
import { MOMENT_RANGE, SLOPE_RANGE } from '../three/material/noise';

export const MATERIAL_FLOATS = 36;
export const MAX_LIGHTS = 8;

const COMMON = /* wgsl */ `
struct Params {
  size: vec2u, rowStart: u32, sampleStart: u32,
  view: vec4f,          // x, y, width, height mm
  envZenith: vec3f, camHeight: f32,
  envHorizon: vec3f, exposure: f32,
  envSide: vec3f, sink: f32,
  envSideDir: vec3f, seed: u32,
  spp: u32, bounces: u32, lightCount: u32, flags: u32,
  farZ: f32, lightPowerSum: f32, clampL: f32, rowCount: u32,
  eye: vec3f, tilted: f32, camFwd: vec3f, c0: f32, camRight: vec3f, c1: f32, camDown: vec3f, c2: f32,
};
@group(0) @binding(0) var<uniform> P: Params;
`;

export const TRACE_WGSL = /* wgsl */ `${COMMON}
const SLOPE_K = ${SLOPE_RANGE / 127}; const MOMENT_K = ${MOMENT_RANGE}.0;
struct Node { min0: vec3f, ref0: u32, max0: vec3f, n0: u32, min1: vec3f, ref1: u32, max1: vec3f, n1: u32 };
struct Tri { v0: vec3f, mat: u32, e1: vec3f, pad1: f32, e2: vec3f, pad2: f32 };
struct Attr { n0: vec3f, u0: f32, n1: vec3f, v0: f32, n2: vec3f, u1: f32, v1: f32, u2: f32, v2: f32, pad: f32 };
struct Mat { color: vec3f, transmit: f32, uv: vec4f, layer: i32, thickness: f32, rough: f32, f0: f32, tooth: f32, metal: f32, net: f32, paper: f32,
  fibre: vec4f, relief: vec4f, form: vec4f, incl: vec4f, fleck: vec4f };
/**
 * kind 0: rectangle, u and v half extents, physical falloff. kind 1: a disc lamp of the card's light rig, dir towards it
 * from the card centre, u = (radius, D^2 + a^2, a^2), v = (tau, dir.z, 0), rad = what a white flat sheet at the card centre
 * shows (render/light.ts falloff, tempered by tau). kind 2: the same at infinity, u.x = sine of its half-angle.
 */
struct Light { center: vec3f, power: f32, u: vec3f, area: f32, v: vec3f, kind: f32, dir: vec3f, p1: f32, rad: vec3f, p2: f32 };
struct Scene { lights: array<Light, ${MAX_LIGHTS}>, sh: array<vec4f, 9>, mats: array<Mat> };

@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> tris: array<Tri>;
@group(0) @binding(3) var<storage, read> attrs: array<Attr>;
@group(0) @binding(4) var<storage, read> scn: Scene;
@group(0) @binding(5) var<storage, read_write> acc: array<vec4f>;   // sum rgb, sum of luminance squared
@group(0) @binding(6) var<storage, read_write> aux: array<vec4f>;   // 2 per pixel: albedo + height, normal + spare
@group(0) @binding(7) var atlas: texture_2d_array<f32>;
@group(0) @binding(8) var samp: sampler;

@group(0) @binding(9) var paperTex: texture_2d_array<f32>;   // fibre, tooth, formation, crumple (three/material/textures.ts)
@group(0) @binding(10) var paperSamp: sampler;

const PI = 3.14159265358979;
const F_SH = 1u;       // the room is 9 spherical harmonics (scn.sh) instead of the simple gradient
const F_WHITE = 2u;    // debug: every material white and opaque

// ---- random numbers: Owen-scrambled Sobol pairs, padded per dimension (Burley 2020) ----
fn hash(x0: u32) -> u32 { var x = x0; x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
fn lk(x0: u32, s: u32) -> u32 { var x = x0 + s; x ^= (x * 0x6c50b47cu); x ^= (x * 0xb82f1e52u); x ^= (x * 0xc7afe638u); x ^= (x * 0x8d22f6e6u); return x; }
fn owen(x: u32, s: u32) -> u32 { return reverseBits(lk(reverseBits(x), s)); }
fn sobol1(i0: u32) -> u32 { var i = i0; var c = 0x80000000u; var r = 0u; loop { if (i == 0u) { break; } if ((i & 1u) != 0u) { r ^= c; } i >>= 1u; c ^= c >> 1u; } return r; }
var<private> pixSeed: u32;
var<private> sampleIx: u32;
var<private> dim: u32;
fn rand2() -> vec2f {
  dim++;
  let h = hash(pixSeed ^ (dim * 0x9e3779b9u));
  let i = owen(sampleIx, h);
  let x = owen(reverseBits(i), hash(h ^ 0xa511e9b3u));
  let y = owen(sobol1(i), hash(h ^ 0x63d83595u));
  return min(vec2f(f32(x), f32(y)) * 2.3283064365386963e-10, vec2f(0.99999994));
}

// ---- geometry ----
struct Hit { t: f32, tri: u32, u: f32, v: f32 };
fn boxHit(lo: vec3f, hi: vec3f, o: vec3f, inv: vec3f, tmax: f32) -> f32 {
  let a = (lo - o) * inv; let b = (hi - o) * inv;
  let mn = min(a, b); let mx = max(a, b);
  let t0 = max(max(mn.x, mn.y), max(mn.z, 0.0));
  let t1 = min(min(mx.x, mx.y), mx.z) * 1.0000005;
  return select(1e30, t0, t0 <= t1 && t0 < tmax);
}
fn traceRay(o: vec3f, d: vec3f, tmax: f32, any: bool) -> Hit {
  var h = Hit(tmax, 0xffffffffu, 0.0, 0.0);
  let sd = select(vec3f(1e-12), d, abs(d) > vec3f(1e-12));
  let inv = 1.0 / sd;
  var stack: array<u32, 48>;
  var sp = 0u;
  var cur = 0u;
  loop {
    let n = nodes[cur];
    var t0 = boxHit(n.min0, n.max0, o, inv, h.t);
    var t1 = boxHit(n.min1, n.max1, o, inv, h.t);
    for (var s = 0u; s < 2u; s++) {
      let cnt = select(n.n1, n.n0, s == 0u);
      if (cnt == 0u) { continue; }
      if (select(t1, t0, s == 0u) >= 1e30) { continue; }
      let first = select(n.ref1, n.ref0, s == 0u);
      for (var i = first; i < first + cnt; i++) {
        let e1 = tris[i].e1; let e2 = tris[i].e2;
        let p = cross(d, e2);
        let det = dot(e1, p);
        if (det < 1e-20) { continue; }    // edge-on, or the face looks away
        let k = 1.0 / det;
        let tv = o - tris[i].v0;
        let u = dot(tv, p) * k;
        if (u < 0.0 || u > 1.0) { continue; }
        let q = cross(tv, e1);
        let v = dot(d, q) * k;
        if (v < 0.0 || u + v > 1.0) { continue; }
        let t = dot(e2, q) * k;
        if (t > 0.0 && t < h.t) { h = Hit(t, i, u, v); if (any) { return h; } }
      }
      if (s == 0u) { t0 = 1e30; } else { t1 = 1e30; }
    }
    if (n.n0 != 0u) { t0 = 1e30; }
    if (n.n1 != 0u) { t1 = 1e30; }
    if (t0 < 1e30 && t1 < 1e30) {
      let nearFirst = t0 <= t1;
      stack[sp] = select(n.ref0, n.ref1, nearFirst); sp++;
      cur = select(n.ref1, n.ref0, nearFirst);
    } else if (t0 < 1e30) { cur = n.ref0; }
    else if (t1 < 1e30) { cur = n.ref1; }
    else { if (sp == 0u) { break; } sp--; cur = stack[sp]; }
  }
  return h;
}

// ---- room and lamps ----
fn envL(d: vec3f) -> vec3f {
  if ((P.flags & F_SH) != 0u) {
    let s = &scn.sh;
    return max(vec3f(0.0), (*s)[0].rgb + (*s)[1].rgb * d.y + (*s)[2].rgb * d.z + (*s)[3].rgb * d.x + (*s)[4].rgb * d.x * d.y + (*s)[5].rgb * d.y * d.z
      + (*s)[6].rgb * (3.0 * d.z * d.z - 1.0) + (*s)[7].rgb * d.x * d.z + (*s)[8].rgb * (d.x * d.x - d.y * d.y));
  }
  return mix(P.envHorizon, P.envZenith, max(0.0, d.z)) + P.envSide * max(0.0, dot(d, P.envSideDir)); }
fn pickLight(r: f32) -> vec2f { // index, probability
  var x = r * P.lightPowerSum;
  for (var i = 0u; i < P.lightCount; i++) { let p = scn.lights[i].power; if (x < p || i + 1u == P.lightCount) { return vec2f(f32(i), p / P.lightPowerSum); } x -= p; }
  return vec2f(0.0, 0.0);
}
/** Lamp a ray meets before tmax: radiance, and the density with which lamp sampling would have picked it. */
fn lampHit(o: vec3f, d: vec3f, tmax: f32) -> vec4f {
  var best = tmax; var r = vec4f(0.0);
  for (var i = 0u; i < P.lightCount; i++) {
    let L = scn.lights[i];
    let c = dot(d, L.dir);
    if (c >= -1e-6 || L.kind > 0.5) { continue; }
    let t = dot(L.center - o, L.dir) / c;
    if (t <= 0.0 || t >= best) { continue; }
    let q = o + d * t - L.center;
    if (abs(dot(q, L.u)) > dot(L.u, L.u) || abs(dot(q, L.v)) > dot(L.v, L.v)) { continue; }
    best = t; r = vec4f(L.rad, (L.power / P.lightPowerSum) * t * t / (L.area * -c));
  }
  return r;
}

// ---- paper ----
fn vhash(p: vec2f) -> f32 { let q = vec2u(bitcast<u32>(i32(p.x)), bitcast<u32>(i32(p.y))); return f32(hash((q.x * 0x9e3779b1u) ^ hash(q.y ^ P.seed))) * 2.3283064365386963e-10; }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = p - i; let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(vhash(i), vhash(i + vec2f(1.0, 0.0)), w.x), mix(vhash(i + vec2f(0.0, 1.0)), vhash(i + vec2f(1.0, 1.0)), w.x), w.y);
}
/** Height of the paper tooth, mm-ish (scaled so its slope has an RMS of about 1): felt marks and fibre clumps. */
fn tooth(p: vec2f) -> f32 {
  let r = mat2x2f(0.8, 0.6, -0.6, 0.8) * p;
  return vnoise(p / 0.62) * 0.46 + vnoise(r / 0.27 + 37.0) * 0.17 + vnoise(p / 0.13 + 91.0) * 0.055;
}
fn pSlope(t: vec4f) -> vec2f { return (t.rg * 255.0 - 128.0) * SLOPE_K; }
fn pRest(t: vec4f, s: vec2f) -> f32 { return max(t.b * MOMENT_K - dot(s, s), 0.0); }
fn pH(v: f32) -> f32 { return (v - 0.5) * 6.0; }
fn pTap(q: vec2f, tile: f32, layer: i32, px: f32) -> vec4f { return textureSampleLevel(paperTex, paperSamp, q / tile, layer, max(0.0, log2(px * 1024.0 / tile))); }
/** The paper seen from px mm per pixel: slopes for the sheen (xy) and the diffuse light (zw), colour and gloss changes. */
struct Detail { slope: vec4f, rest: f32, dye: f32, light: f32, dark: f32, gloss: f32 };
fn paperDetail(m: Mat, p: vec2f, px: f32) -> Detail {
  let R = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let q = p + fract(m.fleck.w * vec2f(7.13, 13.7)) * 97.0;
  let tF = pTap(q, m.fibre.x, 0, px); let tT = pTap(q, m.relief.x, 1, px); let tU = pTap(R * q, m.relief.x * 0.61, 1, px);
  let sF = pSlope(tF); let sT = pSlope(tT); let sU = pSlope(tU); let sT2 = (sT + sU * R) * 0.7071;
  let hF = pH(tF.a); let hT = (pH(tT.a) + pH(tU.a)) * 0.7071;
  let tM = pTap(q, m.form.x, 2, px); let form = pH(tM.r); let blotch = pH(pTap(R * q, m.form.x * 1.7, 2, px).a);
  var d: Detail;
  d.slope = vec4f(sF * m.fibre.y + sT2 * m.relief.y, sF * (m.fibre.y * m.fibre.z) + sT2 * (m.relief.y * m.relief.z));
  d.rest = m.fibre.y * m.fibre.y * pRest(tF, sF) + m.relief.y * m.relief.y * 0.5 * (pRest(tT, sT) + pRest(tU, sU));
  if (m.relief.w > 0.0) {
    let tC = pTap(q, m.incl.w, 3, px); let tD = pTap(R * q, m.incl.w * 1.37, 3, px); let c1 = pSlope(tC); let c2 = pSlope(tD);
    let c = (c1 * 0.8 + (c2 * R) * 0.6) * m.relief.w;
    d.slope += vec4f(c, c); d.rest += m.relief.w * m.relief.w * (0.64 * pRest(tC, c1) + 0.36 * pRest(tD, c2));
  }
  d.dye = m.form.y * form + m.form.z * blotch - m.fibre.w * (hF + 0.25 * hT);
  d.light = tM.g * m.incl.x; d.dark = min(1.0, tM.b * m.incl.y); d.gloss = clamp(1.0 + m.form.w * 0.5 * form, 0.6, 1.6);
  return d;
}
fn basis(n: vec3f) -> mat3x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn cosineDir(u: vec2f, n: vec3f) -> vec3f { let r = sqrt(u.x); let a = 2.0 * PI * u.y; return normalize(basis(n) * vec3f(r * cos(a), r * sin(a), sqrt(max(0.0, 1.0 - u.x)))); }
fn ggxD(c: f32, a: f32) -> f32 { let k = c * c * (a * a - 1.0) + 1.0; return a * a / (PI * k * k); }
fn ggxV(l: f32, v: f32, a: f32) -> f32 { let a2 = a * a; return 0.5 / max(1e-6, l * sqrt(v * v * (1.0 - a2) + a2) + v * sqrt(l * l * (1.0 - a2) + a2)); }

/** n: normal of the sheen, nd: of the light that spreads inside the sheet and so sees less of the relief. */
struct Surf { R: vec3f, T: vec3f, F0: vec3f, n: vec3f, nd: vec3f, ng: vec3f, a: f32, pS: f32, pT: f32 };
fn schlick(f0: vec3f, c: f32) -> vec3f { return f0 + (min(vec3f(1.0), f0 * 25.0) - f0) * pow(1.0 - c, 5.0); }
/** f * cos and the density of the direction, over the full sphere: reflection above the face, transmission below. */
fn evalSurf(s: Surf, wo: vec3f, wi: vec3f, pdf: ptr<function, f32>) -> vec3f {
  let g = dot(wi, s.ng);
  if (g <= 0.0) { let c = max(0.0, -dot(wi, s.ng)); *pdf = s.pT * c / PI; return s.T * c / PI; }
  let c = max(0.0, dot(wi, s.n)); let cd = max(0.0, dot(wi, s.nd));
  if (c <= 0.0 && cd <= 0.0) { *pdf = 0.0; return vec3f(0.0); }
  let v = max(1e-3, dot(wo, s.n));
  let h = normalize(wi + wo);
  let nh = max(0.0, dot(s.n, h)); let vh = max(1e-4, dot(wo, h));
  let F = schlick(s.F0, vh);
  let D = ggxD(nh, s.a);
  *pdf = (1.0 - s.pT) * (s.pS * D * nh / (4.0 * vh) + (1.0 - s.pS) * cd / PI);
  // the ink and fibres under the surface get what the surface did not reflect
  return s.R * (1.0 - F) / PI * cd + F * D * ggxV(c, v, s.a) * c;
}
fn sampleSurf(s: Surf, wo: vec3f) -> vec3f {
  let q = rand2(); let u = rand2();
  if (q.x < s.pT) { return cosineDir(u, -s.ng); }
  if (q.y < s.pS) {
    let c = sqrt((1.0 - u.x) / (1.0 + (s.a * s.a - 1.0) * u.x)); let r = sqrt(max(0.0, 1.0 - c * c)); let a = 2.0 * PI * u.y;
    return reflect(-wo, normalize(basis(s.n) * vec3f(r * cos(a), r * sin(a), c)));
  }
  return cosineDir(u, s.nd);
}
fn tent(x: f32) -> f32 { return select(1.0 - sqrt(2.0 - 2.0 * x), sqrt(2.0 * x) - 1.0, x < 0.5); }

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2u(gid.x, gid.y + P.rowStart);
  if (px.x >= P.size.x || px.y >= P.size.y || gid.y >= P.rowCount) { return; }
  let id = px.y * P.size.x + px.x;
  pixSeed = hash(id ^ hash(P.seed));
  var sum = vec4f(0.0); var sA = vec4f(0.0); var sN = vec4f(0.0);
  for (var k = 0u; k < P.spp; k++) {
    sampleIx = P.sampleStart + k; dim = 0u;
    let j = rand2();
    let xy = P.view.xy + (vec2f(px) + 0.5 + vec2f(tent(j.x), tent(j.y))) / vec2f(P.size) * P.view.zw;
    var o = vec3f(xy, P.farZ); var d = vec3f(0.0, 0.0, -1.0);
    if (P.tilted > 0.5) {
      let q = (xy - P.view.xy) / P.view.zw * 2.0 - 1.0;
      o = P.eye; d = normalize(P.camFwd + P.camRight * q.x + P.camDown * q.y);
    } else if (P.camHeight > 0.0) { o = vec3f(P.view.xy + P.view.zw * 0.5, P.camHeight); d = normalize(vec3f(xy, 0.0) - o); }
    var thr = vec3f(1.0); var L = vec3f(0.0); var pdfPrev = 0.0;
    for (var b = 0u; b <= P.bounces; b++) {
      let h = traceRay(o, d, 1e29, false);
      if (b > 0u) {
        let l = lampHit(o, d, h.t);
        if (l.w > 0.0) { let w = pdfPrev * pdfPrev / (pdfPrev * pdfPrev + l.w * l.w); L += min(thr * l.rgb * w, vec3f(P.clampL)); }
        if (l.w > 0.0) { break; }
      }
      if (h.tri == 0xffffffffu) { L += min(thr * envL(d), vec3f(P.clampL)); if (b == 0u) { sA += vec4f(1.0, 1.0, 1.0, -1000.0); } break; }
      let T = tris[h.tri]; let A = attrs[h.tri]; let m = scn.mats[T.mat];
      let w0 = 1.0 - h.u - h.v;
      let p = T.v0 + T.e1 * h.u + T.e2 * h.v;
      let nOut = normalize(A.n0 * w0 + A.n1 * h.u + A.n2 * h.v);
      let ng = normalize(cross(T.e1, T.e2));   // outward: upload turns every triangle the right way round
      var ns = nOut;
      var s: Surf;
      var col = m.color;
      if (m.layer >= 0) {
        let uv = vec2f(A.u0, A.v0) * w0 + vec2f(A.u1, A.v1) * h.u + vec2f(A.u2, A.v2) * h.v;
        col *= textureSampleLevel(atlas, samp, m.uv.xy + uv * m.uv.zw, m.layer, 0.0).rgb;
      }
      col = min(col, vec3f(0.97));
      if ((P.flags & F_WHITE) != 0u) { col = vec3f(0.8); }
      if (m.tooth > 0.0 && b == 0u) {
        let e = 0.03; let q = p.xy; let h0 = tooth(q);
        let g = vec2f(tooth(q + vec2f(e, 0.0)) - h0, tooth(q + vec2f(0.0, e)) - h0) / e * m.tooth;
        ns = normalize(ns - vec3f(g, 0.0));
      }
      var nd = ns; var alpha = m.rough;
      if (m.paper > 0.5 && b == 0u) {
        let px = select(P.view.z, 2.0 * length(P.camRight) * h.t, P.tilted > 0.5) / f32(P.size.x);
        let q = paperDetail(m, p.xy, px);
        // dye follows the fibre mass: more fibre is darker and more saturated, so the change is an exponent; white stays white
        let od = max(-log(max(dot(col, vec3f(0.2126, 0.7152, 0.0722)), 1e-3)), 0.35);
        col = pow(max(col, vec3f(1e-4)), vec3f(clamp(1.0 + q.dye / od, 0.5, 1.5)));
        col = mix(col, pow(col, vec3f(0.75)), q.light) * mix(vec3f(1.0), m.fleck.rgb, q.dark);
        ns = normalize(nOut - vec3f(q.slope.xy, 0.0)); nd = normalize(nOut - vec3f(q.slope.zw, 0.0));
        alpha = min(1.0, sqrt(alpha * alpha * q.gloss * q.gloss + q.rest));
      }
      if (m.net > 0.5) { let e = m.f0 * (1.0 - m.metal) * clamp(1.49 - 1.17 * alpha, 0.35, 1.0); col = max((col - e) / (1.0 - e), 0.15 * col); }

      // ink sits on one side, so light crossing the sheet passes it once, light coming back passes it twice
      s.T = m.transmit * sqrt(col);
      // one sheet alone is darker than a pile: R solves col = R + T^2 q / (1 - R q), a sheet over paper of reflectance q = 0.8
      let k1 = 1.0 + 0.8 * col;
      s.R = max(col * 0.02, (k1 - sqrt(max(vec3f(0.0), k1 * k1 - 3.2 * (col - 0.8 * s.T * s.T)))) / 1.6);
      if ((P.flags & F_WHITE) != 0u) { s.T = vec3f(0.0); s.R = col; }
      s.F0 = mix(vec3f(m.f0), col, m.metal); s.R *= 1.0 - m.metal; s.T *= 1.0 - m.metal;
      s.n = ns; s.nd = nd; s.ng = ng; s.a = max(0.02, alpha);
      let wo = -d;
      let lr = max(s.R.x, max(s.R.y, s.R.z)); let lt = max(s.T.x, max(s.T.y, s.T.z));
      let Fv = schlick(s.F0, clamp(dot(wo, ns), 0.0, 1.0)); let F = max(Fv.x, max(Fv.y, Fv.z));
      s.pS = select(0.0, clamp(F / (F + lr), 0.05, 1.0), F > 0.0);
      s.pT = lt / max(1e-6, lt + lr + F);
      if (b == 0u) { sA += vec4f(col, p.z); sN += vec4f(ns, 0.0); }

      let up = p - ng * min(P.sink, m.thickness * 0.5); let down = p - ng * (m.thickness * 0.5);

      if (P.lightCount > 0u) {
        let c = rand2(); let u = rand2();
        let pick = pickLight(c.x); let Lt = scn.lights[u32(pick.x)];
        var target_ = vec3f(0.0); var gain = vec3f(0.0); var far = 1e29; var area = false;
        if (Lt.kind < 0.5) {
          target_ = Lt.center + Lt.u * (2.0 * u.x - 1.0) + Lt.v * (2.0 * u.y - 1.0); area = true;
        } else {
          var dc = Lt.dir; var flat_ = 1.0;
          if (Lt.kind < 1.5) {
            let q = Lt.center - p; let q2 = dot(q, q); dc = q / sqrt(q2);
            flat_ = pow(max(1e-3, dc.z) / Lt.v.y * Lt.u.y / (q2 + Lt.u.z), Lt.v.x);
          }
          let r = Lt.u.x * sqrt(u.x); let a = 2.0 * PI * u.y;
          let disc = basis(dc) * vec3f(r * cos(a), r * sin(a), 0.0);
          target_ = select(p + (dc + disc) * 1e5, Lt.center + disc, Lt.kind < 1.5);
          gain = Lt.rad * (PI * flat_ / max(0.05, dc.z) / pick.y);
        }
        let org = select(down, up, dot(target_ - p, ng) > 0.0);
        let dv = target_ - org; let r2 = dot(dv, dv); let r = sqrt(r2); let wi = dv / r;
        var pb = 0.0;
        let f = evalSurf(s, wo, wi, &pb);
        if (area) {
          let cl = -dot(wi, Lt.dir);
          if (cl > 0.0) { let pl = pick.y * r2 / (Lt.area * cl); gain = Lt.rad * (pl / (pl * pl + pb * pb)); }
        }
        if (max(f.x, max(f.y, f.z)) > 0.0 && gain.x + gain.y + gain.z > 0.0) {
          if (traceRay(org, wi, r * 0.99999, true).tri == 0xffffffffu) { L += min(thr * f * gain, vec3f(P.clampL)); }
        }
      }
      if (b == P.bounces) { break; }
      let wi = sampleSurf(s, wo);
      var pb = 0.0; let f = evalSurf(s, wo, wi, &pb);
      if (pb <= 1e-8) { break; }
      thr *= f / pb; pdfPrev = pb;
      if (b >= 2u) { let q = clamp(max(thr.x, max(thr.y, thr.z)), 0.05, 1.0); if (rand2().x >= q) { break; } thr /= q; }
      o = select(down, up, dot(wi, ng) > 0.0); d = wi;
    }
    L *= P.exposure;
    if (!(L.x + L.y + L.z < 1e6)) { L = vec3f(0.0); }
    let y = dot(L, vec3f(0.2126, 0.7152, 0.0722));
    sum += vec4f(L, y * y);
  }
  if (P.sampleStart == 0u) { acc[id] = sum; aux[id * 2u] = sA; aux[id * 2u + 1u] = sN; }
  else { acc[id] += sum; aux[id * 2u] += sA; aux[id * 2u + 1u] += sN; }
}
`;

/**
 * Edge-stopping a-trous wavelet filter (the spatial half of SVGF, Schied 2017) on light divided by paper colour, so
 * print stays sharp. It smooths only as far as the measured noise of the pixel allows: a finished image passes through.
 */
export const DENOISE_WGSL = /* wgsl */ `
struct D { size: vec2u, step: u32, samples: f32, first: u32, sigmaL: f32, zMm: f32, last: u32 };
@group(0) @binding(0) var<uniform> D0: D;
@group(0) @binding(1) var<storage, read> acc: array<vec4f>;
@group(0) @binding(2) var<storage, read> aux: array<vec4f>;
@group(0) @binding(3) var<storage, read> src: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> dst: array<vec4f>;
fn alb(i: u32) -> vec3f { return max(aux[i * 2u].rgb / D0.samples, vec3f(0.02)); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn load(i: u32) -> vec4f {
  if (D0.first == 0u) { return src[i]; }
  let c = acc[i].rgb / D0.samples; let y = lum(c);
  let a = alb(i); let la = lum(a);
  return vec4f(c / a, max(0.0, acc[i].w / D0.samples - y * y) / max(1.0, D0.samples - 1.0) / (la * la));
}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= D0.size.x || g.y >= D0.size.y) { return; }
  let i = g.y * D0.size.x + g.x; let c = load(i);
  let n = normalize(aux[i * 2u + 1u].xyz + vec3f(0.0, 0.0, 1e-6)); let z = aux[i * 2u].w / D0.samples;
  // the variance estimate is noisy itself: average it over 3 x 3 first
  var vs = 0.0; var vw = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = vec2i(g.xy) + vec2i(x, y); if (any(q < vec2i(0)) || any(q >= vec2i(D0.size))) { continue; }
    let w = f32((2 - abs(x)) * (2 - abs(y))); vs += w * load(u32(q.y) * D0.size.x + u32(q.x)).w; vw += w;
  } }
  let sl = D0.sigmaL * sqrt(vs / vw) + 1e-5; let l0 = lum(c.rgb);
  var sum = vec4f(0.0); var ws = 0.0;
  var K = array<f32, 3>(0.375, 0.25, 0.0625);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let q = vec2i(g.xy) + vec2i(x, y) * i32(D0.step); if (any(q < vec2i(0)) || any(q >= vec2i(D0.size))) { continue; }
    let k = u32(q.y) * D0.size.x + u32(q.x); let s = load(k);
    let nq = normalize(aux[k * 2u + 1u].xyz + vec3f(0.0, 0.0, 1e-6)); let zq = aux[k * 2u].w / D0.samples;
    let w = K[abs(x)] * K[abs(y)] * exp(-abs(lum(s.rgb) - l0) / sl - abs(zq - z) / D0.zMm) * pow(max(0.0, dot(n, nq)), 64.0);
    sum += vec4f(s.rgb * w, s.w * w * w); ws += w;
  } }
  var r = vec4f(sum.rgb / ws, sum.w / (ws * ws));
  if (D0.last != 0u) { r = vec4f(r.rgb * alb(i), 1.0); }
  dst[i] = r;
}
`;

/** Shows the running average (or the filtered image) on a canvas, sRGB-encoded, no tone curve: white paper = its colour. */
export const PRESENT_WGSL = /* wgsl */ `
struct V { size: vec2u, scale: f32, pad: u32 };
@group(0) @binding(0) var<uniform> V0: V;
@group(0) @binding(1) var<storage, read> img: array<vec4f>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = min(vec2u(p.xy), V0.size - 1u);
  let c = clamp(img[q.y * V0.size.x + q.x].rgb * V0.scale, vec3f(0.0), vec3f(1.0));
  return vec4f(select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)), 1.0);
}
`;
