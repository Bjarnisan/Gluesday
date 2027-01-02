/**
 * The life in a sheet of paper, for the final picture: how the parts of a piece that no glue holds curl up, how wet
 * glue cockles it and how the scissors leave its rim wavy. The scene builder (three/scene3d/build.ts, SceneOptions.photo) adds these
 * heights to the shape a piece takes on what lies under it, so everything that is laid on it later follows.
 *
 * All of it comes from what the card already knows: the adhesive map, the paper, the skill, the seeds. The same card, the same shape.
 * WHERE THE GLUE HOLDS A PIECE TOUCHES what it lies on. Every height added there lifts the whole edge and draws the same dark rim round it.
 * HEIGHTS are ESTIMATED BY EYE from shadows in photos, not measured (no scale and no lamp height is known there; references 06 ransom-letters, 16 scattered-white-cards, 06
 * cut-torn-collage): a glued 20 mm letter stands 0.2-0.6 mm off at its loose edges and up to about 1 mm at a corner; stiff loose card
 * 1-3 mm. Nothing here goes past 3 mm by itself.
 */
import { finish } from '../../util/steps';
import { byLevel, messOf } from './mess';
import type { GlueTypeId, Project } from '../../model/types';
import type { BuiltPiece } from '../../build/types';
import { fbm2D, fbmAt } from '../../geometry/noise';
import { glueCockleFactor } from '../../glue/glueMap';
import { pressedLift } from '../../glue/contact';
import type { Creases, Kept, Lies, PhotoShape } from '../../three/scene3d/photo';
import { makeGrid, sampleGrid, smoothed, type Grid } from '../../three/scene3d/heightfield';
import { getPaperType } from '../../model/papers';
import { liftsIn } from '../../holes/whole';
import { cardSheet, cardSheetSpec } from '../../sheet/card';
import { sheetAtRest, type SheetForm } from '../../sheet/sheet';
import { bentTip, cardOutline, wearOf } from './outline';
import { bentCorner } from '../matter/nature';
import { foldsOf } from './creases';
import { tearOf } from './tear';
import { squeezeAt } from './rims';
import { holeOf } from './holes';
import { cutKinks, creasesOfSteps, kinkHeight, kinkNear, kinksOf, type Handled, type CutFold, type Kink } from './kinks';
import { chamfer, tipsOf } from './tips';
import { asPaper, gathered, layOn } from './plate';
import { bendOf } from './bend';
import { crispOf, gripsOf } from './grips';
import { longFolds } from './wet';
import { hashSeed, mulberry32 } from '../../util/random';
import { tapeReal } from '../../glue/tapeSkill';

export { messOf };
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const unit = (...p: (string | number)[]): number => hashSeed(...p) / 4294967296;

/** A coarse grid over a piece, mm of the flat sheet. */
/** `deep`: how far in from the outline, mm, also where the exact field has ended; `most`: at its deepest. */
interface Coarse { w: number; h: number; mm: number; free: Float32Array; bond: Float32Array; deep: Float32Array; most: number }
const COARSE_MM = 0.6;
const coarse = new WeakMap<BuiltPiece, Coarse>();

function blur(a: Float32Array, w: number, h: number, r: number, passes: number): void {
  const n = Math.max(w, h), l = new Float32Array(n);
  const run = (at: number, step: number, len: number): void => {
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[at + step * Math.min(len - 1, Math.max(0, i))];
    for (let i = 0; i < len; i++) {
      l[i] = s / (2 * r + 1);
      s += a[at + step * Math.min(len - 1, i + r + 1)] - a[at + step * Math.max(0, i - r)];
    }
    for (let i = 0; i < len; i++) a[at + step * i] = l[i];
  };
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) run(y * w, 1, w);
    for (let x = 0; x < w; x++) run(x, w, h);
  }
}

/** How far each spot is from the nearest one that is stuck down (mm), and how well it is stuck. `mm`: per texel. */
function coarseOf(p: BuiltPiece, mm: number): Coarse {
  const old = coarse.get(p);
  if (old && Math.abs(old.mm - COARSE_MM) < 1e-9) return old;
  const f = COARSE_MM / mm, w = Math.max(2, Math.ceil(p.width / f)), h = Math.max(2, Math.ceil(p.height / f));
  const bond = new Float32Array(w * h), far = new Float32Array(w * h).fill(1e6), deep = new Float32Array(w * h);
  let most = 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let s = 0, n = 0;
    for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
      const x = Math.min(p.width - 1, Math.floor((i + (a + 0.5) / 3) * f)), y = Math.min(p.height - 1, Math.floor((j + (b + 0.5) / 3) * f)), k = 4 * (y * p.width + x);
      if (p.fields[k] <= 0) continue;
      n++;
      // (no map: spray, or a glue that leaves none: held everywhere but at the very rim)
      s += p.glue ? p.glue[k] / 255 : smooth(0.3, 1.5, p.fields[k] * mm);
    }
    bond[j * w + i] = n ? s / n : 0;
    deep[j * w + i] = n > 4 ? 1e6 : 0;
    most = Math.max(most, bond[j * w + i]);
  }
  // held where the glue is at least half as strong as at its best; two chamfer passes give the way there
  const hold = Math.max(0.15, 0.5 * most);
  for (let k = 0; k < far.length; k++) if (bond[k] >= hold) far[k] = 0;
  chamfer(far, w, h, COARSE_MM);
  for (let k = 0; k < far.length; k++) far[k] = Math.min(far[k], 14);
  const free = far;
  blur(free, w, h, 1, 2);
  blur(bond, w, h, 2, 2);
  chamfer(deep, w, h, COARSE_MM);
  blur(deep, w, h, 1, 2);
  const made = { w, h, mm: COARSE_MM, free, bond, deep, most: deep.reduce((m, v) => Math.max(m, v), 0) };
  coarse.set(p, made);
  return made;
}
function at(a: Float32Array, c: Coarse, x: number, y: number): number {
  const fx = Math.min(c.w - 1.001, Math.max(0, x / c.mm - 0.5)), fy = Math.min(c.h - 1.001, Math.max(0, y / c.mm - 0.5));
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, k = j * c.w + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + c.w] * (1 - u) + a[k + c.w + 1] * u) * v;
}

/** Bare paper this close to glue (mm) is held by it: the gaps between the strokes of a glue stick do not rise. */
const HELD_MM = 3;
/** From the outline to the middle of the broadest part, mm; where the field ends first (at the padding round the piece): broad. A letter is large and narrow. */
const depths = new WeakMap<BuiltPiece, number>();
function deepOf(p: BuiltPiece, mm: number): number {
  let d = depths.get(p);
  if (d === undefined) {
    d = 0;
    for (let y = 0; y < p.height; y += 2) for (let x = 0; x < p.width; x += 2) d = Math.max(d, p.fields[4 * (y * p.width + x)]);
    depths.set(p, d);
  }
  return d > 0.95 * p.pad ? 1e3 : d * mm;
}
/** So many times as long as it is broad: a strip. */
const BAND = 2.2;
/** Pieces that a child held (grips.ts): flat but for their kinks. No broad bend of their own and no stretch of a side that stands clear: on a strip that was one even arch from end to end. */
const evenOnly = new WeakSet<BuiltPiece>();
/** Pieces with a bend of their own (bend.ts), and what is left there of the soft shapes of a loose sheet. */
const folded = new WeakSet<BuiltPiece>(), CALM = 0.12;
/** The same for a cut piece without one: with all of it, pieces at Weekend crafter were lit half as unevenly again as those of a real card, most of it as dark smudges along rims and in points. */
const SOFT = 0.2;
/** Pieces the glue did not reach to the ends of, by skill: small ones, and large ones with long tips (a tree). A player told a real card by its loose pieces with strong shadows; the shares are chosen, not counted. Its thin tips stand up; one without such (a letter) has one end up. */
const loosened = new WeakMap<BuiltPiece, 'tips' | 'end'>();
/** The glue does not get to the end of a tip that is thin (its length against the disc of tips.ts: a star's point, a horn) or long (mm: a branch of a tree); it does to the corner of a small triangle. */
const SLIM = 1.2, LONG_TIP = 7, BLUNT = 0.6;
const LOOSE = [0.62, 0.53, 0.43, 0.12, 0] as const, LOOSE_LARGE = [0.8, 0.7, 0.6, 0.15, 0] as const;
/** How badly each glue holds the rim of a sheet, against a stick that was run round its middle. */
const SLACK: Readonly<Partial<Record<GlueTypeId, number>>> = { 'glue-stick': 1, none: 1, 'hot-glue': 0.8, 'glitter-glue': 0.7, 'rubber-cement': 0.5, pva: 0.5, spray: 0.25 };
/** The loose part of a sheet rises at this angle from the glue (rise / run), and bends on up with this radius, mm. */
const PEEL = 0.075, CURL_MM = 48;

/**
 * Beside a tear a sheet stands off in few places and lies down between them. `OFF`: how high there; `LEAST`: how rare those places are (a limit on
 * the noise, another for every sheet). In a film of torn sheets that lie loose on ruled paper about 60 % of the edge has no more than a hairline of
 * shadow (three sheets: 47, 60, 73 %). Here it is 46 % for a glued sheet at Weekend crafter, 27 to 63 % from sheet to sheet; it was 34 %.
 */
const OFF = 1.5, LEAST = 0.3;
/** A corner or a stretch of a torn sheet that stands well up: where, how high (mm) and how far in it is felt (mm). */
interface Up { u: number; v: number; high: number; far: number }
/** Highest a torn corner stands (mm), and over how many mm it comes down. From one frame of a film: the shadow beside a torn sheet that lies loose
 *  on ruled paper is 2.5 mm wide at the corner, a hairline 25 mm on, and gone for the next 9 mm (scale: lines 7 mm apart). */
const UP_MM = 1.5, UP_FAR_MM = 24;
/** Where a torn sheet stands up: at most two places, those that the glue holds least. The rest of it lies down. */
function upAt(p: BuiltPiece, c: Coarse, mm: number, skill: number): Up[] {
  const W = p.width * mm, H = p.height * mm, short = Math.min(W, H) - 2 * p.pad * mm, far = Math.min(UP_FAR_MM, 0.42 * short), out: Up[] = [];
  if (far < 4) return out;
  const spots = [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]].map(([a, b], i) => {
    // from the frame towards the middle, until there is paper
    const x0 = W * a + (a === 0.5 ? 0.25 * W * (unit(p.seed, p.key, 'up-at', i) - 0.5) : 0), y0 = H * b + (b === 0.5 ? 0.25 * H * (unit(p.seed, p.key, 'up-at', i) - 0.5) : 0);
    let t = 0;
    while (t < 0.9 && at(c.deep, c, x0 + (W / 2 - x0) * t, y0 + (H / 2 - y0) * t) < 0.4) t += 0.01;
    const x = x0 + (W / 2 - x0) * t, y = y0 + (H / 2 - y0) * t, free = at(c.free, c, x, y);
    return { x, y, free, score: free + 7 * unit(p.seed, p.key, 'up-luck', i) + (i < 4 ? 2 : 0) };
  }).sort((a, b) => b.score - a.score);
  [byLevel([1, 0.9, 0.65, 0.3, 0], skill), byLevel([0.7, 0.4, 0.15, 0.03, 0], skill)].forEach((chance, n) => {
    if (unit(p.seed, p.key, 'up', n) >= chance) return;
    const s = spots[n], held = p.look.glue.type === 'none' ? 1 : 0.35 + 0.65 * smooth(1, 9, s.free);
    out.push({ u: s.x, v: -s.y, far, high: UP_MM * (far / UP_FAR_MM) * (0.3 + 0.8 * unit(p.seed, p.key, 'up-by', n)) * held });
  });
  return out;
}

/** Beside a kink of grips.ts both faces are flat: the mesh is fine only this close to the line, mm. */
const GRIP_NEAR_MM = 0.45;
/** Coloured paper that a hand bent sharply is paler along the line, where its surface broke. */
function* openedBy(made: Generator<void, Creases | null>, opened: boolean): Generator<void, Creases | null> { const c = yield* made; return c && opened ? { ...c, opened } : c; }
/** Dents and creases of a sheet, `folds` those its cutting left; its top left corner at 0, 0. */
function* keptBy(seed: number, W: number, H: number, o: Omit<Handled, 'box'>, folds: readonly CutFold[] = [], grips: readonly Kink[] = []): Generator<void, Kept | null> {
  const own = [...cutKinks(seed, folds, o), ...kinksOf(seed, { ...o, box: [0, -H, W, 0] })], kinks = [...grips, ...own], z = kinkHeight(kinks), dents = kinkNear(own, 1.1), bent = kinkNear(grips, GRIP_NEAR_MM);
  return kinks.length ? { key: `kept ${seed} ${o.wear}`, z, near: grips.length ? (u, v) => dents(u, v) || bent(u, v) : dents, mm: 0.2, creases: yield* openedBy(creasesOfSteps(kinks, W, H), grips.length > 0) } : null;
}
/**
 * A sheet that was held, cut and glued is not one even bow: slow swells of these sizes (of the noise; a wave is twice as long) and heights, mm, which paper takes as flat faces. About
 * a quarter of the slope of the waves that were painted here before (0.01: matter/, from 11 real white papers); more would lift the card from its one shape. They are gathered DEEP times
 * as high and then laid down to what the handling asks: a flat face stays flat, while a swell of a few hundredths alone would be ironed out.
 * They come in patches: where hands held the sheet. Large parts have none.
 */
const SLOW = [[22, 0.085], [9, 0.07]] as const, SLOW_STEP = 0.8, DEEP = 2, PATCH_MM = 38;
let slow: { key: string; z: Grid } | null = null;

/**
 * How the card lies on its table in a photo. In real photos (13 edges of flat cards and sheets, 8 photos) the shadow along an edge is a thread, 0.25 % of the edge wide in the middle and
 * 2.7 % at most: they lie down, touch in two or three places and stand up at a corner or towards one side. The sheet of all render modes (sheet/card.ts) stands 1.8 mm off along its front edge,
 * and here that was a shadow of up to 6 %. So its long bend and its lifted corner are lower, and what is low `settles` (mm). Its soft waves and the folds of thumbs stay nearly as they are:
 * lowered with the rest they took half of the slow light out of the paper, and it looked flat. One card in HIGH_ONE_IN lies as high as the sheets of the other modes usually do.
 */
const LIES = { bow: 0.25, corner: 0.4, waves: 0.8, settles: 0.4 }, LIES_HIGH = { bow: 0.9, corner: 0.9, waves: 0.8, settles: 0 }, HIGH_ONE_IN = 6;
/** It rests on the lowest of its slow waves and dimples (`kept`, both ways round nothing), not on their middle: so far up, mm, for a card of wear 1. 60 cards: 0.107 at most. */
const RESTS_UP = 0.115;
export const restsUp = (wear: number): number => RESTS_UP * Math.min(1.2, wear);
export const liesHigh = (id: string): boolean => unit(id, 'stands-off') < 1 / HIGH_ONE_IN;
let lying: { key: string; z: (x: number, y: number) => number } | null = null;
/** Height over the table, mm; x, y from the top left corner, y down. Null: it lies dead flat. */
export function lies(p: Project): { key: string; z: (x: number, y: number) => number } | null {
  const o = cardSheetSpec(p), s = cardSheet(p);
  if (!o || !s) return null;
  if (lying?.key !== s.key) {
    const by = liesHigh(p.id) ? LIES_HIGH : LIES, f: SheetForm = { ...o.form, bow: by.bow * o.form.bow, corner: by.corner * o.form.corner, hold: by.waves * o.form.hold, waves: by.waves * o.form.waves };
    const sheet = sheetAtRest({ ...o, form: f });
    lying = { key: s.key, z: (x, y) => { const z = sheet.height(x, y); return z > 0 ? (z * z) / (z + by.settles) : 0; } };
  }
  return lying;
}

/**
 * Of a stretch of rim that the glue did not hold, how much of its height is left. In 11 real photos (42 edges with a shadow, 21 of them with a scale) the shadow beside a cut
 * piece is 2.1 mm wide in the middle and 0.8 to 3.7 in most; ours were 0.7 and 0.4 to 3. How dark they are was right, only how high the paper stands was not. RIM_TIPS: of a piece with
 * points, where the points are what stands up, and of one that was folded. OTHER_TIP: how often a free tip that is not the longest one stands up.
 */
const RIM = 1, RIM_TIPS = 0.4, OTHER_TIP = 0.5;
/** A strip with a row of points (grass, a fence, flames) is glued along its broad part and hardly ever out to the points: from this many on, in a piece so many times as long as it is broad (a star or a snowflake is none). In the one real card with such a strip
 *  (reference 08 kids-cutout-collage-flowers) all six teeth stood up, each by its own amount: shadows of 1.3 to 3.2 mm. */
const ROW = 6, STRIP = 1.7, LOOSE_ROW = [0.95, 0.92, 0.88, 0.25, 0] as const, ROW_TIP = 0.8;

export const LIFE: PhotoShape = {
  key: 'life45',
  lay: layOn,
  asPaper,
  cellMm: 0.2,
  // (it takes the place of the scene's own small bow)
  bow(project, W, H) {
    const s = lies(project), wear = s ? wearOf(project) : 0, tip = bentTip(project.id, W, H, wear);
    // (what stands out of the back of a poked hole holds the card up there: holes/whole.ts)
    const up = liftsIn(project), own = s ? (x: number, y: number): number => s.z(x, -y) + tip(x, -y) + restsUp(wear) : (): number => 0;
    return { key: `${s?.key ?? 'flat'}|${wear}${up ? `|${up.key}` : ''}`, z: up ? (x, y) => own(x, y) + up.z(x, -y) : own, outline: cardOutline(project.id, W, H, wear, project.background.edge !== 'burned'), level: !s && !up };
  },
  *kept(project, W, H) {
    const wear = wearOf(project), bg = project.background.paper, thick = bg.thicknessMm ?? getPaperType(bg.type).thicknessMm;
    if (!(wear > 0.05) || project.crease) return null;
    const seed = hashSeed(project.id, 'kept'), dents = yield* keptBy(seed, W, H, { thicknessMm: thick, wear, card: true, skipCorner: bentCorner(project.id) }), key = `${seed}|${W}|${H}|${thick}|${wear}`;
    yield;
    // (held on to here: while this waits another card may take the one place)
    let mine = slow?.key === key ? slow : null;
    if (!mine) {
      const g = makeGrid(-2, -H - 2, W + 2, 2, 0, SLOW_STEP);
      const patch = fbmAt(seed ^ 0x51, PATCH_MM, 2), faces = SLOW.map(([mm, high]) => ({ high, at: fbmAt(seed ^ mm, mm, 2) }));
      for (let j = 0, k = 0; j < g.h; j++) for (let i = 0; i < g.w; i++, k++) {
        const x = i * SLOW_STEP, y = j * SLOW_STEP, some = Math.min(1, Math.max(0, 0.35 + 1.9 * patch(x, y)));
        for (const { high, at } of faces) g.z[k] += high * DEEP * some * at(x, y);
      }
      yield* gathered(g, thick, seed);
      for (let k = 0; k < g.z.length; k++) g.z[k] *= Math.min(1.2, wear) / DEEP;
      mine = slow = { key, z: g };
    }
    yield;
    const { z } = mine, by = smoothed((x, y) => sampleGrid(z, x, y), -2, -H - 2, W + 2, 2, 0.5 * SLOW_STEP);
    return { key, z: dents?.z ?? (() => 0), slow: by, near: dents?.near ?? (() => false), mm: 0.3, creases: dents?.creases ?? null };
  },
  folds: foldsOf,
  foldMm: 0.32,
  // (a step of one card, 0.3 mm, is crossed in 2 cm: in 5 mm it was a dark dent across every piece that lay over another)
  over: 7,
  // (a tenth of a millimetre all along an edge is what drew the dark rim; a corner that is really up keeps nearly all of its height)
  lifted: (mm, p) => ((!p || p.look.cut.tool === 'torn' || pressedLift(p.look) > 0.12 || loosened.has(p) ? 1 : folded.has(p) ? CALM : 0.8) * mm * mm) / (mm + 0.25),
  // (narrow and slight: as a slope 0.2 mm wide it drew a dark line along every edge that looks away from the light)
  rimMm: 0.1,
  // (`at`: a card whose rims are uneven, rims.ts. A spot of the piece, mm, and its seed)
  rim: (skill, d, at) => 1 - (0.05 + 0.05 * Math.min(1, messOf(skill))) * Math.max(0, 1 - d / 0.1) * (at && d < 0.1 ? squeezeAt(...at) : 1),
  // About every third piece of a card made by a Weekend crafter has one place that stands 1 to 3 mm clear (reference 08 kids-cutout-collage-flowers:
  // the grass, the tips of the triangles); the others lie down. Which place: the highest of the field that Standard draws, points before edges.
  comesUp(p, { mm, skill, peak, at: [u0, v0], edge }) {
    const lift = pressedLift(p.look);
    if (!(lift > 0) || peak < 0.02 || evenOnly.has(p) || p.look.glue.type === 'foam-pads' || folded.has(p) || loosened.get(p) === 'tips') return null;
    // (a corner that Standard lifts too is always one of them)
    if (peak < 0.22 + 2 * lift && !loosened.has(p) && unit(p.seed, p.key, 'comes-up') > byLevel([0.62, 0.52, 0.34, 0.1, 0], skill)) return null;
    const some = byLevel([1.2, 1.1, 1, 0.55, 0], skill) * Math.min(1, lift / 0.05) * (0.8 + 1.2 * lift);
    const high = (1 + 2 * unit(p.seed, p.key, 'how-high') ** 2) * some;
    if (!(high > 0)) return null;
    // it bends up from a line across the paper: the higher, the further in; a small piece cannot be bent as far
    const short = Math.min((Math.min(p.width, p.height) - 2 * p.pad) * mm, 4 * deepOf(p, mm)), reach = Math.min(9 + 5 * high, 0.6 * short), up = Math.min(high, 0.16 * reach);
    // into the paper = towards the middle of what there is of it round that place
    let x = 0, y = 0, n = 0;
    for (let a = 0; a < 32; a++) for (let r = 1; r <= 6; r++) {
      const dx = (Math.cos((a * Math.PI) / 16) * r * reach) / 6, dy = (Math.sin((a * Math.PI) / 16) * r * reach) / 6;
      if (edge(u0 + dx, v0 + dy) > 0) { x += dx * r; y += dy * r; n += r; }
    }
    const l = Math.hypot(x, y);
    if (!n || l < 1e-6) return null;
    const turn = (unit(p.seed, p.key, 'hinge') - 0.5) * 0.5, c = Math.cos(turn), s = Math.sin(turn), ix = (x * c - y * s) / l, iy = (x * s + y * c) / l;
    const wide = reach * (0.8 + 0.7 * unit(p.seed, p.key, 'how-wide'));
    return (u, v) => {
      const du = u - u0, dv = v - v0, t = 1 - (du * ix + dv * iy) / reach;
      if (t <= 0) return 0;
      // (a flat face from that line on, and beside the place two more: as a round lobe its end stood steepest and every tip was dark)
      const side = Math.max(0, 1 - Math.max(0, Math.abs(dv * ix - du * iy) - 1.3 * wide) / (1.6 * wide));
      return up * ((t * t) / (t + 0.12)) * 1.12 * side;
    };
  },
  tear: tearOf,
  hole: holeOf,
  // (office paper: twelve layers of 0.3 mm card go into no pair of scissors)
  snow: { thicknessMm: 0.11, stiffness: 0.25, lift: 0.4 },
  tape(l) {
    const real = tapeReal(l.laid), seed = hashSeed(l.seed, 'tape-life'), rnd = mulberry32(seed), messy = messOf(l.laid?.skill ?? 0.5), half = l.lengthMm / 2, wide = l.widthMm / 2;
    // (glitter tape is paper with a crust on it: it creases low and seldom and traps next to no air, TAP-004)
    const stiff = l.tape === 'glitter' ? 0.3 : 1;
    // a hand lays a strip with a few pinched wrinkles across it and some trapped air; its ends do not lie down quite
    const folds = Array.from({ length: Math.round((1 + 0.09 * l.lengthMm) * messy) }, () => ({ u: (rnd() * 2 - 1) * half, v: (rnd() * 2 - 1) * wide, a: (rnd() - 0.5) * 1.1, w: 0.22 + 0.3 * rnd(), l: wide * (0.35 + 0.9 * rnd()), h: (0.07 + 0.14 * rnd()) * Math.min(1.2, 0.4 + 0.6 * messy) * stiff }));
    const air = Array.from({ length: Math.round(0.012 * l.lengthMm * l.widthMm * messy) }, () => ({ u: (rnd() * 2 - 1) * half, v: (rnd() * 2 - 1) * wide, r: 0.7 + 1.9 * rnd() ** 2, h: (0.05 + 0.1 * rnd()) * stiff, q: 0.6 + 0.8 * rnd() }));
    const ends = [0, 1].map(() => (0.08 + 0.4 * rnd()) * messy);
    return (u, v) => {
      let z = 0.02 + 0.05 * messy * Math.max(0, 0.3 + fbm2D(u, v, seed, 6, 2));
      for (const f of folds) {
        const c = Math.cos(f.a), s = Math.sin(f.a), y = (v - f.v) * c - (u - f.u) * s;
        let x = (u - f.u) * c + (v - f.v) * s + 0.25 * f.w * fbm2D(v, u, seed ^ 9, 2, 1);
        if (real) x += 0.7 * fbm2D(y, f.u, seed ^ 0x33, 3, 2); // (crooked, as the painted crease is)
        if (Math.abs(x) >= 4 * f.w || Math.abs(y) >= f.l) continue;
        const along = 1 - (y / f.l) ** 2;
        // (a crease, not a rod: low, steep on one side and easy on the other, gone to nothing at its ends)
        if (real) z += 0.55 * f.h * Math.exp(-((x / (x < 0 ? Math.max(0.2, 0.5 * f.w) : Math.max(0.5, 1.4 * f.w))) ** 2)) * along ** 2;
        else z += f.h * Math.exp(-((x / f.w) ** 2)) * along;
      }
      for (const b of air) {
        const d = ((u - b.u) / b.r) ** 2 + ((v - b.v) / (b.r * b.q)) ** 2;
        if (!real) {
          if (d < 1) z += b.h * (1 - d) ** 2;
        } else if (d < 1.7) {
          // (air under a film: a low flat patch with a crooked outline, not a dome)
          z += 0.22 * b.h * (1 - smooth(0.6, 1.05, Math.sqrt(d) + 0.45 * fbm2D(u, v, seed ^ 0x61, 1.6, 2)));
        }
      }
      const e = half - Math.abs(u);
      if (e < 4) z += ends[u > 0 ? 1 : 0] * ((4 - Math.max(-1, e)) / 5) ** 2 * (0.6 + 0.6 * fbm2D(v, u > 0 ? 40 : 0, seed ^ 5, 9, 1));
      return Math.max(0, z);
    };
  },
  piece: (p, o) => finish(LIFE.pieceSteps(p, o)),
  *pieceSteps(p, { mm, skill, grain, gripped }) {
    const paper = p.paper, look = p.look, messy = messOf(skill), foam = look.glue.type === 'foam-pads';
    const c = coarseOf(p, mm);
    yield;
    const seed = hashSeed(p.seed, p.key, 'life'), soft = 1 - paper.stiffness;
    // (a small piece is stiff for its size: a glued letter lies nearly flat, ref 06 ransom-letters)
    const short = Math.min(p.width, p.height) * mm, big = 0.35 + 0.65 * smooth(8, 50, short), small = 1 - smooth(14, 45, short);
    // no two are stuck down alike: many lie nearly flat, some do not, and here and there one corner stands well up (ref 08 kids-cutout-collage-flowers)
    const luck = unit(p.seed, p.key, 'luck'), corner = unit(p.seed, p.key, 'corner'), way = Math.PI * (0.25 + 0.5 * Math.floor(4 * unit(p.seed, p.key, 'way'))) + 0.5 * (luck - 0.5);
    const loose = (0.45 + 0.8 * pressedLift(look)) * messy * big * (0.35 + 2 * luck ** 2), pull = 3.2 * corner ** 2, top = 0.5 + 2.4 * corner ** 3 * Math.min(1, messy);
    // (small stiff pieces stay flat: bent like leaves the triangles of ref 08 kids-cutout-collage-flowers gave themselves away)
    const yields = 1 - 0.7 * small * paper.stiffness;
    // (the field of distances ends at the padding round the piece)
    const reach = Math.min(9, 0.95 * p.pad * mm), W = p.width * mm, H = p.height * mm, pc = Math.cos(way), ps = Math.sin(way), tip = (Math.abs(pc) * W + Math.abs(ps) * H) / 2;
    const curl = (1 / CURL_MM) * (0.5 + 0.9 * soft);
    // wet glue: the fibres swell across the grain, so ridges run along it, close together and high in thin paper, far apart and low in card
    const wet = Math.min(1, 1.4 * glueCockleFactor(look, paper)) * Math.min(1, 1.2 * messy), ridge = Math.min(26, Math.max(5, 65 * (look.paper.thicknessMm ?? paper.thicknessMm)));
    // (0.1-0.3 mm in copy paper, a few hundredths in card)
    const high = Math.min(0.3, 0.02 / Math.max(0.05, look.paper.thicknessMm ?? paper.thicknessMm));
    const wide = smooth(35, 100, short), swell = foam ? 0.05 : (0.16 + 0.3 * soft) * big * (1 + 1.6 * wide) * (0.25 + 0.75 * messy), long = (15 + 20 * paper.stiffness) * (1 + 0.7 * wide);
    const gc = Math.cos(grain), gs = Math.sin(grain);
    const blade = look.cut.tool === 'knife' || look.cut.tool === 'laser' || look.cut.punched ? 0.3 : look.cut.tool === 'torn' ? 0.8 : 1;
    // a wet sheet that was rubbed down leaves short slanting puckers and a few lumps where it had grown too big for its place (the letters of a
    // real card, reference "dad"): most in thin paper, hardly any from glue that is nearly dry, none from a perfect hand
    const rnd = mulberry32(seed ^ 0x51b), lean = grain + (rnd() < 0.5 ? -1 : 1) * (0.45 + 0.5 * rnd()), puckers = wet < 0.02 || messy < 0.2 ? [] : Array.from({ length: Math.min(60, Math.round(0.0022 * W * H * wet * messy * (0.6 + 0.8 * rnd()))) }, () => {
      const lump = rnd() < 0.3, a = lean + 0.7 * (rnd() - 0.5);
      return { u: rnd() * W, v: -rnd() * H, c: Math.cos(a), s: Math.sin(a), long: lump ? 2.5 + 3 * rnd() : 4 + 9 * rnd(), wide: lump ? 2 + 1.5 * rnd() : 1.1 + 0.9 * rnd(), h: (0.1 + 0.22 * rnd() ** 2) * Math.min(1, 0.45 + 1.2 * soft) * Math.min(1.2, 0.5 + 0.5 * messy), way: 0.03 * (rnd() - 0.5) };
    });
    const folds = longFolds(p, mm, smooth(0.12, 0.5, wet) * Math.min(1.2, messy) * smooth(18, 45, short), Math.min(1, 0.45 + 1.2 * soft), lean);
    // the glue itself is no even film: thicker here and there, more so from a clumsy hand
    const film = foam ? 0 : 0.045 * Math.max(0, messy - 0.1);
    // pressed down in the middle only: a long stretch of the rim, never all of it, stands up by about a mm. In reference 08
    // kids-cutout-collage-flowers half of the edge that looks away from the light has a shadow 1 to 2 mm wide
    const lift = pressedLift(look), slack = unit(p.seed, p.key, 'slack') < byLevel([0.8, 0.7, 0.5, 0.2, 0], skill)
      ? (SLACK[look.glue.type] ?? 0) * (0.6 + 1.1 * unit(p.seed, p.key, 'slack-by')) * byLevel([1.3, 1.15, 1, 0.6, 0], skill) * Math.min(1, lift / 0.05) * (1 + 0.6 * lift) * (0.4 + 0.6 * big) : 0;
    // (its middle stays down: a letter is all rim)
    const band = Math.min(reach, 0.7 * deepOf(p, mm)), stands = Math.min(slack, 0.17 * band);
    // teeth, points and thin arms: the stick is run over the broad part, so nearly every tip is free, and each stands up by its own amount
    const some = (SLACK[look.glue.type] ?? 0) * byLevel([1.3, 1.2, 1, 0.5, 0], skill) * Math.min(1, lift / 0.05) * (0.8 + 1.2 * lift) * yields;
    // here and there a piece that was folded and opened again (reference 08 kids-cutout-collage-flowers: 2 of its 5 triangles; how often by hand is chosen)
    // (a strip that a child held is not one of them: folded in half it stood up like a bridge, 3 mm high, from its one end to the other)
    const along = Math.max(W, H) - 2 * p.pad * mm, over = Math.min(W, H) - 2 * p.pad * mm, strip = !!gripped && crispOf(skill) > 0.5 && along > BAND * over;
    const roof = !strip && !foam && look.cut.tool !== 'torn' && unit(p.seed, p.key, 'roof') < byLevel([0.22, 0.17, 0.11, 0.04, 0], skill);
    // (some pieces only, and not every tip of them: when all stood a little, a card looked lumpy; when none did, a tree looked printed on it)
    const isLoose = (by: typeof LOOSE | typeof LOOSE_LARGE | typeof LOOSE_ROW): boolean => some > 0 && look.cut.tool !== 'torn' && unit(p.seed, p.key, 'loose-tips') < Math.max(byLevel(by, skill), smooth(0.1, 0.5, lift));
    // (nor does one end of it roll up as a whole, 4 mm over a third of its length: where it came loose its tip is bent, grips.ts)
    let unheld = !roof && !strip && isLoose(LOOSE), longest = -1;
    const up = new Set<number>();
    const tips = some > 0 && !roof ? tipsOf(p, mm, (n, slim, all) => {
      if (n === 0) {
        if (!strip && all.some((l) => l > LONG_TIP)) unheld = isLoose(LOOSE_LARGE);
        const k = slim / all[0], free = all.map((_, i) => i).filter((i) => all[i] * k > SLIM || (all[i] > LONG_TIP && all[i] * k > BLUNT));
        const row = free.length >= ROW && Math.max(W, H) > STRIP * Math.min(W, H);
        if (row) unheld = isLoose(LOOSE_ROW);
        if (unheld && free.length) {
          // (the longest is the furthest from the glue: up twice as often as another, and higher)
          longest = free.reduce((a, i) => (all[i] > all[a] ? i : a));
          for (const i of free) if (unit(p.seed, p.key, 'tip', i) < (row ? ROW_TIP : i === longest ? 0.8 : OTHER_TIP)) up.add(i);
          if (!up.size) up.add(longest);
        }
      }
      const by = unit(p.seed, p.key, 'tip-by', n);
      if (up.has(n)) return some * (n === longest ? 0.9 + 0.25 * by : 0.65 + 0.35 * by);
      return unit(p.seed, p.key, 'tip', n) < byLevel([0.05, 0.1, 0.15, 0.6, 1], skill) ? 0 : (look.cut.tool === 'torn' ? 1 : SOFT) * some * (0.12 + 0.75 * by ** 3);
    }, 1.15 + 0.4 * (1 - smooth(0.3, 0.85, paper.stiffness))) : null;
    // beside a tear a sheet stands off for some cm, whatever glue is behind it, and lies in between: in the real photos of reference 03 the shadow
    // there is soft and 1 to 2.5 mm wide. But the face gets no lighter or darker towards the edge (0.5 L at most): it does not curl, it slopes by
    // a degree or two. What turns up is the last mm, the bare core
    const strained = look.cut.tool === 'torn' && !foam ? byLevel([0.8, 0.72, 0.6, 0.4, 0], skill) * (0.55 + 0.75 * soft) * (0.5 + 0.5 * smooth(0.2, 0.3, paper.stiffness)) * (0.3 + 0.7 * big) : 0, sloped = Math.min(20, 0.75 * c.most), stood = Math.min(strained, 0.035 * sloped);
    const ups = strained > 0 ? upAt(p, c, mm, skill) : [], least = LEAST + 0.3 * (unit(p.seed, p.key, 'least') - 0.5), bends = 0.5 + 0.5 * smooth(0.2, 0.3, paper.stiffness);
    const thick = look.paper.thicknessMm ?? paper.thicknessMm, wrinkle = Math.min(1, Math.max(0, look.paper.wrinkle ?? 0));
    // how it was carried and stuck: a bend of its own. A piece that was set to stand off, to be hardly pressed or to be wrinkled has one from any hand
    const asked = 1.1 * smooth(0.12, 0.8, lift) + 0.5 * (look.glue.pressing === undefined ? 0 : 1 - smooth(0.1, 0.6, look.glue.pressing)) + 1.5 * smooth(0.03, 0.4, wrinkle);
    if (unheld && !roof) loosened.set(p, up.size ? 'tips' : 'end'); else loosened.delete(p);
    const much = foam || up.size ? 0 : Math.min(1.8, Math.max(byLevel([1.15, 0.95, 0.7, 0.25, 0], skill), asked)) * Math.sqrt(SLACK[look.glue.type] ?? 0);
    // (card stock is stiffer than school paper of the same thickness)
    // (its box without the padding round it, which is so many pixels: a preview and a photo are to have the same bend)
    const flat = !!gripped && unit(p.seed, p.key, 'no broad bend') < crispOf(skill);
    if (flat) evenOnly.add(p); else evenOnly.delete(p);
    const rim = p.pad * mm, own = flat && !roof ? null : bendOf({ roof, seed: hashSeed(p.seed, p.key), W: W - 2 * rim, H: H - 2 * rim, thicknessMm: thick * Math.max(1, paper.stiffness / 0.5) ** 0.7, much, grain, deep: deepOf(p, mm), on: (u, v) => (at(c.deep, c, u + rim, rim - v) > 0.4 ? 1 : 0), bond: (u, v) => at(c.bond, c, u + rim, rim - v) });
    const bend = own && { ...own, z: (u: number, v: number) => own.z(u - rim, v + rim), near: (u: number, v: number) => own.near(u - rim, v + rim) };
    // (then it is flat between its folds: soft swells and curled tips on top of them were smudges, where a real triangle has one clear border)
    // (a torn sheet keeps all of it: that lift was measured on real ones)
    const calm = look.cut.tool === 'torn' ? 1 : bend || gripped ? CALM : SOFT, rimmed = look.cut.tool === 'torn' ? 1 : tips || roof ? RIM_TIPS : RIM;
    if (bend && look.cut.tool !== 'torn') folded.add(p); else folded.delete(p);
    // how far it is to where the glue holds
    const from = (u: number, v: number): number => (foam ? 0 : Math.max(0, at(c.free, c, u, -v) - 0.4));
    const tears: Lies = (u, v, edgeMm) => {
      let own = (stood * (1 - smooth(0, sloped, at(c.deep, c, u, -v))) + 0.25 * strained * Math.max(0, 1 - Math.max(0, edgeMm) / 1.3) ** 2) * OFF * smooth(least, least + 0.25, fbm2D(u, v, seed ^ 0x90d, 28, 2));
      for (const s of ups) own = Math.max(own, bends * s.high * Math.max(0, 1 - (Math.sqrt((u - s.u) ** 2 + (v - s.v) ** 2 + 4) - 2) / s.far) ** 1.3);
      return own;
    };
    const wills = fbmAt(seed, 24, 2), rims = fbmAt(seed ^ 0x2d5, 26, 2), swells = fbmAt(seed ^ 0x1f7, long, 2), slacks = fbmAt(seed ^ 0x4e9, 34, 2), ridges = fbmAt(seed ^ 0x3c1, ridge, 2), films = fbmAt(seed ^ 0x6b3, 13, 2), bites = fbmAt(seed ^ 0x77, 5.5, 2);
    const lies: Lies = (u, v, edgeMm) => {
      const free = from(u, v), bond = foam ? 1 : at(c.bond, c, u, -v);
      const side = tip > 0 ? ((u - W / 2) * pc + (v + H / 2) * ps) / tip : 0;
      // where no glue is the sheet curls up from where it holds: one side of a piece more than another, two or three spots of it, or one corner, most
      const will = 0.1 + 1.7 * smooth(-0.1, 0.55, wills(u, v)) + pull * smooth(0.25, 1, side) ** 2;
      // inside a piece a strip without glue is held from both sides; at the outline it is free, and comes up along some of it
      const rim = free < 0.2 || edgeMm > reach ? 0 : smooth(0.2, 2.2, free) * (1 - smooth(0.3 * reach, reach, edgeMm)) * smooth(-0.12, 0.4, rims(u, v) + 0.35 * (luck - 0.4) + 0.35 * (messy - 1));
      const off = foam ? 1 : Math.max(smooth(HELD_MM, 11, free), rim);
      let z = loose * yields * will * off * (PEEL * free + 0.5 * curl * free * free);
      z *= calm / (1 + z / top);
      // no hand smooths a loose part down everywhere: soft swells some centimetres long. Where the glue holds, the sheet TOUCHES
      z += off * calm * swell * Math.max(0, 0.35 + 0.62 * swells(u, v));
      if (tips) z += tips(u, -v);
      if (strained > 0) z += tears(u, v, edgeMm);

      if (stands > 0 && edgeMm < band) z += rimmed * stands * (1 - Math.max(0, edgeMm) / band) ** 1.2 * smooth(0.02, 0.34, slacks(u, v));
      if (wet > 0.01) {
        const a = u * gc + v * gs, b = -u * gs + v * gc;
        z += high * wet * (0.3 + 0.7 * Math.min(1, bond * 1.5)) * smooth(-0.55, 0.75, ridges(a / 3.2, b));
      }
      if (film > 0) z += film * (1 - 0.7 * off) * smooth(-0.35, 0.75, films(u, v));
      if (folds) z += folds(u, -v) * Math.min(1, 1.6 * bond);
      for (const k of puckers) {
        const x = u - k.u, y = v - k.v, a = (x * k.c + y * k.s) / k.long;
        if (a < -2.2 || a > 2.2) continue;
        const b = (y * k.c - x * k.s) / k.wide - k.way * a * a * k.long;
        if (b > -3 && b < 3) z += k.h * bond * Math.exp(-a * a - b * b);
      }
      // the bite of the blades: a loose rim waves a little, a few mm long, gone 2 mm in
      if (edgeMm < 4 && off > 0) z += 0.14 * blade * messy * off * Math.exp(-Math.max(0, edgeMm) / 1.3) * Math.max(0, 0.45 + bites(u, v));
      return z;
    };
    if (strained > 0) lies.tears = tears;
    lies.held = (u, v) => (foam ? 0 : 1 - yields * smooth(HELD_MM, 9, from(u, v)));
    // (its Wrinkles setting: how much this piece was handled, on top of what this hand does to every piece. Nothing in the photo read it before)
    // (and from handV 4 on what the hands that cut it left: kinks where it was held and turned, grips.ts)
    const held = gripped && !foam ? gripsOf({ seed: hashSeed(p.seed, p.key), rings: p.rings.map((r) => r.map(([x, y]): [number, number] => [(x - p.x) * mm, -(y - p.y) * mm])), thicknessMm: thick, skill }) : [];
    if (held.length) lies.grips = { key: `grips ${p.seed} ${p.key} ${skill}`, z: kinkHeight(held), near: kinkNear(held, GRIP_NEAR_MM), mm: 0.55, creases: null };
    const kept = foam ? null : yield* keptBy(hashSeed(p.seed, p.key, 'kept'), W, H, { thicknessMm: thick, wear: Math.min(2.2, (skill > 0.97 ? 0 : Math.min(1.3, 2 * (1 - skill))) + 2.2 * wrinkle), card: false },
      p.creases?.map(({ a, b, strength }) => ({ a: [a[0] * mm, -a[1] * mm] as const, b: [b[0] * mm, -b[1] * mm] as const, strength })), held);
    lies.bend = bend?.z;
    if (bend) {
      const dents = kept?.z, fine = kept?.near;
      lies.kept = { key: `bend ${kept?.key ?? ''} ${much}`, z: dents ? (u, v) => dents(u, v) + bend.z(u, v) : bend.z, near: fine ? (u, v) => fine(u, v) || bend.near(u, v) : bend.near, mm: kept?.mm ?? 0.4, creases: kept?.creases ?? null };
    } else if (kept) lies.kept = kept;
    return lies;
  },
};
