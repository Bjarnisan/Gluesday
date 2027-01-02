/**
 * WGSL of the paper itself, spliced into the tracer (shaders.ts): relief and colour detail, the reflection and transmission laws,
 * and `surfaceAt`, which puts them together at a hit. `Mat`, `P`, the textures and rand2() come from shaders.ts.
 */
import { FOIL_PATCH_MM, MOMENT_RANGE, SLOPE_RANGE } from '../three/material/noise';
import { feltTone } from '../three/material/paperTiles';
import { TOOTH_CELLS } from '../three/material/textures';
import { STREW, STREW_WGSL } from '../three/render/glitterStrew';
import { GLITTER_GLUE as GG } from '../three/render/markLook';
import { AGE_WGSL } from './matter/age';
import { BIT_FROM, BIT_FULL, SHARED_LAYERS } from './paper';
import { FLAT } from './skin';
import { SMOOTHED_WGSL } from './smoothed';

export const SURFACE_WGSL = /* wgsl */ `const SLOPE_K = ${SLOPE_RANGE / 127}; const MOMENT_K = ${MOMENT_RANGE}.0;
// ---- paper ----
/*?lain*/var<private> foilLain: bool;
/*!*/fn vhash(p: vec2f) -> f32 { let q = vec2u(bitcast<u32>(i32(p.x)), bitcast<u32>(i32(p.y))); return f32(hash((q.x * 0x9e3779b1u) ^ hash(q.y ^ /*?lain*/select(/*!*/P.seed/*?lain*/, 0u, foilLain)/*!*/))) * 2.3283064365386963e-10; }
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
// (foil in irregular patches, each turned and shifted its own way: FOIL_PATCH_GLSL of three/material/noise.ts)
fn foilHash(c: vec2f) -> vec2f { var q = fract(c.xyx * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
fn foilPatch(p: vec2f) -> vec4f {
  let i = floor(p); let f = p - i; var id = i; var best = 9.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2f(f32(x), f32(y)); let d = o + foilHash(i + o) - f; let q = dot(d, d); if (q < best) { best = q; id = i + o; }
  } }
  let a = 6.2831853 * foilHash(id + 17.0).x; return vec4f(cos(a), sin(a), foilHash(id + 71.0));
}
/** The paper seen from px mm per pixel: slopes for the sheen (xy) and the diffuse light (zw), colour and gloss changes. */
struct Detail { slope: vec4f, crumple: vec2f, h: vec2f, form: f32, rest: f32, dye: f32, light: f32, dark: f32, gloss: f32 };
/**
 * Where a paper's structure comes from. Most share one tooth and one set of clouds. m.paper over 1: washi, crepe and such have a tile of their own
 * (paper.ts ownLevels), layers m.paper - 1 and the next, as wide as the tooth; m.form.x is then what keeps the sheet at its own colour.
 * m.tooth is -8 less the angle its grain lies at. Its second copy is turned 6 degrees only: strands and ridges keep their direction (three/material/glsl.ts P_OWN). A quarter more: one copy. A half more: its strong flecks are bits of other paper. A sixteenth more: a felt of paler and darker fibres (kraft).
 */
struct Weave { tooth: i32, clouds: i32, mm: f32, turn: mat2x2f, size: f32, a: f32, b: f32, own: bool, grain: mat2x2f, bits: bool, felt: bool };
fn weaveOf(m: Mat) -> Weave {
  if (m.paper < 1.5) { return Weave(1, 2, m.form.x, mat2x2f(0.8, 0.6, -0.6, 0.8), 0.61, 0.7071, 0.7071, false, mat2x2f(1.0, 0.0, 0.0, 1.0), false, false); }
  let c = cos(m.tooth + 8.0); let s = -sin(m.tooth + 8.0);
  let bits = fract(m.paper) >= 0.5; let rest = fract(m.paper) - select(0.0, 0.5, bits); let once = rest > 0.2; let felt = rest - select(0.0, 0.25, once) > 0.03; let L = i32(m.paper) - 1;
  return Weave(L, L + 1, m.relief.x, mat2x2f(0.9945, 0.1045, -0.1045, 0.9945), 0.77, select(0.7071, 1.0, once), select(0.7071, 0.0, once), true, mat2x2f(c, -s, s, c), bits, felt);
}
/** Paler and darker than the sheet, 0 to 1: strands, ridge tops and troughs, flecks. */
// (bits of other paper are read at full size, each ray its own point: averaged first, no bit is pale enough to be one)
fn strandsAt(m: Mat, W: Weave, q: vec2f, seen: f32) -> vec2f {
  let px = select(seen, 0.0, W.bits);
  let a = pTap(q, W.mm, W.clouds, px).gb;
  if (!W.own || W.b == 0.0) { return a; }
  return max(a, 0.85 * pTap(W.turn * q, W.mm * W.size, W.clouds, px).gb);
}
fn bigBitsAt(m: Mat, W: Weave, w: vec2f) -> f32 { if (!W.bits) { return 0.0; } return strandsAt(m, W, BIG_BITS * (W.grain * w) + vec2f(11.0, 23.0), 0.0).x; }
const BIG_BITS = 0.5;
// (high: how far the grain stands up here, in standard deviations. big: the tile again at twice the size, for the few bits of other paper that are half a mm broad)
fn withStrands(m: Mat, W: Weave, col: vec3f, light: f32, dark: f32, high: f32, big: f32) -> vec3f {
  if (W.bits) {
    // grey board, as in the other views (three/material/paperTiles.ts BITS_GLSL): the palest are white bits, pale and dark at once is ochre, the darkest nearly black
    let pale = light / max(m.incl.x, 1e-3); let deep = dark / max(m.incl.y, 1e-3); let ochre = smoothstep(0.25, 0.55, min(pale, deep));
    let c = mix(mix(col, pow(max(col, vec3f(1e-4)), vec3f(0.75)), min(light, 1.0)), vec3f(0.78, 0.76, 0.70), smoothstep(0.78, 0.84, big));
    return mix(c, mix(mix(c, vec3f(0.78, 0.76, 0.70), smoothstep(${BIT_FROM}, ${BIT_FULL}, pale)), vec3f(0.42, 0.33, 0.18), ochre), 0.85) * (1.0 - 0.5 * smoothstep(0.68, 0.84, deep * (1.0 - ochre))) * mix(vec3f(1.0), m.fleck.rgb, dark * (1.0 - ochre)) * m.form.x * (1.0 + ${(0.6 * feltTone('greyboard')).toFixed(3)} * m.incl.y * clamp(high, -2.5, 2.5));
  }
  // (washi's strands are white bark, whatever the sheet is dyed: as Standard's, render/shaders/piece.ts lightC)
  return mix(col, select(pow(max(col, vec3f(1e-4)), vec3f(0.75)), 0.45 + 0.55 * col, W.own), min(light, 1.0)) * mix(vec3f(1.0), m.fleck.rgb, dark) * select(1.0, m.form.x, W.own) * (1.0 + select(0.0, ${feltTone('kraft')}, W.felt) * clamp(high, -2.5, 2.5));
}
${SMOOTHED_WGSL(SHARED_LAYERS - 1)}fn paperDetail(m: Mat, p: vec2f, px: f32) -> Detail {
  let R = mat2x2f(0.8, 0.6, -0.6, 0.8);
  let q = p + fract(m.fleck.w * vec2f(7.13, 13.7)) * 97.0;
  let tF = pTap(q, m.fibre.x, 0, px); let W = weaveOf(m); let w = W.grain * q; let tT = pTap(w, m.relief.x, W.tooth, px); let tU = pTap(W.turn * w, m.relief.x * W.size, W.tooth, px);
  let sF = pSlope(tF); let sT = pSlope(tT); let sU = pSlope(tU); let sT2 = (sT * W.a + sU * W.turn * W.b) * W.grain;
  let hF = pH(tF.a); let hT = pH(tT.a) * W.a + pH(tU.a) * W.b;
  let form = pH(pTap(w, W.mm, W.clouds, px).r); let blotch = pH(pTap(R * w, W.mm * 1.7, W.clouds, px).a); let tM = strandsAt(m, W, w, px);
  var d: Detail;
  d.h = vec2f(hF, hT); d.form = form; d.crumple = vec2f(0.0);
  d.slope = vec4f(sF * m.fibre.y + sT2 * m.relief.y, sF * (m.fibre.y * m.fibre.z) + sT2 * (m.relief.y * m.relief.z));
  d.rest = m.fibre.y * m.fibre.y * pRest(tF, sF) + m.relief.y * m.relief.y * 0.5 * (pRest(tT, sT) + pRest(tU, sU));
  if (m.relief.w > 0.0) {
    // (foil: the flat facets and pointed creases of the 3D paper and Standard modes)
    let ly = select(3, 4, m.metal > 0.5 && m.extra.x == 0.0);
    var fM = mat2x2f(1.0, 0.0, 0.0, 1.0); var fq = q;
    /*?foil*/if (ly == 4) { let k = foilPatch(q / ${FOIL_PATCH_MM.toFixed(1)}); fM = mat2x2f(k.x, k.y, -k.y, k.x); fq = fM * q + k.zw * m.incl.w * 4.0; }/*!*/
    let tC = pTap(fq, m.incl.w, ly, px); let tD = pTap(R * fq, m.incl.w * 1.37, ly, px); let c1 = pSlope(tC); let c2 = pSlope(tD);
    let c = ((c1 * 0.8 + (c2 * R) * 0.6) * fM) * m.relief.w;
    d.crumple = c; d.slope += vec4f(c, c); d.rest += m.relief.w * m.relief.w * (0.64 * pRest(tC, c1) + 0.36 * pRest(tD, c2));
  }
  d.dye = m.form.y * form + m.form.z * blotch - m.fibre.w * (hF + 0.25 * hT);
  d.light = tM.x * m.incl.x; d.dark = min(1.0, tM.y * m.incl.y); d.gloss = clamp(1.0 + m.form.w * 0.5 * form, 0.6, 1.6);
  if (m.old.z > 0.0) { let c = smoothedAt(m, p, px); d.crumple += c.xy; d.slope += c.xyxy; d.rest += c.z; d.light = max(d.light, 0.7 * c.w); }
  return d;
}
fn basis(n: vec3f) -> mat3x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn cosineDir(u: vec2f, n: vec3f) -> vec3f { let r = sqrt(u.x); let a = 2.0 * PI * u.y; return normalize(basis(n) * vec3f(r * cos(a), r * sin(a), sqrt(max(0.0, 1.0 - u.x)))); }
fn ggxD(c: f32, a: f32) -> f32 { let k = c * c * (a * a - 1.0) + 1.0; return a * a / (PI * k * k); }
fn ggxV(l: f32, v: f32, a: f32) -> f32 { let a2 = a * a; return 0.5 / max(1e-6, l * sqrt(v * v * (1.0 - a2) + a2) + v * sqrt(l * l * (1.0 - a2) + a2)); }

// ---- print (P_INK, P_COPY, P_SCREEN of three/material/glsl.ts) ----
/** One halftone plate: coverage a as round dots on a turned grid; below about 3 px per cell it fades to the flat tone. */
fn plate(mm: vec2f, ang: f32, a: f32, px: f32, cell: f32) -> f32 {
  let c = cos(ang); let s = sin(ang);
  let q = mat2x2f(c, s, -s, c) * mm / cell;
  let spot = 0.5 + 0.25 * (cos(2.0 * PI * q.x) + cos(2.0 * PI * q.y));
  let lo = min(a, 1.0 - a);
  var v = lo * (1.52 - 1.04 * lo);
  v = select(1.0 - v, v, a <= 0.5);
  // (narrower than three's edge: the jittered camera rays already average over a pixel)
  let w = px / cell * 0.9;
  return mix(smoothstep(-w, w, spot - 1.0 + v), a, smoothstep(0.25, 0.45, px / cell));
}
/** Ink transmittance T: the same mean colour, as four plates. */
fn halftone(T: vec3f, mm: vec2f, px: f32, ink: vec4f) -> vec3f {
  let cell = ink.z;
  let vis = 1.0 - smoothstep(0.25, 0.45, px / cell);
  if (vis <= 0.0) { return T; }
  let k = 1.0 - max(max(T.r, T.g), T.b);
  let cmy = clamp((1.0 - T - k) / max(1.0 - k, 1e-3), vec3f(0.0), vec3f(1.0));
  let kc = clamp(k / (1.0 - ink.y), 0.0, 1.0);
  var a = vec4f(plate(mm, 0.2618, cmy.x, px, cell), plate(mm, 1.309, cmy.y, px, cell), plate(mm, 0.0, cmy.z, px, cell), plate(mm, 0.7854, kc, px, cell));
  // light spreads under the dots (optical gain): the paper between them is never clean white
  a = mix(a, vec4f(cmy, kc), ink.w);
  return mix(T, (1.0 - a.xyz) * (1.0 - a.w * (1.0 - ink.y)), vis);
}
/**
 * The print in the paper. col is the continuous tone already on the sheet (materials.ts: ink times paper, with the floor of
 * black ink), so the ink is taken out of it, drawn as dots or toner and wicked into the fibres, and put back. Bare paper
 * (ink 1) comes out as it went in.
 */
fn printInPaper(m: Mat, col: vec3f, mm: vec2f, q: Detail, px: f32) -> vec3f {
  let lowest = m.ink.y;
  let was = clamp(col / max(m.sheet.rgb, vec3f(1e-3)), vec3f(max(lowest, 1e-3)), vec3f(1.0));
  var t = clamp((was - lowest) / (1.0 - lowest), vec3f(0.0), vec3f(1.0));
  /*?dots*/if (m.sheet.w > 2.5) { t = halftone(t, mm, px, m.ink); }
  else/*!*/ if (m.sheet.w > 1.5) { t = vec3f(smoothstep(0.05, 0.4, dot(t, vec3f(0.2126, 0.7152, 0.0722)) + 0.02 * q.h.x)); }
  // hills and dense clumps take a little less ink, valleys a little more
  t = pow(max(t, vec3f(1e-4)), vec3f(1.0 - m.ink.x * (0.05 * q.h.x + 0.05 * q.h.y + 0.04 * q.form)));
  return col * (lowest + (1.0 - lowest) * t) / was;
}

// ---- glitter (P_FLAKES) ----
fn hash4(p: vec2f) -> vec4f {
  var q = fract(vec4f(p.xyxy) * vec4f(0.1031, 0.1030, 0.0973, 0.1099));
  q += dot(q, q.wzxy + 33.33);
  return fract((q.xxyz + q.yzzw) * q.zywx);
}
/** A layer of tilted mirror chips: their normal tilt, how dark the gaps, how bright the chip, and the spread left unresolved. */
struct Flakes { tilt: vec2f, dark: f32, bright: f32, rest: f32, glint: f32 };
const FLAKE_TILT = 0.42;
const GLINT_SHARE = 0.035;   // chips of glitter card that happen to face the main lamp: the near-white points
fn flakes(mm: vec2f, size: f32, px: f32, seed: f32) -> Flakes {
  // a cell is never smaller than about 1.5 px: it then stands for many chips, whose spread moves into the roughness
  let lod = max(log2(px * 1.5 / size), 0.0);
  let l0 = floor(lod);
  let R = mat2x2f(0.8, 0.6, -0.6, 0.8);
  var r = Flakes(vec2f(0.0), 0.0, 0.0, 0.0, 0.0);
  for (var i = 0; i < 2; i++) {
    let w = select(lod - l0, 1.0 - (lod - l0), i == 0);
    if (w <= 0.0) { continue; }
    let level = l0 + f32(i);
    let g = R * mm / (size * exp2(level));
    let id = floor(g);
    let o = step(vec2f(0.5), fract(g)) * 2.0 - 1.0;
    var best = 9.0; var h = vec4f(0.5);
    for (var k = 0; k < 4; k++) {
      let c = id + vec2f(f32(k & 1), f32(k >> 1)) * o;
      let q = hash4(c + 17.0 * f32(i) + seed * vec2f(91.0, 173.0));
      let dv = g - c - 0.5 - (q.xy - 0.5) * 0.8;
      let d = dot(dv, dv);
      if (d < best) { best = d; h = hash4(c * 1.7 + 5.3); }
    }
    let n = exp2(0.5 * level);   // fewer extremes when a cell is many chips
    let rr = sqrt(-2.0 * log(1.0 - 0.999 * h.x)) * FLAKE_TILT * 0.7071;
    r.tilt += w * rr * vec2f(cos(2.0 * PI * h.y), sin(2.0 * PI * h.y)) / n;
    r.rest += w * FLAKE_TILT * FLAKE_TILT * (1.0 - 1.0 / (n * n));
    r.dark += w * mix(0.2, smoothstep(0.2, 0.5, best), 1.0 / n);
    r.bright += w * mix(0.5, h.z, 1.0 / n);
    r.glint += w * step(1.0 - GLINT_SHARE, h.w) / n;
  }
  return r;
}

/**
 * n: normal of the sheen, nd: of the light that spreads inside the sheet and so sees less of the relief. Coated paper has a
 * second, mirror-like lobe (normal nc, roughness ac, reflectance fc) that takes the share k of the surface reflection (0 = uncoated)
 * and leaves m to the first.
 */
struct Surf { R: vec3f, T: vec3f, F0: vec3f, n: vec3f, nd: vec3f, ng: vec3f, nc: vec3f, a: f32, ac: f32, k: f32, m: f32, fc: f32, pS: f32, pc: f32, pT: f32, w: f32, wc: f32 };
/** How much of a lobe of this roughness looks into the room as a mirror does: matte paper (0.4 and up) not at all. */
fn sharpness(alpha: f32) -> f32 { return 1.0 - ramp(0.15, 0.4, alpha); }
/** Set by evalSurf: the part of its value that is sharp reflection. */
var<private> gMirror: vec3f;
fn schlick(f0: vec3f, c: f32) -> vec3f { return f0 + (min(vec3f(1.0), f0 * 25.0) - f0) * pow(1.0 - c, 5.0); }
/** f * cos and the density of the direction, over the full sphere: reflection above the face, transmission below. */
fn evalSurf(s: Surf, wo: vec3f, wi: vec3f, pdf: ptr<function, f32>) -> vec3f {
  gMirror = vec3f(0.0);
  let g = dot(wi, s.ng);
  if (g <= 0.0) { let c = max(0.0, -dot(wi, s.ng)); *pdf = s.pT * c / PI; return s.T * c / PI; }
  let c = max(0.0, dot(wi, s.n)); let cd = max(0.0, dot(wi, s.nd));
  if (c <= 0.0 && cd <= 0.0) { *pdf = 0.0; return vec3f(0.0); }
  let v = max(1e-3, dot(wo, s.n));
  let h = normalize(wi + wo);
  let nh = max(0.0, dot(s.n, h)); let vh = max(1e-4, dot(wo, h));
  var F = s.m * schlick(s.F0, vh);
  let D = ggxD(nh, s.a);
  var spec = F * D * ggxV(c, v, s.a) * c;
  gMirror = s.w * spec;
  var dens = D * nh / (4.0 * vh);
  if (s.k > 0.0) {
    let cc = max(0.0, dot(wi, s.nc)); let nhc = max(0.0, dot(s.nc, h));
    let Fc = s.k * schlick(vec3f(s.fc), vh);
    let Dc = ggxD(nhc, s.ac);
    let coat = Fc * Dc * ggxV(cc, max(1e-3, dot(wo, s.nc)), s.ac) * cc;
    spec += coat; gMirror += s.wc * coat;
    F += Fc;
    dens = mix(dens, Dc * nhc / (4.0 * vh), s.pc);
  }
  *pdf = (1.0 - s.pT) * (s.pS * dens + (1.0 - s.pS) * cd / PI);
  // the ink and fibres under the surface get what the surface did not reflect
  return s.R * max(vec3f(0.0), 1.0 - F) / PI * cd + spec;
}
fn sampleSurf(s: Surf, wo: vec3f) -> vec3f {
  let q = rand2(); let u = rand2();
  if (q.x < s.pT) { return cosineDir(u, -s.ng); }
  if (q.y < s.pS) {
    // the share pc of the sheen samples goes to the coating's lobe
    let coat = q.y < s.pS * s.pc;
    let al = select(s.a, s.ac, coat); let axis = select(s.n, s.nc, coat);
    let c = sqrt((1.0 - u.x) / (1.0 + (al * al - 1.0) * u.x)); let r = sqrt(max(0.0, 1.0 - c * c)); let a = 2.0 * PI * u.y;
    return reflect(-wo, normalize(basis(axis) * vec3f(r * cos(a), r * sin(a), c)));
  }
  return cosineDir(u, s.nd);
}
/** A point of a skin (scene.ts RtMaterial.skin; films.ts skinTexel). */
struct Skin { n: vec3f, f0: f32, alpha: f32 };
fn skinAt(m: Mat, q: vec2f, nOut: vec3f) -> Skin {
  if (any(q < vec2f(0.0)) || any(q > vec2f(1.0))) { return Skin(nOut, 0.0, 1.0); }
  let k = textureSampleLevel(atlas, samp, m.behindUv.xy + q * m.behindUv.zw, i32(m.fleck.z), 0.0);
  let t = (k.rg / ${FLAT.toFixed(6)} - 1.0) / 0.98; let up = sqrt(max(0.0, 1.0 - dot(t, t)));
  // (relief: laid on the mesh's own surface; whole: only the walls keep the mesh's)
  let n = select(nOut * up + vec3f(t, 0.0), mix(nOut, vec3f(t, max(up, 0.02)), select(ramp(0.05, 0.3, nOut.z), 1.0, m.fleck.y > 3.5)), m.fleck.y > 2.5);
  return Skin(normalize(n), 0.08 * k.b, max(k.a, 0.02));
}
const GEL_SHEEN = 0.06;
${STREW_WGSL}
/** The flake at a point of glitter glue (solidLook.ts gsFlake): three random numbers, how much of a mirror it is, what it hides. */
struct Gel { h: vec3f, mirror: f32, cover: f32, dim: f32, tint: f32 };
fn gelHash(q: vec2f) -> vec3f { var p = fract(vec3f(q.xyx) * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
fn gelAt(m: Mat, p: vec3f, uv: vec2f, n: vec3f, wo: vec3f) -> Gel {
  // gel 2 (relief.x 3): flakes suspended at three depths (three/render/glitterStrew.ts), seen along the eye's way into the glue
  if (m.relief.x > 2.5) {
    let thick = min(0.5 * uv.x, 0.6); let into = -wo.xy / max(wo.z, 0.35) / 1.47;
    var hit = 0.0; var dim = 0.0; var tint = 0.0; var h = vec3f(0.0);
    for (var l = 0; l < 3; l++) {
      let depth = thick * select(select(${STREW.depth[2]}, ${STREW.depth[1]}, l == 1), ${STREW.depth[0]}, l == 0);
      let k = strewFlake((p.xy - m.fibre.xy + into * depth) / m.extra.x + 2048.0 + m.fibre.z, l, ${GG.few}, 0.15 + 0.2 * f32(l));
      let w = (1.0 - hit) * k.w * strewThere(l, thick) * select(select(${STREW.solid[2]}, ${STREW.solid[1]}, l == 1), ${STREW.solid[0]}.0, l == 0);
      if (w <= 0.0) { continue; }
      if (hit == 0.0) { h = k.xyz; }
      hit += w; dim += w * select(select(${STREW.dim[2]}, ${STREW.dim[1]}, l == 1), ${STREW.dim[0]}.0, l == 0); tint += w * select(select(${STREW.tint[2]}, ${STREW.tint[1]}, l == 1), ${STREW.tint[0]}.0, l == 0);
    }
    let rim = max(1.0 - ramp(0.04, 0.4, uv.x), ramp(0.5, 0.95, length(n.xy)));
    let body = ${GG.gelCover} + 0.14 * rim;
    return Gel(h, hit, m.relief.y * ramp(0.0, 0.06, uv.x) * mix(body, ${GG.cover[0]}, hit), dim / max(hit, 1e-4), tint / max(hit, 1e-4));
  }
  // (seen from above a flank is short: the flakes run on down it)
  let q = (p.xy - m.fibre.xy - 0.2 * n.xy * p.z) / m.extra.x + 2048.0 + m.fibre.z; let c = floor(q);
  var h = vec3f(0.0); var best = 9.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let o = c + vec2f(f32(i), f32(j)); let d = o + 0.15 + 0.7 * gelHash(o + 0.37).xy - q; let r = dot(d, d);
    if (r < best) { best = r; h = gelHash(o + 71.7); }
  } }
  var mirror = 1.0 - ramp(0.12, 0.27, best); let dense = 0.45 + 0.55 * uv.y;
  let hide = select(mix(${GG.cover[1]}, ${GG.cover[0]} * dense, mirror), 1.0, m.fibre.w > 0.5);
  return Gel(h, mirror, m.relief.y * ramp(0.0, 0.1, uv.x) * hide, 1.0, 0.0);
}
${AGE_WGSL}
/** What the eye or a bounced ray meets at a point: the light laws of the sheet there, and its colour (for the noise filter). */
struct Look { s: Surf, col: vec3f };
// The way a print's coat faces, for the one soft shape it mirrors (drawn in matter/). A print is one stiff sheet with a curl of
// its own, turned a little for each: across the sheet the mirrored direction sweeps, so the shine is one patch on one part of the
// picture, bent with the sheet and fading out. It goes by the camera and the flat sheet (from straight above: gone), to the sides
// only a quarter of that, so each print on a card catches it, and it still slides as the camera moves. (By the flash of a phone all of it: only the print that faces the phone burns out.)
fn printBend(uv: vec2f, seed: f32, waver: f32, nOut: vec3f, wo: vec3f) -> vec3f {
  let a = 0.9 * (fract(seed * 13.3) - 0.5); let along = vec2f(cos(a), sin(a)); let over = vec2f(-along.y, along.x);
  let t = dot(uv - 0.5, along) - 0.12 - 0.1 * fract(seed * 29.1) + 0.6 * waver * sin(7.0 * dot(uv, over));
  let to = normalize(vec3f(-select(0.25, 1.0, byFlash()) * wo.x + PRINT_SWEEP * t, -wo.y + PRINT_SWEEP * (dot(uv - 0.5, over) + 0.5 * (fract(seed * 7.7) - 0.5)), wo.z) + vec3f(0.2 * nOut.xy, 0.0));
  return normalize(wo + to);
}
const PRINT_SWEEP = 0.55;
/** GGX alpha of a glossy print's coat in the light of a flash. Real ones (Galaxy S25, 2 Jan 2027): a small hard spot, hardly any glow. */
const PRINT_BY_FLASH = 0.003;
fn surfaceAt(m0: Mat, p: vec3f, uv: vec2f, nOut: vec3f, ng: vec3f, wo: vec3f, b: u32, dist: f32) -> Look {
  var m = m0;
  var ns = nOut; var side = ng;
  var s: Surf;
  var col = m.color;
  if (m.layer >= 0) {
    col *= textureSampleLevel(atlas, samp, m.uv.xy + uv * m.uv.zw, m.layer, 0.0).rgb;
  }
  col = min(col, vec3f(0.97));
  s.m = -1.0; s.fc = 0.04;
  if ((P.flags & F_WHITE) != 0u) { col = vec3f(0.8); }
  if (m.tooth > 0.0 && b == 0u) {
    let e = 0.03; let q = p.xy; let h0 = tooth(q);
    let g = vec2f(tooth(q + vec2f(e, 0.0)) - h0, tooth(q + vec2f(0.0, e)) - h0) / e * m.tooth;
    ns = normalize(ns - vec3f(g, 0.0));
  }
  var nd = ns; var alpha = m.rough; var metal = m.metal;
  var sharp = -1.0;   // (of a film or a glue: decided below)
  // the mirror share of a coating: near zero looking straight down on magazine paper, large at grazing (Oittinen 1981)
  var nc = nOut; var coatK = 0.0; var cavity = 1.0;
  if (m.coat.x > 0.0) { let x = 22.848 * m.coat.x * clamp(dot(wo, nOut), 0.0, 1.0); coatK = exp(-x * x); }
  if (m.paper > 0.5 && b == 0u) {
    let px = select(P.view.z, 2.0 * length(P.camRight) * dist, P.tilted > 0.5) / f32(P.size.x);
    let q = paperDetail(m, p.xy, px);
    if (m.sheet.w > 0.5/*PRINTS*/ && (P.flags & F_WHITE) == 0u) { col = printInPaper(m, col, p.xy, q, px); }
    // dye follows the fibre mass: more fibre is darker and more saturated, so the change is an exponent; white stays white
    let od = max(-log(max(dot(col, vec3f(0.2126, 0.7152, 0.0722)), 1e-3)), 0.35);
    col = pow(max(col, vec3f(1e-4)), vec3f(clamp(1.0 + q.dye / od, 0.5, 1.5)));
    col = withStrands(m, weaveOf(m), col, q.light, q.dark, q.h.y, bigBitsAt(m, weaveOf(m), p.xy + fract(m.fleck.w * vec2f(7.13, 13.7)) * 97.0));
    ns = normalize(nOut - vec3f(q.slope.xy, 0.0)); nd = normalize(nOut - vec3f(q.slope.zw, 0.0));
    if (m.old.z > 0.0 && m.bent.z >= 24.0 && P.lightCount > 0u) {
      let lamp = /*?leaf*/lampIn(/*!*/lead()/*?leaf*/)/*!*/;
      col = foldMarked(col, m, p.xy, px, select(lamp.dir, normalize(lamp.center - p), lamp.kind < 1.5));
    }
    alpha = min(1.0, sqrt(alpha * alpha * q.gloss * q.gloss + q.rest));
    // valleys are a little darker (the mean is 1, so the sheet as a whole is not); three/material darkens the room's light
    // fully and the lamps' half, together about this much
    cavity = 1.0 + 0.6 * (clamp(1.0 + m.extra.y * (min(0.7 * q.h.y + 0.4 * q.h.x, 0.6) + 0.1), 0.6, 1.05) - 1.0);
/*?coat*/    if (m.coat.x > 0.0) {
      // orange peel of the coating, and the sheet's crumples
      let tP = pTap(p.xy + fract(m.fleck.w * vec2f(3.71, 9.17)) * 53.0, m.coat.w, 1, px); let sP = pSlope(tP);
      // (the slight curl of a photo print, as wide as in the 3D paper mode)
      let wave = pSlope(pTap(p.xy + 31.0, ${TOOTH_CELLS * 18}.0, 1, px)) * m.extra.w * 0.3;
      nc = normalize(nOut - vec3f(sP * m.coat.z + q.crumple + wave, 0.0));
      // (a glossy print in a photo, told by its all-coat mirror: one stiff sheet, so what it mirrors follows the bend of the whole of it,
      // not the mesh or the paper's grain)
      if (m.extra.w > 0.0 && m.coat.x < 0.01 && nOut.z > 0.8) { nc = printBend(uv, m.fleck.w, m.extra.w, nOut, wo); }
      s.ac = sqrt(m.coat.y * m.coat.y + m.coat.z * m.coat.z * pRest(tP, sP));
    }/*!*/
/*?chips*/    if (m.extra.x > 0.0) {
      let f = flakes(p.xy, m.extra.x, px, m.fleck.w);
      ns = normalize(nOut - vec3f(f.tilt, 0.0)); nd = normalize(nOut - vec3f(f.tilt * 0.3, 0.0));
      // (no greying: in a bright window a greyed red chip mirrors pink)
      col = min(col * (0.75 + 0.5 * f.bright) * (1.0 - 0.55 * f.dark), vec3f(0.97));
      if (f.glint > 0.0 && P.lightCount > 0u) {
        let lamp = /*?leaf*/lampIn(/*!*/lead()/*?leaf*/)/*!*/;
        let to = select(lamp.dir, normalize(lamp.center - p), lamp.kind < 1.5);
        ns = normalize(mix(ns, normalize(to + wo + vec3f(0.15 * f.tilt, 0.0)), f.glint));
        nd = normalize(mix(nd, nOut, f.glint));
        col = mix(col, vec3f(0.9), f.glint);
      }
      metal = m.metal;
      alpha = min(1.0, sqrt(0.05 * 0.05 + q.rest + f.rest));
    }/*!*/
  } else {
    s.ac = m.coat.y;
    if (b == 0u) {
      if (m.fleck.y > 0.5) {
        // a skin: relief, and how much it mirrors (films have cut their uv already)
        let k = skinAt(m, select(uv, (uv - m.fibre.xy) / m.fibre.zw, m.fibre.z > 0.0), nOut);
        ns = k.n; nd = select(nOut, k.n, m.fleck.y > 1.5); m.f0 = k.f0; alpha = k.alpha;
        // (tape is creped and never quite flat on the paper: it does not show the window's panes as a clean mirror would)
        if (m.fleck.y > 1.1 && m.fleck.y < 1.3) { sharp = 0.2; }
        nd = normalize(mix(nd, vec3f(0.0, 0.0, 1.0), m.fleck.x));
        // (light comes through wool: its walls away from the lamp are not dark)
        if (m.fleck.x > 0.0) { side = normalize(mix(ng, vec3f(0.0, 0.0, 1.0), 0.9)); }
      } else/*?chips*/ if (m.relief.x > 1.5) {
        // flakes under a glossy dome of gel, which has a broad pale sheen
        let k = gelAt(m, p, uv, nOut, wo);
        ns = normalize(nOut + k.mirror * vec3f((k.h.xy - 0.5) * ${GG.tilt}, 0.0)); nd = ns;
        s.m = 1.0; s.k = 1.0; s.fc = select(GEL_SHEEN, 0.04, m.fibre.w > 0.5); s.ac = 0.25; coatK = -1.0;
        // (gel 2: the clear gel's own shine is sharp)
        if (m.relief.x > 2.5) { s.ac = mix(${GG.gelRough}, 0.25, k.mirror); }
        // a flake that mirrors a lamp is nearly white (1.5 and 0.2: matched by eye to 3D paper)
        s.F0 = min(vec3f(1.0), 1.1 * metal * k.cover * col); metal = 0.0; col *= 1.0 - m.metal;
        // (gel 2: no metal where no flake is, and a shine of 3 %: with more, clear glue on black card was a grey haze)
        if (m.relief.x > 2.5) {
          let full = col / max(1.0 - m.metal, 0.01);
          let hue = full / max(max(full.x, max(full.y, full.z)), 1e-3);
          let chip = full * k.dim * mix(vec3f(1.0), hue * 0.8, k.tint);
          s.F0 = min(vec3f(1.0), 1.1 * m.metal * k.cover * chip * k.mirror); s.fc = 0.04;
          col = chip * (1.0 - m.metal);
          // (about half the flakes lie flat enough to give a broad soft light: bright, not dirt)
          if (fract(k.h.x * 13.7 + k.h.y * 5.3) < 0.5) { s.F0 *= 0.35; col = mix(chip, vec3f(0.85) * k.dim * k.cover, 0.2); }
          // (col is weighted by what the glue hides already: the clear body stays that faint)
          col = mix(hue * 0.45 * k.cover, col, k.mirror);
        }
        sharp = 1.0;
      } else/*!*/ if (m.relief.y > 0.0) {
        // clear glue: round the sharp glint a broad soft one, and light that goes round inside
        s.m = 1.0; s.k = m.incl.z; s.ac = 0.176; coatK = -1.0;
        nd = normalize(0.35 * nOut + vec3f(0.0, 0.0, 0.65));
      }
      if (m.extra.z > 0.0) { let z = max(nOut.z, 0.15); ns = normalize(vec3f(m.extra.z * nOut.xy, z)); nd = ns; nc = ns; }
    }
  }
  // the other side of the sheet at this point
  var other = col;
  if (m.behind.w > -1.5) {
    other = m.behind.rgb;
    if (m.behind.w >= 0.0) { other *= textureSampleLevel(atlas, samp, m.behindUv.xy + uv * m.behindUv.zw, i32(m.behind.w), 0.0).rgb; }
  }
  if (m.net > 0.5) {
    let e = mix(m.f0, 0.04, coatK) * (1.0 - metal) * clamp(1.49 - 1.17 * mix(alpha, s.ac, coatK), 0.35, 1.0);
    col = max((col - e) / (1.0 - e), 0.15 * col); other = max((other - e) / (1.0 - e), 0.15 * other);
  }
  col *= cavity;
  /*AGED*/if (m.old.x > 0.0 && (P.flags & F_WHITE) == 0u) { col *= agedAt(m.old.x, m.old.y, m.fleck.w, m.age, p.xy, m.color); }/*DEGA*/

  // ink sits on one side, so light crossing the sheet passes it once, light coming back passes it twice. It is passed whichever
  // way the light goes: the darker of the two sides counts. (R is that of a sheet of this side's colour, so a print on the
  // back shows through faintly.)
  s.T = m.transmit * sqrt(col);
  // one sheet alone is darker than a pile: R solves col = R + T^2 q / (1 - R q), a sheet over paper of reflectance q = 0.8
  let k1 = 1.0 + 0.8 * col;
  s.R = max(col * 0.02, (k1 - sqrt(max(vec3f(0.0), k1 * k1 - 3.2 * (col - 0.8 * s.T * s.T)))) / 1.6);
  s.T = m.transmit * sqrt(min(col, other));
  if ((P.flags & F_WHITE) != 0u) { s.T = vec3f(0.0); s.R = col; }
  if (coatK < 0.0) { coatK = s.k; } else { s.m = 1.0 - coatK; }
  if (m.relief.x < 1.5 || b > 0u || m.paper > 0.5) { s.F0 = mix(vec3f(m.f0), col, metal); if (m.paper < 0.5 && b == 0u) { s.F0 += m.fleck.w * col; } }
  s.R *= 1.0 - metal; s.T *= 1.0 - metal;
  // (the clear lacquer over the dye: where a facet mirrors the lamp the glint is nearly white, not only red)
  if (b == 0u && m.paper > 0.5 && m.metal > 0.5 && m.extra.x == 0.0) { s.F0 = mix(s.F0, vec3f(1.0), 0.012); }
  // (from the roughness of the stuff itself: the spread of facets too fine to see does not make foil matte)
  if (sharp < 0.0) { sharp = select(sharpness(select(alpha, m.rough, m.paper > 0.5)), 1.0, m.metal > 0.0); }
  s.w = sharp; s.wc = sharpness(s.ac);
  // (a photo print is not optically flat: its reflection of the window is broad and soft)
  // (but the flash of a phone in it is small and hard: that soft lobe made a glow of several cm round it)
  let least = select(0.02, PRINT_BY_FLASH, m.extra.w > 0.0 && byFlash());
  if (m.extra.w > 0.0) { s.ac = select(max(s.ac, /*PRINT_HAZE*/ 0.02), least, byFlash()); }
  // a finger mark on a glossy print (materials.ts printCoat): only the shine shows it, weaker and wider along the ridges
  if (b == 0u && m.extra.w > 0.0 && m.extra.x < 0.0) {
    let q = (uv - 0.22 - 0.56 * fract(m.fleck.w * vec2f(5.3, 11.9))) / vec2f(0.13, 0.17); let d = length(q);
    if (d < 1.0) { let mark = -m.extra.x * (1.0 - smoothstep(0.55, 1.0, d)) * (0.6 + 0.4 * sin(34.0 * length(q + vec2f(0.12, -0.2)))); coatK *= 1.0 - 0.6 * mark; s.ac = mix(s.ac, 0.2, mark); }
  }  s.n = ns; s.nd = nd; s.ng = side; s.nc = nc; s.a = max(0.02, alpha); s.ac = max(least, s.ac); s.k = coatK;
  let lr = max(s.R.x, max(s.R.y, s.R.z)); let lt = max(s.T.x, max(s.T.y, s.T.z));
  let cosv = clamp(dot(wo, ns), 0.0, 1.0);
  let Fv = s.m * schlick(s.F0, cosv); let Fc = coatK * schlick(vec3f(s.fc), cosv).x;
  let F = max(Fv.x, max(Fv.y, Fv.z)) + Fc;
  s.pS = select(0.0, clamp(F / (F + lr), 0.05, 1.0), F > 0.0);
  s.pc = select(0.0, clamp(Fc / max(F, 1e-6), 0.05, 0.95), coatK > 1e-4);
  s.pT = lt / max(1e-6, lt + lr + F);
  return Look(s, col);
}
`;
