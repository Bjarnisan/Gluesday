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
 *
 * FILMS (tape, glue, glitter) are one painted face. At a hit the ray either meets the paint or goes on below it, by chance, each
 * weighted so that the mean is paint + (1 - alpha) x what lies below; paint brighter than its alpha (gloss) is drawn more often for
 * it. A ray to a lamp is dimmed by 1 - alpha instead, or not at all by a film that casts no shadow. A film that does has a second
 * face, turned down, just under the first: it dims whatever comes up through it. The search for the nearest hit knows nothing of
 * all this, so cards without films cost what they did.
 */

import { FADE_MM } from '../three/render/workDesk';

/** Bytes of the uniform block. */
export const PARAMS_BYTES = 224;
export const LIGHT_FLOATS = 20;
import { GLITTER_GLUE as GG } from '../three/render/markLook';
import { BODY_BINDINGS, BODY_BOUNCE, BODY_START, BODY_STEP, BODY_WGSL, COLOUR_EDGE, RELIEF_FIT, RELIEF_SUMS, RELIEF_TAP } from './matter/body';
import { CLEAR_DIMS, CLEAR_MEET } from './matter/clear';
import { NEEDS, only, type Need } from './photo/needs';
import { PHOTO_CAMERA, PHOTO_LAMP, PHOTO_SHADES, PHOTO_SKY, PHOTO_WGSL, SLOPE_WGSL, WIDE_FIT } from './photo/wgsl';
import type { Quality } from './quality';
import { MOST_FILMS, searchWgsl, type Way } from './search';
import { WALKS_BINDING, WALKS_TAKE } from './walks';
import { SURFACE_WGSL } from './surface';

export const MATERIAL_FLOATS = 72;
export const MAX_LIGHTS = 8;
/** The hand of whoever takes a photo, as its shade is worked out (photo/person/cast.ts): so many capsules, in so many fours of numbers. */
export const HAND_CAPSULES = 40;
export const HAND_VEC4S = 7 + 2 * HAND_CAPSULES;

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
  lens: vec4f, focus: vec4f,   // photo: x = radius of the lens opening; the plane that is sharp (normal, distance from 0)
};
@group(0) @binding(0) var<uniform> P: Params;
`;

/** The live picture looks at sheets that lie. */
const LIVE_NEEDS: ReadonlySet<Need> = new Set(NEEDS.filter((n) => n !== 'leaf'));

/** The tracer's kernel. What only a photo needs is left out of the live one altogether, and what a card does not need out of its photo's. */
/** The tilted view: the quiet dark round the table (as in 3D paper), and how the table goes over into it. */
const ROUND_IT = 'vec3f(0.0468, 0.0395, 0.0331)';
const FADES = `if (b == 0u && P.tilted > 0.5 && p.z < 1.0) {
        let f = smoothstep(${FADE_MM[0].toFixed(1)}, ${FADE_MM[1].toFixed(1)}, length(p.xy - P.eye.xy + P.camFwd.xy * (P.eye.z / P.camFwd.z))) * (1.0 - smoothstep(0.93, 0.999, -normalize(P.camFwd.xyz).z));
        L += thr * f * ${ROUND_IT} / P.exposure; thr *= 1.0 - f;
      }`;

/**
 * The two numbers of a Sobol pair. New: the second comes with its bits the other way round, which is how lk() wants it. Bit k is then the parity of
 * those bits of i whose number holds all the ones of k (Pascal's triangle, odd and even): five steps for all 32, where the old way took up to 32 turns.
 */
const SOBOL: Record<'new' | 'old', { second: string; pair: string }> = {
  new: {
    second: 'fn sobol1(i: u32) -> u32 { var v = i; v ^= v >> 16u; v ^= (v >> 8u) & 0x00ff00ffu; v ^= (v >> 4u) & 0x0f0f0f0fu; v ^= (v >> 2u) & 0x33333333u; v ^= (v >> 1u) & 0x55555555u; return v; }',
    pair: `  let x = reverseBits(lk(i, hash(h ^ 0xa511e9b3u)));   // (= owen(reverseBits(i), ...): turned twice is not turned)
  let y = reverseBits(lk(sobol1(i), hash(h ^ 0x63d83595u)));`,
  },
  old: {
    second: 'fn sobol1(i0: u32) -> u32 { var i = i0; var c = 0x80000000u; var r = 0u; for (var k = 0u; k < 32u; k++) { if (i == 0u) { break; } if ((i & 1u) != 0u) { r ^= c; } i >>= 1u; c ^= c >> 1u; } return r; }',
    pair: `  let x = owen(reverseBits(i), hash(h ^ 0xa511e9b3u));
  let y = owen(sobol1(i), hash(h ^ 0x63d83595u));`,
  },
};

/**
 * The tracer's program with the triangles and their attributes in two buffers each, for a scene too large for one binding (fit.ts): the
 * second halves from triangle `at` on, at bindings 17 and 18. Every `tris[i]` and `attrs[i]` reads through triAt / attrAt; nothing else changes.
 */
export function splitTris(code: string, at: number): string {
  const one = (text: string, name: string, fn: string): string => {
    let out = '', from = 0;
    for (;;) {
      const k = text.slice(from).search(new RegExp(`\\b${name}\\[`));
      if (k < 0) return out + text.slice(from);
      const open = from + k + name.length;
      let depth = 0, close = open;
      for (; close < text.length; close++) {
        if (text[close] === '[') depth++;
        else if (text[close] === ']' && --depth === 0) break;
      }
      if (close >= text.length) throw new Error(`${name}[ without its ]`);
      out += text.slice(from, from + k) + `${fn}(${text.slice(open + 1, close)})`;
      from = close + 1;
    }
  };
  const decl = (name: string, type: string, binding: number, other: number, fn: string) => [
    `@group(0) @binding(${binding}) var<storage, read> ${name}: array<${type}>;`,
    `@group(0) @binding(${binding}) var<storage, read> ${name}0: array<${type}>;\n@group(0) @binding(${other}) var<storage, read> ${name}1: array<${type}>;\nfn ${fn}(i: u32) -> ${type} { if (i < ${at}u) { return ${name}0[i]; } return ${name}1[i - ${at}u]; }`,
  ] as const;
  let c = code;
  for (const [was, now] of [decl('tris', 'Tri', 2, 17, 'triAt'), decl('attrs', 'Attr', 3, 18, 'attrAt')]) {
    const n = c.split(was).length - 1;
    if (n !== 1) throw new Error(`splitTris: ${n} declarations of ${was}`);
    c = c.replace(was, now);
  }
  // (tris0[ and tris1[ are other words)
  return one(one(c, 'tris', 'triAt'), 'attrs', 'attrAt');
}

export function traceWgsl(quality: Quality, needs: ReadonlySet<Need> = new Set(NEEDS), way: Way = 'new', split?: number): string {
  if (split !== undefined) return splitTris(traceWgsl(quality, needs, way), split);
  const photo = (wgsl: string): string => (quality === 'photo' ? wgsl : '');
  const plain = (wgsl: string): string => (quality === 'photo' ? '' : wgsl);
  const v = quality === 'photo' ? 'var' : 'let'; // (in a photo light comes out of the paper somewhere else than it went in)
  return only(/* wgsl */ `${COMMON}
struct Tri { v0: vec3f, mat: u32, e1: vec3f, rank: u32, e2: vec3f, pad: f32 };   // (rank: which of two at the very same height counts, wide.ts)
struct Attr { n0: vec3f, u0: f32, n1: vec3f, v0: f32, n2: vec3f, u1: f32, v1: f32, u2: f32, v2: f32, pad: f32 };
struct Mat { color: vec3f, transmit: f32, uv: vec4f, layer: i32, thickness: f32, rough: f32, f0: f32, tooth: f32, metal: f32, net: f32, paper: f32,
  fibre: vec4f, relief: vec4f, form: vec4f, incl: vec4f, fleck: vec4f,
  ink: vec4f, sheet: vec4f, coat: vec4f, extra: vec4f,
  behind: vec4f, behindUv: vec4f, age: vec4f, old: vec4f, bent: vec4f };   // (old: how old, which way it ran, matter/age.ts; how steep, how torn, and bent: smoothed.ts; a film: fibre = crop, relief.x = 1 on its underside; a see-through solid: relief.y = opacity,
                                             // relief.zw = veil, form = absorbed per mm and flank, uv.x = thickness)
/**
 * kind 0: rectangle, u and v half extents, physical falloff. kind 1: a disc lamp of the card's light rig, dir towards it
 * from the card centre, u = (radius, D^2 + a^2, a^2), v = (tau, dir.z, 0), rad = what a white flat sheet at the card centre
 * shows (render/light.ts falloff, tempered by tau). kind 2: the same at infinity, u.x = sine of its half-angle.
 */
struct Light { center: vec3f, power: f32, u: vec3f, area: f32, v: vec3f, kind: f32, dir: vec3f, p1: f32, rad: vec3f, p2: f32 };   // (p1: shape of a lamp of a photo; p2: beam of a flash, or in the first lamp which one that is: lead)
struct Scene { lights: array<Light, ${MAX_LIGHTS}>, sh: array<vec4f, 9>, hand: array<vec4f, ${HAND_VEC4S}>, mats: array<Mat> };

@group(0) @binding(1) var<storage, read> nodes: array<vec4u>;   // 4 a node, wide.ts (the old way: bvh.ts)
@group(0) @binding(2) var<storage, read> tris: array<Tri>;
@group(0) @binding(3) var<storage, read> attrs: array<Attr>;
@group(0) @binding(4) var<storage, read> scn: Scene;
@group(0) @binding(5) var<storage, read_write> acc: array<vec4f>;   // sum rgb, sum of luminance squared
@group(0) @binding(6) var<storage, read_write> aux: array<vec4f>;   // 2 per pixel: albedo + height, normal + spare
@group(0) @binding(7) var atlas: texture_2d_array<f32>;
@group(0) @binding(8) var samp: sampler;

@group(0) @binding(9) var paperTex: texture_2d_array<f32>;   // fibre, tooth, formation, crumple (three/material/textures.ts)
@group(0) @binding(10) var paperSamp: sampler;
@group(0) @binding(11) var roomTex: texture_2d<f32>;   // what mirrors see (room.ts)
${photo(BODY_BINDINGS)}${photo(way === 'ahead' ? WALKS_BINDING : '')}
const PI = 3.14159265358979;
const F_SH = 1u;       // the room is 9 spherical harmonics (scn.sh) instead of the simple gradient
const F_WHITE = 2u;    // debug: every material white and opaque
const GEL_TINT = 0.8;   // how much glitter glue between the chips colours what shows through it
const GEL_DEEP = 0.65;  // and how much of its painted colour a chip keeps: the rest is lost inside the gel
const F_FINE = 8u;     // photo: dots so small that single fibres show (photo/fine.ts)
const F_ROOM = 4u;     // sharp reflections see roomTex (with its lamps in it) instead of the smooth room
const NONE = 0xffffffffu;
const FILM = 0x80000000u;   // Tri.mat: the material is a painted film
const FILM_SHADE = 0x40000000u;   // ... which casts a shadow
const MAT_IX = 0x3fffffffu;

// ---- random numbers: Owen-scrambled Sobol pairs, padded per dimension (Burley 2020) ----
fn hash(x0: u32) -> u32 { var x = x0; x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
fn lk(x0: u32, s: u32) -> u32 { var x = x0 + s; x ^= (x * 0x6c50b47cu); x ^= (x * 0xb82f1e52u); x ^= (x * 0xc7afe638u); x ^= (x * 0x8d22f6e6u); return x; }
fn owen(x: u32, s: u32) -> u32 { return reverseBits(lk(reverseBits(x), s)); }
${SOBOL[way === 'old' ? 'old' : 'new'].second}
var<private> pixSeed: u32;
var<private> sampleIx: u32;
var<private> dim: u32;
fn rand2() -> vec2f {
  dim++;
  let h = hash(pixSeed ^ (dim * 0x9e3779b9u));
  let i = owen(sampleIx, h);
${SOBOL[way === 'old' ? 'old' : 'new'].pair}
  return min(vec2f(f32(x), f32(y)) * 2.3283064365386963e-10, vec2f(0.99999994));
}

// ---- geometry ----
fn ramp(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
/** See-through solid at a point: own colour that shows, what gets through, its normal (the glue of the 3D paper mode, solidLook.ts). */
struct Clear { own: vec3f, T: vec3f, n: vec3f, veil: f32, steep: f32 };
fn clearAt(i: u32, u: f32, v: f32) -> Clear {
  let A = attrs[i]; let m = &scn.mats[tris[i].mat & MAT_IX]; let w = 1.0 - u - v;
  let n = normalize(/*?leaf*/ownDir(tris[i].mat & MAT_IX, /*!*/A.n0 * w + A.n1 * u + A.n2 * v/*?leaf*/)/*!*/); let t = max(0.0, A.u0 * w + A.u1 * u + A.u2 * v);
  let slope = length(n.xy) / max(abs(n.z), 0.05); let edge = A.v0 * w + A.v1 * u + A.v2 * v;
  // a flank sends the eye sideways into the dimmer part of the room; the one towards the lamp sees its bright half, and the light the
  // dome gathers lands on the other side (solidLook.ts clearLook)
  let lit = ramp(-0.7, 0.9, dot(n.xy, /*?leaf*/ownDir(tris[i].mat & MAT_IX, /*!*/scn.lights[0].dir/*?leaf*/)/*!*/.xy + vec2f(1e-5)) / max(1e-4, length(n.xy) * length(/*?leaf*/ownDir(tris[i].mat & MAT_IX, /*!*/scn.lights[0].dir/*?leaf*/)/*!*/.xy + vec2f(1e-5))));
  let steep = (*m).form.w * ramp(0.1, 1.3, slope) * mix(1.0, 0.4, lit);
  let veil = (*m).relief.z + (*m).relief.w * (1.0 - exp(-t / 1.1));
  let T = exp(-(*m).form.xyz * t * (1.0 + 0.5 * min(slope, 2.0))) * (1.0 - steep) * (1.0 - veil) * (1.0 - (*m).incl.x * ramp(0.0, 0.05, t))
    * (1.0 + 0.2 * ramp(0.0, 0.25, slope) * (1.0 - ramp(0.45, 1.0, slope)) * (1.0 - lit) * ramp(0.1, 0.7, t));
  let rim = (*m).incl.y * ramp(0.0, 0.05, edge) * (1.0 - ramp(0.08, 0.32, edge)) * ramp(0.2, 0.9, slope);
  return Clear((*m).color * (veil + rim) * (*m).relief.y, mix(vec3f(1.0), T, (*m).relief.y), n, veil, steep);
}
/** Colour (times opacity) and opacity of a film where a ray meets its triangle. */
fn filmAt(i: u32, u: f32, v: f32) -> vec4f {
  let A = attrs[i]; let m = &scn.mats[tris[i].mat & MAT_IX];
${photo(CLEAR_DIMS)}  if ((*m).relief.x > 1.5) { return vec4f(0.0, 0.0, 0.0, (*m).relief.y * select(0.55, 0.3, (*m).relief.x > 2.5) *ramp(0.0, 0.1, A.u0 * (1.0 - u - v) + A.u1 * u + A.u2 * v)); }
/*?solid*/  if ((*m).relief.y > 0.0) { let c = clearAt(i, u, v); return vec4f(c.own, (*m).relief.y * (1.0 - (1.0 - c.veil) * (1.0 - 0.5 * c.steep))); }/*!*/
  let q = (vec2f(A.u0, A.v0) * (1.0 - u - v) + vec2f(A.u1, A.v1) * u + vec2f(A.u2, A.v2) * v - (*m).fibre.xy) / (*m).fibre.zw;
  if (any(q < vec2f(0.0)) || any(q > vec2f(1.0))) { return vec4f(0.0); }
  return textureSampleLevel(atlas, samp, (*m).uv.xy + q * (*m).uv.zw, (*m).layer, 0.0);
}
${searchWgsl(way)}
// ---- room and lamps ----
fn envL(d: vec3f) -> vec3f {
  if ((P.flags & F_SH) != 0u) {
    let s = &scn.sh;
    return max(vec3f(0.0), (*s)[0].rgb + (*s)[1].rgb * d.y + (*s)[2].rgb * d.z + (*s)[3].rgb * d.x + (*s)[4].rgb * d.x * d.y + (*s)[5].rgb * d.y * d.z
      + (*s)[6].rgb * (3.0 * d.z * d.z - 1.0) + (*s)[7].rgb * d.x * d.z + (*s)[8].rgb * (d.x * d.x - d.y * d.y));
  }
  return mix(P.envHorizon, P.envZenith, max(0.0, d.z)) + P.envSide * max(0.0, dot(d, P.envSideDir)); }
/** The room as a mirror sees it: hemi-octahedral, as render/shaders/environment.ts; below the horizon the table's dim light. */
fn roomL(d: vec3f) -> vec3f {
  let z = max(d.z, 0.0) + 1e-5;
  let p = d.xy / (abs(d.x) + abs(d.y) + z);
  let e = textureSampleLevel(roomTex, samp, vec2f(p.x + p.y, p.x - p.y) * 0.5 + 0.5, 0.0).rgb;
  return mix(envL(d), e, smoothstep(-0.15, 0.02, d.z));
}
fn pickLight(r: f32) -> vec2f { // index, probability
  var x = r * P.lightPowerSum;
  for (var i = 0u; i < P.lightCount; i++) { let p = scn.lights[i].power; if (x < p || i + 1u == P.lightCount) { return vec2f(f32(i), p / P.lightPowerSum); } x -= p; }
  return vec2f(0.0, 0.0);
}
/** The lamp that gives most of the light: the first one, or the flash of the camera (photo/flash.ts). What a light shows on the side it comes from goes by this. */
fn lead() -> Light { return scn.lights[u32(max(0.0, -scn.lights[0].p2))]; }
/** The card is lit by the flash of a phone. */
fn byFlash() -> bool { return lead().p1 < 0.0; }
/** What is more or less of a lamp's light so far off its axis (c: the cosine), against a flat matt one: a flash has a beam (scene.ts RtLight). */
fn beamed(beam: f32, c: f32) -> f32 { return select(1.0, pow(max(c, 1e-3), beam - 1.0), beam > 0.0); }
/** Lamp a ray meets before tmax: radiance, and the density with which lamp sampling would have picked it. */
fn lampHit(o: vec3f, d: vec3f, tmax: f32${photo(', much: f32')}) -> vec4f {
  var best = tmax; var r = vec4f(0.0);
  for (var i = 0u; i < P.lightCount; i++) {
    let L = scn.lights[i];
    let c = dot(d, L.dir);
    if (c >= -1e-6 || L.kind > 0.5) { continue; }
    let t = dot(L.center - o, L.dir) / c;
    if (t <= 0.0 || t >= best) { continue; }
    let q = o + d * t - L.center;
    if (abs(dot(q, L.u)) > dot(L.u, L.u) || abs(dot(q, L.v)) > dot(L.v, L.v)) { continue; }
    var rad = L.rad;${photo(` let g = glowSeen(L.p1, dot(q, L.u) / dot(L.u, L.u), dot(q, L.v) / dot(L.v, L.v), much); if (g.x < 0.0) { continue; } rad *= g * beamed(L.p2, -c);`)}
    best = t; r = vec4f(rad, (L.power / P.lightPowerSum) * t * t / (L.area * -c));
  }
  return r;
}
${photo(PHOTO_WGSL)}
${quality === 'photo' ? SURFACE_WGSL.replace('/*PRINTS*/', ' && m.sheet.w < 1.5').replace(/\/\*AGED\*\/.*?\/\*DEGA\*\//, '') : SURFACE_WGSL}${photo(way === 'ahead' ? BODY_WGSL.replace('/*walks*/', WALKS_TAKE) : BODY_WGSL)}
${photo(HAND_WGSL)}
fn tent(x: f32) -> f32 { return select(1.0 - sqrt(2.0 - 2.0 * x), sqrt(2.0 * x) - 1.0, x < 0.5); }

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2u(gid.x${photo(' + u32(P.lens.w)')}, gid.y + P.rowStart);
  if (px.x >= P.size.x || px.y >= P.size.y || gid.y >= P.rowCount) { return; }
  let id = px.y * P.size.x + px.x;
  pixSeed = hash(id ^ hash(P.seed));
${photo(`  // (where two parts of a picture overlap both of them see the very same rays: no seam)
  if ((P.flags & F_FINE) != 0u) { pixSeed = hash(((px.y + u32(P.c1)) * u32(P.c2) + px.x + u32(P.c0)) ^ hash(P.seed)); }
`)}  var sum = vec4f(0.0); var sA = vec4f(0.0); var sN = vec4f(0.0);
  for (var k = 0u; k < P.spp; k++) {
    sampleIx = P.sampleStart + k; dim = 0u;
    let j = rand2();
    let xy = P.view.xy + (vec2f(px) + 0.5 + vec2f(tent(j.x), tent(j.y))) / vec2f(P.size) * P.view.zw;
    var o = vec3f(xy, P.farZ); var d = vec3f(0.0, 0.0, -1.0);
    if (P.tilted > 0.5) {
      let q = (xy - P.view.xy) / P.view.zw * 2.0 - 1.0;
      o = P.eye; d = normalize(P.camFwd + P.camRight * q.x + P.camDown * q.y);${photo(PHOTO_CAMERA)}
    } else if (P.camHeight > 0.0) { o = vec3f(P.view.xy + P.view.zw * 0.5, P.camHeight); d = normalize(vec3f(xy, 0.0) - o); }
    var thr = vec3f(1.0); var L = vec3f(0.0); var pdfPrev = 0.0;/*?leaf*/ leafNo = 0.0; leafR = mat3x3f(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0); leafT = vec3f(0.0);/*!*/
    var away = vec3f(0.0);       // how far a mirror seen from the camera above the card looks past straight up
${photo('    var met = vec4f(0.0);   // what the camera sees here, in the world (w: there is something)\n')}    var soft = false;            // a photo print: its broad reflection takes in less of a bright window than a mirror would
    var mirrored = vec3f(0.0);   // share of the ray that left a sharp reflection: it sees the room as a mirror does
    for (var b = 0u; b <= P.bounces; b++) {
      var h = Hit(0.0, NONE, 0.0, 0.0);
${photo(BODY_START)}      var paint = vec3f(-1.0);/*?leaf*/ var oW = outPos(o); var dW = outDir(d);   // (the search goes on in the world; what it finds is looked at as the page lies flat)/*!*/
      for (var f = 0u; f < ${MOST_FILMS}u; f++) {
        // the same ray again, from here on: no new start, so nothing that touches the film can be missed
        // (one place that searches, not three: the driver copies the search into each, and compiling takes seconds)
        h = traceRay(o/*?leaf*/W/*!*/, d/*?leaf*/W/*!*/, h.t, 1e29, false, h.tri); if (h.tri == NONE) { break; }
        let F = tris[h.tri];/*?leaf*/ if (enterLeaf(F.mat & MAT_IX)) { o = inPos(oW); d = inDir(dW); }/*!*/ if ((F.mat & FILM) == 0u) { break; }
${photo(CLEAR_MEET)}        let c = filmAt(h.tri, h.u, h.v); let clear = 1.0 - c.a; let big = max(c.r, max(c.g, c.b));
        let body = &scn.mats[F.mat & MAT_IX];
/*?solid*/        if ((*body).relief.x > 1.5) {
          // flakes in gel: a flake or the gel's shine, or the card between them
          let A = attrs[h.tri]; let w = 1.0 - h.u - h.v; let n = normalize(/*?leaf*/inDir(/*!*/A.n0 * w + A.n1 * h.u + A.n2 * h.v/*?leaf*/)/*!*/);
          if (n.z < 0.0) { thr *= clear; }
          else {
            let k = gelAt(*body, o + d * h.t, vec2f(A.u0, A.v0) * w + vec2f(A.u1, A.v1) * h.u + vec2f(A.u2, A.v2) * h.v, n, -d);
            let shine = schlick(vec3f(GEL_SHEEN), clamp(-dot(n, d), 0.0, 1.0)).x;
            let q = select(clamp(k.cover + shine, 0.2, 1.0), 1.0, f > 14u || k.cover > 0.99);
            if (rand2().x < q) { thr /= q; paint = (*body).color * k.cover * mix(${GG.between}, 1.0, k.mirror) * GEL_DEEP; break; }
            // (gel 2, relief.x 3: clear where no flake is)
            thr *= (1.0 - k.cover) * (1.0 - shine) * mix(vec3f(1.0), select((*body).color, (*body).color / max(max((*body).color.x, max((*body).color.y, (*body).color.z)), 1e-3), (*body).relief.x > 2.5), select(GEL_TINT, ${GG.gelTint}, (*body).relief.x > 2.5)) / (1.0 - q);
          }
        }
        else/*!*/ if ((*body).relief.x > 0.5) { thr *= mix(clear, 1.0, (*body).relief.z); }
/*?solid*/        else if ((*body).relief.y > 0.0) {
          // see-through solid: its faint own colour and the shine of its skin, or what lies below. From below it only dims
          let k = clearAt(h.tri, h.u, h.v);
          if (k.n.z < 0.0) { thr *= clear; }
          else {
            let F0 = (*body).f0; let shine = schlick(vec3f(F0), clamp(-dot(k.n, d), 0.0, 1.0)).x;
            let q = select(clamp(c.a + 4.0 * shine, 0.2, 0.8), 1.0, f > 14u);
            if (rand2().x < q) { thr /= q; paint = k.own; break; }
            thr *= k.T * (1.0 - shine) / (1.0 - q);
          }
        }
/*!*/        else {
          // the paint and the shine of the film, or what lies below
          var shine = 0.0;
          if (b == 0u && (*body).fleck.y > 0.5) {
            let A = attrs[h.tri]; let w = 1.0 - h.u - h.v;
            let k = skinAt(*body, (vec2f(A.u0, A.v0) * w + vec2f(A.u1, A.v1) * h.u + vec2f(A.u2, A.v2) * h.v - (*body).fibre.xy) / (*body).fibre.zw, normalize(/*?leaf*/inDir(/*!*/A.n0 * w + A.n1 * h.u + A.n2 * h.v/*?leaf*/)/*!*/));
            shine = schlick(vec3f(k.f0), clamp(-dot(k.n, d), 0.0, 1.0)).x;
          }
          let want = big + 4.0 * shine;
          let q = select(want / max(1e-6, want + 0.8 * clear), 1.0, clear < 0.004 || f > 14u);
          var hit = q >= 1.0;
          if (q > 0.0 && q < 1.0) { hit = rand2().x < q; }
          if (hit) { let over = max(1.0, big / 0.97); thr *= over / q; paint = c.rgb / over${photo(' * (*body).color')}; break; }
          thr *= clear * (1.0 - shine) / (1.0 - q);
        }
      }
${photo('      // (the point and not how far it is: a ray that goes through clear glue starts anew from there, and its way is counted from there)\n      if (b == 0u && h.tri != NONE) { met = vec4f(o/*?leaf*/W/*!*/ + d/*?leaf*/W/*!*/ * h.t, 1.0); }\n')}      if (b > 0u) {
        let l = lampHit(o/*?leaf*/W/*!*/, d/*?leaf*/W/*!*/, h.t${photo(', pdfPrev')});
        if (l.w > 0.0) { let w = pdfPrev * pdfPrev / (pdfPrev * pdfPrev + l.w * l.w); L += min(thr * l.rgb * w, vec3f(P.clampL)); }
        if (l.w > 0.0) { break; }
      }
      if (h.tri == NONE) {
        var sky = envL(d);
        if (mirrored.x + mirrored.y + mirrored.z > 0.0) { var r = roomL(normalize(d + away)); if (soft) { r *= /*SOFT_A*/ 1.22 / (1.0 + r / /*SOFT_B*/ 30.0); } sky = mix(sky, r, mirrored); }
        ${photo('sky = skyL(d/*?leaf*/W/*!*/); if (b > 0u) { let ps = skyPdf(d/*?leaf*/W/*!*/); sky *= pdfPrev * pdfPrev / (pdfPrev * pdfPrev + ps * ps); if (gleamPrint) { sky *= 1.0 - gleam; }/*?mirror*/ if (gleamFoil) { sky *= 1.0 - gleam; }/*!*/ sky += gleam * gleamL(o/*?leaf*/W/*!*/, d/*?leaf*/W/*!*/); }')}
        ${plain(`if (b == 0u && P.tilted > 0.5) { sky = ${ROUND_IT} / P.exposure; }`)}
        L += min(thr * sky, vec3f(P.clampL)); if (b == 0u) { sA += vec4f(1.0, 1.0, 1.0, -1000.0); } break; }
      let T = tris[h.tri]; let A = attrs[h.tri]; var m = scn.mats[T.mat & MAT_IX];
      if (paint.x >= 0.0) { m.color = paint; m.layer = -1; }
      let w0 = 1.0 - h.u - h.v;
      ${v} p = /*?leaf*/inPos(/*!*/T.v0 + T.e1 * h.u + T.e2 * h.v/*?leaf*/)/*!*/;
      let nOut = normalize(/*?leaf*/inDir(/*!*/A.n0 * w0 + A.n1 * h.u + A.n2 * h.v/*?leaf*/)/*!*/);
      ${v} ng = normalize(/*?leaf*/inDir(/*!*/cross(T.e1, T.e2)/*?leaf*/)/*!*/);   // outward: upload turns every triangle the right way round
      let uv = vec2f(A.u0, A.v0) * w0 + vec2f(A.u1, A.v1) * h.u + vec2f(A.u2, A.v2) * h.v;
      let wo = -d; let look = surfaceAt(m, p, uv, nOut, ng, wo, b, h.t);
      ${v} s = look.s; let ns = s.n; ${v} col = look.col;
      if (b == 0u && P.tilted < 0.5 && P.c2 > 0.0) { away = vec3f((p.xy - vec2f(P.c0, P.c1)) / P.c2 * select(1.0, /*PRINT_CURL*/ 1.12, m.extra.w > 0.0), 0.0); soft = m.extra.w > 0.0; }
      ${plain(FADES)}
      if (b == 0u) { sA += vec4f(col * thr${photo(' / fair')}, p.z/*?leaf*/ + 100.0 * leafNo/*!*/); sN += vec4f(ns, 0.0); }

      ${v} up = p - ng * min(P.sink, m.thickness * 0.5); ${v} down = p - ng * (m.thickness * 0.5);
${photo(BODY_STEP)}
${photo(PHOTO_SHADES)}      if (P.lightCount > 0u) {
        let c = rand2(); let u = rand2();
        let pick = pickLight(c.x); let Lt = /*?leaf*/lampIn(/*!*/scn.lights[u32(pick.x)]/*?leaf*/)/*!*/;
        var target_ = vec3f(0.0); var gain = vec3f(0.0); var far = 1e29; var area = false;
        if (Lt.kind < 0.5) {
          target_ = Lt.center + Lt.u * (2.0 * u.x - 1.0) + Lt.v * (2.0 * u.y - 1.0); area = true;
        } else {
          var dc = Lt.dir; var flat_ = 1.0;
          if (Lt.kind < 1.5) {
            let q = Lt.center - p; let q2 = dot(q, q); dc = q / sqrt(q2);
            flat_ = pow(max(1e-3, /*?leaf*/outDir(/*!*/dc/*?leaf*/)/*!*/.z) / Lt.v.y * Lt.u.y / (q2 + Lt.u.z), Lt.v.x);
          }
          let r = Lt.u.x * sqrt(u.x); let a = 2.0 * PI * u.y;
          let disc = basis(dc) * vec3f(r * cos(a), r * sin(a), 0.0);
          target_ = select(p + (dc + disc) * 1e5, Lt.center + disc, Lt.kind < 1.5);
          gain = Lt.rad * (PI * flat_ / max(0.05, /*?leaf*/outDir(/*!*/dc/*?leaf*/)/*!*/.z) / pick.y);
        }
        let org = select(down, up, dot(target_ - p, ng) > 0.0);
        let dv = target_ - org; let r2 = dot(dv, dv); let r = sqrt(r2); let wi = dv / r;
        var pb = 0.0;
        var f = evalSurf(s, wo, wi, &pb);
        // (the room picture has the lamps in it: a sharp reflection finds them by itself. A glossy print in a photo, told by its all-coat mirror,
        // shows only the one soft shape drawn for it in matter/: the lamp itself in it, hundreds of times as bright as the card, was a hard patch)
        if (((P.flags & F_ROOM) != 0u && !area) || (m.extra.w > 0.0 && m.coat.x < 0.01${photo(' && Lt.p1 >= 0.0')})) { f = max(vec3f(0.0), f - gMirror); }
        if (area) {
          let cl = -dot(wi, Lt.dir);
          if (cl > 0.0) { let pl = pick.y * r2 / (Lt.area * cl); gain = Lt.rad * (pl / (pl * pl + pb * pb))${photo(' * max(vec3f(0.0), glow(Lt.p1, 2.0 * u.x - 1.0, 2.0 * u.y - 1.0)) * beamed(Lt.p2, cl)')}; }
        }
        if (max(f.x, max(f.y, f.z)) > 0.0 && gain.x + gain.y + gain.z > 0.0) {
          ${quality === 'photo' ? PHOTO_LAMP : 'if (traceRay(org, wi, 0.0, r * 0.99999, true, NONE).tri == NONE) { L += min(thr * f * gain * open, vec3f(P.clampL)); }'}
        }
      }
${photo(PHOTO_SKY)}
      if (b == P.bounces) { break; }
      ${v} wi = sampleSurf(s, wo);
      var pb = 0.0; let f = evalSurf(s, wo, wi, &pb);
      if (pb <= 1e-8) { break; }
      thr *= f / pb; pdfPrev = pb;
      mirrored = vec3f(0.0);
      if ((P.flags & F_ROOM) != 0u) { mirrored = min(vec3f(1.0), gMirror / max(f, vec3f(1e-9))); }
${photo(BODY_BOUNCE)}      if (b >= 2u) { let q = clamp(max(thr.x, max(thr.y, thr.z)), 0.05, 1.0); if (rand2().x >= q) { break; } thr /= q; }
      o = select(down, up, dot(wi, ng) > 0.0); d = wi;
    }
    L *= P.exposure;
${photo('    if (met.w > 0.0) { L *= handShade(met.xyz); }\n')}    if (!(L.x + L.y + L.z < 1e6)) { L = vec3f(0.0); }
    let y = dot(L, vec3f(0.2126, 0.7152, 0.0722));
    ${photo('sN.w += 1.0; ')}sum += vec4f(L, y * y);
  }
  if (P.sampleStart == 0u) { acc[id] = sum; aux[id * 2u] = sA; aux[id * 2u + 1u] = sN; }
  else { acc[id] += sum; aux[id * 2u] += sA; aux[id * 2u + 1u] += sN; }
}
`, quality === 'photo' ? needs : LIVE_NEEDS);
}

/**
 * The shade of whoever takes the photo (photo/person/cast.ts, the same sums): 1 where nothing is between `p` and their soft light, less where hand or phone is.
 * scn.hand: (way to the light, half its width as a tangent), (the share of each colour that is gone, how many capsules), the phone (middle, corner radius;
 * side, half width; side, half height), the same two as the first two for a second light (nothing where there is one), then two fours a capsule (end, radius).
 */
const HAND_WGSL = /* wgsl */ `
fn handHit(p: vec3f, light: vec4f, u: vec2f, count: u32) -> bool {
  let r = light.w * sqrt(u.x); let a = 6.2831853 * u.y;
  let d = normalize(light.xyz + basis(light.xyz) * vec3f(r * cos(a), r * sin(a), 0.0));
  var hit = false;
  let c = scn.hand[2]; let x = scn.hand[3]; let y = scn.hand[4];
  let n = cross(x.xyz, y.xyz); let down = dot(d, n);
  if (abs(down) > 1e-6) {
    let t = dot(c.xyz - p, n) / down;
    let q = p + d * t - c.xyz; let e = vec2f(abs(dot(q, x.xyz)) - (x.w - c.w), abs(dot(q, y.xyz)) - (y.w - c.w));
    hit = t > 0.0 && length(max(e, vec2f(0.0))) <= c.w && max(e.x, e.y) <= c.w;
  }
  for (var i = 0u; i < ${HAND_CAPSULES}u; i++) {
    if (i >= count || hit) { break; }
    let from_ = scn.hand[7u + 2u * i]; let to = scn.hand[8u + 2u * i];
    let along = to.xyz - from_.xyz; let w = p - from_.xyz;
    let B = dot(along, d); let D = dot(d, w);
    let s = clamp((dot(along, w) - B * D) / max(1e-6, dot(along, along) - B * B), 0.0, 1.0); let t = max(0.0, s * B - D);
    let q = w + d * t - along * s; let rad = mix(from_.w, to.w, s);
    hit = t > 0.0 && dot(q, q) < rad * rad;
  }
  return hit;
}
fn handShade(p: vec3f) -> vec3f {
  let count = u32(scn.hand[1].w);
  if (count == 0u) { return vec3f(1.0); }
  let u = rand2();
  var left = select(vec3f(1.0), 1.0 - scn.hand[1].xyz, handHit(p, scn.hand[0], u, count));
  if (scn.hand[6].y > 0.0 && handHit(p, scn.hand[5], u, count)) { left *= 1.0 - scn.hand[6].xyz; }
  return left;
}
`;

/**
 * Edge-stopping a-trous wavelet filter (the spatial half of SVGF, Schied 2017) on light divided by paper colour, so
 * print stays sharp. It smooths only as far as the measured noise of the pixel allows: a finished image passes through.
 * `shine`: for a scene with something dark that is varnished. White shine divided by a nearly black colour, smoothed and multiplied by it again
 * would come out in stripes of pink and cyan, so there a colourless share is added to what it is divided by.
 */
export const denoiseWgsl = (quality: Quality, shine = false): string => {
  // (a photo that is stopped in the middle of a pass has one more in its upper part: every dot knows how many it has)
  const count = (i: string): string => (quality === 'photo' ? `aux[${i} * 2u + 1u].w` : 'D0.samples');
  // (how light a dot is, against the noise. The noise is known as it is seen, on the colour of the paper; in a shot the light is weighed the same way. Light alone is the colour divided by the
  // paper's: on red card, green by next to nothing, and every small gleam counted as something that is there and stayed, a bright dot)
  const EYE = 'vec3f(0.2126, 0.7152, 0.0722)', light = (v: string): string => (quality === 'photo' ? `dot(${v}.rgb, eye)` : `lum(${v}.rgb)`);
  return /* wgsl */ `
struct D { size: vec2u, step: u32, samples: f32, first: u32, sigmaL: f32, zMm: f32, last: u32${quality === 'photo' ? ', top: u32, wide: u32, p1: u32, p2: u32' : ''} };
@group(0) @binding(0) var<uniform> D0: D;
@group(0) @binding(1) var<storage, read> acc: array<vec4f>;
@group(0) @binding(2) var<storage, read> aux: array<vec4f>;
@group(0) @binding(3) var<storage, read> src: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> dst: array<vec4f>;
fn alb(i: u32) -> vec3f { return max(aux[i * 2u].rgb / ${count('i')}, vec3f(0.02)); }
${shine ? 'fn seen(i: u32) -> vec3f { let a = alb(i); return a + 0.15 * (1.0 - smoothstep(0.03, 0.3, max(a.x, max(a.y, a.z)))); }\n' : ''}fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
${quality === 'photo' ? `fn eyeOf(k: u32) -> vec3f { let own = ${shine ? 'seen' : 'alb'}(k); return select(${EYE}, ${EYE} * own / lum(own), D0.wide == 1u); }\n` : ''}fn load(i: u32) -> vec4f {
  if (D0.first == 0u) { return src[i]; }
  let c = acc[i].rgb / ${count('i')}; let y = lum(c);
  let a = ${shine ? 'seen' : 'alb'}(i); let la = lum(a);
  return vec4f(c / a, max(0.0, acc[i].w / ${count('i')} - y * y) / max(1.0, ${count('i')} - 1.0) / (la * la));
}
${quality === 'photo' ? SLOPE_WGSL(count('k')) : ''}@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) ${quality === 'photo' ? 'gid: vec3u) {\n  let g = vec3u(gid.x, gid.y + D0.top, 0u);' : 'g: vec3u) {'}
  if (g.x >= D0.size.x || g.y >= D0.size.y) { return; }
  let i = g.y * D0.size.x + g.x; let c = load(i);
  let n = normalize(aux[i * 2u + 1u].xyz + vec3f(0.0, 0.0, 1e-6)); let z = ${quality === 'photo' ? 'steady(vec2i(g.xy), ' : '('}aux[i * 2u].w / ${count('i')});
${quality === 'photo' ? '  let gz = slopeAt(vec2i(g.xy), z);\n' : ''}  // the variance estimate is noisy itself: average it over 3 x 3 first
  var vs = 0.0; var vw = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let q = vec2i(g.xy) + vec2i(x, y); if (any(q < vec2i(0)) || any(q >= vec2i(D0.size))) { continue; }
    let w = f32((2 - abs(x)) * (2 - abs(y))); vs += w * load(u32(q.y) * D0.size.x + u32(q.x)).w; vw += w;
  } }
  let sl = D0.sigmaL * sqrt(vs / vw) + 1e-5;${quality === 'photo' ? ` let eye = eyeOf(i);` : ''} let l0 = ${light('c')};
  var sum = vec4f(0.0); var ws = 0.0;
${quality === 'photo' ? RELIEF_SUMS : ''}  var K = array<f32, 3>(0.375, 0.25, 0.0625);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let q = vec2i(g.xy) + vec2i(x, y) * i32(D0.step); if (any(q < vec2i(0)) || any(q >= vec2i(D0.size))) { continue; }
    let k = u32(q.y) * D0.size.x + u32(q.x); let s = load(k);
    let nq = normalize(aux[k * 2u + 1u].xyz + vec3f(0.0, 0.0, 1e-6)); let zq = aux[k * 2u].w / ${count('k')};
    ${quality === 'photo' ? 'var' : 'let'} w = K[abs(x)] * K[abs(y)] * exp(-abs(${light('s')} - l0) / sl - abs(zq - z) / ${quality === 'photo' ? '(D0.zMm + abs(dot(gz, vec2f(q - vec2i(g.xy)))))' : 'D0.zMm'}) * pow(max(0.0, dot(n, nq)), 64.0);
${quality === 'photo' ? COLOUR_EDGE + RELIEF_TAP : ''}    sum += vec4f(s.rgb * w, s.w * w * w); ws += w;
  } }
  var r = vec4f(sum.rgb / ws, sum.w / (ws * ws));
${quality === 'photo' ? `  if (D0.wide == 0u) ${RELIEF_FIT.trimStart()}  else ${WIDE_FIT}  // (a dot that is like none around it, not even like its own height once that was put right: the rim of a hole in thin tape. It stays as it is; divided by nothing it was
  // lost, and each pass spread the loss: a black star of dots)
  r = select(r, c, ws < 1e-16);
` : ''}  if (D0.last != 0u) { r = vec4f(r.rgb * ${shine ? 'seen' : 'alb'}(i), 1.0); }
  dst[i] = r;
}
`;
};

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
