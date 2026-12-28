/**
 * render-desk: the world pass of the editing view, a finite self-healing cutting mat on an infinite table
 * (design docs/ZOOM_TEXTURES.md 3.7; amendments Z8, Z13 Q4/Q8/Q15, Z14, Z16). Lane N3. Registered by the renderer
 * (render/Renderer.ts, render/deskPass.ts); tests/zoom/desk-harness.mjs compiles it in a private WebGL2 context.
 *
 * WHAT IT DRAWS, per DEVICE pixel, analytically, in physical millimetres (nothing is baked, nothing is sampled):
 *   table  infinite, three kinds (wood planks, laminate, painted bench), own rings / pores / speckle / sheen. Wood (follow-up F1 of W1):
 *          nested elliptical growth rings (cathedral figure) with a smooth earlywood that ends in a HARD-edged latewood band, two
 *          families of hard grain hairlines (0.9 and 0.17 mm apart), pore dashes, per-ring and per-board tone, all at their physical
 *          mm size; laminate: stone-like printed mottle, speckle, soft sheen; bench: satin enamel with orange peel, specks, scratches
 *   mat    rounded box (radius 8 mm, thickness 3 mm): bevel band, rim line, side face, cast shadow and AO on the table,
 *          the printed 10 mm / 50 mm grid (lines 0.30 / 0.55 mm), 5 mm dashed half lines, 1 mm ticks and cm numerals in a
 *          12 mm strip along the top and left edges (4 mm high, of arcs and straight strokes), 30 / 45 / 60 degree rays and a
 *          protractor arc, rubber micro grain, healed scars, ragged ink edges
 *   card   the card shadow on the mat (the SAME millimetre shadow model as the mat shadow, DESK_SHADOW below, which the
 *          photographed table of W7 shares) and an early-out under the card interior (alpha 0: the card composite
 *          covers it)
 *   post   desk vignette (12 %), deterministic triangular dither (the card composite is NOT dithered)
 *
 * SPACE. Canvas millimetres, the card's top-left corner is the origin, x right, y DOWN (workSurface.ts). The printed
 * grid lives in MAT-LOCAL millimetres (x right, y UP from the mat's lower-left corner), the table pattern in
 * TABLE-LOCAL millimetres (mat-local plus WorkTable.offset): both small numbers, so float32 stays exact to zoom 32.
 *
 * FOOTPRINT RULE (the zoom rule of the whole design). Every feature is a function of absolute mm and of the pixel
 * footprint `pix` (mm per device pixel): it keeps its physical size, a feature under about two pixels fades to its MEAN
 * (never to zero or one) and every edge is anti-aliased over one pixel ramp (`u_post.z` pixels). Lattices are never
 * divided by pix (noiseH rule 1), so zooming does not re-arrange anything and there is no moire. All noise comes from
 * noiseH (integer hash, no u_noise, no fract(sin())). Hence the mean colour of the mat and of the table does not change
 * with zoom, and the picture does not crawl when it is panned by a fraction of a pixel (gate G6).
 *
 * COMPILE (Z3, gate G11 <= 0.35 x render-table): every heavy helper has ONE call site, chosen by parameters
 * (bandFbm4, specks, scars, sdDigit, the shadow model); loops have constant bounds; one colour output.
 *
 * UNIFORM BLOCK. The TS spec stays the one source: `deskUniforms()` turns a WorkSurface (mat rect, radius, thickness,
 * line widths, colours, table kind / offset / seed) plus the view and the rig light into the values below; the shader
 * constants that are not per-look (grid pitches, ruler band, digit size, bevel, rim, angle rays) are interpolated from
 * the workSurface.ts exports into the GLSL text, so a change there changes the shader.
 *
 * ORIGIN. `u_originHi + u_originLo` is the device-pixel position (y from the TOP of the viewport) of the canvas
 * origin: hi is an integer, lo the remainder, so `fragCoord - hi` is exact in float32 and the mm position is accurate
 * to well under 0.1 px even 700 mm from the origin at zoom 32 and dpr 2 (gate G17, `splitOrigin`).
 */
import { COLOR, HEADER } from './common';
import { noiseH } from './noiseH';
import { SHEET_RIM } from './sheet';
import {
  MAT_ANGLE_DEG,
  MAT_ARC_MM,
  MAT_BEVEL_MM,
  MAT_BOLD_EVERY_MM,
  MAT_DASH_MM,
  MAT_DIGIT_IN_MM,
  MAT_DIGIT_MM,
  MAT_DIGIT_STEP_MM,
  MAT_DIGIT_STROKE_MM,
  MAT_GRID_MM,
  MAT_HALF_GRID_MM,
  MAT_HALF_LINE_MM,
  MAT_RIM_LINE_MM,
  MAT_RULER_BAND_MM,
  MAT_THICK_MM,
  MAT_TICK_FROM_MM,
  MAT_TICK_LINE_MM,
  MAT_TICK_MM,
  MAT_TICK_TO_MM,
  type Rgb,
  type TableKind,
  type WorkSurface,
} from '../workSurface';

/** The program name W1 registers it under (ARCHITECTURE 7.4 table of render programs). */
export const DESK_PROGRAM = 'render-desk';

/** The lip of the mat's side face, read top-down (design 3.7 asks 1 to 3 mm; a real top-down view has no zoom dependence, so one value). */
export const DESK_SIDE_MM = 1.0;
/** Height of the card's shadow caster above the mat: paper thickness plus the small lift of a card that is never perfectly flat (mm). */
export const DESK_CARD_HEIGHT_MM = 1.2;
/** The same where a bent sheet (sheet/sheet.ts) touches the mat; its rim adds to it. */
export const DESK_CARD_REST_MM = 0.45;
/** The edge ramp of every anti-aliased edge, in device pixels (one pixel plus a little, so that sub-pixel features stay band-limited). */
export const DESK_EDGE_PX = 1.3;
/** Table kind index in the shader. */
export const DESK_TABLE_KIND_INDEX: Readonly<Record<TableKind, number>> = { wood: 0, laminate: 1, bench: 2 };

/** Half the height and width of a digit, measured in the middle of its stroke (mm). */
const DH = (MAT_DIGIT_MM - MAT_DIGIT_STROKE_MM) / 2, DW = (0.575 * MAT_DIGIT_MM - MAT_DIGIT_STROKE_MM) / 2;
interface Digit {
  /** Upper and lower bowl: middle, half width, half height; then the corner cut out of it: beyond `x` on that side, below (upper bowl) or above (lower bowl) `y`. */
  up?: [mid: number, w: number, h: number, side?: 1 | -1, x?: number, y?: number];
  low?: [mid: number, w: number, h: number, side?: 1 | -1, x?: number, y?: number];
  /** Straight strokes from point to point, at most four points. */
  line?: [x: number, y: number][];
}
/** 0 to 8, in halves of the digit's width (x) and height (y); a 9 is a 6 upside down. */
const DIGIT_SHAPES: Digit[] = [
  { up: [0, 1, 1] },
  { line: [[-0.5, 0.62], [0.15, 1], [0.15, -1]] },
  { up: [1 - DW / DH, 1, DW / DH, -1, -0.788, 1 - DW / DH], line: [[0.788, 1 - (1.616 * DW) / DH], [-1, -1], [1, -1]] },
  { up: [0.55, 0.88, 0.45, -1, 0.1, 0.6], low: [-0.45, 1, 0.55, -1, 0.1, -0.6] },
  { line: [[1, -0.42], [-1, -0.42], [0.35, 1], [0.35, -1]] },
  { low: [-0.39, 1, 0.61, -1, 0.6, -0.62], line: [[0.8, 1], [-0.7, 1], [-0.72, 0.1]] },
  { up: [0, 1, 1, 1, 0, 0.58], low: [-0.39, 1, 0.61] },
  { line: [[-1, 1], [1, 1], [-0.2, -1]] },
  { up: [0.55, 0.88, 0.45], low: [-0.45, 1, 0.55] },
];
const FAR = 99;

/** GLSL float literal (never an integer, never exponent form). */
function gf(x: number): string {
  const t = x.toFixed(7).replace(/0+$/, '');
  return t.endsWith('.') ? `${t}0` : t;
}

// ---------------------------------------------------------------------------------------------------------------------
// The shared millimetre shadow model (the card on the mat, the mat on the table; W7 shares it with the photographed table)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * One shadow model in millimetres, for every caster the desk has. `d0` is the signed distance (mm, negative inside) from
 * the caster's outline to the receiver point, `dc` the same distance after moving the point along the light by the
 * caster's height (the point's position seen from the light: the cast shadow). Returns (direct-light occlusion,
 * ambient occlusion), both 0..1. Parts: the cast shadow with a penumbra of 0.02 mm + height x light size, a tight
 * contact line of 0.15 to 0.3 mm, a wide soft tail (`soft` mm), and an AO band of 0.6 to 2 mm hugging the outline.
 * Every length is floored by the pixel footprint with the amplitude scaled down by the same ratio, so a sub-pixel
 * shadow keeps its area (no flicker, no change of the mean). `rectSd` is the signed distance to a rounded box.
 */
export const DESK_SHADOW = /* glsl */ `
float deskRectSd(vec2 p, vec2 centre, vec2 half_, float r) {
  vec2 q = abs(p - centre) - half_ + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
vec2 deskShadow(float d0, float dc, float h, float size, float soft, float softK, float pix) {
  float pen = max(0.02 + h * size, 0.65 * pix);
  float shd = 1.0 - smoothstep(-pen, pen, dc);
  float cl0 = 0.15 + 0.08 * h;
  float cl = max(cl0, 0.7 * pix);
  float contact = 0.45 * (cl0 / cl) * exp(-max(d0, 0.0) / cl);
  float sl = max(soft, pix);
  float tail = softK * (soft / sl) * exp(-max(dc, 0.0) / sl);
  float al0 = 0.6 + 0.8 * h;
  float al = max(al0, 0.7 * pix);
  float ao = 0.3 * (al0 / al) * exp(-max(d0, 0.0) / al) + 0.5 * contact;
  return vec2(clamp(shd + contact + tail, 0.0, 1.0), clamp(ao, 0.0, 1.0));
}
`;

// ---------------------------------------------------------------------------------------------------------------------
// The shader
// ---------------------------------------------------------------------------------------------------------------------

/** Constants of the program that are not per look, interpolated from workSurface.ts (the spec stays the one source). */
export function deskConstants(): string {
  if (MAT_ANGLE_DEG.length !== 3) throw new Error('desk: the ray lanes are packed as a vec3');
  const rayX = MAT_ANGLE_DEG.map((a) => gf(Math.cos((a * Math.PI) / 180))).join(', ');
  const rayY = MAT_ANGLE_DEG.map((a) => gf(Math.sin((a * Math.PI) / 180))).join(', ');
  return `
const float K_BEVEL = ${gf(MAT_BEVEL_MM)};
const float K_RIM = ${gf(MAT_RIM_LINE_MM)};
const float K_SIDE = ${gf(DESK_SIDE_MM)};
const float K_THICK = ${gf(MAT_THICK_MM)};
const float K_GRID = ${gf(MAT_GRID_MM)};
const float K_BOLD = ${gf(MAT_BOLD_EVERY_MM)};
const float K_HALF = ${gf(MAT_HALF_GRID_MM)};
const float K_TICK = ${gf(MAT_TICK_MM)};
const float K_BAND = ${gf(MAT_RULER_BAND_MM)};
const float K_DIGIT = ${gf(MAT_DIGIT_MM)};
const float K_STROKE = ${gf(MAT_DIGIT_STROKE_MM)};
const float K_ARC = ${gf(MAT_ARC_MM)};
const vec3 K_RAYX = vec3(${rayX});   // cos / sin of the three printed angles\nconst vec3 K_RAYY = vec3(${rayY});
`;
}

/** The uniforms of the fragment shader, in declaration order, with their GLSL type (a test keeps this equal to the source). */
export const DESK_UNIFORMS: readonly { readonly name: string; readonly type: 'float' | 'int' | 'vec2' | 'vec3' | 'vec4' }[] = [
  { name: 'u_vp', type: 'vec2' },
  { name: 'u_margin', type: 'float' },
  { name: 'u_pxPerMm', type: 'float' },
  { name: 'u_originHi', type: 'vec2' },
  { name: 'u_originLo', type: 'vec2' },
  { name: 'u_cardRect', type: 'vec4' },
  { name: 'u_cardH', type: 'float' },
  { name: 'u_rim0', type: 'vec4' },
  { name: 'u_rim1', type: 'vec4' },
  { name: 'u_rim2', type: 'vec4' },
  { name: 'u_rim3', type: 'vec4' },
  { name: 'u_matRect', type: 'vec4' },
  { name: 'u_matPar', type: 'vec4' },
  { name: 'u_matOrigin', type: 'vec2' },
  { name: 'u_matCol', type: 'vec4' },
  { name: 'u_inkCol', type: 'vec3' },
  { name: 'u_tableKind', type: 'int' },
  { name: 'u_tableCol', type: 'vec4' },
  { name: 'u_tablePar', type: 'vec4' },
  { name: 'u_lightDir', type: 'vec3' },
  { name: 'u_lightCol', type: 'vec3' },
  { name: 'u_ambCol', type: 'vec3' },
  { name: 'u_lightDist', type: 'float' },
  { name: 'u_post', type: 'vec4' },
  { name: 'u_capMisc', type: 'vec4' },
  { name: 'u_capTone', type: 'vec4' },
  { name: 'u_capTone2', type: 'vec4' },
  { name: 'u_capWb', type: 'vec3' },
  { name: 'u_capGrade', type: 'vec3' },
  { name: 'u_capNoise', type: 'vec4' },
  { name: 'u_capShape', type: 'vec4' },
];

const DESK_UNIFORM_BLOCK = `
uniform vec2 u_vp;          // viewport in device px
uniform float u_margin;     // so many px are drawn beyond the viewport on every side (matKept.ts; 0 on the screen)
uniform float u_pxPerMm;    // device px per millimetre = zoom x dpr x (canvas px per mm)
uniform vec2 u_originHi;    // device px (y from the top) of the canvas origin: integer part
uniform vec2 u_originLo;    // ... and the remainder, so the sum is exact to double precision before it is rounded once
uniform vec4 u_cardRect;    // card x0, y0, x1, y1 (canvas mm)
uniform float u_cardH;      // card shadow caster height above the mat (mm)
${SHEET_RIM}
uniform vec4 u_matRect;     // mat x0, y0, x1, y1 (canvas mm)
uniform vec4 u_matPar;      // corner radius, thickness, fine line width, bold line width (mm)
uniform vec2 u_matOrigin;   // canvas mm of the mat's lower-left corner (print origin)
uniform vec4 u_matCol;      // rgb mat colour (sRGB 0..1), w = seed
uniform vec3 u_inkCol;      // printed line colour (sRGB 0..1)
uniform int u_tableKind;    // 0 wood, 1 laminate, 2 bench
uniform vec4 u_tableCol;    // rgb mean table colour (sRGB 0..1), w = seed
uniform vec4 u_tablePar;    // xy table-local offset (mm), z plank pitch (mm), w unused
uniform vec3 u_lightDir;    // unit vector TOWARDS the key light, canvas axes (x right, y down, z up)
uniform vec3 u_lightCol;    // key light irradiance on a flat surface facing it (linear, tinted by the caller)
uniform vec3 u_ambCol;      // ambient irradiance (linear)
uniform float u_lightDist;  // key light distance above the card centre (mm): only the highlight uses it
uniform vec4 u_post;        // x vignette strength, y dither amplitude (LSB), z edge ramp (device px), w unused
uniform vec4 u_capMisc;     // x capture finishing on (0: the desk is exactly the plain desk), y push contrast about 0.42
uniform vec4 u_capTone;     // tone curve (encoded): x S-curve strength, y black lift, z scale, w shoulder (0 none, 1 from 0.86, 2 from 0.90: toneLut.ts)
uniform vec4 u_capTone2;    // x fade lift, y fade scale, z saturation (linear), w phone shadow lift
uniform vec3 u_capWb;       // white-balance gain (linear, before the tone)
uniform vec3 u_capGrade;    // mood grade (gain on the encoded result)
uniform vec4 u_capNoise;    // luma uniform amp, luma triangular amp, chroma uniform amp (encoded), unused
uniform vec4 u_capShape;    // noise gain over the encoded luma L: x + y * max(0, 1 - z * |L - w|)
`;

const DESK_VARS = `
vec3 gL;   // unit light direction (global: set once in main)
vec3 gH;   // half vector of the finite key light for the current pixel
vec3 gLc;  // key irradiance at this pixel: the key colour with a very gentle fall-off away from the lamp's foot

`;

const TICK_TO = `vec3(${MAT_TICK_TO_MM.map(gf).join(', ')})`;
/** DIGIT_SHAPES as constants of the shader, mm. */
const DIGITS = ((): string => {
  const table = (name: string, row: (d: Digit) => number[]): string => `const vec4 ${name}[${DIGIT_SHAPES.length}] = vec4[](${DIGIT_SHAPES.map((d) => `vec4(${row(d).map(gf).join(', ')})`).join(', ')});`;
  const both = (d: Digit, of: (b: NonNullable<Digit['up']>) => number, none: number): number[] => [d.up, d.low].map((b) => (b ? of(b) : none));
  const line = (d: Digit, of: (p: [number, number]) => number): number[] => [0, 1, 2, 3].map((i) => (d.line ? of(d.line[Math.min(i, d.line.length - 1)]) : FAR));
  return [
    table('D_HALF', (d) => [...both(d, (b) => b[1] * DW, 1), ...both(d, (b) => b[2] * DH, 1)]),
    table('D_MID', (d) => [...both(d, (b) => b[0] * DH, FAR), ...both(d, (b) => b[3] ?? 1, 1)]),
    table('D_CUT', (d) => [...both(d, (b) => (b[4] ?? FAR) * DW, FAR), (d.up?.[5] ?? 0) * DH, (d.low?.[5] ?? 0) * DH]),
    table('D_X', (d) => line(d, (p) => p[0] * DW)),
    table('D_Y', (d) => line(d, (p) => p[1] * DH)),
  ].join('\n');
})();

/**
 * The mat's print by itself, for whoever draws the same mat in another way (a photo of the card). MAT_PRINT_FUNCS needs deskConstants()
 * and nothing else; MAT_INK are the lines of main that work out `ink` (0..1) from mp (mat-local mm, y up), pix and e (mm per pixel, the edge
 * ramp), G.x (the rubber's grain, -1..1), u_matRect and u_matPar.
 */
export const MAT_PRINT_FUNCS = `float stp(float x, float edge, float e) { return smoothstep(edge - 0.5 * e, edge + 0.5 * e, x); }

// A line of width w centred on distance 0 (d = distance to the centre, >= 0), edge ramp e: area preserving (w / we).
float lineCov1(float d, float w, float e) {
  float we = max(w, e);
  return (w / we) * smoothstep(-0.5 * e, 0.5 * e, 0.5 * we - d);
}
// Printed lines, four lanes at once (vec4): a lane is one periodic line family (centres at multiples of its period, any lane
// may be the x or the y family). A line thinner than ~2.5 px gets a wider edge ramp (area preserving), so it stays a smooth
// band-limited signal (half-pixel alias index) instead of a one-pixel flicker; lines of 3 px and more keep the plain ramp
// (crisp, no blur). Every lane fades to its mean w / period once the ramp reaches half the period (no moire). skip > 1.5: every
// skip-th line is left out (a bolder line replaces it), so the resolved lines and the faded mean agree. Packing the lanes
// into vec4 is the compile budget: one body, three call sites.
vec4 gridCov4(vec4 x, vec4 period, vec4 w, float pix, float e, vec4 skip) {
  vec4 d = abs(fract(x / period + 0.5) - 0.5) * period;
  vec4 sk = step(1.5, skip);
  vec4 on = mix(vec4(1.0), step(0.5, mod(floor(x / period + 0.5), max(skip, 1.0))), sk);
  vec4 meanK = 1.0 - sk / max(skip, 1.0);
  vec4 ee = e * (1.0 + 1.1 * (1.0 - smoothstep(0.8, 2.6, w / pix)));
  vec4 we = max(w, ee);
  vec4 cov = (w / we) * smoothstep(-0.5 * ee, 0.5 * ee, 0.5 * we - d);
  return mix(cov * on, w / period * meanK, smoothstep(0.28, 0.5, ee / period));
}
float eFor(float w, float pix, float e) { return e * (1.0 + 1.1 * (1.0 - smoothstep(0.8, 2.6, w / pix))); }
float gridCov(float x, float period, float w, float pix, float e) { return gridCov4(vec4(x), vec4(period), vec4(w), pix, e, vec4(0.0)).x; }
// Ruler tick lengths for the three tick families: (1 mm, 5 mm, 10 mm) from the strip's edge, soft ends.
vec3 tickLen3(float t, float e) { return smoothstep(${gf(MAT_TICK_FROM_MM)} - 0.5 * e, ${gf(MAT_TICK_FROM_MM)} + 0.5 * e, vec3(t)) * (1.0 - smoothstep(${TICK_TO} - 0.5 * e, ${TICK_TO} + 0.5 * e, vec3(t))); }
// rounded box with outward gradient: x = signed distance (<0 inside), yz = outward unit gradient
vec3 sdRBoxG(vec2 p, vec2 hb, float r) {
  vec2 q = abs(p) - hb + r;
  vec2 qp = max(q, 0.0);
  float lq = length(qp);
  vec2 g = lq > 1e-6 ? qp / lq : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  return vec3(lq + min(max(q.x, q.y), 0.0) - r, g * vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0));
}

// The printed layer: fine and bold grid, dashed half lines, angle rays and the protractor arc (mat-local mm, y up).
// Union of independent coverages (1 - prod(1 - a)), so the mean is the same whether the lines are resolved or faded.
// b = the second line family of the print, computed by the caller (ONE gridCov4 call site serves the grid's half lines and dashes and,
// in the ruler strips where the grid is not drawn, the ticks: half lines x, y; dashes along y, x).
float printInk(vec2 q, float pix, float e, float lw, float bw, vec4 b) {
  vec4 a = gridCov4(q.xyxy, vec4(K_GRID, K_GRID, K_BOLD, K_BOLD), vec4(lw, lw, bw, bw), pix, e, vec4(K_BOLD / K_GRID, K_BOLD / K_GRID, 0.0, 0.0));   // fine x, y; bold x, y
  float half_ = mix(0.33, 0.2, smoothstep(0.06, 0.2, pix));   // the half lines step back from further away, or every square looks full
  float keep = (1.0 - 0.8 * a.x) * (1.0 - 0.8 * a.y) * (1.0 - 0.95 * a.z) * (1.0 - 0.95 * a.w) * (1.0 - half_ * b.x * b.z) * (1.0 - half_ * b.y * b.w);
  float we = eFor(0.8 * lw, pix, e);
  float w8 = 0.8 * lw;
  vec3 dr = abs(q.x * K_RAYY - q.y * K_RAYX);
  vec3 cr = (w8 / max(w8, we)) * smoothstep(-0.5 * we, 0.5 * we, 0.5 * max(w8, we) - dr);
  vec3 ray = 1.0 - 0.5 * step(0.0, q.x * K_RAYX + q.y * K_RAYY) * cr;
  float arc = 1.0 - 0.55 * step(0.0, q.x) * step(0.0, q.y) * lineCov1(abs(length(q) - K_ARC), w8, we);
  return 1.0 - keep * ray.x * ray.y * ray.z * arc;
}
// The digits of the ruler: arcs and straight strokes, as they are printed on such mats (DIGITS). p from the middle of the digit, y up.
// Signed distance to the edge of the ink, negative inside. (Numbers from a table, one piece of code for all ten: it has to build fast.)
${DIGITS}
float sdDigit(vec2 p, int n) {
  if (n == 9) { p = -p; n = 6; }   // a 6 upside down
  vec4 half_ = D_HALF[n], mid = D_MID[n], cut = D_CUT[n], x = D_X[n], y = D_Y[n];
  // two bowls: rounded boxes, the upper and the lower one, each open where a corner is cut out of it
  vec2 r = min(half_.xy, half_.zw), qx = abs(p.x) - half_.xy + r, qy = abs(p.y - mid.xy) - half_.zw + r, mx = max(qx, 0.0), my = max(qy, 0.0);
  vec2 bowl = max(abs(sqrt(mx * mx + my * my) + min(max(qx, qy), 0.0) - r), min(mid.zw * p.x - cut.xy, vec2(cut.z - p.y, p.y - cut.w)));
  // three strokes, one after the other
  vec3 ex = x.yzw - x.xyz, ey = y.yzw - y.xyz, px = p.x - x.xyz, py = p.y - y.xyz, k = clamp((px * ex + py * ey) / max(ex * ex + ey * ey, 1e-6), 0.0, 1.0);
  px -= k * ex; py -= k * ey;
  vec3 bar = sqrt(px * px + py * py);
  return min(min(bowl.x, bowl.y), min(bar.x, min(bar.y, bar.z))) - 0.5 * K_STROKE;
}
`;
export const MAT_INK = `    float matW = u_matRect.z - u_matRect.x, matHt = u_matRect.w - u_matRect.y;
    vec2 q = mp + vec2(1.0, 0.8) * (0.03 * G.x);                 // ragged ink edges (about 8 um)
    float inGrid = stp(mp.x, K_BAND, e) * (1.0 - stp(mp.y, matHt - K_BAND, e));
    // ruler strips along the top and left edges: ticks every 1, 5, 10 mm and a numeral every 10 mm (cm)
    bool topStrip = mp.y > matHt - K_BAND;
    bool leftStrip = mp.x < K_BAND;
    bool strip = topStrip || leftStrip;
    float along = topStrip ? mp.x : mp.y;
    float tdist = topStrip ? matHt - mp.y : mp.x;
    // one gridCov4 for both: in a strip the ticks (1, 5, 10 mm), elsewhere the half lines and the dashes
    vec4 bc = gridCov4(strip ? vec4(along) : vec4(q - K_HALF, q.yx - K_HALF), strip ? vec4(K_TICK, K_HALF, K_GRID, 1.0) : vec4(K_GRID, K_GRID, ${gf(MAT_DASH_MM.period)}, ${gf(MAT_DASH_MM.period)}),
                       strip ? vec4(${MAT_TICK_LINE_MM.map(gf).join(', ')}, 0.0) : vec4(${gf(MAT_HALF_LINE_MM)}, ${gf(MAT_HALF_LINE_MM)}, ${gf(MAT_DASH_MM.on)}, ${gf(MAT_DASH_MM.on)}), pix, e, strip ? vec4(K_HALF / K_TICK, K_GRID / K_HALF, 0.0, 0.0) : vec4(0.0));
    float ink = printInk(q, pix, e, u_matPar.z, u_matPar.w, bc) * inGrid;
    float tk = 0.0, num = 0.0;
    if (strip) {
      vec3 tv = bc.xyz * tickLen3(tdist, e);
      tk = 1.0 - (1.0 - tv.x) * (1.0 - tv.y) * (1.0 - tv.z);
      float numVis = smoothstep(2.0, 3.5, K_DIGIT / pix);
      if (numVis > 0.0) {
        int n = int(floor(along / K_GRID + 0.5));
        vec2 loc = topStrip ? vec2(mp.x - float(n) * K_GRID, mp.y - (matHt - ${gf(MAT_DIGIT_IN_MM)})) : vec2(mp.x - ${gf(MAT_DIGIT_IN_MM)}, mp.y - float(n) * K_GRID);
        int cnt = n < 10 ? 1 : (n < 100 ? 2 : 3);
        int slot = int(floor((loc.x + ${gf(MAT_DIGIT_STEP_MM / 2)} * float(cnt)) / ${gf(MAT_DIGIT_STEP_MM)}));
        float dc = -${gf(MAT_DIGIT_STEP_MM / 2)} * float(cnt) + (float(slot) + 0.5) * ${gf(MAT_DIGIT_STEP_MM)};
        int pw = cnt - 1 - slot;
        int dv = pw == 2 ? 100 : (pw == 1 ? 10 : 1);
        float dd = sdDigit(vec2(loc.x - dc, loc.y), (n / dv) % 10);   // outer height = K_DIGIT
        float lim = topStrip ? matW - 6.0 : matHt - K_BAND - 5.0;
        bool valid = n >= 1 && float(n) * K_GRID < lim && slot >= 0 && slot < cnt;
        num = valid ? smoothstep(0.5 * e, -0.5 * e, dd) * numVis : 0.0;
      }
    }
    ink = 1.0 - (1.0 - ink) * (1.0 - 0.9 * tk) * (1.0 - 0.92 * num);
`;

/** Helper functions of the program (everything except main). */
const DESK_FUNCS = `
${MAT_PRINT_FUNCS}// Scratches: one set of rows 22 degrees off the grid (so they never look like a printed line), at most one hairline segment
// per 14 mm of a 6 mm row, 40 um wide, 3 to 8 mm long, about one per 30 cm^2. p in mm. Area preserving, so a sub-pixel scar
// only dims a little. Two hashes, no noise call (compile budget).
float scars(vec2 p, float e, float seed) {
  vec2 r = vec2(0.9272 * p.x + 0.3746 * p.y, 0.9272 * p.y - 0.3746 * p.x);
  float id = floor(r.y / 6.0);
  float cx = floor(r.x / 14.0);
  vec4 k = hash42(vec2(cx * 5.0 + id * 61.0, seed + 7.0));      // one hash per 14 x 6 mm cell: row offset, start, length, existence
  float across = abs(r.y - (id + 0.15 + 0.7 * k.x) * 6.0);
  float u = r.x - cx * 14.0 - k.y * 6.0;                          // along the scar from its start
  float len = 3.0 + 5.0 * k.z;
  float seg = step(k.w, 0.27) * step(0.0, u) * step(u, len);   // hard ends: a 40 um hairline has no end worth anti-aliasing
  return lineCov1(across, 0.04, e) * seg;
}
// A smooth zero-mean periodic wave of unit amplitude, period 1 (a smoothstepped triangle: no sin, which FXC compiles slowly).
vec4 wave4(vec4 u) { vec4 w = abs(fract(u) * 2.0 - 1.0); return (w * w * (3.0 - 2.0 * w)) * 2.0 - 1.0; }
// Lit surface: Lambert with the key and the ambient (occlusion = shared millimetre shadow model), plus the highlight.
vec3 lightSurf(vec3 alb, vec3 N, vec2 occ, float spec, float shin) {
  float nl = max(dot(N, gL), 0.0);
  vec3 direct = gLc * (nl * (1.0 - occ.x));
  vec3 ambt = u_ambCol * (1.0 - 0.75 * occ.y);
  float sp = spec * pow(max(dot(N, gH), 0.0), shin) * (1.0 - occ.x);
  return alb * (direct + ambt) + gLc * sp;
}
// The capture finishing of the view (docs/ZOOM_TEXTURES.md Z13 Q8 as amended): white balance and saturation (linear), the tone curve
// of the project's capture (the card's own curves, fitted by deskPass.ts deskToneFit), the sensor noise per DEVICE pixel (fine at every
// zoom, like the card's noise at an 8x export). The lens parts (vignette, blur, glow, CA) stay off the desk.
vec3 deskTone(vec3 e) {
  e = max(vec3(0.42) + (max(e, vec3(0.0)) - vec3(0.42)) * u_capMisc.y, vec3(0.0));
  vec3 ec = min(e, vec3(1.0));
  e += ec * (1.0 - ec) * (1.0 - ec) * u_capTone2.w;
  ec = min(e, vec3(1.0));
  e += (ec * ec * (3.0 - 2.0 * ec) - e) * u_capTone.x * (1.0 - step(vec3(1.0), e));
  e = u_capTone.y + u_capTone.z * e;
  vec2 kn = u_capTone.w > 1.5 ? vec2(0.9, 10.0) : vec2(0.86, 4.0);   // knee, steepness
  vec3 sh = mix(e, kn.x + (1.0 - exp(-(e - kn.x) * kn.y)) * (1.0 - kn.x), step(vec3(kn.x), e) * min(u_capTone.w, 1.0));
  return (u_capTone2.x + u_capTone2.y * sh) * u_capGrade;
}
vec3 deskCapture(vec3 lin, vec2 fd) {
  vec3 l = max(lin * u_capWb, vec3(0.0));
  float y = dot(l, vec3(0.2126, 0.7152, 0.0722));
  l = vec3(y) + (l - vec3(y)) * u_capTone2.z;
  vec3 e = deskTone(toSrgb(max(l, vec3(0.0))));
  float L = dot(e, vec3(0.2126, 0.7152, 0.0722));
  float k = u_capShape.x + u_capShape.y * max(0.0, 1.0 - u_capShape.z * abs(L - u_capShape.w));
  vec2 p = floor(fd);
  vec4 h = hash42(p + vec2(61.3, 17.9));
  vec3 hc = hash42(p + vec2(7.7, 93.1)).xyz;
  float lum = (h.x - 0.5) * u_capNoise.x + (h.x + h.y - 1.0) * u_capNoise.y;
  e += (vec3(lum) + (hc - 0.5) * u_capNoise.z) * k;
  return clamp(e, 0.0, 1.0);
}
`;

/** The main function: classification, the shared noise calls, the mat, the table, the composite. */
const DESK_MAIN = `
void main() {
  vec2 fd = vec2(gl_FragCoord.x - u_margin, u_vp.y - (gl_FragCoord.y - u_margin));
  vec2 pc = ((fd - u_originHi) - u_originLo) / u_pxPerMm;     // canvas mm
  float pix = 1.0 / u_pxPerMm;                                // mm per device pixel
  float e = u_post.z * pix;                                   // edge ramp, mm

  // ---- early-out under the card interior (the card composite covers it)
  vec2 cCard = 0.5 * (u_cardRect.xy + u_cardRect.zw), hCard = 0.5 * (u_cardRect.zw - u_cardRect.xy);
  float dCard = sdRBox(pc - cCard, hCard, 0.0);
  // (0.9 mm: a corner that stands up draws the card's outline in by less, sheet/sheet.ts)
  if (dCard < -2.0 * pix - 0.9) { o_color = vec4(0.0); return; }

  // ---- the mat's outline
  vec2 mC = 0.5 * (u_matRect.xy + u_matRect.zw), mH = 0.5 * (u_matRect.zw - u_matRect.xy);
  float mR = u_matPar.x;
  vec3 dm3 = sdRBoxG(pc - mC, mH, mR);
  float dm = dm3.x;
  vec2 mp = vec2(pc.x - u_matOrigin.x, u_matOrigin.y - pc.y);   // mat-local mm, y up
  vec2 tp = mp + u_tablePar.xy;                                  // table-local mm
  // @probe
  float wTop = 1.0 - stp(dm, 0.0, e);                            // mat top coverage (incl. bevel)
  float wTab = stp(dm, K_SIDE, e);                               // table coverage
  bool useMat = wTop > 0.0;
  bool useTab = wTab > 0.0;
  int kind = u_tableKind;

  // ---- light
  gL = normalize(u_lightDir);
  vec2 slope = gL.xy / max(gL.z, 0.2);
  vec3 Lp = vec3(cCard, 0.0) + gL * u_lightDist;
  // the highlight uses the half vector of the lamp's direction, the same everywhere: a finite lamp's lobe is a pale disc some 1 m wide that
  // reads as a smudge when the table is on screen (verifier defect D1) and moves the mean luma with the zoom. The lamp's distance only
  // sets how its light falls off: a work lamp lights a pool, the key fades by at most 7 % over a metre and a half away from its foot.
  gH = normalize(gL + vec3(0.0, 0.0, 1.0));
  gLc = u_lightCol * (1.0 - 0.07 * smoothstep(350.0, 1900.0, length(pc - Lp.xy)));

  // ---- wood planks run along x: row, board, ring coordinate (only where the table is wood)
  float tseed = u_tableCol.w;
  float P = u_tablePar.z;
  float row = floor(tp.y / P);
  float py = tp.y - row * P;
  vec4 ph = hash42(vec2(row, 3.0 + tseed));
  float jl = 1000.0 + 1400.0 * ph.z;
  float jt = tp.x + ph.x * 2400.0;
  float jn = floor(jt / jl);
  float jx = jt - jn * jl;
  vec4 bh = hash42(vec2(row, jn + 17.0 + tseed));
  vec2 g = vec2(jx + bh.x * 400.0, py + bh.y * 400.0);
  float rr = 0.0, spacing = 2.5, rc = 0.0;
  if (useTab && kind == 0) {
    // the cathedral figure of a flat-sawn board: the growth rings are nested ellipses (elongated 12 to 38 times along the board) around a
    // centre that lies near or outside the plank, wobbled by two slow sines (no noise call: compile budget)
    vec4 fh = fract(bh.wzyx * 7.13 + vec4(0.37, 0.61, 0.13, 0.83));
    float dxm = jx - (0.1 + 0.8 * fh.x) * jl;
    float dym = py - (0.5 * P + (fh.y - 0.5) * 300.0);
    float el = 12.0 + 26.0 * fh.z;
    rr = length(vec2(dxm / el, dym)) + 1.1 * sin(g.x * 0.021 + g.y * 0.021 + bh.z * 30.0) + 0.45 * sin(g.x * 0.061 - g.y * 0.043 + bh.w * 20.0);
    spacing = 1.7 + 2.3 * bh.z;
    rc = rr / spacing;
  }

  // ---- the shared noise calls: ONE call site each, parameters chosen by what is under this pixel
  vec2 gp; float gLam, gGain, gSeed;
  vec2 sq; float sC, sDens, sR, sSeed, sFa = 2.0;

  vec2 scp; float scSeed;
  if (useMat) {
    gp = mp; gLam = 0.5; gGain = 0.64; gSeed = mod(u_matCol.w, 113.0);
    sq = mp; sC = 1.2; sDens = 0.3; sR = 0.03; sSeed = u_matCol.w + 5.0;

    scp = mp; scSeed = u_matCol.w + 31.0;
  } else if (kind == 0) {
    gp = vec2(g.x * 0.03, rr); gLam = 0.3; gGain = 0.88; gSeed = mod(tseed, 113.0);   // fibres: 30 times longer than wide, running along the rings
    sq = vec2(g.x * 0.12, rr); sC = 0.2; sDens = 9.0; sR = 0.04; sSeed = tseed + 5.0;   // pores: dashes 0.03 to 0.06 mm wide, 0.5 to 1.5 mm long

    scp = tp; scSeed = tseed + 31.0;
  } else if (kind == 1) {
    gp = tp; gLam = 0.6; gGain = 0.75; gSeed = mod(tseed, 113.0);   // the faint printed pattern: a fine stone-like mottle
    sq = tp; sC = 0.4; sDens = 2.4; sR = 0.04; sSeed = tseed + 5.0;

    scp = tp; scSeed = tseed + 31.0;
  } else {
    gp = tp; gLam = 1.6; gGain = 0.62; gSeed = mod(tseed, 113.0);
    sq = tp; sC = 0.5; sDens = 0.5; sR = 0.035; sSeed = tseed + 5.0;   // fine dust and wear specks (about 70 um)

    scp = tp; scSeed = tseed + 31.0;
  }
  vec3 G = bandFbm4(gp, gLam, pix, gGain, gSeed);               // x height, yz gradient (per mm)
  float S = specks(sq, sC, sDens, sR, pix, sSeed);
  // specks far below a pixel only flicker: fade them to their (tiny) mean once the pixel is a few radii wide
  S = mix(S, min(1.0, sDens * sC * sC) * 1.5419 * sR * sR / (sC * sC), smoothstep(sFa, 2.5 * sFa, pix / sR));
    float SC = scars(scp, e, scSeed) * (1.0 - smoothstep(0.08, 0.2, pix));   // hairlines are gone below zoom ~0.5 (no flicker)

  // ---- shadow: the card on the mat, the mat on the table (one model, one call site for the outline distance)
  vec2 sC0 = useMat ? cCard : mC;
  vec2 sH0 = useMat ? hCard : mH;
  float sR0 = useMat ? 0.0 : mR;
  float sHt = useMat ? u_cardH + sheetRim(clamp((pc - u_cardRect.xy) / (u_cardRect.zw - u_cardRect.xy), 0.0, 1.0)) : u_matPar.y;
  float dcast = deskRectSd(pc + slope * sHt, sC0, sH0, sR0);
  vec2 occ = deskShadow(useMat ? dCard : dm, dcast, sHt, 0.12, useMat ? 2.5 : 9.0, useMat ? 0.22 : 0.22, pix);

  vec3 matLin = toLin(u_matCol.rgb);

  vec3 col = vec3(0.0);

  // ---- the mat top: rubber, print, scars, bevel
  vec3 matC = vec3(0.0);
  if (useMat) {
    float bev = stp(dm, -K_BEVEL, e);                           // 1 in the bevel band (the outer 0.6 mm), 0 on the flat top
    vec3 alb = matLin * (1.0 + 0.19 * G.x);
    alb = mix(alb, vec3(0.62), 0.4 * S);                         // pale lint (specks of about 60 um)
${MAT_INK}    ink *= 1.0 - bev;
    alb = mix(alb, toLin(u_inkCol) * (1.0 + 0.06 * G.x), ink);
    alb *= 1.0 - 0.35 * SC;                                       // healed scars: cuts through the print too
    alb *= 1.0 + 0.25 * bev;                                      // worn, paler bevel
    vec2 gT = G.yz * 0.03 - dm3.yz * (0.85 * bev);               // grain slope + the chamfer tilt (faces away from the light on the far side)
    vec3 N = normalize(vec3(-gT, 1.0));
    matC = lightSurf(alb, N, occ, 0.06 + 0.4 * bev, mix(14.0, 8.0, bev));
  }

  // ---- the lip (rim line, side face) between the mat and the table
  vec3 sideC = vec3(0.0);
  if (dm > -0.5 * e && dm < K_SIDE + 0.5 * e) {
    // a rubber wall seen from above: the rounded top edge (normal tilting from up to outward over the first 0.3 of the lip) catches the
    // light on the lamp's side, the wall below it darkens smoothly to the base where it meets the table (mat colour all the way: it is
    // the same rubber); the lip meets the bevel without a step
    float s = clamp(dm / K_SIDE, 0.0, 1.0);
    float lipT = 1.0 - smoothstep(0.0, 0.3, s);
    float tilt = 1.0 - lipT;
    vec3 alb = matLin * mix(0.78, 0.14, smoothstep(0.05, 1.0, s));

    vec3 Ns = normalize(vec3(dm3.yz * (0.15 + 0.85 * tilt), 1.0 - 0.85 * tilt));
    vec2 occS = vec2(occ.x * smoothstep(0.1, 0.6, s), occ.y);   // the rounded top edge is not in the mat's own cast shadow
    sideC = lightSurf(alb, Ns, occS, 0.5 * lipT, 6.0);
  }

  // ---- the table
  vec3 tabC = vec3(0.0);
  if (useTab) {
    vec3 base = toLin(u_tableCol.rgb);
    vec3 alb = base;
    vec2 gT = vec2(0.0);
    float spec = 0.05, shin = 20.0;
    // ONE smooth wave bank serves the three tables (wood: the board mottle across the rings; laminate and bench: the cloudy print and the soft sheen)
    vec2 wq = kind == 0 ? vec2(g.x * 0.0035 + 2.0, rc * 0.22 + bh.x * 5.0) : (kind == 1 ? tp * vec2(0.0042, 0.0061) : tp * vec2(0.0071, 0.0053));
    vec4 Wv = wave4(vec4(wq.x, wq.y, 0.7 * wq.x + 0.9 * wq.y + 3.1, 1.3 * wq.x - 0.6 * wq.y + 7.7) + vec4(0.0, 0.31, 0.57, 0.83));
    if (kind == 0) {
      // lacquered planks: growth rings warped into arches, per-board tone, V-groove seams, pores
      float aaR = pix / spacing;                                   // pixel footprint in ring units
      float rVis = 1.0 - smoothstep(0.05, 0.1, aaR);              // rings are drawn from about 20 px apart, gone under 10 px (hard edges alias below that)
      float rfr = fract(rc);
      float rh = hash12(vec2(floor(rc), bh.x * 131.0 + tseed));   // every ring has its own strength
      // earlywood fades smoothly into a dark latewood band that ends in a HARD edge (zero mean once the mean 0.26 is taken off)
      float lwp = smoothstep(0.45, 0.96, rfr) * (1.0 - smoothstep(1.0 - 1.2 * aaR - 0.002, 1.0, rfr));
      float dRow = min(py, P - py);
      float dJoint = min(jx, jl - jx);
      float te = 2.0 * e;                                          // plank-to-plank tone steps are soft (band-limited), the grooves carry the crisp edge
      float eased = smoothstep(0.0, te, min(dRow, dJoint));
      // the board mottle (wood only: on the mat and the other tables a 0.5 to 1.5 % mottle is invisible and cost 4 % of the compile time):
      // four directional waves along the board and across the rings (no hashed lattice), eased to 0 at the seams where it jumps from board to board
      float M = 0.28 * dot(Wv, vec4(0.4, 0.35, 0.3, 0.25));
      M *= (1.0 - smoothstep(0.25, 0.5, pix / (4.5 * spacing))) * smoothstep(0.0, 2.0 * te, min(dRow, dJoint));
      // colour: richer than the mean tone the look names (a lacquered board is a saturated amber or brown, its grain a deeper, redder brown);
      // every board has its own tone and hue
      float bl = dot(alb, vec3(0.2126, 0.7152, 0.0722));
      float bf = 1.0 - smoothstep(0.1, 0.3, pix / P);               // boards only a few pixels wide average to the mean tone and hue (no row aliasing)
      float bhx = mix(0.5, bh.x, bf);
      vec3 rich = (vec3(bl) + (alb - bl) * (1.7 - 0.45 * (1.0 - smoothstep(0.02, 0.14, bl)))) * vec3(1.0 + 0.16 * (bhx - 0.5), 0.78, 0.92 - 0.5 * (bhx - 0.5));
      rich *= 0.62 + 0.38 * (1.0 - smoothstep(0.05, 0.25, bl));   // pale woods go deeper (a room-lit board is darker than its swatch), dark woods stay
      rich *= 1.0 + (bh.w - 0.5) * 0.34 * eased * bf;   // per-board tone (+-17 %), eased to neutral at the groove
      // fine grain hairlines: a family 0.9 mm apart across the rings, each cell may carry one hard dark hair (40 to 160 um wide) of its own
      // strength; they come in from 7 px apart and fade to their mean (0.036) under 3 px
      // a second, finer family (0.17 mm apart, 12 to 42 um wide) comes in above zoom 2: the macro grain stays hard-edged
      vec2 hper = vec2(0.9, 0.17);
      vec2 hu = rr / hper;
      vec2 hidv = floor(hu);
      vec2 ha = hash22(vec2(hidv.x, bh.y * 53.0 + tseed + 9.0));
      vec2 hb = hash22(vec2(hidv.y, bh.y * 29.0 + tseed + 19.0));
      vec2 hx = vec2(ha.x, hb.x), hy = vec2(ha.y, hb.y);
      vec2 hd = abs(fract(hu) - (0.2 + 0.6 * hy)) * hper;
      vec2 hw = vec2(0.04, 0.012) + vec2(0.12, 0.03) * hy * hx;
      vec2 hwe = max(hw, vec2(e));
      vec2 hcov = (hw / hwe) * smoothstep(vec2(-0.5 * e), vec2(0.5 * e), 0.5 * hwe - hd) * max(hx - 0.35, 0.0) * 1.54;
      vec2 hv = 1.0 - smoothstep(vec2(0.08), vec2(0.2), pix / hper);
      float dark = 0.3 + rVis * (0.95 * (0.3 + 0.9 * rh) * (lwp - 0.26) + 0.16 * (rh - 0.5)) + 1.8 * hv.x * (hcov.x - 0.036) + 1.1 * hv.y * (hcov.y - 0.036) + 0.1 * G.x;
      dark = clamp(dark, -0.25, 1.0);
      alb = mix(rich * (1.16 + 0.45 * (1.0 - smoothstep(0.02, 0.14, bl))), rich * vec3(0.46, 0.32, 0.24), dark);   // dark woods get a lighter earlywood (the grain stays readable); the mean of dark is 0.3: the mean tone stays near the named colour
      alb *= 1.0 + 0.34 * M;
      alb *= 1.0 - 0.8 * S * (0.6 + 0.4 * rVis * (1.0 - 2.0 * lwp));   // pores, denser in the earlywood of each ring
      float groove = lineCov1(min(dRow, dJoint), 0.3, eFor(0.3, pix, e));
      alb *= 1.0 - 0.5 * groove;
      float fv = 1.0 - smoothstep(0.1, 0.35, pix);
      float vgy = 0.7 * (1.0 - smoothstep(0.0, 0.4, py)) - 0.7 * (1.0 - smoothstep(0.0, 0.4, P - py));
      gT = vec2(0.0, vgy * fv) + G.yz * vec2(0.03, 1.0) * 0.03;
      spec = 0.02; shin = 14.0;
    } else if (kind == 1) {
      // melamine laminate: a faint printed pattern (stone-like mottle, speckle, a slow cloudy mottle), soft sheen variation, one faint seam every 1.2 m
      alb *= 1.0 + 0.11 * G.x + 0.05 * dot(Wv, vec4(0.4, 0.35, 0.3, 0.25));
      alb *= 1.0 - 0.3 * S;
      alb *= 1.0 - 0.08 * lineCov1(abs(fract(tp.x / 1200.0 + 0.5) - 0.5) * 1200.0, 0.25, eFor(0.25, pix, e));
      gT = 0.07 * vec2(Wv.y - Wv.w, Wv.x + Wv.z);
      spec = 0.14; shin = 22.0;
    } else {
      // painted bench: satin enamel with a fine orange peel, a soft broad sheen, fine wear specks and pale scratches
      alb *= 1.0 + 0.09 * G.x;
      alb = mix(alb, vec3(0.34), 0.5 * S);                         // specks of wear show the primer
      alb *= 1.0 + 0.9 * SC;
      gT = 0.06 * vec2(Wv.y - Wv.w, Wv.x + Wv.z) + G.yz * 0.03;
      spec = 0.2; shin = 26.0;
    }
    vec3 N = normalize(vec3(-gT, 1.0));
    tabC = lightSurf(alb, N, occ, spec, shin);
  }

  col = mix(sideC, matC, wTop);
  col = mix(col, tabC, wTab);

  // ---- vignette, deterministic triangular dither, output
  vec2 vc = fd / u_vp * 2.0 - 1.0;
  float vig = 1.0 - u_post.x * smoothstep(0.4, 1.5, length(vc));
  vec3 c = u_capMisc.x > 0.5 ? deskCapture(col * vig, fd) : toSrgb(col * vig);
  vec4 r = hash42(floor(fd));
  c += (r.x + r.y - 1.0) * u_post.y / 255.0;
  o_color = vec4(c, 1.0);
}
`;

export const DESK_VS = /* glsl */ `${HEADER}
layout(location=0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;

/**
 * Builds the fragment shader. `probe: true` (test only) writes (mat-local mm, table-local mm) as the colour right after
 * they are computed, for the float-precision gate G17; the production source has no such hook.
 */
export function buildDeskFs(opts: { probe?: boolean } = {}): string {
  const main = opts.probe ? DESK_MAIN.replace('// @probe', 'o_color = vec4(mp, tp); return;') : DESK_MAIN;
  return `${HEADER}
layout(location=0) out vec4 o_color;
${DESK_UNIFORM_BLOCK}
${COLOR}
${noiseH(['bandFbm4', 'specks', 'vis', 'sdRBox'])}
${deskConstants()}
${DESK_SHADOW}
${DESK_VARS}
${DESK_FUNCS}
${main}`;
}

export const DESK_FS: string = buildDeskFs();

// ---------------------------------------------------------------------------------------------------------------------
// Uniform packing (pure TS, unit-tested)
// ---------------------------------------------------------------------------------------------------------------------

export interface DeskView {
  /** CSS px per canvas px. */
  zoom: number;
  dpr: number;
  /** Pan in CSS px: where the canvas origin (the card's top-left) lies in the viewport, y from the top. */
  panX: number;
  panY: number;
  /** Canvas px per millimetre of the card (CanvasSpec dpi / 25.4). */
  pxPerMm: number;
  /** Viewport size in device px. */
  vpW: number;
  vpH: number;
}

export interface DeskLight {
  /** Unit vector towards the key light in canvas axes (x right, y down, z up). */
  dir: readonly [number, number, number];
  /** Linear key irradiance on a flat surface facing the light (already tinted by the caller). */
  col: Rgb;
  /** Linear ambient irradiance. */
  amb: Rgb;
  /** Key distance above the card centre, mm (the highlight moves with the pan). */
  dist: number;
}

export interface DeskPost {
  /** Desk vignette strength (design Q15: 0.12). */
  vignette: number;
  /** Triangular dither amplitude, LSB. */
  ditherLsb: number;
  /** Edge ramp in device pixels. */
  edgePx: number;
}

export const DESK_POST_DEFAULT: Readonly<DeskPost> = { vignette: 0.12, ditherLsb: 1.0, edgePx: DESK_EDGE_PX };

type V4 = readonly [number, number, number, number];
type V3 = readonly [number, number, number];

/**
 * The capture finishing of the desk (chosen default: noise, tone and white balance reach the desk in the Render view; the
 * lens parts do not). All numbers come from deskPass.ts deskCaptureFor; OFF = the plain desk, bit for bit.
 */
export interface DeskCapture {
  /** x on (0 / 1), y push contrast. */
  misc: V4;
  tone: V4;
  tone2: V4;
  wb: V3;
  grade: V3;
  noise: V4;
  shape: V4;
}

export const DESK_CAPTURE_OFF: Readonly<DeskCapture> = {
  misc: [0, 1, 0, 0],
  tone: [0, 0, 1, 0],
  tone2: [0, 1, 1, 0],
  wb: [1, 1, 1],
  grade: [1, 1, 1],
  noise: [0, 0, 0, 0],
  shape: [1, 0, 1, 0.5],
};

/**
 * The work light of the editing view when there is no rig light to take (render/deskPass.ts deskLightFor): about 55 degrees of
 * elevation from the upper left, a flat surface facing it gets 0.62 x 0.819 + 0.34 = 0.85 (the old fixed desk level).
 */
export const DESK_WORK_LIGHT: Readonly<DeskLight> = {
  dir: [-0.4064, -0.4064, 0.8192],
  col: [0.62, 0.6, 0.55],
  amb: [0.33, 0.34, 0.37],
  dist: 900,
};

/** Device pixels per millimetre of a view. */
export function deskPxPerMm(view: Pick<DeskView, 'zoom' | 'dpr' | 'pxPerMm'>): number {
  return view.zoom * view.dpr * view.pxPerMm;
}

/** Splits a coordinate into an exact integer part and the remainder (float32 holds both exactly enough, G17). */
export function splitOrigin(v: number): [number, number] {
  const hi = Math.round(v);
  return [hi, v - hi];
}

export type DeskUniformValue = number | readonly number[];

/** The uniform values for one frame. Every name of DESK_UNIFORMS is present (a test checks it). */
export function deskUniforms(spec: WorkSurface, view: DeskView, light: DeskLight = DESK_WORK_LIGHT, post: DeskPost = DESK_POST_DEFAULT, cardHeightMm: number = DESK_CARD_HEIGHT_MM, capture: Readonly<DeskCapture> = DESK_CAPTURE_OFF): Record<string, DeskUniformValue> {
  const [hx, lx] = splitOrigin(view.panX * view.dpr);
  const [hy, ly] = splitOrigin(view.panY * view.dpr);
  const m = spec.mat;
  const c = spec.card;
  return {
    u_vp: [view.vpW, view.vpH],
    u_margin: 0,
    u_pxPerMm: deskPxPerMm(view),
    u_originHi: [hx, hy],
    u_originLo: [lx, ly],
    u_cardRect: [c.x, c.y, c.x + c.w, c.y + c.h],
    u_cardH: cardHeightMm,
    u_rim0: [0, 0, 0, 0],
    u_rim1: [0, 0, 0, 0],
    u_rim2: [0, 0, 0, 0],
    u_rim3: [0, 0, 0, 0],
    u_matRect: [m.x, m.y, m.x + m.w, m.y + m.h],
    u_matPar: [m.radius, m.thick, m.lineMm, m.boldMm],
    u_matOrigin: [m.origin.x, m.origin.y],
    u_matCol: [m.colour[0], m.colour[1], m.colour[2], m.seed],
    u_inkCol: [m.ink[0], m.ink[1], m.ink[2]],
    u_tableKind: DESK_TABLE_KIND_INDEX[spec.table.kind],
    u_tableCol: [spec.table.colour[0], spec.table.colour[1], spec.table.colour[2], spec.table.seed],
    u_tablePar: [spec.table.offset.x, spec.table.offset.y, spec.table.plankPitch, 0],
    u_lightDir: light.dir,
    u_lightCol: light.col,
    u_ambCol: light.amb,
    u_lightDist: light.dist,
    u_post: [post.vignette, post.ditherLsb, post.edgePx, 0],
    u_capMisc: capture.misc,
    u_capTone: capture.tone,
    u_capTone2: capture.tone2,
    u_capWb: capture.wb,
    u_capGrade: capture.grade,
    u_capNoise: capture.noise,
    u_capShape: capture.shape,
  };
}

/** The view that puts a canvas-mm point at the centre of the viewport (for tests and the harness). */
export function deskViewCentredOn(xMm: number, yMm: number, zoom: number, dpr: number, pxPerMm: number, vpW: number, vpH: number): DeskView {
  const devPerMm = zoom * dpr * pxPerMm;
  return { zoom, dpr, pxPerMm, vpW, vpH, panX: (vpW / 2 - xMm * devPerMm) / dpr, panY: (vpH / 2 - yMm * devPerMm) / dpr };
}
