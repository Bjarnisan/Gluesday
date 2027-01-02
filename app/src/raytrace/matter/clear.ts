/**
 * WGSL of what lies on paper and lets light through (photo quality): glue, dried or wet, and tape.
 *
 * A ray that meets it is mirrored by its skin, or goes in, bent, and is tinted by the way it has inside. Scattering stuff in it (milk, crepe
 * paper, print) may send it back before it reaches the paper. Light that comes out of the paper below meets the skin from inside, and more
 * than half of it is thrown back down: that is why paper under glue looks darker and deeper (body.ts BODY_STEP goes round until it is out).
 * Where a tape does not touch, there is air in between and the paper stays pale.
 */
import { STREW } from '../../three/render/glitterStrew';
import { GLITTER_GLUE as GG } from '../../three/render/markLook';

/** Share of its hue creped paper loses in a photo. (Not where it is burnt: shape/tapeReal.ts browned puts that back.) */
export const CREPE_PALE = 0.3;

export const CLEAR_WGSL = /* wgsl */ `
/** The clear matter over the paper this ray is in. on: 0 none, 1 touching, 2 with air between. film: it is a strip of tape. */
struct Over { on: u32, p: vec3f, n: vec3f, ng: vec3f, deep: f32, ior: f32, eat: vec3f, film: bool, milk: f32, own: vec3f };
var<private> over: Over;
/** What the ray does at the skin: 0 it is not there, 1 it went in, 2 mirrored, 3 scattered back. */
var<private> skinN: vec3f;
var<private> skinA: f32;
var<private> skinHit: u32;
/**
 * For the first skins a pixel meets (a thread of glue, and the glue it lies on): one number spread evenly over its samples decides all that happens there, what is left of it after one
 * choice the next, so that mirror, milk and bed get their true shares at once. (A number for each choice left clear tape grainy: the shares
 * are in the colour the noise filter puts back at the end, so it cannot take that noise out.)
 */
var<private> even: f32;
/** What the choice between mirror and bed at that skin weighed: no colour of the card, so it is kept out of what the noise filter puts back. (At a grazing look, on the far
 *  rim of glue, it runs from 0.2 to 1.2 from sample to sample: a dotted line.) */
var<private> fair: f32;
fn chance(p: f32) -> bool {
  if (even < 0.0) { return walkRand() < p; }
  let yes = even < p; even = clamp(select((even - p) / max(1e-6, 1.0 - p), even / max(1e-6, p), yes), 0.0, 0.999999); return yes;
}
fn fresnel(c: f32, eta: f32) -> f32 {   // eta: index of the side the ray is on over that of the other
  let s2 = eta * eta * (1.0 - c * c); if (s2 >= 1.0) { return 1.0; }
  let t = sqrt(1.0 - s2); let a = (eta * c - t) / (eta * c + t); let b = (c - eta * t) / (c + eta * t); return 0.5 * (a * a + b * b);
}
/**
 * Creped paper: fine wavy ridges across the strip, everywhere, 2 to 3 mm long, that run into each other. p: mm, x along the strip. Height,
 * about 0..1. (Single folds on a flat strip looked like brown marks: only their steep sides were seen.)
 */
fn crinkle(p: vec2f) -> f32 {
  let x = p.x + 0.5 * (vnoise(p * vec2f(0.3, 0.55) + 11.0) + 0.3 * vnoise(p * vec2f(0.8, 1.3) + 47.0)); var z = 0.0;
  for (var k = 0; k < 6; k++) {
    let j = k / 2; let t = vec3f(0.1, -0.14, 0.03)[j]; let r = vec2f(x + t * p.y, p.y - t * x) / vec2f(vec3f(0.3, 0.21, 0.45)[j], vec3f(1.5, 1.0, 2.6)[j]);
    let c = floor(r.x) + f32(k & 1); let f = smoothstep(0.0, 1.0, fract(r.x));   // (every column starts somewhere else, or they would stand in rows)
    let y = r.y + 97.0 * hash4(vec2f(c, 7.0 + f32(j))).x; let i = floor(y); let g = smoothstep(0.0, 1.0, fract(y));
    z += vec3f(0.5, 0.3, 0.2)[j] * select(1.0 - f, f, (k & 1) == 1) * mix(hash4(vec2f(c, i)).y, hash4(vec2f(c, i + 1.0)).y, g);
  }
  return z;
}
/** At p, a little along and a little across. */
fn crepe(p: vec2f, e: f32) -> vec3f {
  var z = vec3f(0.0); let much = CREPE_HIGH * (0.75 + 0.5 * vnoise(p * vec2f(0.22, 0.3) + 71.0));
  for (var k = 0; k < 3; k++) { let q = p + vec2f(select(0.0, e, k == 1), select(0.0, e, k == 2)); z[k] = much * crinkle(q) + 0.004 * vnoise(q * 9.0); }
  return z;
}
/** Card that got wet under glue and dried: slope of its slow waves at a point. */
fn cockle(p: vec2f) -> vec2f {
  let e = 0.1; var h = vec3f(0.0); for (var k = 0; k < 3; k++) { let q = p + vec2f(select(0.0, e, k == 1), select(0.0, e, k == 2)); h[k] = 6.0 * vnoise(q * 0.16 + 21.0) + 1.6 * vnoise(q * 0.42 + 5.0); }
  return (h.yz - h.x) / e;
}
/**
 * A bead of clear glue is a lens. Light for the paper under it is bent at its skin: here it is gathered, there none arrives, most of all along
 * the outline on the side of the lamp. (Video of glue on brown card, reference 06b: the light inside a drop lies on the side away from the
 * lamp, and its outline is a thin line, bright on one side, dark on the other.) The skin near the point is taken for a curved patch: its height,
 * slope and bend come from the triangle the eye looked through.
 */
const LENS_ROUND = 0.5;   // of the light, what comes to the paper by other ways: thrown back and forth in the bead, or turned by its haze. (Real beads are 0.53 to 0.58 of the paper at their darkest, reference 06b)
const LENS_WALL = 0.65;   // a cut that stands in glue: light comes down to it steeply, never level, so it gets less of it than a dry one
/** Where a body of glue begins: hot glue at its very foot, dried glue a little inside, where it is thick enough to be seen. deep, rim: mm thick and mm from its outline. */
fn drawn(deep: f32, rim: f32, wall: f32) -> bool { return deep > select(0.008, 0.003, wall > 0.0) && rim > select(0.07, 0.0, wall > 0.0); }
struct Lens { on: bool, at: vec2f, deep: f32, slope: vec2f, bend: vec3f, skin: bool };   // bend: xx, yy, xy, per mm. skin: ask the mesh instead (skinLight)
var<private> lens: Lens;
fn lensFrom(T: Tri, A: Attr, at: vec3f, n: vec3f, deep: f32) -> Lens {
  let a = /*?leaf*/inDir(/*!*/T.e1/*?leaf*/)/*!*/.xy; let b = /*?leaf*/inDir(/*!*/T.e2/*?leaf*/)/*!*/.xy; let det = a.x * b.y - a.y * b.x; var bend = vec3f(0.0);
  let n0 = /*?leaf*/inDir(/*!*/A.n0/*?leaf*/)/*!*/; let n1 = /*?leaf*/inDir(/*!*/A.n1/*?leaf*/)/*!*/; let n2 = /*?leaf*/inDir(/*!*/A.n2/*?leaf*/)/*!*/;
  if (abs(det) > 1e-7) {
    let g0 = -n0.xy / max(n0.z, 0.3); let ga = -n1.xy / max(n1.z, 0.3) - g0; let gb = -n2.xy / max(n2.z, 0.3) - g0;
    let dx = (ga * b.y - gb * a.y) / det; let dy = (gb * a.x - ga * b.x) / det;
    bend = clamp(vec3f(dx.x, dy.y, 0.5 * (dx.y + dy.x)), vec3f(-1.5), vec3f(1.5));
  }
  return Lens(true, at.xy, deep, -n.xy / max(n.z, 0.3), bend, false);
}
fn lensHeight(x: vec2f) -> f32 { return lens.deep + dot(lens.slope, x) + 0.5 * (lens.bend.x * x.x * x.x + lens.bend.y * x.y * x.y) + lens.bend.z * x.x * x.y; }
fn lensNormal(x: vec2f) -> vec3f { return normalize(vec3f(-lens.slope - vec2f(lens.bend.x * x.x + lens.bend.z * x.y, lens.bend.z * x.x + lens.bend.y * x.y), 1.0)); }
/** Where light towards w lands on the paper when it meets the skin at x (both from lens.at). */
fn lensLands(x: vec2f, w: vec3f) -> vec2f {
  let n = lensNormal(x); let c = max(0.02, dot(w, n)); let e = 1.0 / 1.49; let t = -e * w + (e * c - sqrt(1.0 - e * e * (1.0 - c * c))) * n;
  return x + max(0.0, lensHeight(x)) * t.xy / max(0.25, -t.z);
}
/** How much more (or less) light from w the paper at p gets than it would lying bare. */
fn lensLight(p: vec3f, w: vec3f) -> f32 {
  if (w.z < 0.02) { return 0.0; }
  let to = p.xy - lens.at; var x = to; let e = 0.02; var J = vec4f(1.0, 0.0, 0.0, 1.0); var miss = vec2f(0.0);
  for (var i = 0; i < 5; i++) {
    var f: array<vec2f, 3>; for (var k = 0; k < 3; k++) { f[k] = lensLands(x + vec2f(select(0.0, e, k == 1), select(0.0, e, k == 2)), w); }
    J = vec4f(f[1] - f[0], f[2] - f[0]) / e; miss = to - f[0]; let det = J.x * J.w - J.z * J.y; let d = select(det, select(-0.25, 0.25, det >= 0.0), abs(det) < 0.25);
    var go = vec2f(J.w * miss.x - J.z * miss.y, J.x * miss.y - J.y * miss.x) / d; let far = length(go); if (far > 0.6) { go *= 0.6 / far; }
    if (i < 4) { x += go; }
  }
  let n = lensNormal(x); let c = dot(w, n); if (c <= 0.0) { return 0.0; }
  // (no skin there: it would have to come through the paper beside the glue)
  let there = smoothstep(-0.03, 0.0, lensHeight(x)) * (1.0 - smoothstep(0.05, 0.25, length(miss)));
  let gather = 1.0 / max(0.3, abs(J.x * J.w - J.z * J.y));
  return mix(min(5.0, there * (1.0 - fresnel(c, 1.0 / 1.49)) / 0.96 * c / (n.z * w.z) * gather), 1.0, LENS_ROUND);
}
/**
 * New glue (table.ts glue-hot-set): the same with its real skin instead of one patch taken for all of it. The patch was the bend of the one small
 * triangle the eye looked through: carried on for a millimetre it ended the glue where there was plenty, and the paper under a bead lay in a flat
 * dark band with a ragged edge that broke off at every triangle. Here the mesh is asked where its skin stands and how it leans.
 */
const SKIN_HIGH = 9.0;   // mm over the bed: no glue is higher
const SKIN_ROUND = 0.5;   // as LENS_ROUND, beside what the room sends through it, which is counted by itself
/** Its skin straight above x: normal, and height over z; height -1: there is none. */
fn skinAbove(x: vec2f, z: f32) -> vec4f {
  let from_ = /*?leaf*/outPos(/*!*/vec3f(x, z + SKIN_HIGH)/*?leaf*/)/*!*/; let to_ = /*?leaf*/outDir(/*!*/vec3f(0.0, 0.0, -1.0)/*?leaf*/)/*!*/; var h = Hit(0.0, NONE, 0.0, 0.0);
  for (var i = 0; i < 10; i++) {
    h = traceRay(from_, to_, h.t, SKIN_HIGH, false, h.tri); if (h.tri == NONE) { break; }
    let T = tris[h.tri]; if ((T.mat & FILM) == 0u) { break; }
    let M = &matter[T.mat & MAT_IX]; if ((*M).kind != 2.0 || (*M).sd < 0.5) { continue; }
    let A = attrs[h.tri]; let n = normalize(/*?leaf*/inDir(/*!*/A.n0 * (1.0 - h.u - h.v) + A.n1 * h.u + A.n2 * h.v/*?leaf*/)/*!*/); if (n.z > 0.02) { return vec4f(n, SKIN_HIGH - h.t); }
  }
  return vec4f(0.0, 0.0, 1.0, -1.0);
}
/** How its slope changes on the way along a direction, per mm. */
fn skinBend(T: Tri, A: Attr, to: vec2f) -> vec2f {
  let a = /*?leaf*/inDir(/*!*/T.e1/*?leaf*/)/*!*/.xy; let b = /*?leaf*/inDir(/*!*/T.e2/*?leaf*/)/*!*/.xy; let det = a.x * b.y - a.y * b.x; if (abs(det) < 1e-7) { return vec2f(0.0); }
  let n0 = /*?leaf*/inDir(/*!*/A.n0/*?leaf*/)/*!*/; let n1 = /*?leaf*/inDir(/*!*/A.n1/*?leaf*/)/*!*/; let n2 = /*?leaf*/inDir(/*!*/A.n2/*?leaf*/)/*!*/;
  let g0 = -n0.xy / max(n0.z, 0.3); return ((-n1.xy / max(n1.z, 0.3) - g0) * (to.x * b.y - to.y * b.x) + (-n2.xy / max(n2.z, 0.3) - g0) * (a.x * to.y - a.y * to.x)) / det;
}
fn skinLight(p: vec3f, w: vec3f) -> f32 {
  if (w.z < 0.02) { return SKIN_ROUND; }
  let e1 = 1.0 / 1.49; let e = 0.15; var J = vec4f(1.0, 0.0, 0.0, 1.0); var miss = vec2f(0.0); var S = vec4f(0.0, 0.0, 1.0, -1.0);
  // (from where it would come in through a level skin as high as the glue is here)
  let over_ = skinAbove(p.xy, p.z); var caught = 0.0; if (footAt < 1e2) { caught = skinCaught(over_, w) * (0.3 + 0.7 * smoothstep(0.3, 0.7, vnoise(p.xy * 0.4 + 23.0))); }
  let flat_ = w.xy * e1; var x = p.xy + max(0.0, over_.w) * flat_ / sqrt(1.0 - dot(flat_, flat_));
  for (var i = 0; i < 4; i++) {
    var f: array<vec2f, 3>;
    for (var k = 0; k < 3; k++) {
      let q = x + vec2f(select(0.0, e, k == 1), select(0.0, e, k == 2)); let s = skinAbove(q, p.z); if (k == 0) { S = s; }
      let c = max(0.02, dot(w, s.xyz)); let t = -e1 * w + (e1 * c - sqrt(1.0 - e1 * e1 * (1.0 - c * c))) * s.xyz; f[k] = q + max(0.0, s.w) * t.xy / max(0.25, -t.z);
    }
    J = vec4f(f[1] - f[0], f[2] - f[0]) / e; miss = p.xy - f[0]; if (i == 3 || length(miss) < 0.01) { break; }
    let det = J.x * J.w - J.z * J.y; let d = select(det, select(-0.3, 0.3, det >= 0.0), abs(det) < 0.3);
    var go = vec2f(J.w * miss.x - J.z * miss.y, J.x * miss.y - J.y * miss.x) / d; let far = length(go); if (far > 0.7) { go *= 0.7 / far; } x += go;
  }
  let c = dot(w, S.xyz); if (c <= 0.0 || S.w < 0.0) { return SKIN_ROUND + caught; }
  let there = 1.0 - smoothstep(0.08, 0.3, length(miss)); let gather = 1.0 / max(0.3, abs(J.x * J.w - J.z * J.y));
  return mix(min(2.6, there * (1.0 - fresnel(c, e1)) / 0.96 * c / (S.z * w.z) * gather), 1.0, SKIN_ROUND) + caught;
}
/**
 * Where glue ends on paper (table.ts glue-hot-foot). Measured on photos and video of set hot glue on kraft, chipboard and cardboard (reference 06b): right at its
 * outline the paper is 0.55 to 0.7 of what it is beside it, on a line of about 0.2 mm, broken and uneven; coated board takes nothing in and has hardly any. And on the side
 * away from the lamp a thin bright line lies just inside: light that ran through the bead is thrown down by the skin of its far flank.
 */
const FOOT_DARK = 0.42;
const FOOT_CAUGHT = 1.4;
/** mm from the outline where the ray went in; big: glue with no such rim. */
var<private> footAt: f32 = 1e3;
/** What the soaked fibres at the outline leave of the light. drinks: 0 a coated sheet .. 1 */
fn footTone(p: vec2f, drinks: f32) -> vec3f {
  let wide = 0.09 + 0.09 * drinks * vnoise(p * 0.9 + 41.0); let x = (footAt - 0.55 * wide) / wide; let much = mix(0.45, 1.0, drinks) * (0.55 + 0.6 * vnoise(p * 0.62 + 13.0));
  let soak = drinks * (1.0 - smoothstep(0.12, 0.3 + 0.9 * vnoise(p * 0.8 + 29.0), footAt));
  return (1.0 - FOOT_DARK * much * exp(-x * x)) * mix(vec3f(1.0), vec3f(0.9, 0.86, 0.76), soak);
}
/** Light from w that the far flank throws down on its bed: S, its skin over the point (skinAbove). */
fn skinCaught(S: vec4f, w: vec3f) -> f32 {
  if (S.w < 0.0) { return 0.0; } let far = -dot(normalize(S.xy + vec2f(1e-5)), normalize(w.xy + vec2f(1e-5))); let x = (S.w - 0.36) / 0.15;
  return FOOT_CAUGHT * smoothstep(0.1, 0.8, far) * exp(-x * x) * smoothstep(0.25, 0.6, length(S.xy)) * length(w.xy);
}
/** An upright cut under it: bent at the skin, light comes down steeply, so it only grazes the cut. Lit as a dry one it stood in the glue as a hard white line. */
fn skinWall(w: vec3f) -> f32 { let z = max(w.z, 0.02); return mix(z / (1.49 * sqrt(1.0 - (1.0 - z * z) / 2.22)), 1.0, 0.12); }
const CREPE_HIGH = 0.16;   // mm, the ridges of masking tape
const HOT_FOOT = 0.25;   // mm from the outline over which hot glue's shadow comes to its full strength. ESTIMATE
const HOT_THROWN = 0.7;   // of the light that would go straight on through its steep flank: it goes aside instead, so there is a soft shadow behind it
const HOT_SHADE = 0.9;    // of the lamp's light, taken where new glue is about half a millimetre thick and more (glue-hot-shade)
const HOT_CLEAR = 2.0;    // mm: hot glue thinner than this is clear (video on paper: fibres and specks are seen right through, reference 06b)
const HOT_SET_CLEAR = 1.0;   // mm: glue set cold on its paper (table.ts glue-hot-set) is clear where it is thinner than this, with a light veil where it is thick
const HOT_STREAK = 0.26;     // how far the fine ripples of set glue lean its skin along the bead: slope, its spread
const HOT_RIPPLED = 0.25;    // on this share of it; the rest is smooth and mirrors the lamp sharp
const HOT_WAVES = 0.06;    // slope of the slow waves in its skin
const HOT_HAZE = 0.2;    // per mm: light its haze turns aside on its way through (EVA: some mm from one turn to the next)
const HOT_ASIDE = 0.45;   // how far: slope
const HOT_GLOW = 1.0;     // it is lit from all sides, not only on its skin
// (a thread drawn out of hot glue: it cools at once, its plastic lines up and scatters far more than the thick glue, the more the thinner it was drawn: so a share, not one per mm.
//  Less than the threads of clear glue in reference 06 clear-blobs-strings have: with as much they looked like white cotton on dyed card)
const THREAD_MILK = 0.07;
const THREAD_LINE = 0.45;
const THREAD_ROUGH = 0.06;
const THREAD_PASS = 0.95;   // what a round rod lets through to the eye, the rest goes aside
const LOOSE_GLOW = 0.5;   // share of the light on strewn flakes that goes on from flake to flake
const CLEAR_VEIL = 0.09;
// Glitter tape (TAP-004; one real strip in one photo): how much the flakes lean, the share of their light that comes back from all sides,
// how much lighter that is than their dye, the two ends of the colour family, the share of bare silver ones, and how pale they all are.
const GT_LEAN = 0.36;
const GT_GLOW = 0.66;
const GT_LIFT = 3.6;
const GT_ROUGH = 0.06;
const GT_GREEN = vec3f(0.66, 1.0, 1.02);
const GT_BLUE = vec3f(0.56, 0.93, 1.5);
const GT_BARE = 0.2;
const GT_SILVER = 1.1;
const GT_PALE = 0.02;
const GT_THERE = 0.35;
// (silver since 31 Dec: how much the flakes' light and colour differ, the clumps and their size, mm)
const GS_DARK = 0.7;
const GS_BRIGHT = 2.6;
const GS_TINT = 0.5;
const GS_CLUMP = 0.08;
const GS_CLUMP_MM = 0.8;
// Glitter glue as a clear gel (GlueLayer.laid.gel; seen on black paper in a video of two lines squeezed there): half of a line is under half
// as bright as its brighter parts, because the paper shows between the flakes. So the gel hardly scatters (mm^-1) and its flakes lie thinner.
const GEL_HAZE = 0.12;
const GEL_FEW = 0.06;
const CLEAR_WAVES = 0.04;   // their slope: a tape never lies even, so it shines in patches and is elsewhere hardly there
const TAPE_BUCKLE = 0.03;   // the slow soft buckles of a strip of creped paper: slope
const CREPE_PALE = ${CREPE_PALE};    // share of its hue creped paper loses in a photo: it came out deeper yellow than the colour chosen for it (real tape on newsprint is barely warmer than the paper)
// Crayon and pencil (extra.y 1) lie on the paper as a film a few hundredths of a mm thick: the fibres' slopes show through it almost whole.
const DRY_TOOTH = 0.8;   // the fibres' relief under them (0.24 under wet paint, which levels it)
const DRY_COVER = 0.2;   // share of that slope a full layer of wax still takes away (paint: 0.6)
var<private> sheer: bool;   // the clear body just passed is clear tape
var<private> cockled: f32;   // how much, under the clear body just passed
/** thr is multiplied by what is left. o, d: the ray, changed when it goes in. */
fn meetClear(i: u32, h: Hit, o: ptr<function, vec3f>, d: ptr<function, vec3f>, thr: ptr<function, vec3f>) -> u32 {
  let ix = tris[i].mat & MAT_IX; let M = matter[ix]; let A = attrs[i]; let w = 1.0 - h.u - h.v; let m = &scn.mats[ix];
  let ng = normalize(/*?leaf*/inDir(/*!*/cross(tris[i].e1, tris[i].e2)/*?leaf*/)/*!*/); let nOut = normalize(/*?leaf*/inDir(/*!*/A.n0 * w + A.n1 * h.u + A.n2 * h.v/*?leaf*/)/*!*/);
  let uv = vec2f(A.u0, A.v0) * w + vec2f(A.u1, A.v1) * h.u + vec2f(A.u2, A.v2) * h.v;
  // (for clear matter the row reads: kind, index, milk per mm, roughness; absorption per mm, share that touches; relief, spread, thickness)
  let ior = M.depth; var eat = vec3f(M.relief, M.dye, M.gloss);
/*?wool*/  if (M.kind == 8.0) { return meetWool(ix, h, o, d, thr); }/*!*/
  if (ng.z < 0.0) { return 0u; }   // the underside: light from the paper is dealt with from above
  if ((M.kind == 2.0 || M.kind == 7.0) && dot(*d, ng) > 0.0) { return 0u; }   // (out through the far flank of a bead: it was inside already)
/*?chips*/  if (M.kind == 6.0 && M.free > 0.0) {
    // glitter tape (TAP-004): paper with very fine flakes all over it, in shades of the tape's colour. The painted film says where it is.
    let q = (uv - (*m).fibre.xy) / (*m).fibre.zw;
    if (any(q < vec2f(0.0)) || any(q > vec2f(1.0))) { return 0u; }
    if (textureSampleLevel(atlas, samp, (*m).uv.xy + q * (*m).uv.zw, (*m).layer, 0.0).a < GT_THERE) { return 0u; }
    let mm = (*o + *d * h.t).xy; let k = chipAt(mm, M.sd, 5.3, 3, 1.0, GT_LEAN, NONE, vec2f(0.0), mat2x2f(0.0, 0.0, 0.0, 0.0));
    let id = floor(k.mid * 40.0); let a = hash4(id + 19.0); let e = hash4(id + 83.0);
    // shades of one family: a turquoise runs from green to blue, any other colour only a little to either side of its own hue
        let own = (*m).color; let grey = vec3f(0.57735); let turn = (a.x - 0.5) * 0.3;
        let turned = max(own * cos(turn) + cross(grey, own) * sin(turn) + grey * dot(grey, own) * (1.0 - cos(turn)), vec3f(0.0));
        let cool = smoothstep(0.1, 0.55, (min(own.g, own.b) - own.r) / max(max(own.g, own.b), 1e-3));
        var dye = mix(turned, own * mix(GT_GREEN, GT_BLUE, a.x), cool) * (0.55 + 1.1 * a.y * a.y);
    dye = mix(dye, vec3f(GT_SILVER), step(1.0 - GT_BARE, a.z));
    dye = min(mix(dye, vec3f(dot(dye, vec3f(0.3, 0.55, 0.15))), GT_PALE), vec3f(0.92));
    // Since 31 Dec 2026 (milk 2), a silver or grey tape: the lift below made nearly every flake the same white. Each keeps its own light and its own
    // faint colour, and they lie in clumps (one real strip by lamp: mid grey, single sparks from dark to bright).
    let most = max(own.r, max(own.g, own.b));
    let silver = select(0.0, 1.0 - smoothstep(0.1, 0.3, (most - min(own.r, min(own.g, own.b))) / max(most, 1e-3)), M.free > 1.5);
    if (silver > 0.0) {
      let g = mm / GS_CLUMP_MM; let c = floor(g); let w = smoothstep(vec2f(0.0), vec2f(1.0), g - c);
      let clump = mix(mix(hash4(c + 7.0).x, hash4(c + vec2f(1.0, 0.0) + 7.0).x, w.x), mix(hash4(c + vec2f(0.0, 1.0) + 7.0).x, hash4(c + vec2f(1.0, 1.0) + 7.0).x, w.x), w.y);
      let tint = vec3f(1.0) + GS_TINT * (hash4(id + 131.0).xyz - 0.5);
      let mine = own * tint * (1.0 - GS_CLUMP + 2.0 * GS_CLUMP * clump);
      dye = mix(dye, min(mine * (0.4 + 1.2 * a.y), vec3f(0.92)), silver);
      if (k.on && walkRand() < GT_GLOW) { *thr *= min(mine * (GS_DARK + GS_BRIGHT * e.x * e.x * e.x) * pow(0.7, k.deep), vec3f(0.95)); skinN = normalize(nOut - vec3f(0.5 * k.lean, 0.0)); return 3u; }
      if (k.on) { *thr *= chipMirrors(dye, clamp(dot(normalize(nOut - vec3f(k.lean, 0.0)), -*d), 0.0, 1.0), k.deep); skinN = normalize(nOut - vec3f(k.lean, 0.0)); skinA = GT_ROUGH; return 2u; }
    }
    var bent = normalize(nOut - vec3f(k.lean, 0.0)); if (dot(bent, -*d) < 0.05) { bent = nOut; }
    // (between the flakes and deep among them: the dyed glue, darker)
    if (!k.on) { *thr *= 0.5 * dye; skinN = nOut; return 3u; }
    if (walkRand() < GT_GLOW) { *thr *= min((0.3 + 2.0 * e.x * e.x * e.x) * pow(0.7, k.deep) * dye * GT_LIFT, vec3f(0.95)); skinN = normalize(nOut - vec3f(0.5 * k.lean, 0.0)); return 3u; }
    *thr *= chipMirrors(dye, clamp(dot(bent, -*d), 0.0, 1.0), k.deep); skinN = bent; skinA = GT_ROUGH; return 2u;
  }
  if (M.kind == 6.0) {
    // loose glitter: the app's picture says where it lies and in what colour
    let q = (uv - (*m).fibre.xy) / (*m).fibre.zw; var J = uvPerMm(i); J[0] /= (*m).fibre.zw; J[1] /= (*m).fibre.zw;
    let mm = (*o + *d * h.t).xy; let k = chipAt(mm, M.sd, M.seed + 3.7, 4, 1.0, 0.33, ix, q, J); if (!k.on) { return 0u; }
    let c = textureSampleLevel(atlas, samp, (*m).uv.xy + clamp(q + J * (k.mid - mm), vec2f(0.0), vec2f(1.0)) * (*m).uv.zw, (*m).layer, 0.0);
    var bent = normalize(nOut - vec3f(k.lean, 0.0)); if (dot(bent, -*d) < 0.05) { bent = nOut; }
    // (the picture is painted with its shade in it: a dark flake there is one that mirrors nothing, not one of dark metal)
    var dye = c.rgb / max(c.a, 1e-3); let most = max(dye.x, max(dye.y, dye.z)); dye *= clamp(0.92 / max(most, 0.01), 1.0, 5.0);
    // (strewn flakes lie every way, on top of each other: whichever side the light is, many send it on. With as few as in glue, gold was brown against the light)
    // (each flake gets its own share of that: one lies open, the next in the shade of its neighbours)
    if (walkRand() < LOOSE_GLOW) { *thr *= mix(0.35, 1.0, hash4(floor(k.mid * 40.0)).x) * pow(0.75, k.deep) * min(dye, vec3f(0.92)); skinN = nOut; return 3u; }
    *thr *= chipMirrors(dye, clamp(dot(bent, -*d), 0.0, 1.0), k.deep); skinN = bent; skinA = CHIP_ROUGH; return 2u;
  }/*!*/
  let gel = M.kind == 7.0; let wet = gel && (*m).fibre.w > 0.5; let pure = gel && (*m).fibre.w > 0.1 && (*m).fibre.w < 0.9; let laid = M.kind == 2.0 && M.wall > 0.0 && M.sd > 0.5 && uv.y < 50.0;
  var n = nOut; var alpha = M.mat; var touch_ = M.f0; var skin = 1.0; var deep = M.sd; var milk = 0.0; var own = (*m).color; var there = 1.0; var f0 = 0.04;
  let film = M.kind > 2.5 && !gel; var k0A = 0.0;
  if (!film) {
    // (it ends where it ends: a rim that is there by chance puts noise in the colour the filter gives back, a dotted line round it)
    deep = max(uv.x, 0.0); there = select(0.0, (*m).relief.y, drawn(uv.x, uv.y, M.wall));
    // (the mesh of glitter glue says how far the outline is and how close the flakes lie)
    if (gel) { there = (*m).relief.y * ramp(0.0, 0.1, uv.x); deep = min(0.5 * uv.x, 0.4);
      // (gel 2: almost colourless. Only the hue of the colour dyes it, not its greyness: silver drew a flat grey tube, red was black on blue)
      if ((*m).relief.x > 2.5) { eat = vec3f(0.05) - ${GG.gelHue} * log(max(own / max(max(own.x, max(own.y, own.z)), 1e-3), vec3f(0.03))); touch_ *= 0.8; }
      else { eat -= 1.1 * log(max(own, vec3f(0.03))); } }
    milk = 1.0 - exp(-select(select(M.free, 6.0, wet), select(GEL_HAZE, 0.03, gel && (*m).relief.x > 2.5), pure) * deep);
    // (hot glue: clear where it runs out thin, milky and a little yellow where it is thick. Its milk is lit from all sides, also from the paper below)
    if (!gel && M.wall > 0.0) { milk = 1.0 - exp(-M.free * max(0.0, deep - select(HOT_CLEAR, HOT_SET_CLEAR, M.sd > 0.5))); own = mix(own, select(vec3f(0.97, 0.95, 0.88), vec3f(0.98, 0.94, 0.82), M.sd > 0.5), 0.85); if (uv.y > 50.0) {
      // (a light line along the side of the lamp, wide enough to be seen of a thread as thin as a hair: the lamp in a polished rod is far narrower)
      let p = *o + *d * h.t; var l = vec3f(-0.4, -0.4, 0.8); if (P.lightCount > 0u && scn.lights[0].kind < 0.5) { l = normalize(scn.lights[0].center - p); }
      milk = (THREAD_MILK + max(0.0, uv.y - 99.0) * 0.01 + THREAD_LINE * smoothstep(0.8, 0.97, dot(nOut, normalize(l - *d)))) * mix(0.6, 1.3, ramp(0.25, 0.75, vnoise(p.xy * 0.22 + 31.0))); own = vec3f(0.95, 0.95, 0.93); touch_ = 0.0; } }
    cockled = 0.0; let at = (*o + *d * h.t).xy;
    if (!gel && M.seed > 0.0) {
      // white glue: its skin lies on the waves of the card. Where it is thin it sank in: the fibres stand in it, and it is hardly glossier than they are.
      // It shines where it stayed on top, in patches, and it ends without a line
      let body = ramp(0.03, 0.2, deep) * ramp(0.18, 0.7, 0.65 * vnoise(at * 0.38 + 17.0) + 0.35 * vnoise(at * 1.1)); cockled = M.seed * ramp(0.0, 0.12, deep);
      var F = Matter(); F.mat = 1.0; F.relief = mix(0.16, 0.03, body); F.seed = 3.0;
      n = normalize(n - vec3f(cockled * cockle(at) + matTap(F, at, 0.0).slope, 0.0)); alpha = mix(0.36, M.mat, sqrt(body)); skin = mix(0.15, 1.0, body); touch_ *= ramp(0.0, 0.07, deep);
      // (a dried film, table.ts glue-film: it stayed on top, glossy all over; only its skin follows the waves)
      if (M.sd > 0.5) { n = normalize(nOut - vec3f(cockled * cockle(at), 0.0)); alpha = M.mat; skin = 1.0;
        // (only where it holds on to the paper does it deepen it: at its thick rim, and in uneven patches inside; where it is thin it hardly does)
        touch_ = M.f0 * ramp(0.0, 0.1, deep);
        // (thin in the middle, it is hardly seen: its skin mirrors and its contact deepens only in uneven patches there, and whole at the rim)
        let seen = clamp(ramp(0.14, 0.24, deep) + 1.1 * (vnoise(at * 0.4 + 3.0) - 0.4) + 0.5 * (vnoise(at * 1.3 + 8.0) - 0.5), 0.0, 1.0); skin = mix(0.4, 1.0, seen); touch_ *= seen; }
    } else if (!gel && M.wall > 0.0) {
      // hot glue sets from outside in: a skin that is drawn into slow waves, glossy where it stayed smooth and dull where it was stretched or touched
      let dull = ramp(0.42, 0.66, 0.6 * vnoise(at * 0.33 + 5.0) + 0.4 * vnoise(at * 1.2 + 9.0)); alpha = select(mix(M.mat, 0.045, dull), THREAD_ROUGH, uv.y > 50.0);
      // (slow ones: waves that bend quicker than the bead itself break a mirrored lamp into scraps, and it looked like a scratched patch)
      n = normalize(n - vec3f(select(0.06, HOT_WAVES, laid) * cockle(at * 0.8) + 0.008 * cockle(at * 2.1), 0.0));
    }
  } else {
    let q = (uv - (*m).fibre.xy) / (*m).fibre.zw;
    if (any(q < vec2f(0.0)) || any(q > vec2f(1.0))) { return 0u; }
    let c = textureSampleLevel(atlas, samp, (*m).uv.xy + q * (*m).uv.zw, (*m).layer, 0.0);
    let k = skinAt(*m, q, nOut); // (wax is a few hundredths of a mm high, the app's map draws it taller to be seen; paint, the glossier of the two, stands higher)
    n = normalize(mix(nOut, k.n, select(M.seed, mix(0.7, 0.26, ramp(0.25, 0.7, k.alpha)), M.kind > 4.5))); if (n.z < 0.05) { n = nOut; }
    milk = c.a; own = c.rgb / max(c.a, 1e-3); f0 = k.f0; k0A = k.alpha; there = select(0.0, 1.0, c.a > 0.004 || k.f0 > 0.002);
    // (a tape ends where its side stands, not a texel further on: that was a pale stepped line along it)
    if (M.kind < 3.5 && c.a < (*m).color.x) { return 0u; }
    // (clear tape: the picture's veil stands for its shine too, which is real here; it never lies quite flat, so it mirrors a window in streaks)
    if (M.kind < 3.5 && M.free == 0.0 && M.wall == 0.0) { sheer = true; milk *= CLEAR_VEIL; n = normalize(n - vec3f(CLEAR_WAVES * cockle(0.55 * (*o + *d * h.t).xy), 0.0)); if (n.z < 0.05) { n = nOut; }
      // where it was held, at its ends: the print of a finger in the gum, and dust. And small bubbles anywhere, where it does not touch
      let at = (*o + *d * h.t).xy; let held = 1.0 - ramp(0.02, 0.15, min(q.x, 1.0 - q.x));
      if (held > 0.0) {
        let c0 = 19.0 * floor(at / 19.0) + 6.0; let ridge = smoothstep(-0.2, 0.7, sin(13.0 * (length(at - c0) + 0.5 * vnoise(at * 0.6)))); let print = held * ramp(0.3, 0.6, vnoise(at * 0.23 + 3.0));
        alpha = max(alpha, 0.17 * print * ridge); milk += 0.05 * print * ridge; touch_ *= 1.0 - 0.7 * print * ridge;
        let id = floor(at / 0.8); let k = hash4(id + 7.0); if (k.x < 0.09 * held) { let r = 0.05 + 0.09 * k.y; if (length(at / 0.8 - id - 0.2 - 0.6 * k.zw) * 0.8 < r) { milk = max(milk, 0.55); own = vec3f(0.42, 0.4, 0.37); } }
      }
      let id = floor(at / 3.6); let k = hash4(id + 51.0); if (k.x < 0.16) { let r = 0.18 + 0.45 * k.y * k.y; let v = (at / 3.6 - id - 0.25 - 0.5 * k.zw) * 3.6; let g = length(v * vec2f(1.0, 1.25)) / r; if (g < 1.0) { touch_ = 0.0; n = normalize(n + vec3f(select(0.22 * g, 0.1 * ramp(0.6, 0.9, g), M.pad1 < 0.0) * v / r, 0.0)); } } }
  }
/*?marks*//*?grip*/  var lean = vec2f(0.0);
  if (M.nature.w > 0.5 && film) {
    // (the groove of a pen: the line lies in it, and so does the paper under and beside the line: body.ts)
    let q = (uv - (*m).fibre.xy) / (*m).fibre.zw; let k = textureSampleLevel(atlas, samp, (*m).behindUv.xy + q * (*m).behindUv.zw, i32((*m).fleck.z), 0.0);
    lean = (k.gb / PRESS_LEVEL - 1.0) * PRESS_MOST; if (dot(*d, ng) < 0.0) { pressedIn += lean; }
    n = normalize(nOut - vec3f(lean, 0.0)); if (dot(n, -*d) < 0.05) { n = nOut; }
    f0 = 0.08 * select(k.r, LEAD_SHINE, M.nature.x > 0.5); k0A = max(k.a, 0.02);
  }
  /*!*/  /*?grip*/if (M.nature.x > 0.5 && film) {
    // (writing that catches on its sheet: the skin says how hard the tip bore down, the sheet below how high it stands here: grip.ts)
    let q = (uv - (*m).fibre.xy) / (*m).fibre.zw; let at = (*o + *d * h.t).xy; let on = u32(M.nature.x) - 1u; let its = matter[on];
    let press = textureSampleLevel(atlas, samp, (*m).behindUv.xy + q * (*m).behindUv.zw, i32((*m).fleck.z), 0.0); let high = gripHigh(on, at, M.nature.z);
    var held = gripHeld(M.nature.z, press.r, M.nature.y, high);
    if (M.nature.z > 1.5 && M.nature.w < 0.5 && press.g > 0.0) { held *= gripOnWax(gripHeld(0.0, press.g, M.nature.y, high)); }
    if (M.kind < 4.5) {
      // (ink that soaked in, as below)
      let T = pow(clamp(own * milk / max((*m).color, vec3f(0.02)) + 1.0 - milk, vec3f(0.004), vec3f(1.0)), vec3f(held));
      *thr *= sqrt(T); let gone = -log(T) / (3.2 * M.sd); let p = *o + *d * h.t;
      if (over.on == 0u) { over = Over(2u, p, nOut, ng, M.sd, 1.0, gone, false, 0.0, vec3f(1.0)); }
      else { over.eat = (over.eat * over.deep + gone * M.sd) / (over.deep + M.sd); over.deep += M.sd; }
      return 0u;
    }
    milk *= held; f0 *= min(1.0, 1.4 * held); there = select(0.0, 1.0, milk > 0.003);
    n = normalize(nOut - vec3f((matTap(its, at, 0.0).slope + feltSlope(its, at)) * (1.0 - 0.45 * held) + lean, 0.0)); if (dot(n, -*d) < 0.05) { n = nOut; }
  } else /*!*/if (M.kind > 3.5 && film) {
    // drawn on: the fibres of the paper decide how it takes (fine ones, whatever the sheet)
    let slick = M.kind > 4.5 && (*m).extra.y > 1.5; let dry = M.kind > 4.5 && (*m).extra.y > 0.5 && !slick; var F = Matter(); F.mat = 1.0; F.relief = select(0.24, DRY_TOOTH, dry); F.seed = M.seed; let f = matTap(F, (*o + *d * h.t).xy, 0.0); let high = clamp(f.h / (0.0122 * F.relief), -3.0, 3.0);
    if (M.kind < 4.5) {
      // felt tip: dye that soaked in. It takes its colour from the light on the way in and out, and has no skin
      let T = pow(clamp(own * milk / max((*m).color, vec3f(0.02)) + 1.0 - milk, vec3f(0.004), vec3f(1.0)), vec3f(1.0 + 0.22 * clamp(f.tone, -2.0, 2.0)));
      *thr *= sqrt(T); let gone = -log(T) / (3.2 * M.sd); let at = *o + *d * h.t;
      if (over.on == 0u) { over = Over(2u, at, nOut, ng, M.sd, 1.0, gone, false, 0.0, vec3f(1.0)); }
      else { over.eat = (over.eat * over.deep + gone * M.sd) / (over.deep + M.sd); over.deep += M.sd; }
      return 0u;
    }
    // wax and paint: rubbed off on what stands up, thin over the gaps; where it lies thick it hides them
    // (dried glue, SLICK: it lies over the fibres, which only just show in its skin, and is there where it shines though it has no colour)
    if (!slick) { milk = clamp(milk * (1.0 + 0.42 * high * (1.3 - milk)), 0.0, 1.0); there = select(0.0, 1.0, milk > 0.004); }
    n = normalize(n - vec3f(f.slope * select(1.0 - select(0.6, DRY_COVER, dry) * milk, 0.12, slick), 0.0)); if (dot(n, -*d) < 0.05) { n = nOut; }
  }/*!*/
  if (there <= 0.0 || (there < 1.0 && !chance(there))) { return 0u; }
/*?crepe*/  if (M.pad1 > 0.0) {
    // (its own wrinkles, in the strip's direction)
    let g = (*m).extra.y; let cs = vec2f(cos(g), sin(g)); let at = (*o + *d * h.t).xy; let p = vec2f(dot(at, cs), dot(at, vec2f(-cs.y, cs.x)));
    let e = 0.02; let zs = crepe(p, e); let z = zs.x; let s = (zs.yz - z) / e * M.pad1;
    n = normalize(n - vec3f(cs * s.x + vec2f(-cs.y, cs.x) * s.y + select(0.0, TAPE_BUCKLE, M.pad1 > 0.2) * cockle(at * vec2f(0.7, 0.7)), 0.0)); if (dot(n, -*d) < 0.05) { n = nOut; }
    // thicker in the folds, thin in between
    let fold = 1.0 + 2.2 * (z - 0.5 * CREPE_HIGH); milk = 1.0 - pow(max(1e-3, 1.0 - milk), max(0.6, fold)); own = pow(max(own, vec3f(1e-3)), vec3f(clamp(0.9 - 1.5 * (z - 0.5 * CREPE_HIGH), 0.78, 0.98))) * (1.0 - 0.24 * clamp(-s.x, 0.0, 1.0)); own = mix(own, vec3f(dot(own, vec3f(0.2126, 0.7152, 0.0722))), select(0.0, CREPE_PALE, M.pad1 > 0.2));   // (little light gets down behind the steep side of a fold. Only darker: a pale tape is at the ceiling in red, and made lighter it turned green)
  }/*!*/
  own = min(own, vec3f(0.97));
  if (film && M.free > 0.0) {
    // stained thin paper: much of the light goes through the colour to what is below and back, so that shows, tinted, and white below
    // gives the colour of the tape. (2.85: how often the thickness is passed there and back, see below and leaveClear)
    eat -= log(mix(vec3f(1.0), max(own, vec3f(0.01)), milk)) / (2.85 * deep); milk *= 1.0 - M.free;
  }
/*?chips*/  var k: Chip;
  if (gel) {
    // chips strewn in it at every depth, leaning up to 40 degrees. The glue dried down over them, so its skin rises and falls with the top ones
    var fill = select(0.4, GEL_FEW, pure) + 0.4 * uv.y;
    if ((*m).relief.x > 2.5) {
      // gel 2: flakes suspended at three depths (three/render/glitterStrew.ts), looked for along the ray as it goes into the glue, so
      // they lie under its smooth skin and move against each other as the eye does
      let e2 = 1.0 / ior; let cc = clamp(dot(-*d, n), 0.02, 1.0); let way = normalize(e2 * *d + (e2 * cc - sqrt(max(0.0, 1.0 - e2 * e2 * (1.0 - cc * cc)))) * n);
      let along = way.xy / max(-way.z, 0.35); let thick = min(0.5 * uv.x, 0.6); let p = *o + *d * h.t; let cell = (*m).extra.x;
      k = Chip(false, vec2f(0.0), vec2f(0.0), 3.0);
      for (var l = 0; l < 3; l++) {
        let depth = thick * select(select(${STREW.depth[2]}, ${STREW.depth[1]}, l == 1), ${STREW.depth[0]}, l == 0);
        // (deeper ones are a little softened: the light does not go straight through the gel)
        let soft = (vec2f(walkRand(), walkRand()) - 0.5) * 0.025 * f32(l);
        let found = strewFlake((p.xy - (*m).fibre.xy + along * depth + soft) / cell + 2048.0 + (*m).fibre.z, l, ${GG.few}, 0.12);
        if (walkRand() < found.w * strewThere(l, thick) * select(select(${STREW.solid[2]}, ${STREW.solid[1]}, l == 1), ${STREW.solid[0]}.0, l == 0)) { k = Chip(true, (found.xy - 0.5) * 0.9, found.xy * 97.0 + vec2f(f32(l)), f32(l)); break; }
      }
      // where none is in the way, the light comes down to the paper: what the top flakes keep off it is their faint shadow
      if (!k.on) {
        var lamp = vec3f(-0.4, -0.4, 0.8); if (P.lightCount > 0u && scn.lights[0].kind < 0.5) { lamp = normalize(scn.lights[0].center - p); }
        let found = strewFlake((p.xy - (*m).fibre.xy + along * thick + lamp.xy / max(lamp.z, 0.45) * thick * 0.7) / cell + 2048.0 + (*m).fibre.z, 0, ${GG.few}, 0.6);
        *thr *= 1.0 - 0.25 * found.w * strewThere(1, thick);
      }
    } else {
      k = chipAt((*o + *d * h.t).xy - 0.12 * n.xy, (*m).extra.x * 1.3, (*m).fibre.z + 1.3, 3, fill, 0.55, NONE, vec2f(0.0), mat2x2f(0.0, 0.0, 0.0, 0.0));
      if (k.on && !wet) { n = normalize(n - vec3f(k.lean * 0.45 * pow(0.5, k.deep), 0.0)); }
    }
  }/*!*/
  // (at the skyline a smooth normal may look away from the eye: turn it back until it just does not)
  let wo = -*d; let side = dot(wo, n); let least = select(select(0.06, 0.2, laid), 0.3, M.kind == 2.0 && M.seed > 0.0); if (side < least) { n = normalize(n + wo * (least + 0.02 - side)); } // (a smear is too thin to have a skyline)
  // (and what it mirrors must not lie inside the body)
  let r0 = reflect(*d, n); let low = dot(r0, ng); if (low < 0.02) { n = normalize(wo + normalize(r0 + ng * (0.03 - low))); }
  let c = clamp(dot(wo, n), 0.02, 1.0);
  let F = select(skin * fresnel(c, 1.0 / ior), schlick(vec3f(f0), c).x, film);   // (skin: what stands up out of the paper of it)
  let q = clamp(5.0 * F, 0.1, 0.85);
  skinN = n; skinA = select(alpha, select(max(alpha, k0A), k0A, film && (*m).extra.y > 1.5), M.kind == 5.0);
  // (set glue: fine ripples run across the bead, so a lamp is drawn out along it, sharp to its sides; a smooth straight rod would show it nowhere)
  if (laid) {
    // (only where it runs straight: a drop's end or a climb over an edge is round both ways and shows the lamp as one clean spot)
    let flat_ = length(nOut.xy); let along = vec2f(-nOut.y, nOut.x) / max(flat_, 1e-4);
    let straight = 1.0 - ramp(0.06, 0.35, abs(dot(skinBend(tris[i], A, along), along)));
    let u = sqrt(-2.0 * log(max(1e-6, walkRand()))) * cos(2.0 * PI * walkRand()); let lean = clamp(u, -2.5, 2.5) * select(0.015, HOT_STREAK * straight, walkRand() < HOT_RIPPLED) * ramp(0.02, 0.2, flat_);
    skinN = normalize(n + vec3f(along * lean, 0.0)); let see = dot(skinN, wo); if (see < 0.1) { skinN = normalize(skinN + wo * (0.12 - see)); }   // (never away from the eye: that was a row of white dots along its far rim)
  }
  if (chance(q)) { *thr *= F / q; fair *= F / q; return 2u; }
  let past = max(1e-4, (1.0 - F) / (1.0 - q)); *thr *= past; fair *= past;
/*?chips*/  if (gel) {
    // light is bent on its way in, mirrored by a chip and bent again on its way out; from a steep chip it does not get out at once, but goes from chip to chip until it does: that is the colour between the sparks
    if (k.on && !(wet && !pure && walkRand() < 0.35)) {
      let e1 = 1.0 / ior; let inside = normalize(e1 * *d + (e1 * c - sqrt(1.0 - e1 * e1 * (1.0 - c * c))) * n);
      let back = reflect(inside, normalize(vec3f(-k.lean, 1.0))); let cb = dot(back, n); let s2 = ior * ior * (1.0 - cb * cb);
      let gone = exp(-eat * (0.12 + 0.15 * k.deep)) * mix(vec3f(1.0), own / max(max(own.x, max(own.y, own.z)), 1e-3), select(0.0, 0.3 * k.deep, (*m).relief.x > 2.5));
      // (gel 2: about half the chips lie open and give a broad soft light, so on white they are not dark dirt)
      let flat2 = (*m).relief.x > 2.5 && hash4(floor(k.mid * 40.0) + 23.0).x < 0.5;
      if (cb < 0.05 || s2 > 0.97 || walkRand() < select(select(CHIP_GLOW, GEL_GLOW, pure), 0.75, flat2)) { *thr *= 0.9 * min(select(own, mix(own, vec3f(1.0), 0.12), flat2), vec3f(0.92)) * gone * select(select(1.0, gelShare(k), pure), 1.1, flat2); skinN = normalize(mix(n, vec3f(0.0, 0.0, 1.0), 0.45)); return 3u; }
      let outside = normalize(ior * back + (sqrt(1.0 - s2) - ior * cb) * n); let bent = normalize(outside + wo);
      // (in glue the bare plastic of a chip mirrors nothing: they bend light alike. Its glint is coloured by the dye and by the gel over it)
      *thr *= min(own, vec3f(0.92)) * pow(0.62, k.deep) * gone; skinN = bent; skinA = CHIP_ROUGH; return 2u;
    }
  }/*!*/
  // (milk is lit through and through: it shades softer than its skin bends)
  if (chance(milk)) { *thr *= own * select(1.0, HOT_GLOW, !film && !gel && M.wall > 0.0); if (!film) { skinN = normalize(mix(n, vec3f(0.0, 0.0, 1.0), select(0.45, 0.75, !gel && M.wall > 0.0))); } return 3u; }
  // in: bent towards the normal, and spread by what is in it
  let eta = 1.0 / ior; let ct = sqrt(max(0.0, 1.0 - eta * eta * (1.0 - c * c)));   // (0: a bubble's rim, which mirrors all)
  var t = eta * *d + (eta * c - ct) * n;
  if (M.wall > 0.0) { let a = 2.0 * PI * walkRand(); let r = select(M.wall, HOT_ASIDE, M.kind == 2.0 && walkRand() > exp(-HOT_HAZE * max(0.0, deep - HOT_CLEAR))) * sqrt(-log(1.0 - walkRand())); t += basis(ng) * vec3f(r * cos(a), r * sin(a), 0.0); }
  t = normalize(t); if (dot(t, ng) > -0.05) { t = normalize(t - ng * (dot(t, ng) + 0.2)); }
  let p = *o + *d * h.t; *o = p - ng * 1e-4; *d = t;
  *thr *= exp(-eat * deep / max(0.2, -dot(t, ng)));
  if (M.kind == 2.0 && uv.y > 50.0) { *thr *= THREAD_PASS; } let touch = select(2u, 1u, walkRand() < touch_);
  if (over.on == 0u) { over = Over(touch, p, n, ng, deep, ior, eat, film, milk, own); if (laid) { lens.on = true; lens.skin = true; if (M.sd > 1.5) { footAt = uv.y; } } else if (!film && !gel && M.wall > 0.0 && uv.y < 50.0) { lens = lensFrom(tris[i], A, p, nOut, deep); } }
  else { over.eat = (over.eat * over.deep + eat * deep) / max(over.deep + deep, 1e-4); over.deep += deep; over.own = mix(over.own, own, milk / max(milk + over.milk, 1e-4)); over.milk = 1.0 - (1.0 - over.milk) * (1.0 - milk); }
  return 1u;
}
`;

/** In filmAt(): what a clear body takes from light that passes on its way to a lamp. No more than its skin mirrors and its milk stops (hot glue's sends most of it on).
 *  Only where the eye sees glue too: the shade of a rim that was not drawn lay on bare paper, an even dark line along the outline.
 *  Hot glue's mesh hovers a hundredth of a millimetre over the card, so its foot would shade a hair's breadth of bare paper beside it: the shadow begins at nothing on the outline.
 *  A thread is a round rod: a lens that throws much of the light aside, so it has a shadow, clear as it is (THREAD in ./field.ts).
 *  New glue that throws a soft shadow (table.ts glue-hot-shade, GLU-172): where it is thick it takes a good part of the light whatever its
 *  slope, but for a line a little inside its outline, so the shadow has the light that went through the bead in it. */
export const CLEAR_DIMS = /* wgsl */ `${WOOL_DIMS}/*?clear*/  if (matter[tris[i].mat & MAT_IX].kind == 2.0) { if (A.v0 > 50.0) { return vec4f(0.0, 0.0, 0.0, 0.5); } let w = 1.0 - u - v; if (!drawn(A.u0 * w + A.u1 * u + A.u2 * v, A.v0 * w + A.v1 * u + A.v2 * v, matter[tris[i].mat & MAT_IX].wall)) { return vec4f(0.0); } /* (a dried film of white glue takes hardly any of the lamp: a whole 6 % of it was a grey patch with a hard outline) */ if (matter[tris[i].mat & MAT_IX].wall <= 0.0 && matter[tris[i].mat & MAT_IX].sd > 0.5) { return vec4f(0.0, 0.0, 0.0, 0.015); } var thrown =HOT_THROWN * select(0.0, ramp(0.05, 0.6, 1.0 - normalize(A.n0 * (1.0 - u - v) + A.n1 * u + A.n2 * v).z), matter[tris[i].mat & MAT_IX].wall > 0.0); let foot = select(1.0, ramp(0.0, HOT_FOOT, A.v0 * w + A.v1 * u + A.v2 * v), matter[tris[i].mat & MAT_IX].wall > 0.0); if (matter[tris[i].mat & MAT_IX].sd > 2.5) { let line = (A.v0 * w + A.v1 * u + A.v2 * v - 0.6) / 0.22; thrown = 1.0 - (1.0 - thrown) * (1.0 - HOT_SHADE * ramp(0.08, 0.7, A.u0 * w + A.u1 * u + A.u2 * v)); thrown *= 1.0 - 0.4 * exp(-line * line); } return vec4f(0.0, 0.0, 0.0, foot * (*m).relief.y * (1.0 - (1.0 - thrown) * 0.94 * exp(-matter[tris[i].mat & MAT_IX].free * select(1.0, 0.25, matter[tris[i].mat & MAT_IX].wall > 0.0) * max(0.0, A.u0 * (1.0 - u - v) + A.u1 * u + A.u2 * v)))); }/*!*/
`;

/** In the loop over the films a ray passes, first thing: `F` is the triangle, `h` the hit. */
export const CLEAR_MEET = /* wgsl */ `
/*?clear*/        if (matter[F.mat & MAT_IX].kind > 1.5) {
          let does = meetClear(h.tri, h, &o, &d, &thr);
          if (does > 1u) { skinHit = does; paint = vec3f(0.5); break; }
          if (does == 1u) { h.t = 1e-5; h.tri = NONE;/*?leaf*/ oW = outPos(o); dW = outDir(d);/*!*/ }   // (bent: a new ray from here)
          continue;
        }/*!*/
`;

/** Once light has come out of the paper (e): is it out of the clear matter as well? If not, `again` is where it goes in again. */
export const CLEAR_OUT = /* wgsl */ `
fn leaveClear(e: Exit, ix: u32, thr: ptr<function, vec3f>, again: ptr<function, Exit>) -> bool {
  // what scatters in it sends light back down as well: it is met on the way out too
  if (walkRand() < over.milk) { *thr *= over.own; return false; }
  if (over.on != 1u) { *thr *= exp(-over.eat * over.deep * 1.6); return true; }
  let c = sqrt(max(1e-4, walkRand())); let way = over.deep / c;
  *thr *= exp(-over.eat * way);
  if (walkRand() >= fresnel(c, over.ior)) { return true; }
  // thrown back: it lands beside
  *thr *= exp(-over.eat * way);
  let far = min(2.0 * over.deep * sqrt(1.0 - c * c) / c, 4.0);
  if (far > 0.015) {
    let a = 2.0 * PI * walkRand(); let to = e.p + (basis(e.ng) * vec3f(cos(a), sin(a), 0.0)) * far;
    let h = solidBelow(to + e.ng * 0.05, -e.ng, 0.15);
    if (h.tri != NONE && (tris[h.tri].mat & MAT_IX) == ix) {
      let A = attrs[h.tri]; let w = 1.0 - h.u - h.v;
      (*again).p = to + e.ng * (0.05 - h.t); (*again).uv = vec2f(A.u0, A.v0) * w + vec2f(A.u1, A.v1) * h.u + vec2f(A.u2, A.v2) * h.v;
    }
  }
  return false;
}
`;import { WOOL_DIMS } from './wool';

