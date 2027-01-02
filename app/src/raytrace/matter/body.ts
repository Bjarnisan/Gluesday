/**
 * WGSL of paper as a body (photo quality), spliced into the tracer by shaders.ts traceWgsl('photo').
 *
 * At a hit the ray either meets the outside of a fibre and is mirrored there, or goes in. Inside it walks from fibre to fibre; how often it is
 * turned is a matter of the sheet, how much of each colour is lost on the way of its dye. It comes out somewhere else: beside the point it went
 * in (soft shadows, colour that bleeds), on the back (thin sheets), or through the cut edge (which glows). There the next lamp and the next
 * direction are taken. Ink lies on top and is passed once going in and once coming out.
 *
 * The surface is a mat of fibres with a height (fibres.ts). Light on its way in or out can be stopped by a higher fibre; what is stopped is
 * scattered there, not lost.
 */
import { CLEAR_OUT, CLEAR_WGSL } from './clear';
import { PALE_FUR } from '../shape/pipe';
import { WOOL_FIBRE, WOOL_WGSL } from './wool';
import { MAT_HEIGHT, MAT_MM, MAT_SLOPE } from './fibres';
import { GLEAM_WGSL } from './gleam';
import { GLITTER_WGSL } from './glitter';
import { CREASE_WGSL } from './crease';
import { DARK_FIBRES_WGSL } from './darkFibres';
import { DROPS_WGSL } from './drops';
import { FELT_WGSL } from './felt';
import { GRIP_WGSL } from './grip';
import { MIRROR_WGSL } from './mirror';
import { MOST_MARKS, NATURE_WGSL } from './nature';
import { PILE_STEP, PILE_WGSL } from './pile';
import { NOISE_SIDE, PRINT_WGSL } from './print';
import { MATTER_FLOATS } from './table';
import { FOIL_PATCH_MM } from '../../three/material/noise';
import { COLOURS, DEPTHS, DEPTH_ROW } from './walk';

export const BODY_BINDINGS = /* wgsl */ `
struct Matter { kind: f32, depth: f32, free: f32, mat: f32, relief: f32, dye: f32, gloss: f32, f0: f32, seed: f32, wall: f32, sd: f32, pad1: f32, nature: vec4f, pulp: vec4f, white: vec4f, felt: vec4f, marks: array<vec4f, ${MOST_MARKS}>, age: vec4f, flecks: vec4f, print: vec4f, crease: vec4f, core: vec4f };   // ${MATTER_FLOATS} floats
@group(0) @binding(13) var<storage, read> matter: array<Matter>;
@group(0) @binding(14) var matTex: texture_2d_array<f32>;
@group(0) @binding(15) var walkTex: texture_2d<f32>;
`;

export const BODY_WGSL = /* wgsl */ `
/**
 * Creases of foil. From scattered points three folds run out, each a ridge or a valley: pinched to nothing at the point, wider and
 * flatter further out, until it is gone. So folds are narrow, meet in points, and the sheet between them curves smoothly.
 */
fn creases(p: vec2f, seed: f32) -> vec2f {
  let i = floor(p); var s = vec2f(0.0);
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) {
    let c = i + vec2f(f32(x), f32(y)); let r = p - c - foilHash(c + seed);
    if (dot(r, r) > 3.6) { continue; }
    let k = foilHash(c + seed + 31.0);
    for (var j = 0; j < 3; j++) {
      let q = foilHash(c * 1.3 + seed + 7.7 * f32(j + 1)); let g = 6.2831853 * (k.x + (f32(j) + 0.7 * q.x) / 3.0); let u = vec2f(cos(g), sin(g));
      let t = dot(r, u) / (0.7 + 1.2 * q.y); if (t <= 0.0 || t >= 1.0) { continue; }
      let across = dot(r, vec2f(-u.y, u.x)) + 0.1 * sin(6.0 * t + 6.0 * q.x) * t; let w = 0.03 + 0.3 * t * (0.4 + q.x);
      let up = select(-1.0, 1.0, fract(17.0 * q.y + 5.0 * k.y) > 0.45) * (0.35 + 0.65 * fract(9.0 * q.x + 3.0 * k.y));
      s += vec2f(-u.y, u.x) * sign(across) * up * smoothstep(0.0, 0.06, t) * (1.0 - t) * exp(-abs(across) / w) * smoothstep(0.0, 0.02 + 0.03 * t, abs(across));
    }
  } }
  return s;
}
/**
 * Slope of a sheet of foil. The app's field is flat facets, which mirror like broken glass; real foil is bent, not broken. So: the field
 * seen very blurred for the large turns, creases of two sizes over it, and slow bows.
 */
/*?lain*/fn foilOwn(m: Mat) -> mat2x2f {
  // (the axes of the piece, as its columns; mirrored: the second one the other way)
  let t = select(m.fleck.x - 10.0, m.fleck.x - 20.0, m.fleck.x > 18.0); let x = vec2f(cos(t), sin(t));
  return mat2x2f(x, select(vec2f(-x.y, x.x), vec2f(x.y, -x.x), m.fleck.x > 18.0));
}
// (a slope there is turned back to the card)
fn foilBack(m: Mat, s: vec2f) -> vec2f { foilLain = false; if (m.fleck.x > 9.0) { return foilOwn(m) * s; } return s; }
/*!*/fn foilSlope(m: Mat, p/*?lain*/At/*!*/: vec2f, px: f32) -> vec2f {
/*?lain*/  // (its creases go with the piece: looked up where they are on it, and the same on any card)
  var p = pAt; if (m.fleck.x > 9.0) { foilLain = true; p = (pAt - m.fleck.yz) * foilOwn(m); }
/*!*/  let q = p + fract(m.fleck.w * vec2f(7.13, 13.7)) * 97.0; // (the squares the field is laid in: their borders wander like creases do, and are round)
  let wander = 3.2 * vec2f(vnoise(q * 0.11 + 3.0), vnoise(q * 0.11 + 51.0)) + 0.9 * vec2f(vnoise(q * 0.45 + 7.0), vnoise(q * 0.45 + 77.0)) + 0.3 * (vec2f(walkRand(), walkRand()) - 0.5);
  let k = foilPatch((q + wander) / ${FOIL_PATCH_MM.toFixed(1)}); let fM = mat2x2f(k.x, k.y, -k.y, k.x);
  let at = fM * q + k.zw * m.incl.w * 4.0;
  let bent = q + 0.55 * vec2f(vnoise(q * 0.5 + 31.0), vnoise(q * 0.5 + 87.0)) + 0.12 * vec2f(vnoise(q * 1.9 + 5.0), vnoise(q * 1.9 + 63.0));
  var c = 0.62 * pSlope(pTap(at, m.incl.w, 4, max(px, FOIL_ROUND/*?mirror*/ * select(1.0, MIRROR_ROUND, calmFoil())/*!*/))) * fM;
  // (loops, not calls side by side: the driver copies what is called into every place that calls)
  for (var i = 0; i < 3; i++) {
    let f = creases(select(select(bent / 1.3, MAT_TURN * bent / 3.1, i == 1), bent / vec2f(8.5, 6.0), i == 0), select(select(91.0, 57.0, i == 1), 3.0, i == 0));
    c += select(select(0.5 * smoothstep(0.35, 0.75, vnoise(q * 0.16 + 13.0)) * f, f * MAT_TURN, i == 1), 1.35 * f, i == 0)/*?mirror*/ * select(1.0, MIRROR_CALM, i > 0 && calmFoil())/*!*/;
  }
  let e = 0.05; var h = vec3f(0.0); for (var i = 0; i < 3; i++) { h[i] = bows(q + vec2f(select(0.0, e, i == 1), select(0.0, e, i == 2))); }
  return /*?lain*/foilBack(m, /*!*/c * m.relief.w + (h.yz - h.x) / e/*?lain*/)/*!*/;
}
const FOIL_ROUND = 0.6;    // mm: how round the large turns are
/** So far the light of a flash gets down between the hairs of a fur past those in its way, mm, on average: nylon is clear, and here each hair stopped all of it. By eye, beside a real pipe cleaner. */
const FUR_LETS = 2.0;
/** The fibres of a fluffy ball and of cotton wool are lighter than the whole for what is lost from one to the next (shape/pom.ts pileOf): of both this much less, or the ball was a flat disc in neon. */
const FUR_BALL = 0.3;
var<private> furLets: f32;
const FOIL_ROUGH = 0.11;   // GGX alpha of rolled aluminium: a soft edge to what it mirrors
fn bows(q: vec2f) -> f32 { return 0.5 * vnoise(q * 0.21) + 0.13 * vnoise(q * 0.6 + 9.0)/*?mirror*/ + select(0.0, MIRROR_BOW * vnoise(MAT_TURN * q * 0.07 + 23.0), gleamFoil)/*!*/; }
var<private> wr: u32;
fn walkRand() -> f32 { wr = wr * 747796405u + 2891336453u; let w = ((wr >> ((wr >> 28u) + 4u)) ^ wr) * 277803737u; return f32((w >> 22u) ^ w) * 2.3283064e-10; }
/** The fibres at a point of the card: slope, tone of the top fibre, height mm. */
struct Fibre { slope: vec2f, tone: f32, h: f32 };
const TONE_SD = 0.42;   // of matTap's tone
const SHINE_SEEN = 0.8;  // of the fibres' own reflectance, what comes back on average between fibres that shade each other
const MAT_TURN = mat2x2f(0.8290376, 0.5591929, -0.5591929, 0.8290376);
fn matTap(M: Matter, p: vec2f, lod: f32) -> Fibre {
  // two mats of unlike size laid over each other: the tile does not show
  let q = p / select(1.0, M.nature.x, M.nature.x > 0.0) + fract(M.seed * vec2f(7.13, 13.7)) * 97.0; let ly = i32(M.mat);
  let a = textureSampleLevel(matTex, paperSamp, q / ${MAT_MM}.0, ly, lod) * 255.0 / 127.0 - 1.003937;
  let b = textureSampleLevel(matTex, paperSamp, (MAT_TURN * q) / ${(MAT_MM * 1.31).toFixed(3)} + 0.37, ly, lod) * 255.0 / 127.0 - 1.003937;
  return Fibre((a.xy + (b.xy * MAT_TURN) * 0.76) * (0.75 * ${MAT_SLOPE} * M.relief), 0.75 * (a.z + b.z), (a.w + b.w) * (0.75 * ${MAT_HEIGHT} * M.relief));
}
/** The very best photo (photo/fine.ts): its dots are 0.03 to 0.05 mm wide, and single fibres show. */
fn fineDots() -> bool { return (P.flags & F_FINE) != 0u; }
/** What is finer than two pixels is no bump in the picture: it is averaged away. px: mm per pixel */
fn matLod(px: f32) -> f32 { return clamp(log2(px * ${(2048 / MAT_MM).toFixed(1)}) - select(0.6, FINE_LOD, fineDots()), 0.0, 5.0); }
/** How unevenly single fibres took the dye. Where one sees each by itself the difference is there whole: what the mats leave of it is that of two of them mixed, and measured on dots wider than a fibre. */
fn fibreDye(M: Matter) -> f32 { return M.dye * select(1.0, FINE_DYE, fineDots()); }
fn dyeSpread(k: f32) -> f32 { return clamp(k, select(-0.8, -0.9, fineDots()), select(0.9, 1.1, fineDots())); }
const FINE_LOD = 1.2; const FINE_DYE = 1.7;
/** Is the way from the height of the point out along w free of higher fibres? */
fn fibresOpen(M: Matter, p: vec2f, h0: f32, w: vec3f, ng: vec3f) -> bool {
  if (M.relief <= 0.0 || abs(ng.z) < 0.5) { return true; }
  let up = dot(w, ng); let flat_ = w.xy - ng.xy * up; let l = length(flat_);
  if (l < 0.05) { return true; }
  let rise = up / l; let dir = flat_ / l; let top = 3.0 * M.sd * M.relief;
  var x = 0.012 * (0.5 + walkRand());
  for (var i = 0; i < 9; i++) {
    let h = h0 + 0.0008 + x * rise;
    if (h > top) { return true; }
    if (matTap(M, p + dir * x, fibreLod).h > h) { return false; }
    x *= 1.45;
  }
  return true;
}
/** The fibres the light comes out of, and how high it does: where the next rays start. Height over 0.5: outside of them (a cut, the back). */
var<private> fibres: Matter;
var<private> fibreH: f32;
var<private> fibreLod: f32;
/** Light left the paper here, under clear glue this deep (w, mm; 0: it did not). */
var<private> bed: vec4f;
/** What fibresLet() found about the light that gets there: more or less than bare paper would have (Lens in clear.ts). */
var<private> lensed: f32 = 1.0;
fn solidBelow(o: vec3f, d: vec3f, far: f32) -> Hit {
  var h = Hit(0.0, NONE, 0.0, 0.0);
  for (var i = 0; i < 13; i++) { h = traceRay(/*?leaf*/outPos(/*!*/o/*?leaf*/)/*!*/, /*?leaf*/outDir(/*!*/d/*?leaf*/)/*!*/, h.t, far, false, h.tri); if (h.tri == NONE || (tris[h.tri].mat & FILM) == 0u) { break; } }
  return h;
}
/** Does a ray that leaves here towards w get past the higher fibres round it? */
fn fibresLet(p: vec3f, w: vec3f, ng: vec3f) -> bool {
/*?clear*/  lensed = 1.0; if (bed.w > 0.0) {
    if (lens.on) { if (ng.z <= 0.5) { lensed = select(LENS_WALL, skinWall(w), lens.skin); } else if (lens.skin) { lensed = skinLight(bed.xyz, w); } else { lensed = lensLight(bed.xyz, w); } if (lensed <= 0.0) { return false; } }
    // (from the skin of clear glue it still has to get down to its bed: a sheet that stands in or beside the glue is in the way. Without this the shadow
    //  along an edge broke off where the glue began, and what was left on bare card looked like stains. Straight, not bent as glue would: with the true,
    //  narrower shadow the bare spots still stood out)
    if (dot(w, ng) > 0.0 && solidBelow(bed.xyz, w, max(4.0, bed.w)).tri != NONE) { return false; }
  }/*!*/
  return fibreH > 0.5 || fibres.kind < 0.5 || fibresOpen(fibres, p.xy, fibreH, w, ng); }
fn absorption(depth: f32, col: vec3f) -> vec3f {
  let y = clamp(${DEPTH_ROW}, 0.0, ${DEPTHS - 1}.0); let y0 = i32(min(floor(y), ${DEPTHS - 2}.0)); let fy = y - f32(y0);
  var o = vec3f(0.0);
  for (var c = 0; c < 3; c++) {
    let x = sqrt(clamp(col[c], 0.0, 1.0)) * ${COLOURS - 1}.0; let x0 = i32(min(floor(x), ${COLOURS - 2}.0)); let fx = x - f32(x0);
    let r0 = mix(textureLoad(walkTex, vec2i(x0, y0), 0).x, textureLoad(walkTex, vec2i(x0 + 1, y0), 0).x, fx);
    let r1 = mix(textureLoad(walkTex, vec2i(x0, y0 + 1), 0).x, textureLoad(walkTex, vec2i(x0 + 1, y0 + 1), 0).x, fx);
    let r = mix(r0, r1, fy); o[c] = r * r;
  }
  return o;
}
/** Colour of the sheet itself, and what of white the ink on it leaves (there and back), at a point of its face. */
struct Dye { base: vec3f, ink: vec3f };
/** What a share more of dye does to each colour of light, in ln, in luminance as much as if all became darker alike. (More dye takes little from the light a sheet throws back anyway and
 *  most from the rest: d ln R = -(1 - R) / (1 + R) per share. So blue has deeper and paler blue in it, not grey patches. Measured on references 08 kids-cutout-collage-flowers.) */
fn dyeShare(col: vec3f) -> vec3f {
  let Y = vec3f(0.2126, 0.7152, 0.0722) * max(col, vec3f(1e-3)); let K = (1.0 - col) / (1.0 + col);
  return K * (Y.x + Y.y + Y.z) / max(dot(Y, K), 1e-3);
}
/** How far one mm on the card is in the picture of the sheet (its two columns); 0 = not known. Set by BODY_STEP. */
var<private> uvMm: mat2x2f;
const INK_SHEEN = vec2f(0.24, 0.027);   // roughness and mirroring of paper full of dark ink. ESTIMATE
/** Bare paper that hot glue ran into: its fibres are soaked, and light goes deeper into the dye before it is out again. White has none, and a coated sheet lets no glue in.
 *  (Video of glue on brown and pale board, reference 06b: beside the paper it takes 0 to 30 % more from blue than from red.) */
fn soaked(c: vec3f) -> vec3f { return pow(max(c, vec3f(1e-3)) / max(1e-3, max(c.x, max(c.y, c.z))), vec3f(SOAKED)); }
const SOAKED = 0.2;
const WET_RELIEF = 0.6;   // how much of the light and shade of its fibres paper keeps under clear glue, which fills the gaps between them
const DRIED_RELIEF = 0.65;   // and of its tooth under white glue that dried: a film a few hundredths of a mm thick lies down into it and softens it
const PAINT_PITS = 0.3;   // how much more of a printed or painted colour lies in the pits of watercolour paper than on its tops
/** Ink creeps along the fibres before it dries: the picture is looked up a little beside the point, so edges in it fray. mm */
const CREEP = 0.05;
const MISSED = 0.055;   // mm
const HAIRS = 0.3;
const SHEEN_LEFT = 0.4; const DULLER = 0.03; const DEEPER = 0.1;   // (real strong papers in photos are a little darker and greyer than ours: mean of the calm spots of red, yellow and green cards, 2 Jan)
const STREAK = 0.034; const FINE_STREAK = 0.023; const PALE_FIBRE = 0.07;   // (dyed construction paper, nature.ts streaks. They stand for fibres too fine to see: where those show, less of it. At twice this it looked like felt: from 0.7 to 2.8 mm a scanned sheet and real collages vary 1 to 2 %, green pieces of ours did 3 to 4 %)
const INK_UNEVEN = 0.2;
const OWN_INK = 0.1;   // how much more or less of one ink there is in a place, whatever the others do (reference 09, patches beside a ruler)
const TIPS = 0.0095;   // how much the pale tips add on average: taken off everywhere, so that a print keeps its colour
${PRINT_WGSL(DEPTHS)}${DROPS_WGSL(DEPTHS + NOISE_SIDE)}${FELT_WGSL}
${NATURE_WGSL}
${DARK_FIBRES_WGSL}
${CREASE_WGSL}${PILE_WGSL}
/** Where the sheet broke: along its creases, and where it was crumpled and smoothed out again (smoothed.ts). */
fn brokenAt(m: Mat, M: Matter, uv: vec2f, mm: vec2f, px: f32) -> vec2f {
  let z = tornAt(M, uv, mm); if (m.old.w <= 0.0) { return z; }
  let t = smoothedAt(m, mm, px).w; return select(z, vec2f(t, 1.0), t > z.x);
}
fn inkAt(m: Mat, M: Matter, uv: vec2f, mm: vec2f, px: f32, f: Fibre) -> Dye {
  // the clouds of a sheet (where fibres lie closer) and how high this fibre stands, in its own spread
  var cloud = 0.0; var blotch = 0.0; let high = clamp(f.h / max(1e-5, M.sd * M.relief), -4.0, 4.0);
  if (m.form.x > 0.0) { let W = weaveOf(m); let q = ownPlace(m, mm); cloud = pH(pTap(q, W.mm, W.clouds, px).r); blotch = pH(pTap(mat2x2f(0.8, 0.6, -0.6, 0.8) * q, W.mm * 1.7, W.clouds, px).a); }
  var col = m.color; let pm = mm + fract(m.fleck.w * vec2f(7.13, 13.7)) * 97.0;   // (every piece has its own place in the fine patterns)
  let printed = m.sheet.w > 0.5;
  var at = uv;
  if (printed) { at = clamp(uv + uvMm * (select(CREEP, 0.4 * CREEP, m.sheet.w > 1.5) * (vec2f(vnoise(pm * 8.0), vnoise(pm * 8.0 + 31.0)) + 0.7 * vec2f(vnoise(pm * 23.0 + 5.0), vnoise(pm * 23.0 + 57.0)))), vec2f(0.0), vec2f(1.0)); }
  if (m.layer >= 0) {
    var c = textureSampleLevel(atlas, samp, m.uv.xy + at * m.uv.zw, m.layer, 0.0).rgb;
    // (the inks are laid one after the other and never quite on top of each other: a hair of colour along what is dark)
    if (printed && (m.sheet.w < 1.5 || m.sheet.w > 2.5)) {
      let a = 6.2831853 * fract(M.seed * 31.7); let e = uvMm * (MISSED * vec2f(cos(a), sin(a)));
      c.x = textureSampleLevel(atlas, samp, m.uv.xy + clamp(at + e, vec2f(0.0), vec2f(1.0)) * m.uv.zw, m.layer, 0.0).x; c.z = textureSampleLevel(atlas, samp, m.uv.xy + clamp(at - e, vec2f(0.0), vec2f(1.0)) * m.uv.zw, m.layer, 0.0).z;
    }
    col *= c;
  }
  col = min(col, vec3f(0.97));
  if (m.sheet.w > 1.5) { col = printAt(m, M, col, at, px, high, false); }
  else if (printed) { col = printInPaper(m, col, mm, Detail(vec4f(0.0), vec2f(0.0), vec2f(1.6 * high, blotch), cloud, 0.0, 0.0, 0.0, 0.0, 1.0), px); }
  // (the app's colours are what a sheet looks like, its sheen included)
  // (of a dyed sheet less is taken out: from above little of its sheen comes back, and red lost half of the green and blue that keep it from being neon)
  if (m.net > 0.5) { let e = select(1.0, SHEEN_LEFT, softDyed(M) && !printed) * select(m.f0 * clamp(1.49 - 1.17 * m.rough, 0.35, 1.0), SHINE_SEEN * M.f0, m.coat.x <= 0.0 && M.wall < 0.5); col = max((col - e) / (1.0 - e), 0.15 * col); }
  // (light stopped by the next fibre takes on colour twice, but that is well under 1 % of it: measured in an even white room, every paper)
  if (softDyed(M) && !printed) { let y = dot(col, vec3f(0.2126, 0.7152, 0.0722)); let top = max(col.r, max(col.g, col.b)); let s = (top - min(col.r, min(col.g, col.b))) / max(top, 1e-3); col = mix(col, vec3f(y), DULLER * s) * (1.0 - DEEPER * s); }
  let bare = m.sheet.rgb; let old = agedAt(M.nature.y, M.nature.z, M.seed, M.age, mm, select(col, bare, printed));
  if (!printed) {
    // dye settles where the pulp is dense. White has none to settle
    // (a quarter is plain light and dark)
    var cl = m.form.y * cloud + m.form.z * blotch; let own = clamp(dot(col, vec3f(0.2126, 0.7152, 0.0722)), 0.02, 1.0);
    if (M.pulp.x > 0.0) { cl += M.pulp.x * flocs(M, mm, M.pulp.y); if (M.felt.w > 0.5) { cl += M.pulp.x * slowCloud(M, mm); } }
/*?pile*/    // (felt, M.felt.w 2, has clouds of its own: a paper's, on top of them, read as a wool rug)
    if (M.felt.w > 1.5) { cl *= 0.25; }
/*!*/    let uneven = select(1.0, dyedUneven(col, own), M.felt.w > 0.5);
    var c = col * exp(cl * min(-log(own), 1.0) * (0.25 + 0.75 * dyeShare(col)) * uneven);
    // (on a dark sheet the paler colour of the pale fibres below is many times as bright as the sheet: its threads are drawn by darkFibres.ts instead)
    let dark = darkOf(M, m.color, col);
    /*?pile*/if (M.felt.w > 1.5) { c = matted(m, c, mm, px); }
    else /*!*/if (M.felt.w > 0.5) {
      // (no two sheets show them as much, one whose single fibres show, nature.w, more than a smooth one. What takes more dye loses most where the sheet already takes most, as dye does: so red and pink vary in lightness, hardly in colour)
      let k = streaks(M, mm, px); let much = (0.75 + 0.5 * fract(M.seed * 11.7)) * (0.8 + 0.5 * select(M.nature.w, 0.2, M.nature.w < -0.5));
      c *= exp(select(STREAK, FINE_STREAK, fineDots()) * much * k.x * (0.45 + 0.4 * clamp(-log(max(c, vec3f(1e-3))), vec3f(0.0), vec3f(2.5)))); c = mix(c, sqrt(max(c, vec3f(1e-4))), clamp(PALE_FIBRE * much * k.y * min(-log(own), 1.0) * select(1.0, 0.3 * min(-1.0 - M.nature.w, 1.0), M.nature.w < -0.5), 0.0, 0.5) * (1.0 - dark));
    }
    if (M.nature.w > 0.0 && M.felt.w < 1.5) { let k = HAIRS * M.nature.w * dyedHairs(M, mm, px) * min(-log(own), 1.0) * uneven * (1.0 - dark); c = mix(c, sqrt(max(c, vec3f(1e-4))), clamp(k, 0.0, 0.6)) * exp(min(k, 0.0)); }
    if (softDyed(M)) { c = softFlecked(M, lumped(M, c, mm), mm, px); } else if (M.flecks.x > 0.0) { c = flecked(M, c, mm, px); }
    if (M.nature.w < -0.5 && M.felt.w < 1.5 && M.flecks.x <= 0.0 && !strandFelt(weaveOf(m))) {
      // (dark smooth card, which looseOf gives none, has a few all the same: about a third, a little paler than the sheet, none white)
      let card = looseIn(M) < 0.01 && own < 0.12; var f = looseFibres(M, mm, px, select(looseIn(M), 0.4, card));
      if (card) { f = vec2f(1.9 * abs(f.x), 0.0); }
      c = loosened(c, f, min(-log(own), 1.0) * uneven * (1.0 - dark));
    }
    if (dark > 0.0 && !softDyed(M)) { c = threaded(M, c, dark, mm, px); }
    let t = select(markTone(M, mm), vec2f(0.0), M.felt.w > 1.5); c = mix(c, sqrt(max(c, vec3f(1e-4))) * 0.94, clamp(t.y * min(-log(own), 1.0), 0.0, 0.5)) * (1.0 - t.x * vec3f(0.9, 1.0, 1.15)) * old;
    let z = brokenAt(m, M, uv, mm, px); if (z.x > 0.0) { c = tornDye(M, c, z); }
    // undyed specks, 0.1 to 0.2 mm, at random (as Standard's: render/shaders/piece.ts)
    if (m.incl.z > 0.0) { let sp = max(0.0, 0.5 * vnoise(pm / 0.11) + 0.5 * vnoise(mat2x2f(0.8, 0.6, -0.6, 0.8) * pm / 0.13 + 5.0) - 0.54); c = mix(c, pow(max(c, vec3f(1e-4)), vec3f(0.75)), clamp(1.5 * sp * sp * m.incl.z * (1.0 - smoothstep(0.1, 0.2, px)), 0.0, 1.0)); }
    return Dye(c, vec3f(1.0));
  }
  // ink does not reach the bottom of the deepest gaps
  var ink = clamp(col / max(bare, vec3f(1e-3)), vec3f(1e-3), vec3f(1.0));
  // no two fibres take the same amount, and the densest clumps drink most. (the last term keeps the mean what it was)
  let li = log(ink); let ds = INK_UNEVEN * TONE_SD * li;
  // the head goes to and fro: bands, a little more and a little less. Each ink has bands and thin places of its own, so a colour leans to and fro as well
  var laid = vec3f(0.0); if (m.sheet.w < 1.5) { for (var c = 0; c < 3; c++) { let o = 40.0 * M.seed + 23.0 * f32(c);
    laid[c] = 0.08 * (vnoise(vec2f(mm.x * 0.02, mm.y / 0.85) + o) - 0.5) + OWN_INK * (0.6 * vnoise(pm / 0.27 + o) + 0.28 * vnoise(pm / 0.8 + o + 9.0) - 0.44); }
    // (more of one ink where there is less of another: it leans in colour more than in light, else it looks like moss. Greys are mostly black ink: they lean less)
    let all = vec3f((laid.x + laid.y + laid.z) / 3.0); let dull = max(li.x, max(li.y, li.z)) / min(-1e-3, min(li.x, min(li.y, li.z)));
    laid = 0.67 * all + (laid - all) * (1.0 - 0.6 * dull * dull); }
  ink = min(vec3f(1.0), exp(li * (1.0 + laid + clamp(INK_UNEVEN * f.tone, -0.45, 0.6) + 0.045 * clamp(blotch + 0.6 * cloud - 0.35, -2.5, 2.5)) - 0.5 * ds * ds));
  // the tips of the fibres that stand out most were hardly wetted
  ink = max(0.7 * ink, mix(ink, vec3f(1.0), 0.16 * smoothstep(1.9, 3.0, high) - TIPS));
  // (an ink-jet lays each ink in drops of its own, in the mm of the piece, so they turn with it)
  if (m.sheet.w < 1.5) { ink = dropped(ink, select(mm, uv * M.print.xy, M.print.x > 0.0) + M.print.zw); }
  // (on watercolour paper what is wet runs into the pits and stays thin on the tops)
  if (M.felt.z < -0.5) { let paint = smoothstep(0.3, 0.7, 1.0 - min(ink.x, min(ink.y, ink.z))); if (paint > 0.0) { ink = pow(ink, vec3f(clamp(1.0 - PAINT_PITS * paint * pebbleAt(M, mm).z, 0.75, 1.35))); } }
  let z = brokenAt(m, M, uv, mm, px); if (z.x > 0.0) { ink = mix(ink, vec3f(1.0), tornInk(z, m.coat.x > 0.0 || (m.sheet.w > 1.5 && m.sheet.w < 2.5))); }
  return Dye(min(bare, vec3f(0.97)) * old, mix(ink, vec3f(1.0), 0.3 * smoothstep(2.5, 3.4, -high - 0.2 * blotch)));
}
/** Kraft, whose pale strands come from a tile and are curled all alike. */
fn strandFelt(W: Weave) -> bool { return W.own && W.felt && !W.bits; }
/** The same with the strands, ridges and flecks of a paper that has some (surface.ts Weave). */
fn dyeAt(m: Mat, M: Matter, uv: vec2f, mm: vec2f, px: f32, f: Fibre) -> Dye {
  var d = inkAt(m, M, uv, mm, px, f); let W = weaveOf(m);
  if (W.own) {
    let q = ownPlace(m, mm); let t = strandsAt(m, W, q, px); var high = 0.0; if (W.bits) {   // (kraft's felt is there already, in how its fibres take the light: measured beside real kraft)
      high = pH(pTap(q, W.mm, W.tooth, px).a) * W.a + pH(pTap(W.turn * q, W.mm * W.size, W.tooth, px).a) * W.b; }
    // (a card with the mark fibredAs: of kraft's pale strands little is left; fibres of every kind and brown specks come instead, PAP-076)
    let mixed = M.nature.w < -0.5 && strandFelt(W);
    d.base = min(withStrands(m, W, d.base, t.x * m.incl.x * select(1.0, 0.2, mixed) * select(1.0, strandLot(M, mm, darkOf(M, m.color, d.base), t.x), W.felt && !W.bits), min(1.0, t.y * m.incl.y), high, bigBitsAt(m, W, mm)), vec3f(0.97));
    if (mixed) {
      // (on brown as dark as a twig the white ones are few and faint; the rest show by being lighter)
      let f = looseFibres(M, mm, px, looseIn(M)); let dk = darkOf(M, m.color, d.base); d.base = loosened(d.base, vec2f(f.x * (1.2 + 0.4 * dk), f.y * (1.2 - 0.8 * dk)), 1.0);
      let at = mm + 29.0 * fract(M.seed * vec2f(5.3, 2.9)); let sp = smoothstep(0.84, 0.93, 0.6 * vnoise(at / 0.23) + 0.4 * vnoise(mat2x2f(0.8, 0.6, -0.6, 0.8) * at / 0.31 + 3.0)) * (1.0 - smoothstep(0.15, 0.3, px));
      d.base *= mix(vec3f(1.0), vec3f(0.68, 0.62, 0.55), sp * min(-1.0 - M.nature.w, 1.0));
    }
  }
  return d;
}
/** What colour that is to the eye, dye and ink of this one fibre together: for the noise filter, which else sees the even colour of the sheet. */
fn dyeSeen(m: Mat, M: Matter, uv: vec2f, mm: vec2f, px: f32, f: Fibre, even_: vec3f) -> vec3f {
  let d = dyeAt(m, M, uv, mm, px, f);
  let lc = log(clamp(dot(d.base, vec3f(0.2126, 0.7152, 0.0722)), 0.02, 1.0)) * (0.1 + 0.9 * dyeShare(d.base)); let ds = fibreDye(M) * TONE_SD * lc;
  let c = d.base * exp(dyeSpread(fibreDye(M) * darkTone(M, m.color, d.base, f.tone)) * lc - 0.5 * ds * ds);
  if (m.sheet.w < 0.5) { return c; }
  // (half of the light came in through other ink than it goes out through: that half is even)
  return c * sqrt(d.ink * clamp(even_ / max(d.base, vec3f(1e-3)), vec3f(0.0), vec3f(1.0)));
}
fn ownPlace(m: Mat, mm: vec2f) -> vec2f { return weaveOf(m).grain * (mm/*?pile*/ + pileSide/*!*/ + fract(m.fleck.w * vec2f(7.13, 13.7)) * 97.0); }
fn ownSlope(m: Mat, mm: vec2f, px: f32) -> vec2f {
  let W = weaveOf(m); if (!W.own) { return vec2f(0.0); }
  let q = ownPlace(m, mm); return (pSlope(pTap(q, W.mm, W.tooth, px)) * W.a + pSlope(pTap(W.turn * q, W.mm * W.size, W.tooth, px)) * W.turn * W.b) * W.grain * m.relief.y;
}
/** Where light that went in comes out: the point, the surface there, what is left of each colour. */
struct Exit { p: vec3f, n: vec3f, ng: vec3f, w: vec3f, h: f32, back: bool, mat: u32, uv: vec2f };
/** The very best photo: the side of a cut sheet is no smooth slope but the ends of fibres in thin layers, some light and some dark. It turns where the light leaves by them. */
fn cutFibres(e: ptr<function, Exit>) {
  if (!fineDots() || abs((*e).ng.z) > 0.5) { return; }
  let t = normalize(vec2f(-(*e).ng.y, (*e).ng.x)); let q = vec2f(dot((*e).p.xy, t), (*e).p.z);
  let a = vnoise(q / vec2f(0.21, 0.022) + 3.0) - 0.5; let b = vnoise(q / vec2f(0.05, 0.03) + 41.0) - 0.5; let c = vnoise(q / vec2f(0.034, 0.05) + 77.0) - 0.5;
  (*e).n = normalize((*e).n + 1.1 * vec3f(t * (0.7 * b + c), 0.0) + vec3f(0.0, 0.0, 1.2 * a + 0.7 * b)); (*e).w *= 1.0 + 0.5 * (0.6 * a + 0.5 * c);
}
fn bodyWalk(m: Mat, ix: u32, p: vec3f, uv: vec2f, nOut: vec3f, ng: vec3f, px: f32) -> Exit {
  let M = matter[ix];
  let f0 = matTap(M, p.xy, fibreLod);
  let d0 = dyeAt(m, M, uv, p.xy, px, f0);
  // a fibre that took up less dye is paler, one that took more deeper
  // (uneven dye makes a sheet paler on average, dark colours most: the mean stays what the sheet looks like)
  // (not by the whole colour once more: that made yellow orange and green. And not all colours alike: that made blue pale and grey, like felt)
  let lc = log(clamp(dot(d0.base, vec3f(0.2126, 0.7152, 0.0722)), 0.02, 1.0)) * (0.1 + 0.9 * dyeShare(d0.base));
    let ds = fibreDye(M) * TONE_SD * lc;
  // (where strands lie the sheet is denser: less gets through)
  var deep = M.depth; if (M.pad1 > 0.0) { let t = strandsAt(m, weaveOf(m), ownPlace(m, p.xy), px); deep *= 1.0 + M.pad1 * max(t.x, t.y); }
  let a = absorption(deep, clamp(d0.base * exp(dyeSpread(fibreDye(M) * darkTone(M, m.color, d0.base, f0.tone)) * lc - 0.5 * ds * ds), vec3f(0.0), vec3f(1.0)));
  let least = min(a.x, min(a.y, a.z));
  var q = vec3f(0.0); var way = 0.0; var side = 0;   // 0 lost, 1 front, 2 back
  let c0 = sqrt(walkRand()); let t0 = 2.0 * PI * walkRand();
  var d = vec3f(sqrt(1.0 - c0 * c0) * vec2f(cos(t0), sin(t0)), c0);
  var done = 0; /*walks*/
  for (var i = done; i < 600; i++) {
    let s = -log(1.0 - walkRand()); let to = q + d * s;
    if (to.z < 0.0) { let k = -q.z / d.z; way += k; q += d * k; side = 1; break; }
    if (to.z > deep) { let k = (deep - q.z) / d.z; way += k; q += d * k; side = 2; break; }
    q = to; way += s;
    if (way * least > 14.0) { break; }
    let c = 2.0 * walkRand() - 1.0; let t = 2.0 * PI * walkRand();
    d = vec3f(sqrt(max(0.0, 1.0 - c * c)) * vec2f(cos(t), sin(t)), c);
  }
  var e = Exit(p, nOut, ng, vec3f(0.0), f0.h, false, ix, uv);
  if (side == 0) { return e; }
  e.w = exp(-a * way) * sqrt(d0.ink);
  let B = basis(ng); let off = (B * vec3f(q.xy, 0.0)) * M.free; let far = length(off);
  // a sheet nothing comes through (a board, or one on foam pads): what would leave below is lost
  if (side == 2 && m.transmit < 0.01) { e.w = vec3f(0.0); return e; }
  var uv1 = uv;
  if (far > 0.012) {
    // (one place that searches, gone through twice: see the loop over the films in shaders.ts)
    var from_ = p + off + ng * 0.02; var to_ = -ng; var reach = 0.09;
    for (var cut = 0; cut < 2; cut++) {
      let h = solidBelow(from_, to_, reach);
      if (h.tri != NONE && (cut == 1 || (tris[h.tri].mat & MAT_IX) == ix)) {
        let T = tris[h.tri]; let A = attrs[h.tri]; let w0 = 1.0 - h.u - h.v;
        e.p = /*?leaf*/inPos(/*!*/T.v0 + T.e1 * h.u + T.e2 * h.v/*?leaf*/)/*!*/; e.n = normalize(/*?leaf*/inDir(/*!*/A.n0 * w0 + A.n1 * h.u + A.n2 * h.v/*?leaf*/)/*!*/); e.ng = normalize(/*?leaf*/inDir(/*!*/cross(T.e1, T.e2)/*?leaf*/)/*!*/);
        if (cut == 1) { e.mat = T.mat & MAT_IX; e.h = 1.0; cutFibres(&e); return e; }
        uv1 = vec2f(A.u0, A.v0) * w0 + vec2f(A.u1, A.v1) * h.u + vec2f(A.u2, A.v2) * h.v; break;
      }
      // over the edge: it left through the cut (or, going in at the cut, through a face)
      if (cut == 0) { from_ = p + off - ng * (m.thickness * walkRand()); to_ = -(off / far); reach = far; }
    }
  }
  if (side == 2) {
    // out of the back, past the ink there
    e.p -= e.ng * (m.thickness * 0.5); e.ng = -e.ng; e.n = -e.n; e.back = true; e.h = 1.0;
    if (m.behind.w > -1.5) {
      var o = m.behind.rgb;
      if (m.behind.w >= 0.0) { o *= textureSampleLevel(atlas, samp, m.behindUv.xy + uv1 * m.behindUv.zw, i32(m.behind.w), 0.0).rgb; }
      e.w *= sqrt(clamp(o / max(d0.base, vec3f(1e-3)), vec3f(0.0), vec3f(1.0)));
    }
    return e;
  }
  let f1 = matTap(M, e.p.xy, fibreLod); e.h = f1.h;
  let d1 = dyeAt(m, M, uv1, e.p.xy, px, f1); e.w *= sqrt(d1.ink);
  e.uv = uv1; cutFibres(&e);
  if (m.old.z > 0.0 && abs(e.ng.z) > 0.5) { e.n = normalize(e.n - vec3f(smoothedAt(m, e.p.xy, px).xy * sign(e.ng.z), 0.0)); }
  if (abs(e.ng.z) > 0.5) { e.n = normalize(e.n - vec3f((f1.slope + bodyTooth(M) * feltSlope(M, e.p.xy) + ownSlope(m, e.p.xy, px)) * sign(e.ng.z), 0.0)); }
  return e;
}
${GLEAM_WGSL}${MIRROR_WGSL}${GLITTER_WGSL}${WOOL_WGSL}/*?grip*/${GRIP_WGSL}/*!*/${CLEAR_WGSL}${CLEAR_OUT}`;

/** In the noise filter: two colours on one sheet are an edge too (light scatters from one into the other, and would be smeared on). */
export const COLOUR_EDGE = /* wgsl */ `    if (k != i) { w *= exp(-5.0 * max(0.0, length(log(alb(i)) - log(alb(k))) - 0.3)); }
`;

/**
 * In the noise filter: how light follows the slope of the paper is fitted to the pixels around (a plane through them, least squares), and
 * the pixel gets what its own slope says. So the tooth of a sheet stays, fine and coarse alike, and only what does not go with it is noise.
 */
export const RELIEF_SUMS = /* wgsl */ `  var nm = vec2f(0.0); var nn = vec3f(0.0); var cx = vec3f(0.0); var cy = vec3f(0.0);
`;
export const RELIEF_TAP = /* wgsl */ `    let dn = nq.xy - n.xy; nm += w * dn; nn += w * vec3f(dn.x * dn.x, dn.y * dn.y, dn.x * dn.y); cx += w * dn.x * s.rgb; cy += w * dn.y * s.rgb;
`;
export const RELIEF_FIT = /* wgsl */ `  {
    // (seen from the pixel's own slope: the value at 0 is wanted)
    let m = nm / ws; let v = nn / ws - vec3f(m * m, m.x * m.y) + vec3f(2e-6, 2e-6, 0.0); let det = v.x * v.y - v.z * v.z;
    let gx = cx / ws - m.x * r.rgb; let gy = cy / ws - m.y * r.rgb;
    let bx = (v.y * gx - v.z * gy) / det; let by = (v.x * gy - v.z * gx) / det;
    let at = r.rgb - bx * m.x - by * m.y; r = vec4f(clamp(at, 0.6 * r.rgb, 1.6 * r.rgb), r.w);
  }
`;

/** In main(), at the start of every stretch of the path. */
export const BODY_START = /* wgsl */ `      over.on = 0u; lens.on = false; lens.skin = false; furLets = 0.0; footAt = 1e3; skinHit = 0u; fair = 1.0; bed = vec4f(0.0);/*?grip*/ pressedIn = vec2f(0.0);/*!*/ wr = hash(pixSeed ^ hash(sampleIx * 0x9e3779b9u + b * 0x51ed270bu));
      even = -1.0; if (b == 0u) { even = fract(f32(hash(pixSeed + 77u) >> 12u) / 1048576.0 + f32(sampleIx) * 0.618034); }
`;

/** In main(), after the surface is known: chooses between outside and inside, and moves the point to where the light comes out. */
export const BODY_STEP = /* wgsl */ `
      fibres = Matter(); fibreH = 1.0;
      let ix = T.mat & MAT_IX;
      // (tape that stands off the paper: air in between)
      if (over.on == 1u && over.film && dot(over.p - p, over.ng) > over.deep + 0.1) { over.on = 2u; }
      // (the noise filter goes by the top of a clear body, whatever each ray does there: else it takes the two for noise)
      if (b == 0u && skinHit != 0u) { sN += vec4f(select(skinN, vec3f(0.0, 0.0, 1.0), skinHit == 4u) - ns, 0.0); } else if (b == 0u && over.on != 0u && over.ior > 1.0) { sN += vec4f(over.n - ns, 0.0); }
      if (b == 0u && skinHit == 0u && abs(m.thickness - ${PALE_FUR}) < 1e-5) { sN += vec4f(vec3f(0.0, 0.0, 1.0) - ns, 0.0); }   // (and so are the hairs of a white pipe cleaner: shape/pipe.ts)
      // BY THE FLASH OF A PHONE one looks down the hairs of a fur the way the light goes. A hair is drawn as a flat strip (shape/pipe.ts), and a strip that points at the light takes next to none of it: the
      // fur of a pipe cleaner had a black line down its middle. A real hair is clear: light goes in at its tip and its whole side glows. So the more it points at the light, the more it is lit as if it
      // faced it, and the sides of a stem stay a little darker than its middle, as in real photos. (The long edge of its triangle is the way it runs.)
      if (skinHit == 0u && m.paper < 0.5 && byFlash()) {
        if (m.thickness < 0.013 && m.metal < 0.5) {
          let lamp = /*?leaf*/lampIn(/*!*/lead()/*?leaf*/)/*!*/; let to = normalize(lamp.center - p); let way = select(T.e2, T.e1, dot(T.e1, T.e1) > dot(T.e2, T.e2));
          let straight = smoothstep(0.2, 0.9, abs(dot(normalize(/*?leaf*/inDir(/*!*/way/*?leaf*/)/*!*/), to))) * select(FUR_BALL, 1.0, m.thickness > 0.01);
          s.nd = normalize(mix(s.nd, to, straight)); furLets = FUR_LETS * straight;
        }
        // (and the twisted wire in it is bare steel: short white dashes)
        if (m.thickness > 0.25 && m.f0 > 0.45 && m.metal < 0.5) { s.F0 = vec3f(0.85); s.a = 0.22; furLets = 2.0 * FUR_LETS; }
      }
/*?wool*/      if (b == 0u && skinHit == 0u && abs(m.thickness - ${WOOL_FIBRE}) < 1e-5) { sN += vec4f(vec3f(0.0, 0.0, 1.0) - ns, 0.0); }   // (fibres thinner than a pixel: one soft ground to the noise filter)
      if (skinHit == 4u) { p = woolP; ng = woolNg; up = p + ng * 1e-3; down = p; }/*!*/
      if (skinHit != 0u) {
        s.n = skinN; s.nd = skinN; s.ng = ng; s.k = 0.0; s.pT = 0.0; s.T = vec3f(0.0); s.wc = 0.0;
        if (skinHit == 2u) { s.R = vec3f(0.0); s.m = 1.0; s.F0 = vec3f(1.0); s.a = skinA; s.pS = 1.0; s.w = sharpness(skinA); }
        else { s.R = vec3f(1.0); s.m = 0.0; s.F0 = vec3f(0.0); s.pS = 0.0; s.w = 0.0; }
      } else if (paint.x >= 0.0 && over.on != 0u) {
        // ink or paint below: it shines no more where it is wetted, and its light leaves from the top
        if (over.on == 1u) { s.m = 0.0; s.k = 0.0; s.F0 = vec3f(0.0); s.pS = 0.0; }
        thr *= (1.0 - over.milk) * exp(-over.eat * over.deep * 1.6); up = over.p;
      }
/*?foil*//*?mirror*/      // (only what the camera sees in foil, or in foil in foil: the light that foil throws on the paper round it stays as it was)
      let straight = b == 0u || gleamFoil; gleamFoil = false;
/*!*/      if (paint.x < 0.0 && skinHit == 0u && m.paper > 0.5 && m.metal > 0.5 && m.extra.x == 0.0 && abs(ng.z) > 0.5) {
/*?mirror*/        gleamFoil = straight && m.extra.z < 0.0;
        // (under clear tape: what it mirrors leaves from the top of the tape. From below it the ray met that top from within and was thrown down again, so taped foil was dull)
        if (m.extra.z < -1.5 && over.on != 0u && over.film) { thr *= (1.0 - over.milk) * exp(-over.eat * over.deep); up = over.p; }
/*!*/        let px = select(P.view.z, 2.0 * length(P.camRight) * h.t, P.tilted > 0.5) / f32(P.size.x);
        var by = foilSlope(m, p.xy, px); if (m.old.z > 0.0) { by += smoothedAt(m, p.xy, px).xy; }
        let bent = normalize(nOut - vec3f(by * sign(ng.z), 0.0));
        if (dot(bent, wo) > 0.02) { s.n = bent; s.nd = bent; if (b == 0u) { sN += vec4f(bent - ns, 0.0); } }
        s.a = FOIL_ROUGH; s.w = sharpness(s.a); s.F0 = 0.04 + 0.92 * (s.F0 - 0.012) / 0.988;   // (under a clear lacquer, which mirrors white)
/*?mirror*/        if (gleamFoil) {
          let hue = max(s.F0 - 0.04, vec3f(1e-3)); let top = max(hue.r, max(hue.g, hue.b)); let dyed = smoothstep(0.1, 0.4, 1.0 - min(hue.r, min(hue.g, hue.b)) / top);
          s.a = mix(select(MIRROR_GLINT, MIRROR_ROUGH, scn.lights[0].p1 == 1.0), MIRROR_GLINT, dyed); if (byFlash()) { s.a = MIRROR_FLASH; } s.w = sharpness(s.a); s.R *= 0.3;
          s.F0 = mix(s.F0, min(vec3f(1.0), 0.04 + hue * (pow(top, MIRROR_DYE) / top)), dyed);
        }
/*!*/        // (where it was bent sharply the metal is cracked: its paper shows)
        let z = tornAt(matter[ix], uv, p.xy); if (z.x > 0.0 && walkRand() < tornInk(z, true)) { s.m = 0.0; s.F0 = vec3f(0.0); s.pS = 0.0; s.R = 0.9 * matter[ix].core.rgb; }
      }
/*!*//*?chips*/      if (paint.x < 0.0 && skinHit == 0u && m.paper > 0.5 && m.extra.x > 0.0 && abs(ng.z) > 0.5) {
        // glitter card: chips all over, in dyed glue
        var dye = m.color; if (m.layer >= 0) { dye *= textureSampleLevel(atlas, samp, m.uv.xy + uv * m.uv.zw, m.layer, 0.0).rgb; }
        let k = chipAt(p.xy, m.extra.x * mix(0.8, 1.25, cardBright(dye)), m.fleck.w, 3, 0.95, 0.42, NONE, vec2f(0.0), mat2x2f(0.0, 0.0, 0.0, 0.0));
        s.k = 0.0; s.T = vec3f(0.0); s.pT = 0.0;
        dye = cardDye(dye); let bare = k.on && cardBare(k, dye);
        if (k.on && walkRand() < select(CARD_GLOW, bareGlow(dye), bare) + 0.3 * cardLight(dye)) { s.m = 0.0; s.F0 = vec3f(0.0); s.pS = 0.0; s.R = cardGlow(k, dye, bare); s.n = normalize(nOut - vec3f(0.6 * k.lean * sign(ng.z), 0.0)); s.nd = s.n; }
        else if (k.on) {
          var bent = normalize(nOut - vec3f(k.lean * sign(ng.z), 0.0)); if (dot(bent, wo) < 0.05) { bent = nOut; }
          s.n = bent; s.nd = bent; s.a = select(CHIP_ROUGH, bareRough(dye), bare); s.w = 1.0; s.m = 1.0; s.R = vec3f(0.0); s.pS = 1.0; s.F0 = chipMirrors(select(dye, vec3f(0.92), bare), clamp(dot(bent, wo), 0.0, 1.0), k.deep);
        } else { s.m = 0.0; s.F0 = vec3f(0.0); s.pS = 0.0; s.R = 0.8 * dye; s.n = nOut; s.nd = nOut; }
        if (b == 0u) { sN += vec4f(s.n - ns, 0.0); sA += vec4f(thr / fair * (s.F0 + s.R - col), 0.0); }
      }
/*!*/${PILE_STEP}      if (/*?pile*/!loose && /*!*/paint.x < 0.0 && matter[ix].kind == 1.0 && (P.flags & F_WHITE) == 0u) {
        let M = matter[ix]; fibres = M;
        uvMm = mat2x2f(0.0, 0.0, 0.0, 0.0);
        if (m.sheet.w > 0.5 && abs(ng.z) > 0.5) { uvMm = uvPerMm(h.tri); }
        let pxMm = select(P.view.z, 2.0 * length(P.camRight) * h.t, P.tilted > 0.5) / f32(P.size.x); fibreLod = matLod(pxMm);
        // dots and toner are colour, not noise: the filter is told of them
        if (m.sheet.w > 1.5) { let tone = col; col = printAt(m, M, tone, uv, pxMm, 0.0, true); if (b == 0u) { sA += vec4f(thr / fair * (col - tone), 0.0); } }
        // where the printed skin is torn off (materials.ts BARE) there is no coating
        if (s.k > 0.0 && m.layer >= 0) { let a = textureSampleLevel(atlas, samp, m.uv.xy + uv * m.uv.zw, m.layer, 0.0).a; if (a > 0.4 && a < 0.6) { s.k = 0.0; s.m = 1.0; } }
        // the outside: each fibre with its own small shine
        if (M.wall < 0.5) {
          let f = matTap(M, p.xy, fibreLod); fibreH = f.h;
          if (abs(ng.z) > 0.5) { s.n = normalize(s.n - vec3f((f.slope + feltSlope(M, p.xy)) * sign(ng.z), 0.0)); }
          if (s.k <= 0.0) { s.a = M.gloss; s.F0 = vec3f(M.f0); }
          let z = brokenAt(m, M, uv, p.xy, pxMm).x; if (z > 0.0) { s.k *= 1.0 - min(1.0, 1.2 * z); s.n = normalize(s.n - vec3f(1.4 * z * f.slope * sign(ng.z), 0.0)); }
          // toner is plastic, melted on: smooth and a little glossy where it lies thick
          if (m.sheet.w > 1.5 && m.sheet.w < 2.5) {
            let thick = (1.0 - z) * smoothstep(0.6, 0.15, dot(col, vec3f(0.3333)) / max(0.05, dot(m.sheet.rgb, vec3f(0.3333))));
            s.a = mix(s.a, 0.3, thick); s.F0 = mix(s.F0, vec3f(0.035), thick); s.n = normalize(mix(s.n, ns, 0.6 * thick));
          }
          // ink that soaked in leaves its binder between the fibres: a little smoother and glossier the more of it there is, in patches (INK_SHEEN)
          if (m.sheet.w > 0.5 && m.sheet.w < 1.5 && s.k <= 0.0) {
            let full = (1.0 - z) * smoothstep(0.8, 0.12, dot(col, vec3f(0.3333)) / max(0.05, dot(m.sheet.rgb, vec3f(0.3333)))) * (0.45 + 0.55 * smoothstep(0.3, 0.7, 0.6 * vnoise(p.xy / 0.9 + 3.0) + 0.4 * vnoise(p.xy / 0.21)));
            s.a = mix(s.a, INK_SHEEN.x, full); s.F0 = mix(s.F0, vec3f(INK_SHEEN.y), full);
          }
          // (what the noise filter knows of the paper: its shine is part of the colour, and fibres are no noise)
          // (and it is told how unevenly the fibres took dye or ink: it took that for noise, and a third of the finest grain in print was gone. White has none)
          if (b == 0u && over.on == 0u && (M.white.w <= 0.5 || m.sheet.w > 0.5 || softDyed(M))) { sA += vec4f(thr / fair * (dyeSeen(m, M, uv, p.xy, pxMm, f, col) - col), 0.0); }
          if (b == 0u && lens.on) { sN += vec4f(WET_RELIEF * (s.n - ns), 0.0); }
          // (the same under dried white glue: else the filter smooths the tooth away again)
          let dried = over.on != 0u && over.ior > 1.0 && !over.film && !lens.on;
          if (b == 0u && dried) { sN += vec4f(DRIED_RELIEF * (s.n - ns), 0.0); if (M.white.w <= 0.5 || m.sheet.w > 0.5) { sA += vec4f(thr / fair * (dyeSeen(m, M, uv, p.xy, pxMm, f, col) - col), 0.0); } }
          if (b == 0u && (over.on == 0u || over.ior == 1.0)) { sA += vec4f(thr / fair * M.f0, 0.0); sN += vec4f(s.n - ns, 0.0); }
        }
        if (over.on == 1u) { s.m = 0.0; s.k = 0.0; }   // (wetted: no skin of its own)
        let shineF = s.m * schlick(s.F0, clamp(dot(wo, s.n), 0.0, 1.0)) + s.k * schlick(vec3f(s.fc), clamp(dot(wo, s.nc), 0.0, 1.0)); let shine = max(shineF.x, max(shineF.y, shineF.z));
        let go = select(clamp(2.0 * shine, 0.08, 0.8), 0.0, over.on == 1u);
        if (rand2().x < go) { thr /= go; if (over.on != 0u && over.ior > 1.0) { up = over.p; } s.R = vec3f(0.0); s.T = vec3f(0.0); s.pT = 0.0; s.pS = 1.0; }
        else {
          var e: Exit; var last = Exit(p, nOut, ng, vec3f(1.0), 0.0, false, ix, uv);
          thr *= (1.0 - shineF) / (1.0 - go);
          // (white paper loses next to nothing on its way through the sheet, so its own white cannot be a matter of dye: it was cut off there, and every white came out the same)
          if (M.white.w > 0.5) { let own = whiteAt(M, p.xy, pxMm); if (b == 0u) { sA += vec4f(thr / fair * col * (own - 1.0), 0.0); } thr *= own; }
          for (var r = 0u; r < 24u; r++) {
            e = bodyWalk(m, ix, last.p, last.uv, nOut, ng, pxMm); thr *= e.w;
            if (over.on == 0u || e.back || e.mat != ix || max(thr.x, max(thr.y, thr.z)) < 1e-4) { break; }
            last.p = e.p; last.uv = e.uv;
            /*?clear*/if (leaveClear(e, ix, &thr, &last)) { break; }/*!*/
          }
          if (max(thr.x, max(thr.y, thr.z)) < 1e-4) { break; }
          p = e.p; ng = e.ng; fibreH = e.h; fibres = matter[e.mat];
          s.R = vec3f(1.0); s.T = vec3f(0.0); s.pT = 0.0; s.pS = 0.0; s.m = 0.0; s.k = 0.0; s.F0 = vec3f(0.0); s.n = e.n; s.nd = e.n; s.ng = ng; s.w = 0.0; s.wc = 0.0;
          up = p; down = p;
          if (!e.back) { up = p - ng * min(P.sink, scn.mats[e.mat].thickness * 0.5); }
          if (over.on != 0u && over.ior > 1.0 && !e.back && e.mat == ix) {
            // out of the skin of what lies on it
            let beside = vec3f((e.p - over.p).xy, 0.0); up = over.p + select(vec3f(0.0), beside, length(beside) < 3.0);
            // (clear glue does not shade its bed: that lies flat below and gets its light through it. Tape scatters, and does)
            if (!over.film) { bed = vec4f(e.p, over.deep); if (lens.on && m.coat.x <= 0.0) { thr *= soaked(col); } if (footAt < 1e2) { let rim = footTone(e.p.xy, select(clamp(0.5 + 1.2 * M.relief, 0.0, 1.0), 0.0, m.coat.x > 0.0)); thr *= rim; if (b == 0u) { sA += vec4f(thr / fair * (1.0 - 1.0 / rim), 0.0); } } }
            // (under dried white glue the paper stays paper: with a level bed its tooth was gone, and the glued place looked like an opaque patch)
            fibreH = 1.0; s.n = select(normalize(e.ng + DRIED_RELIEF * (e.n - e.ng)), over.n, over.film); if (lens.on) { s.n = normalize(e.ng + WET_RELIEF * (e.n - e.ng)); } if (cockled > 0.0 && !over.film) { s.n = normalize(s.n - vec3f(cockled * cockle(e.p.xy), 0.0)); } s.nd = s.n;
          }
        }
      }
/*?grip*/      // (the paper in the groove of a pen: what of its light leaves here leaves a slope, and its shine too. The noise filter is told)
      if (skinHit == 0u && paint.x < 0.0 && s.n.z > 0.3 && dot(pressedIn, pressedIn) > 1e-6) { let bent = normalize(s.n - vec3f(pressedIn, 0.0)); if (b == 0u) { sN += vec4f(bent - s.n, 0.0); } s.n = bent; s.nd = bent; }
/*!*/`;
/** In main(), before the next ray starts: light stopped between the fibres is scattered once more there. */
export const BODY_BOUNCE = /* wgsl */ `      gleam = min(vec3f(1.0), gMirror / max(f, vec3f(1e-9))); gleamRoof = select(1.0, 0.1, skinHit == 2u); gleamWave = skinHit == 0u && s.m < 0.5; gleamPrint = skinHit == 0u && m.paper > 0.5 && m.extra.w > 0.0;
      if (!fibresLet(p, wi, ng)) {
        thr *= max(col, vec3f(0.02)); wi = cosineDir(rand2(), ng); mirrored = vec3f(0.0); gleam = vec3f(0.0);
      } else { thr *= lensed; }
/*?foil*/      // (a room is not one even brightness: a silver mirror by a window showed it as white over most of itself. What it mirrors has darker things
      // in it, frames, wall and furniture, each in its own direction; the creases are as they were.
      // s.m is not metal, it is 1 for all that has no coat: on older cards white fur lost light at each bounce as soon as there was foil somewhere)
      if (/*?mirror*/!gleamFoil && /*!*//*?lone*/m.paper > 0.5 && m.metal > 0.5 && m.extra.x == 0.0 && /*!*/s.m > 0.5 && max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b)) < 0.12 * max(col.r, max(col.g, col.b))) {
        let a = wi.xy / (max(wi.z, 0.0) + 0.3); let seen = sin(3.4 * a.x + 1.3) * sin(2.7 * a.y - 0.6) + 0.6 * sin(5.9 * a.x - 4.3 * a.y + 2.0);
        thr *= mix(0.3, 1.0, smoothstep(-0.35, 0.25, seen));
      }/*!*/
`;