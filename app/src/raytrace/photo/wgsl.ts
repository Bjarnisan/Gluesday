/**
 * What the photo quality adds to the tracer's shader (shaders.ts traceWgsl): a lens, a real room that is sampled as a light source,
 * and lamps that look like something (panes of a window, a round shade). The live quality never sees any of it.
 */
import { PIVOT } from './black';
import { SKY_CELLS } from './light';

/**
 * How much of the sensor's noise is left where it is nearly black: a phone crushes its darks, and the noise with them. Beside 60 real photos (blocks of 14 dots at 1200 long, the calmest quarter of
 * them) ours had 2.2 steps of 255 where the picture is at 4 to 15, real ones 0.9 to 1.5; 2.2 against 1.1 to 1.7 at 15 to 30; from 50 up it was right. The least, and from where on all of it.
 */
export const CALM = [0.45, 0.22] as const;

/**
 * Bright shine, the last step of the curve. What is lighter than HIGH (0..1 as it is seen: 247 of 255) is laid out evenly, stop by stop, up to MOST, a lamp mirrored in foil: so foil keeps folds in its
 * highlights. In real close-ups of crumpled foil (references 08, 18) 6 to 20 % is at 248 and up, but only 1 to 2 % is flat white; here it was 8 %. White paper stays below HIGH and is not touched.
 */
export const HIGH = 0.97, MOST = 1.5;
/** So much more light for bright, pure orange and yellow (the shader, developed()). */
export const WARM = 0.11;
/** The same as `high` in the shader. */
export const high = (v: number): number => { const r = 1 - HIGH, o = Math.max(0, v - HIGH); return Math.min(1, Math.min(v, HIGH) + (r * Math.log(1 + o / r)) / Math.log(1 + MOST / r)); };

export const PHOTO_WGSL = /* wgsl */ `
/** Cells of the room picture as a table to draw from (alias method): keep, other cell, chance. */
@group(0) @binding(12) var<storage, read> skyTab: array<vec4f>;
const SKY_N = ${SKY_CELLS}u;
/** What part of its radiance a lamp sends at (a, b), both -1..1 (b up); x < 0: it is not there. In step with light.ts glow(). */
fn glow(shape: f32, a: f32, b: f32) -> vec3f {
  if (shape > 2.5) { return vec3f(max(0.0, 1.0 - a * a - b * b)); }
  if (shape > 1.5) { let r2 = a * a + b * b; return select(vec3f(1.0 - 0.35 * r2), vec3f(-1.0), r2 > 1.0); }
  if (shape > 0.5) {
    let g = vec2f(a, b) * 0.5 + 0.5; let f = fract(g * vec2f(2.0, 3.0)); let e = min(f, 1.0 - f) / vec2f(2.0, 3.0);
    if (min(e.x, e.y * 1.2) < 0.018) { return vec3f(0.03); }
    return mix(vec3f(0.60, 0.56, 0.50), vec3f(0.94, 1.0, 1.1), smoothstep(-0.75, 0.35, b));
  }
  return vec3f(1.0);
}
/** And as a ray meets it. The lights of a tree are many small ones: a gloss that mirrors sharply (much: the density of its direction) shows each by itself with nothing between them,
 *  together as much as glow() says. Anything duller sees them as one: a reflection wider than from bulb to bulb cannot tell them apart, and as points they are so bright that the limit on
 *  a single path of light (25 times white) took shine away from glue and glossy paper. */
fn glowSeen(shape: f32, a: f32, b: f32, much: f32) -> vec3f {
  if (shape < 2.5 || much < 400.0) { return glow(shape, a, b); }
  let n = vec2f(8.0, 12.0); let g = (vec2f(a, b) * 0.5 + 0.5) * n; let c = floor(g); let k = hash(u32(c.x) + u32(c.y) * 64u + 977u);
  let at = c + 0.2 + 0.6 * vec2f(f32(k & 1023u), f32((k >> 10u) & 1023u)) / 1023.0; let q = at / n * 2.0 - 1.0; let e = 1.0 - dot(q, q);
  let r = select(0.2, 0.1, much > 4000.0); if (e <= 0.0 || distance(g, at) > r) { return vec3f(-1.0); }
  return vec3f(e * (0.25 + 2.77 * pow(f32(k >> 20u) / 4095.0, 2.0)) / (PI * r * r));
}
fn skyUv(d: vec3f) -> vec2f { let z = max(d.z, 0.0) + 1e-5; let p = d.xy / (abs(d.x) + abs(d.y) + z); return vec2f(p.x + p.y, p.x - p.y) * 0.5 + 0.5; }
/** The room: walls, ceiling, whatever hangs there. Below the table's edge it is dark. */
fn skyL(d: vec3f) -> vec3f { return textureSampleLevel(roomTex, samp, skyUv(d), 0.0).rgb * smoothstep(-0.15, 0.0, d.z); }
/** Density (per steradian) with which skySample picks a direction. */
fn skyPdf(d: vec3f) -> f32 {
  if (d.z <= 0.0) { return 0.0; }
  let c = min(vec2u(skyUv(d) * f32(SKY_N)), vec2u(SKY_N - 1u)); let s = abs(d.x) + abs(d.y) + d.z;
  // (a unit direction divided by its 1-norm s lies on the octahedron: a patch of the picture is 2 s^3 of solid angle)
  return skyTab[c.y * SKY_N + c.x].z * f32(SKY_N * SKY_N) / (2.0 * s * s * s);
}
fn skySample(u: vec2f, v: vec2f) -> vec3f {
  let x = u.x * f32(SKY_N * SKY_N); var i = min(u32(x), SKY_N * SKY_N - 1u);
  if (u.y > skyTab[i].x) { i = u32(skyTab[i].y); }
  let g = (vec2f(f32(i % SKY_N), f32(i / SKY_N)) + v) / f32(SKY_N) * 2.0 - 1.0; let p = vec2f(g.x + g.y, g.x - g.y) * 0.5;
  return normalize(vec3f(p, max(1e-5, 1.0 - abs(p.x) - abs(p.y))));
}
struct Shade { org: vec3f, far: f32, to: vec3f, light: vec3f };
fn disc(u: vec2f) -> vec2f { let r = sqrt(u.x); let a = 2.0 * PI * u.y; return r * vec2f(cos(a), sin(a)); }
/*?leaf*/
/**
 * A CARD THAT STANDS. Paper, glue, tape, wool: everything here was written for a sheet that lies, x right, y down, z up out of it. So a hit
 * on a page of a folded card is worked out as if that page lay flat: the ray, and all that is remembered of its way, is turned into the
 * page's own axes when it gets there (enterLeaf), and out again to look for the next thing it meets, for the lamps and for the room.
 * The rows stand behind the materials (P.lens.y), one per material (shape/standing.ts leafAt).
 */
var<private> leafR: mat3x3f;
var<private> leafT: vec3f;
var<private> leafNo: f32;   // 0: the table, and whatever lies as the world does
fn inDir(v: vec3f) -> vec3f { return leafR * v; }
fn inPos(p: vec3f) -> vec3f { return leafR * p + leafT; }
fn outDir(v: vec3f) -> vec3f { return v * leafR; }
fn outPos(p: vec3f) -> vec3f { return (p - leafT) * leafR; }
/** A direction of the world as the page of material ix has it, wherever the ray is. */
fn ownDir(ix: u32, v: vec3f) -> vec3f { let F = &scn.mats[u32(P.lens.y) + ix]; return vec3f(dot((*F).color, v), dot((*F).uv.xyz, v), dot((*F).fibre.xyz, v)); }
fn enterLeaf(ix: u32) -> bool {
  let F = &scn.mats[u32(P.lens.y) + ix]; if ((*F).relief.x == leafNo) { return false; }
  let p = outPos(over.p); let n = outDir(over.n); let ng = outDir(over.ng);
  leafR = transpose(mat3x3f((*F).color, (*F).uv.xyz, (*F).fibre.xyz)); leafT = vec3f((*F).transmit, (*F).uv.w, (*F).fibre.w); leafNo = (*F).relief.x;
  over.p = inPos(p); over.n = inDir(n); over.ng = inDir(ng);
  return true;
}
fn triIn(t: Tri) -> Tri { var o = t; o.e1 = inDir(t.e1); o.e2 = inDir(t.e2); return o; }
/** A lamp as the page sees it. */
fn lampIn(l: Light) -> Light { var o = l; o.center = inPos(l.center); o.dir = inDir(l.dir); if (l.kind < 0.5) { o.u = inDir(l.u); o.v = inDir(l.v); } return o; }
/*!*/
`;

/** Camera: from a point of the lens through the point of the focal plane that the pixel sees (q = -1..1 over the picture). */
export const PHOTO_CAMERA = /* wgsl */ `
      var at = q;
      if (P.lens.z > 0.0) { let e = rand2(); at += sqrt(-2.0 * log(max(e.x, 1e-6))) * vec2f(cos(6.2831853 * e.y), sin(6.2831853 * e.y)) * P.lens.z * 2.0 / vec2f(P.size); }   // (a soft lens)
      let seen = P.camFwd + P.camRight * at.x + P.camDown * at.y;
      let sharp = P.eye + seen * ((P.focus.w - dot(P.eye, P.focus.xyz)) / dot(seen, P.focus.xyz));
      let onLens = disc(rand2()) * P.lens.x;
      o = P.eye + normalize(P.camRight) * onLens.x + normalize(P.camDown) * onLens.y; d = normalize(sharp - o);`;

/** The two shadow rays of a stretch of the path, to a lamp and to the room: worked out first, then followed in one place (each place
 *  that searches makes the driver build the search once more, which takes seconds the first time). light: what comes if nothing is in the way. */
export const PHOTO_SHADES = /* wgsl */ `      var shades: array<Shade, 2>;
`;
export const PHOTO_LAMP = 'var past = 0.0; if (furLets > 0.0) { past = min(0.5 * r, -furLets * log(max(walkRand(), 1e-4))); } shades[0] = Shade(org + wi * past, r * 0.99999 - past, wi, thr * f * gain);';

/** The room as a light source: one more shadow ray, weighed against the scattered ray that may find it too. */
export const PHOTO_SKY = /* wgsl */ `
      {
        let u1 = rand2(); let u2 = rand2(); let wi = /*?leaf*/inDir(/*!*/skySample(u1, u2)/*?leaf*/)/*!*/; let ps = skyPdf(/*?leaf*/outDir(/*!*/wi/*?leaf*/)/*!*/);
        var pb = 0.0; var f = evalSurf(s, wo, wi, &pb);
        if (m.extra.w > 0.0 && m.coat.x < 0.01) { f = max(vec3f(0.0), f - gMirror); }   // (a glossy print mirrors no room but the shape of printGleam)
/*?mirror*/        if (gleamFoil) { f = max(vec3f(0.0), f - gMirror); }   // (nor foil any but that of mirrorL)
/*!*/        if (ps > 0.0 && max(f.x, max(f.y, f.z)) > 0.0) {
          let org = select(down, up, dot(wi, ng) > 0.0);
          // (a lamp hides the wall behind it)
          if (lampHit(/*?leaf*/outPos(/*!*/org/*?leaf*/)/*!*/, /*?leaf*/outDir(/*!*/wi/*?leaf*/)/*!*/, 1e29, 0.0).w == 0.0) { shades[1] = Shade(org, 1e29, wi, thr * f * skyL(/*?leaf*/outDir(/*!*/wi/*?leaf*/)/*!*/) * (ps / (ps * ps + pb * pb))); }
        }
      }
      for (var k = 0; k < 2; k++) {
        let q = shades[k]; if (q.far <= 0.0) { continue; }
        if (traceRay(/*?leaf*/outPos(/*!*/q.org/*?leaf*/)/*!*/, /*?leaf*/outDir(/*!*/q.to/*?leaf*/)/*!*/, 0.0, q.far, true, NONE).tri == NONE && fibresLet(p, q.to, ng)) { L += min(q.light * open * lensed, vec3f(P.clampL)); }
      }`;

/**
 * The picture as the camera gives it: exposure is in the light already (white card = 1), here come the darker corners of the lens and
 * the curve: more contrast round the middle, a soft shoulder up to white, dark that is really dark. It works on the brightest channel
 * mostly, so that a strong red stays the red it is and does not turn pink. The shoulder is there for white paper. A strong colour goes without
 * it and gets a little more light (STRONG), as from any phone: orange paper by a window has red at 250 to 255 in real photos, and under the
 * shoulder it could never be brighter than white paper is, 236 to 242. So paper is in the photo the colour that was picked for it on the
 * screen, within a few steps. How strong a colour is, is measured against the light: white paper by a candle is no orange paper.
 *
 * Then the sensor and the phone behind it. Grain as measured in photos of paper on tables (the smoothest places of 70 of them, the calmer
 * quarter): one to one and a half steps of 255 where it is dark, next to none on white, neighbouring dots a little alike. That is what one sees
 * close up. Made small, as photos are looked at, it is gone, and what is left in a real one is coarser: where little light fell the phone
 * smooths the finest grain away and leaves soft spots, of colour more than of light (BLOTCH, at 1200 dots long: in the darks 1 to 2 steps of
 * light and nearly as much of colour, on white paper next to nothing; by lamp light the most). And the phone's sharpening: every clear edge gets an outline
 * as wide as a dot of the small picture, 8 to 14 % of its step; what is as faint as the grain of paper is left alone. No blur is added.
 */
export const PHOTO_PRESENT_WGSL = /* wgsl */ `
struct V { size: vec2u, corner: f32, filtered: f32, sensor: f32, seed: f32, night: f32, noise: f32, balance: vec4f, lamp: vec4f, finish: vec4f, drift: vec4f, whole: vec4f, lean: vec4f };   // (whole: the size of the picture this is a part of, and where in it)
@group(0) @binding(0) var<uniform> V0: V;
@group(0) @binding(1) var<storage, read> img: array<vec4f>;
@group(0) @binding(2) var<storage, read> aux: array<vec4f>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
/** Below middle grey a shot (drift.w) goes down more gently, with the same slope where the two meet: as it was, black paper came out half as light as in real photos (0.010 of white, there
 *  0.019), and a shadow that kept a tenth of the light kept a twentieth. places/shade.ts developed() has a copy of this curve and stays with the old dark end on purpose: it judges how uneven
 *  the light on white paper may be, where the two differ by 0.3 %, and the old one is the stricter. */
fn straight(y: f32) -> f32 { if (V0.drift.w > 0.5 && y < 0.42) { return max(y, 0.0) * (y + 1.68) / 2.1; } return 0.42 * pow(max(y, 0.0) / 0.42, 1.2); }
fn curve(y: f32) -> f32 { let x = straight(y); let k = 0.74; if (x <= k) { return x; } let r = 1.0 - k; return k + r * (1.0 - exp(-(x - k) / r)); }
/** (the curve is steered as if the sensor were full at FULL. Past the lightest white paper, 1, it goes straight on, as steep as it is there: what shines is up to 30 times as light, and high() finds room for it) */
const FULL = 1.7;
const PAST = 0.2535;
fn roll(y: f32) -> f32 { return curve(min(y, 1.0)) / curve(FULL) + PAST * max(0.0, y - 1.0); }
fn high(v: vec3f) -> vec3f { let r = 1.0 - ${HIGH}; let o = max(v - ${HIGH}, vec3f(0.0)); return min(vec3f(1.0), min(v, vec3f(${HIGH})) + r * log(1.0 + o / r) / log(1.0 + ${MOST} / r)); }
const STRONG = 0.1;
const WARM = ${WARM};
const PIVOT = ${PIVOT};
fn dither(p: vec2u) -> f32 { var x = (p.x * 0x9e3779b1u) ^ (p.y * 0x85ebca77u); x ^= x >> 15u; x *= 0x2c1b3c6du; x ^= x >> 12u; x *= 0x297a2d39u; x ^= x >> 15u; return f32(x) * 2.3283064365386963e-10 - 0.5; }
/** What the camera makes of the light at a dot. */
fn developed(at: vec2i) -> vec3f {
  let q = vec2u(clamp(at, vec2i(0), vec2i(V0.size) - 1)); let i = q.y * V0.size.x + q.x;
  let e = ((vec2f(q) + V0.whole.zw + 0.5) / V0.whole.xy - 0.5) * V0.whole.xy / length(V0.whole.xy) * 2.0;
  var c = max(img[i].rgb, vec3f(0.0)) / select(max(1.0, aux[i * 2u + 1u].w), 1.0, V0.filtered > 0.5) * (1.0 - V0.corner * dot(e, e)) * V0.balance.rgb;
  let own = c / V0.lamp.rgb;
  let shift = dot(V0.drift.xy, e) + V0.drift.z * dot(e, e); c *= vec3f(1.0 + shift, 1.0, 1.0 - shift);   // (0 in the middle, where white was balanced)
  let lean = dot(V0.lean.xy, e); c *= vec3f(1.0 + 0.35 * lean, 1.0, 1.0 - lean);   // (by lamp: casual.ts warmLean)
  let k = smoothstep(0.3, 0.75, 1.0 - min(own.r, min(own.g, own.b)) / max(max(own.r, own.g), max(own.b, 1e-6)));
  // bright orange and yellow paper reach the top of the sensor in real photos (red at 250 to 255) and here stopped short: a little more light for them, and for nothing else (not red, not wood or kraft paper,
  // which are darker or not as pure)
  let warm = select(0.0, k * smoothstep(0.1, 0.22, own.g / max(own.r, 1e-6)) * (1.0 - smoothstep(1.05, 1.25, own.g / max(own.r, 1e-6))) * smoothstep(0.76, 0.9, 1.0 - own.b / max(own.r, 1e-6)) * smoothstep(0.45, 0.75, own.r), V0.drift.w > 0.5);
  c *= 1.0 + STRONG * k + WARM * warm; let top = max(max(c.r, c.g), max(c.b, 1e-6));
  let up = mix(vec4f(roll(c.r), roll(c.g), roll(c.b), roll(top)), vec4f(straight(c.r), straight(c.g), straight(c.b), straight(top)), k);
  c = clamp(mix(c * up.w / top, up.rgb, 0.35 - 0.2 * k), vec3f(0.0), vec3f(60.0));
  // a breath more depth in the darks, as any camera's curve has (in a shot half as much)
  let toe = select(0.035, 0.043, V0.drift.w > 0.5); c = c * (c + toe) / (c + 0.05) * (1.05 / (1.0 + toe));
  var out = select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
  // (its black point, black.ts: the darkest thing in the picture is nearly black)
  if (V0.balance.w > 0.0) { let y = 0.5 * (dot(out, LUM) + max(out.r, max(out.g, out.b))); let d = max(0.0, 1.0 - y / PIVOT); out *= max(0.0, y - V0.balance.w * d * d) / max(y, 1e-5); }
  return high(out + V0.finish.w * k * max(out - 0.75, vec3f(0.0)));   // (a small sensor is full in a strong colour before it is in white)
}
const LUM = vec3f(0.299, 0.587, 0.114);
const EDGE = 0.5;           // of the difference to its surroundings a dot gets on top,
const EDGE_MOST = 0.035;    // but no more than this. (With HALO: 0.7 and 0.085 in photos by phones, in a dim room 0.1)
const GRAIN = 1.2;          // steps of 255
/** Even noise with the spread of a bell curve of width 1, one number for the light and two for the colour. p: a place in the whole picture. */
fn grain(p: vec2i) -> vec3f {
  let q = vec2u(p + 7) + vec2u(u32(V0.seed) * 131u, u32(V0.seed) * 71u);
  return (vec3f(dither(q), dither(q + vec2u(50021u, 7u)), dither(q + vec2u(13u, 60013u))) + vec3f(dither(q + vec2u(9001u, 3001u)), dither(q + vec2u(4003u, 20011u)), dither(q + vec2u(31013u, 17u)))) * 2.4495;
}
const HALO = 0.3; const HALO_FROM = 0.02; const HALO_MOST = 0.05;
const CLOUD = 0.45; const BLOTCH = 1.8; const BLOTCH_COLOUR = 0.9;  // steps of 255
/** Soft spots of about so many dots (cell), spread 1. */
fn spots(p: vec2f, cell: f32, salt: i32) -> vec3f {
  let q = p / cell; let i = vec2i(floor(q)) + salt; let f = q - floor(q); let s = f * f * (3.0 - 2.0 * f);
  return 1.346 * mix(mix(grain(i), grain(i + vec2i(1, 0)), s.x), mix(grain(i + vec2i(0, 1)), grain(i + vec2i(1, 1)), s.x), s.y);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = min(vec2u(p.xy), V0.size - 1u); let at = vec2i(q);
  // (all noise goes by the place in the whole picture: a part of the very best photo has the same as the whole one has there, or its clouds began again in every part)
  let place = p.xy + V0.whole.zw; let dot_ = at + vec2i(V0.whole.zw);
  var s = developed(at);
  if (V0.sensor > 0.0) {
    var wide = 0.0; var ws = 0.0; var g = vec3f(0.0); var gc = vec3f(0.0);
    for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
      let r2 = f32(x * x + y * y); let w = exp(-r2 / 2.6); wide += w * dot(developed(at + vec2i(x, y)), LUM); ws += w;
      let n = grain(dot_ + vec2i(x, y)); gc += n * w;
      if (r2 < 2.5) { g += n * select(select(0.3, 0.55, r2 < 1.5), 1.0, r2 < 0.5); }
    } }
    let y0 = dot(s, LUM); let calm = mix(${CALM[0]}, 1.0, smoothstep(0.0, ${CALM[1]}, y0)); let edge = (y0 - wide / ws) * EDGE; let sharp = V0.sensor * mix(1.0, 0.3, V0.night);
    s += clamp(edge, -EDGE_MOST, EDGE_MOST) * V0.finish.x * sharp;
    let unit = max(V0.whole.x, V0.whole.y) / 3000.0;
    // (0.624 and 0.495: the dots above add up to a spread of 1.6 and 2.02. Neighbours are alike by 0.7 in light and 0.8 in colour, as in photos by
    // four cameras (0.62-0.78 and 0.76-0.94): the phone smooths. A smaller picture is one made smaller: a little less of the finest grain is left)
    let much = calm * GRAIN * (0.45 + 0.55 * smoothstep(0.0, 0.18, y0)) * sqrt(max(0.0, 1.08 - y0)) * 0.624 / 255.0 * V0.sensor * V0.noise * mix(1.0, 1.6, V0.night) * clamp(unit, 0.7, 1.0);
    s += much * (vec3f(g.x) + V0.finish.z * 0.793 * vec3f(gc.y, -0.5 * (gc.y + gc.z), gc.z));
    // the same at the size the picture is looked at
    let far = max(1, i32(round(2.0 * unit + V0.lamp.w)));
    var round_ = 0.0; var wr = 0.0;
    for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { let w = exp(-f32(x * x + y * y) / 2.6); round_ += w * dot(developed(at + far * vec2i(x, y)), LUM); wr += w; } }
    let step_ = y0 - round_ / wr;
    s += sign(step_) * min(HALO * max(0.0, abs(step_) - HALO_FROM), HALO_MOST) * V0.finish.y * sharp;
    let light = spots(place, 2.7 * unit, 911).x; let tone = 0.75 * spots(place, 5.5 * unit, 3571).yz + 0.66 * spots(place, 13.0 * unit, 7907).yz;
    let bare = calm; let more = V0.sensor * V0.noise * mix(1.0, 1.7, V0.night) / 255.0;
    // (and what a phone leaves after it has smoothed the colour: soft clouds of 3 and 8 mm on the card, half a step, on white too: more, and one sees them before the grain)
    let cloud = CLOUD * (0.75 * spots(place, 32.0 * unit, 1213).yz + 0.66 * spots(place, 85.0 * unit, 5059).yz);
    s += bare * V0.sensor * V0.noise / 255.0 * vec3f(cloud.x, -0.35 * (cloud.x + cloud.y), cloud.y);
    s += bare * more * (BLOTCH * exp(-y0 * y0 / 0.11) * vec3f(light) + BLOTCH_COLOUR * exp(-y0 * y0 / 0.6) * vec3f(tone.x, -0.35 * (tone.x + tone.y), tone.y));
  }
  return vec4f(s + dither(vec2u(dot_)) / 255.0, 1.0);
}
`;

/**
 * In the noise filter of a shot: how much higher the page gets from dot to dot, across and down. A neighbour counts as the same paper when it is as high to 0.05 mm, and on a page that is bent
 * and seen from the side the very next dot is already higher than that: nothing was smoothed there, and the back of a card that stands was full of light and dark specks (with 900 samples
 * instead of 200 they were gone, so it was chance). Of the two sides the smaller step, and none where it goes up on one and down on the other: the edge of a piece is no slope.
 * steady: one sample of 200 that slips past the page and meets something far behind it moves the height of its dot by half a millimetre, and that dot was like none beside it and stayed as it was.
 * So a dot that is alone with its height, among four that agree, has the height of those four.
 */
export const SLOPE_WGSL = (count: string): string => /* wgsl */ `
fn highAt(p: vec2i) -> f32 { let q = vec2u(clamp(p, vec2i(0), vec2i(D0.size) - 1)); let k = q.y * D0.size.x + q.x; return aux[k * 2u].w / ${count}; }
fn steady(p: vec2i, z: f32) -> f32 {
  if (D0.wide == 0u) { return z; }
  let q = vec4f(highAt(p + vec2i(1, 0)), highAt(p - vec2i(1, 0)), highAt(p + vec2i(0, 1)), highAt(p - vec2i(0, 1))); let m = dot(q, vec4f(0.25)); let d = abs(q - m); let far = max(max(d.x, d.y), max(d.z, d.w));
  return select(z, m, far < 4.0 * D0.zMm && abs(z - m) > 2.0 * far + D0.zMm);
}
fn slopeAt(p: vec2i, z: f32) -> vec2f {
  if (D0.wide == 0u) { return vec2f(0.0); }
  let a = vec2f(highAt(p + vec2i(1, 0)), highAt(p + vec2i(0, 1))) - z; let b = z - vec2f(highAt(p - vec2i(1, 0)), highAt(p - vec2i(0, 1)));
  return select(vec2f(0.0), sign(a) * min(abs(a), abs(b)), a * b > vec2f(0.0));
}
`;

/**
 * In the noise filter of a shot, for matter/body.ts RELIEF_FIT: how light answers to the slope of the paper is measured over 9 x 9 dots, not 5 x 5, and only then taken
 * from the dot. It hardly changes from dot to dot, and measured over a few of them chance noise passed for it: on a page seen from the side, where a dot is five
 * times as wide as high, that drew fine streaks along the page, like brushed metal (twice as strong as the paper's own grain).
 */
export const WIDE_FIT = /* wgsl */ `{
    var wf = 0.0; var wm = vec2f(0.0); var wn = vec3f(0.0); var wc = vec3f(0.0); var wx = vec3f(0.0); var wy = vec3f(0.0);
    for (var y = -4; y <= 4; y++) { for (var x = -4; x <= 4; x++) {
      let q = vec2i(g.xy) + vec2i(x, y) * i32(D0.step); if (any(q < vec2i(0)) || any(q >= vec2i(D0.size))) { continue; }
      let k = u32(q.y) * D0.size.x + u32(q.x); let s = load(k);
      let nq = normalize(aux[k * 2u + 1u].xyz + vec3f(0.0, 0.0, 1e-6)); let zq = aux[k * 2u].w / aux[k * 2u + 1u].w;
      var w = exp(-abs(dot(s.rgb, eye) - l0) / sl - abs(zq - z) / (D0.zMm + abs(dot(gz, vec2f(q - vec2i(g.xy)))))) * pow(max(0.0, dot(n, nq)), 64.0);
      if (k != i) { w *= exp(-5.0 * max(0.0, length(log(alb(i)) - log(alb(k))) - 0.3)); }
      let dn = nq.xy - n.xy; wf += w; wc += w * s.rgb; wm += w * dn; wn += w * vec3f(dn.x * dn.x, dn.y * dn.y, dn.x * dn.y); wx += w * dn.x * s.rgb; wy += w * dn.y * s.rgb;
    } }
    let m = wm / wf; let v = wn / wf - vec3f(m * m, m.x * m.y) + vec3f(2e-6, 2e-6, 0.0); let det = v.x * v.y - v.z * v.z;
    let gx = (wx - m.x * wc) / wf; let gy = (wy - m.y * wc) / wf;
    let at = r.rgb - (v.y * gx - v.z * gy) / det * nm.x / ws - (v.x * gy - v.z * gx) / det * nm.y / ws; r = vec4f(clamp(at, 0.6 * r.rgb, 1.6 * r.rgb), r.w);
  }
`;
