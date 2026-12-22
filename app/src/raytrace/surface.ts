/**
 * WGSL of the paper itself, spliced into the tracer (shaders.ts): relief and colour detail, the reflection and transmission laws,
 * and `surfaceAt`, which puts them together at a hit. `Mat`, `P`, the textures and rand2() come from shaders.ts.
 */
import { MOMENT_RANGE, SLOPE_RANGE } from '../three/material/noise';

export const SURFACE_WGSL = /* wgsl */ `const SLOPE_K = ${SLOPE_RANGE / 127}; const MOMENT_K = ${MOMENT_RANGE}.0;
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
/** What the eye or a bounced ray meets at a point: the light laws of the sheet there, and its colour (for the noise filter). */
struct Look { s: Surf, col: vec3f };
fn surfaceAt(m: Mat, p: vec3f, uv: vec2f, nOut: vec3f, ng: vec3f, wo: vec3f, b: u32, dist: f32) -> Look {
  var ns = nOut;
  var s: Surf;
  var col = m.color;
  if (m.layer >= 0) {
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
    let px = select(P.view.z, 2.0 * length(P.camRight) * dist, P.tilted > 0.5) / f32(P.size.x);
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
  let lr = max(s.R.x, max(s.R.y, s.R.z)); let lt = max(s.T.x, max(s.T.y, s.T.z));
  let Fv = schlick(s.F0, clamp(dot(wo, ns), 0.0, 1.0)); let F = max(Fv.x, max(Fv.y, Fv.z));
  s.pS = select(0.0, clamp(F / (F + lr), 0.05, 1.0), F > 0.0);
  s.pT = lt / max(1e-6, lt + lr + F);
  return Look(s, col);
}
`;
