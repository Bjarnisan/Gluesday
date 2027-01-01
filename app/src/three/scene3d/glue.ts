/**
 * Glue as real geometry: beads, blobs, strings and strands that stand on the paper. The scene builder (build.ts) asks for them at the
 * right moment and puts them in Scene3D.solids; render/solidLook.ts says how they look.
 *
 * Solid: hot glue, white glue with a body (squeezed out, or drawn as a line) and glitter glue. Flat films stay painted (render/decals.ts):
 * glue stick, spray, rubber cement, wide brushed white glue, tape.
 *
 * Pure and deterministic (util/random.ts). Closed meshes, world mm, counter-clockwise from outside (types.ts).
 *   glueField.ts   the app's glue maps -> heights in mm
 *   glueMesh.ts    heights -> meshes
 */
import { finish } from '../../util/steps';
import { isTip } from '../../glue/hotSim/stroke';
import { brushedStroke, hotJobs, type HotMap } from '../../glue/strokes';
import type { BuiltPiece } from '../../build/types';
import { glitterColorFor, glueLayerMess, hotPress, laidOver } from '../../glue/gluePass';
import { hotCluster } from '../../glue/hotMerge';
import type { HotStringPath } from '../../glue/hotStringMap';
import type { GlueLayer, GlueTypeId, RGB3 } from '../../model/types';
import type { RenderInput, RenderLayer } from '../../render/contracts';
import { effectiveDefault } from '../../state/pieceDefaults';
import { hashSeed } from '../../util/random';
import { threadsState } from '../../glue/strings/pieces';
import { askHotLayer, dropField, fieldAt, hotLayer, hotLayerSteps, laidOf, layerFieldsSteps, pieceField, pieceFieldSteps, pieceStrings, type GlueHand, type HeightField, type LaidGlue, type PhotoGlueLaid, type PhotoGlueWork } from './glueField';
import { hotOwner, hotSettleKey, hotShows, hotSimGeneration, hotSimSyncing, photoShapes, shapesFor } from '../../glue/hotSim/cache';
import { lean, type Lean } from '../../glue/hotSim/lean';
import { dropHotMap, hotMapFailed, hotMapWorker } from '../../glue/hotMapClient';
import { groundUnder, hairLines, isGlueMesh, meshGlueSteps, meshThreads, planGlue, type Affine, type GlueMesh, type Plan } from './glueMesh';
import type { Grid } from './heightfield';
import type { Rim } from './rim';
import type { Decal, Solid3D } from './types';

/** Where glue goes. Called once per place: before a piece is laid down ('under'), after it ('over'), and for a glue layer ('layer'). */
export interface GlueSite {
  /** The whole card: the default skill, and what a bead of hot glue touches. Absent = a middling hand and nothing else there. */
  input?: Pick<RenderInput, 'project' | 'style' | 'layers'>;
  what: Decal['what'];
  /** A final picture (SceneOptions.photo). */
  photo?: boolean;
  rl: RenderLayer;
  /** null for a layer of its own. */
  piece: BuiltPiece | null;
  /** Layer coordinates (strokes; or texels of the piece's rasters) -> world mm. */
  toWorld(x: number, y: number): [number, number];
  /** Millimetres per layer unit / texel. */
  mmPer: number;
  /** Top (mm) of everything that lies at a world point now. */
  ground(X: number, Y: number): number;
  /** The card: x 0..widthMm, y -heightMm..0. Nothing may reach past it. */
  widthMm: number;
  heightMm: number;
  /** ... and the edge of a card that is not simply that rectangle. */
  rim?: Pick<Rim, 'key' | 'inside'> | null;
  /** Changes when what lies under the site or its place does; NOT when the glue itself changes (piece.version, the layer's strokes). */
  version: string;
  /** Given: hot glue is worked out off the page. What it was stays until that has come (nothing, if there was none), and this is told when. */
  later?(until: Promise<unknown>): void;
  /** A picture of its own, with other things round the glue than the card on screen has (SceneOptions.whose). */
  whose?: string;
}

/** Up to this width (mm) a drawn line of white glue is a round bead; wider ones are brushed out flat (strokes.ts paintPvaStroke). */
const BEAD_LINE_MM = 5;
/** Node spacing of the meshes (mm), and the most cells of one place, all strokes together (two triangles above and two below each). */
const SPACING_MM: Partial<Record<GlueTypeId, number>> = { 'hot-glue': 0.5, pva: 0.45, 'glitter-glue': 0.5 };
const MAX_CELLS = 5000;
/** A cell of the builder's ground (build.ts CELL_MM 0.4) and a little. */
const EDGE_MM = 0.41;
/** How far (mm) glue reaches in under the edge of its piece: it is higher than most paper is thick, so no more than hides the seam. */
const TUCK_MM = 0.02;

const LOOK: Partial<Record<GlueTypeId, GlueMesh['look']>> = { 'hot-glue': 'hot', pva: 'pva', 'glitter-glue': 'glitter' };
/** A final picture: nodes so close that a slanted rim has no steps, and as many cells as that takes. */
const FINE_MM = 0.2, FINE_CELLS = 24000;
/** Brushed out thin, glue sinks into the paper and dries dull with a broad sheen, by eye; a bead stays glossy. */
const SMEAR_ROUGH = 0.68;
/** What the glue is made of: scattering colour (linear), roughness, opacity of a thick part. */
const STUFF: Record<GlueMesh['look'], { color: RGB3; roughness: number; opacity: number }> = {
  hot: { color: [0.89, 0.83, 0.65], roughness: 0.17, opacity: 0.15 },
  pva: { color: [0.72, 0.72, 0.67], roughness: 0.2, opacity: 0.08 },
  milk: { color: [0.847, 0.847, 0.818], roughness: 0.16, opacity: 1 },
  glitter: { color: [0.5, 0.5, 0.5], roughness: 0.35, opacity: 1 },
  thread: { color: [0.93, 0.91, 0.83], roughness: 0.25, opacity: 0.6 },
};

/** Has the piece's white glue any body, or is it only smears? */
const bodies = new WeakMap<BuiltPiece, boolean>();
function hasBody(p: BuiltPiece): boolean {
  let v = bodies.get(p);
  if (v === undefined) {
    let n = 0;
    const g = p.glue;
    // (0.7 mm x 40 / 255 = 0.11 mm)
    if (g) for (let i = 2; i < g.length && n < 40; i += 4) if (g[i] > 40) n++;
    bodies.set(p, (v = n >= 40));
  }
  return v;
}

/** Is this glue made here? Then the flat painted film (render/decals.ts) of the same glue is left out. */
export function isSolidGlue(rl: RenderLayer, piece: BuiltPiece | null, what: Decal['what'], photo = false): boolean {
  if (!piece) {
    const l = rl.layer;
    if (what !== 'layer' || l.kind !== 'glue' || !l.strokes.length) return false;
    // (white glue brushed out wide is a body there too: painted, it keeps its painted shadow whatever light it lies in)
    if (photo && l.glue === 'pva') return true;
    return l.glue === 'hot-glue' || l.glue === 'glitter-glue' || (l.glue === 'pva' && l.strokes.some((s) => s.widthMm <= BEAD_LINE_MM));
  }
  const type = piece.look.glue.type;
  if (what === 'layer' || what === 'flat' || (what === 'under' && !piece.glue)) return false;
  return type === 'hot-glue' || type === 'glitter-glue' || (type === 'pva' && what === 'under' && hasBody(piece));
}

/** null: this layer draws nothing, its beads melted into those of a layer above. */
function handOf(site: GlueSite, l: GlueLayer, ppm: number): { hand: GlueHand; key: string } | null {
  const { input, rl } = site;
  if (!input) return { hand: { skill: 0.5, mess: 0.5 }, key: '' };
  const { project } = input;
  const skillOf = (q: GlueLayer) => (q.laid ? q.laid.skill : effectiveDefault(project, 'skill')); // (LADDER values)
  const hand: GlueHand = { skill: skillOf(l), mess: glueLayerMess(input, l), ...(site.whose ? { owner: hotOwner(l.id, site.whose) } : {}) };
  const key: (string | number)[] = [hand.skill, hand.mess];
  if (l.glue === 'hot-glue') {
    const cluster = hotCluster(project, l.id, ppm, skillOf);
    if (!cluster) return null;
    const beads = cluster.strokes.length ? cluster.strokes : l.strokes;
    const press = hotPress({ layers: input.layers, pxPerMm: ppm, project }, l, beads, rl);
    Object.assign(hand, { beads, press: press.input, over: laidOver(l, beads) });
    key.push(press.key, hashSeed(JSON.stringify(beads)));
    if (hand.over) key.push('new');
  }
  return { hand, key: key.join('|') };
}

/** A thread that leaves hot glue comes down to the card over this length (mm). */
const THREAD_FALL_MM = 4;

/** What was made last at one place. */
interface Made {
  fieldKey: string;
  /** Hot glue in the glue gun study's shapes (glue/hotSim). */
  sim: boolean;
  /** A photo's hot glue: the shapes themselves, for their threads and bubbles. */
  parts?: HotMap['sim'];
  /** Hot glue that takes up its paper (hotSim/meet.ts). */
  set?: boolean;
  /** Its foot goes by the paper everywhere: how much the card drinks (GlueMesh.foot). */
  foot?: number;
  /** It throws a soft shadow in a photo (GlueMesh.shade). */
  shade?: boolean;
  /** The heights, for when it is laid out anew (the glue moved, another edge of the card): put away until then (hotSim/lean.ts). */
  heights: Lean<Pick<LaidGlue, 'fields'>>;
  strings: HotStringPath[];
  planKey: string;
  plans: (Plan | null)[];
  /** site.version and the layer at the last call: quick to compare. */
  siteKey: string;
  meshKey: string;
  solids: Solid3D[];
}
/** By the piece, or by the strokes of a layer: changed glue is a new object, and the old one's meshes go with it. */
const made = new WeakMap<object, Map<string, Made>>();
/** The same for photos: many times as fine, and let go when no photo of the card is wanted any more (dropPhotoGlue), not with the glue itself. */
let madeForPhoto = new WeakMap<object, Map<string, Made>>();
/** White glue that is still wet, where it is no layer of glue (raytrace/shape/squeezed.ts). */
export const WET_WHITE = { kind: 'glue', ...STUFF.milk, ior: 1.49 } as const;

/** The height of glue at a place of its layer, over what it lies on. */
const heightOf = (fields: readonly HeightField[]) => (x: number, y: number): number => fields.reduce((h, q) => Math.max(h, fieldAt(q, q.z, x, y, 0)), 0);

/** The glue at the edge of a piece that is seen: what came out from under it, and what lies over it. */
const under = new WeakMap<BuiltPiece, HeightField | null>();
function besideOf(piece: BuiltPiece, ppm: number, over: readonly HeightField[]): (x: number, y: number) => number {
  if (!under.has(piece)) under.set(piece, pieceField(piece, 'under', ppm));
  const rim = under.get(piece), top = heightOf(over);
  return (x, y) => Math.max(top(x, y), rim && edgeOf(piece, x, y) < 0 ? fieldAt(rim, rim.z, x, y, 0) : 0);
}

/** What was really done so far (tests, timing). */
export const glueStats = { fields: 0, plans: 0, meshes: 0, ms: 0 };

/** Canvas px per mm: outlines and heights are made at the size they were drawn, as the painted ones are. */
const ppmOf = ({ rl: { layerMatrix: M }, mmPer }: Pick<GlueSite, 'rl' | 'mmPer'>): number => Math.round((1e4 * Math.sqrt(Math.abs(M[0] * M[4] - M[1] * M[3]))) / mmPer) / 1e4;
const layerKey = (l: GlueLayer, ppm: number, hand: string | undefined): string => `${l.glue}|${ppm}|${!!l.wet}|${l.seed}|${hand}`;

/** Hot glue that was worked out off the page: what each layer shows, and the last few by what they were made from. */
const shown = new Map<string, { key: string; laid: Lean<LaidGlue> }>(), told = new Map<string, string>(), known = new Map<string, Lean<LaidGlue>>(), SHOWN_KEPT = 16, KNOWN_KEPT = 8;
function remember<T>(m: Map<string, T>, key: string, v: T, most: number): void {
  m.delete(key);
  m.set(key, v);
  if (m.size > most) m.delete(m.keys().next().value!);
}
/** The place of a layer's glue here and with the worker. */
const slotOf = (input: Pick<RenderInput, 'project'> | undefined, id: string, whose?: string): string => `3d|${input?.project.id}|${hotOwner(id, whose)}`;
/** The threads of a photo's pieces, drawn out before its sheets are made (photoGlue.ts). */
export const photoThreads = (site: Pick<GlueSite, 'piece' | 'rl' | 'mmPer' | 'what'>): Promise<void> | undefined =>
  site.piece?.look.glue.type === 'hot-glue' && site.what === 'over' ? pieceStrings(site.piece, ppmOf(site), false).wait : undefined;
/** The glue of a layer to show now, and what it was made from (`base`, and how far that has settled); null: none has come yet. undefined: not off the page, make it here. */
function offPage(site: GlueSite, l: GlueLayer, base: string, ppm: number, hand: GlueHand): { key: string; laid: Lean<LaidGlue> } | null | undefined {
  const id = slotOf(site.input, l.id, site.whose);
  const owner = hotOwner(l.id, site.whose), keyNow = (): string => `${id}|${base}|${hotSettleKey(owner)}`;
  let at = keyNow();
  if (!site.later || hotSimSyncing() || hotMapFailed(at) || !hotMapWorker()) return void dropHotMap(id);
  // (glue made before is not worked out again; but the settling has to know that it is this that is shown, or it stays as it was then)
  let laid = told.get(id) === base && hotShows(owner) ? known.get(at) : undefined;
  if (laid) dropHotMap(id);
  else {
    const { key, came, until } = askHotLayer(id, keyNow, l, ppm, hand, (k) => known.has(k));
    at = key;
    remember(told, id, base, 256);
    if (came) {
      const its = lean(came.laid);
      if (came.steady) remember(known, came.key, its, KNOWN_KEPT);
      remember(shown, id, { key: came.key.slice(id.length + 1), laid: its }, SHOWN_KEPT);
      if (came.key === at) laid = its;
    }
    if (!laid && (laid = known.get(at))) dropHotMap(id);
    if (!laid && !until) return undefined;
    if (!laid) site.later(until!);
  }
  if (laid) remember(shown, id, { key: at.slice(id.length + 1), laid }, SHOWN_KEPT);
  return shown.get(id) ?? null;
}
/** Asks for a layer of hot glue ahead of the scene (SceneBuilder.hotGlue), so it is there when that is built. */
export function askHotGlue(site: Pick<GlueSite, 'input' | 'rl' | 'mmPer' | 'whose'>, later: (until: Promise<unknown>) => void): void {
  const l = site.rl.layer;
  if (l.kind !== 'glue' || l.glue !== 'hot-glue' || !l.strokes.length) return;
  const ppm = ppmOf(site), full = { ...site, later } as GlueSite, maker = handOf(full, l, ppm);
  if (maker) offPage(full, l, layerKey(l, ppm, maker.key), ppm, maker.hand);
}

/** A layer of a photo's hot glue as a worker is given it (glue/hotPhoto.worker.ts). */
export interface PhotoGlueAsk extends PhotoGlueWork { slot: string; key: string }
/** What came of it, until the sheets of the photo are made from it. */
const photoReady = new Map<string, { key: string; hot: PhotoGlueLaid }>();
const photoJobs = (l: GlueLayer, ppm: number, h: GlueHand) => hotJobs(h.beads ?? l.strokes, ppm, l.seed, h.skill);
/** The hot glue of a card that a photo needs and that is not there yet (three/scene3d/photoGlue.ts); strokes with no slow shape are noted (takeWantedSlow). */
export function photoGlueAsks(site: Pick<GlueSite, 'input' | 'rl' | 'mmPer'>): PhotoGlueAsk | null {
  const l = site.rl.layer;
  if (l.kind !== 'glue' || l.glue !== 'hot-glue' || !l.strokes.length) return null;
  const ppm = ppmOf(site), maker = handOf({ ...site, photo: true } as GlueSite, l, ppm);
  if (!maker) return null;
  const jobs = photoJobs(l, ppm, maker.hand), key = `${layerKey(l, ppm, maker.key)}|${photoShapes(jobs)}`, slot = slotOf(site.input, l.id);
  if (photoReady.get(slot)?.key === key || madeForPhoto.get(l.strokes)?.get(`${l.id}|layer`)?.fieldKey === key) return null;
  return { slot, key, layer: l, ppm, hand: maker.hand, shapes: shapesFor(jobs) };
}
export const photoGlueCame = (a: Pick<PhotoGlueAsk, 'slot' | 'key'>, hot: PhotoGlueLaid): void => remember(photoReady, a.slot, { key: a.key, hot }, 256);

/** No photo is being taken any more: its glue goes. (Another one works it out again; the shapes of the strokes, the long part, stay.) */
export function dropPhotoGlue(): void {
  madeForPhoto = new WeakMap();
  photoReady.clear();
}

/** What askHotGlue asked for is not wanted any more (the pieces went on): one still waiting is not worked out, one being worked out is dropped. */
export function dropHotGlue(input: RenderInput, whose?: string): void {
  for (const rl of input.layers) if (rl.layer.kind === 'glue' && rl.layer.glue === 'hot-glue') dropHotMap(slotOf(input, rl.layer.id, whose));
}

/** The solids of a site isSolidGlue() said yes to. Ids are unique in the scene and stable. */
export const glueSolids = (site: GlueSite): Solid3D[] => finish(glueSolidsSteps(site));

/** glueSolids() in small parts. Given up half way, what is kept says only what is there. */
export function* glueSolidsSteps(site: GlueSite): Generator<void, Solid3D[]> {
  const { rl, piece, what, widthMm: W, heightMm: H, rim } = site;
  const now = () => (typeof performance === 'undefined' ? 0 : performance.now());
  const t0 = now();
  const l = rl.layer;
  const type = piece ? piece.look.glue.type : l.kind === 'glue' ? l.glue : 'none';
  const wet = piece ? !!piece.look.glue.wet : l.kind === 'glue' && !!l.wet;
  const look = type === 'pva' && wet ? 'milk' : LOOK[type];
  if (!look) return [];
  const film = !piece && type === 'pva' && l.kind === 'glue' && !!l.laid?.film;
  const smeared = !film && !!site.photo && !wet && !piece && type === 'pva' && l.kind === 'glue' && !l.strokes.some((s) => s.widthMm <= BEAD_LINE_MM);
  const [e, f] = site.toWorld(0, 0), [ax, ay] = site.toWorld(1, 0), [bx, by] = site.toWorld(0, 1);
  const at: Affine = [ax - e, ay - f, bx - e, by - f, e, f];
  const ppm = ppmOf(site);

  const owner: object = piece ?? (l.kind === 'glue' ? l.strokes : l);
  const all = site.photo ? madeForPhoto : made;
  let slots = all.get(owner);
  if (!slots) all.set(owner, (slots = new Map()));
  const slot = `${hotOwner(l.id, site.whose)}|${what}`;
  let m = slots.get(slot);
  const maker = !piece && l.kind === 'glue' ? handOf(site, l, ppm) : undefined;
  if (maker === null) return [];
  // (a photo takes the slowly laid hot glue where it is there: made again when more of it has come (which strokes: photoShapes); the other views as their
  // glue settles onto its slow shape, glue/hotSim/cache.ts)
  const settle = type !== 'hot-glue' ? '' : site.photo ? `|${!piece && l.kind === 'glue' ? photoShapes(photoJobs(l, ppm, maker!.hand)) : hotSimGeneration()}` : piece ? '' : `|${hotSettleKey(hotOwner(l.id, site.whose))}`;
  let fieldKey = `${piece || l.kind !== 'glue' ? `${type}|${ppm}|${wet}|${piece ? piece.version : `${l.seed}|${maker?.key}`}` : layerKey(l, ppm, maker?.key)}${settle}${piece && type === 'hot-glue' && what === 'over' ? (site.later ? threadsState(piece, ppm) : piece.look.glue.threadV === 1 ? '|drawn' : '') : ''}`;
  const off = !piece && l.kind === 'glue' && type === 'hot-glue' && !site.photo && m?.fieldKey !== fieldKey ? offPage(site, l, layerKey(l, ppm, maker!.key), ppm, maker!.hand) : undefined;
  // (nothing to show yet: what was made last, if anything was)
  if (off === null && !m) return [];
  if (off === null) fieldKey = m!.fieldKey;
  if (off) fieldKey = off.key;
  if (!m || m.fieldKey !== fieldKey) {
    glueStats.fields++;
    let fields: HeightField[] = [];
    let strings: HotStringPath[] = [];
    let sim = false;
    let parts: HotMap['sim'], set = false, foot: number | undefined, shade = false;
    if (piece && what !== 'layer' && what !== 'flat') {
      const one = yield* pieceFieldSteps(piece, what, ppm);
      if (one) fields = [one];
      if (type === 'hot-glue' && what === 'over') { const s = pieceStrings(piece, ppm, !site.later); strings = s.paths; if (s.wait) site.later!(s.wait); fields = [...fields, ...strings.flatMap((q) => (q.drop ? [dropField(q.pts[0], q.drop, ppm)] : []))]; }
    } else if (l.kind === 'glue') {
      if (type === 'hot-glue') { const ready = site.photo ? photoReady.get(slotOf(site.input, l.id)) : undefined, hot = off ? null : ready?.key === fieldKey ? ready.hot : site.photo ? yield* hotLayerSteps(l, ppm, maker!.hand, true) : hotLayer(l, ppm, maker!.hand), laid = off?.laid.value ?? laidOf(hot!); ({ fields, hairs: strings, sim, set, foot, shade } = laid); if (site.photo) parts = hot?.sim;
        // (at one go, not in parts: the settling goes on meanwhile, and this is kept by the name it has now)
        // (made here, and only the making told the settling where the pieces lie now: not known by the name of glue that has settled there)
        else if (!off && `|${hotSettleKey(hotOwner(l.id, site.whose))}` !== settle) fieldKey += `|${hotSettleKey(hotOwner(l.id, site.whose))}`; }
      else fields = yield* layerFieldsSteps(l, ppm, maker!.hand);
    }
    m = { fieldKey, sim, parts, set, foot, shade, heights: off?.laid ?? lean({ fields }), strings, planKey: '', plans: [], siteKey: '', meshKey: '', solids: [] };
    slots.set(slot, m);
    if (site.photo && !piece) photoReady.delete(slotOf(site.input, l.id));
  }
  const planKey = [...at, W, H, ...(rim ? [rim.key] : [])].join();
  // (what is kept is changed at the end and all at once: another builder may lay the same glue while this one waits)
  let plans = m.plans;
  if (m.planKey !== planKey) {
    glueStats.plans++;
    // squeezed-out glue ends just inside the edge of the paper that is going to lie on it
    const limit = piece && what === 'under' ? (x: number, y: number) => TUCK_MM - edgeOf(piece, x, y) * site.mmPer : undefined;
    const { fields } = m.heights.value, areas = fields.map((q) => q.d.reduce((n, v) => n + (v > 0 ? 1 : 0), 0) * q.step * q.step), all = areas.reduce((x, y) => x + y, 0);
    plans = [];
    for (const [i, q] of fields.entries()) {
      yield;
      plans.push(planGlue(q, { at, W, H, spacingMm: q.small ? 0.16 : site.photo ? FINE_MM : SPACING_MM[type] ?? 0.5, maxCells: Math.max(q.small ? 400 : 100, ((site.photo ? FINE_CELLS : MAX_CELLS) * areas[i]) / all), limit, on: rim?.inside, fine: site.photo }));
    }
  }
  const opacity = l.opacity ?? 1;
  const siteKey = [site.version, opacity, l.seed].join('|');
  if (m.planKey === planKey && m.siteKey === siteKey) {
    glueStats.ms += now() - t0;
    return m.solids;
  }
  // (sampled over the card only: at its very edge the table would be mixed in)
  const ground = (X: number, Y: number) => site.ground(Math.min(Math.max(X, EDGE_MM), W - EDGE_MM), Math.min(Math.max(Y, EDGE_MM - H), -EDGE_MM));
  // (site.version changes with every piece on the card: look what really lies under the glue)
  const grounds: Float32Array[] = [];
  for (const p of plans) { yield; grounds.push(p ? groundUnder(p, ground) : new Float32Array(0)); }
  const under = Float32Array.from(m.strings.flatMap((s) => s.pts.map(([x, y]) => ground(...site.toWorld(x, y)))));
  const meshKey = [opacity, l.seed, hashOf(under), ...grounds.map(hashOf)].join('|');
  let solids = m.solids;
  if (m.planKey !== planKey || m.meshKey !== meshKey) {
    glueStats.meshes++;
    const version = String(hashSeed(fieldKey, planKey, meshKey));
    const seed = hashSeed(piece ? piece.seed : l.seed, 'glue3d') % 1000;
    const solid = (id: string, mesh: GlueMesh): Solid3D => ({
      id: `${l.id}${piece ? `/${piece.key}` : ''}#${what}-${id}`, layerId: l.id, kind: 'glue', mesh, meshVersion: version,
      ...STUFF[mesh.look], ...(smeared ? { roughness: SMEAR_ROUGH } : {}), ...(look === 'glitter' ? { color: glitterRgb(l.seed) } : {}), ior: 1.49,
    });
    let threadsOut = false;
    const pale = !!site.photo && !!maker?.hand.over;
    solids = [];
    for (const [i, p] of plans.entries()) {
      yield;
      const mesh = p && (yield* meshGlueSteps(p, grounds[i], { look, wet, opacity, seed, origin: [e, f], ...(m!.set ? { set: true } : {}), ...(m!.foot !== undefined ? { foot: m!.foot } : {}), ...(m!.shade ? { shade: true } : {}), ...(look === 'glitter' && !piece && l.kind === 'glue' && l.laid?.gel ? { clear: true, ...(l.laid.gel === 2 ? { sparse: true } : {}) } : {}), ...(film ? { film: true, ...(wet && l.kind === 'glue' && l.strokes[i] && brushedStroke(l.strokes[i].points, l.strokes[i].widthMm * ppm) ? { brushed: true } : {}) } : {}) }));
      if (mesh && m!.sim) mesh.sim = true;
      if (mesh && m!.parts) {
        // the study's own threads, fallen tips and bubbles, in the scene's mm: for the photo's glue material to draw
        // (today's hairs stay in the scene until it does)
        const sim = m!.parts, world = (p: { x: number; y: number }, x: number, y: number, z: number, r: number): number[] => {
          const [X, Y] = site.toWorld((sim.x0Mm + p.x + x) * ppm, (sim.y0Mm + p.y + y) * ppm);
          return [X, Y, ground(X, Y) + z, r];
        };
        // (the thin ones only: a pulled tip is a body of glue and is in the heights already, glue/hotSim/stroke.ts withTips)
        mesh.strands = sim.parts.flatMap((p) => p.shape.strands.filter((s) => !isTip(s)).map((s) => s.pts.map(([x, y, z, r]) => world(p, x, y, z, r))));
        // today's long threads too, as the same kind of list: each leaves the glue at the height the glue has there, comes
        // down over a few mm and lies on the card (or on the glue it crosses) from there on
        // (once: on the first mesh of the layer)
        const mmPer = 1 / ppm, first = !threadsOut, { fields } = m!.heights.value;
        threadsOut = true;
        const top = (x: number, y: number): number => fields.reduce((h, q) => Math.max(h, fieldAt(q, q.z, x, y, 0)), 0);
        // (new glue has threads that grow out of it and are drawn out thin and pale: as clear hairs a photo hardly shows them)
        if (first && pale) mesh.strands.push(...hairLines(m!.strings, at, W, H, ground, top, rim?.inside));
        for (const s of first && !pale ? m!.strings : []) {
          if (s.pts.length < 2) continue;
          // (as thick as today's hair solid draws it, meshThreads: thinner is lost between the pixels)
          const r = 0.5 * Math.max(0.13, s.widthMm), [sx, sy] = s.pts[0];
          // (it starts at the outline, where the glue has run out to nothing: the height it leaves at is the glue's just inside)
          let top0 = top(sx, sy);
          for (let a = 0; a < 8; a++) top0 = Math.max(top0, top(sx + 0.6 * ppm * Math.cos((a * Math.PI) / 4), sy + 0.6 * ppm * Math.sin((a * Math.PI) / 4)));
          let way = 0;
          mesh.strands.push(s.pts.map(([x, y], n) => {
            if (n) way += Math.hypot(x - s.pts[n - 1][0], y - s.pts[n - 1][1]) * mmPer;
            const [X, Y] = site.toWorld(x, y), fall = Math.max(0, 1 - way / THREAD_FALL_MM);
            return [X, Y, ground(X, Y) + r + Math.max(top(x, y), top0 * fall * fall), r];
          }));
        }
        if (sim.under) {
          const u = sim.under, det = at[0] * at[3] - at[2] * at[1];
          // how far (cells) each cell is from the nearest cell under a pressed piece, and how high that piece's underside is
          // there (two sweeps, steps of 1 and 1.4 cells)
          const far = new Float32Array(u.w * u.h), gap = Float32Array.from(u.gap);
          for (let k = 0; k < far.length; k++) far[k] = u.mask[k] ? 0 : 1e9;
          for (let pass = 0; pass < 2; pass++)
            for (let n = 0; n < far.length; n++) {
              const k = pass ? far.length - 1 - n : n, i = k % u.w, s = pass ? 1 : -1;
              const from = (m: number, step: number): void => { if (far[m] + step < far[k]) { far[k] = far[m] + step; gap[k] = gap[m]; } };
              if (pass ? i < u.w - 1 : i > 0) from(k + s, 1);
              const row = k + s * u.w;
              if (row >= 0 && row < far.length) {
                from(row, 1);
                if (i > 0) from(row - 1, 1.4);
                if (i < u.w - 1) from(row + 1, 1.4);
              }
            }
          // Under a pressed piece, and within `reach` mm beside it, what is laid later rests where the press left that
          // piece's underside: the mesh rounds the roll off into that place, and the roll right beside a piece does not lift
          // the piece that made it. Further out the roll carries what is laid across it.
          mesh.rest = (X, Y, reach) => {
            const x = (((X - at[4]) * at[3] - (Y - at[5]) * at[2]) / det) / ppm - sim.x0Mm - u.x, y = ((-(X - at[4]) * at[1] + (Y - at[5]) * at[0]) / det) / ppm - sim.y0Mm - u.y;
            const i = Math.floor(x / u.cell), j = Math.floor(y / u.cell);
            if (i < 0 || j < 0 || i >= u.w || j >= u.h) return NaN;
            const k = j * u.w + i;
            return far[k] * u.cell <= reach && gap[k] > 0 ? ground(X, Y) + gap[k] : NaN;
          };
        }
        mesh.bubbles = sim.parts.flatMap((p) => p.shape.bubbles.map(([x, y, z, r]) => world(p, x, y, z, r)));
      }
      if (mesh) solids.push(solid(`glue${i}`, mesh));
    }
    yield;
    const drawn = m.strings.some((q) => q.thread), glueThere = drawn ? (piece ? besideOf(piece, ppm, m.heights.value.fields) : heightOf(m.heights.value.fields)) : undefined;
    const hair = m.strings.length ? meshThreads(m.strings, at, W, H, ground, { opacity, seed, origin: [e, f] }, rim?.inside, glueThere) : null;
    // (a photo draws those of a piece as the clear glue they are, raytrace/fromScene3d.ts)
    if (hair && drawn && piece && site.photo) hair.strands = hairLines(m.strings.filter((q) => q.thread), at, W, H, ground, glueThere!, rim?.inside);
    if (hair) solids.push(solid('hair', hair));
  }
  Object.assign(m, { plans, planKey, solids, meshKey, siteKey });
  glueStats.ms += now() - t0;
  return solids;
}

/**
 * Raises the builder's ground to the top of these solids, so that paper, tape and glue put down later lie on the glue instead of being
 * pierced by it. Hairs are left out: paper presses them flat. Returns where each solid is, its highest point and its version.
 */
export function raiseGround(g: Grid, solids: readonly Solid3D[]): GlueTop[] {
  return solids.flatMap((s) => {
    const m = s.mesh;
    if (!isGlueMesh(m) || m.look === 'thread') return [];
    const grid = [g.x0, g.y0, g.w, g.h, g.cell].join();
    // (one for the ground of a card with no room and one for the ground with it: buildSteps raises both)
    const kept = tops.get(m) ?? [];
    let c = kept.find((t) => t.grid === grid);
    if (!c) tops.set(m, [(c = topOf(m, g, grid)), ...kept].slice(0, 2));
    for (let k = 0; k < c.at.length; k++) if (c.z[k] > g.z[c.at[k]]) g.z[c.at[k]] = c.z[k];
    return [{ ...c.box, version: s.meshVersion }];
  });
}

export interface GlueTop {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Highest point, mm. */
  top: number;
  version: string;
}
/** Per mesh: the nodes of the ground under it and its height there. */
const tops = new WeakMap<GlueMesh, { grid: string; box: Omit<GlueTop, 'version'>; at: number[]; z: number[] }[]>();

function topOf(m: GlueMesh, g: Grid, grid: string) {
  const { position: p, index } = m;
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, top: -Infinity };
  for (let k = 0; k < p.length; k += 3) {
    box.x0 = Math.min(box.x0, p[k]); box.x1 = Math.max(box.x1, p[k]);
    box.y0 = Math.min(box.y0, p[k + 1]); box.y1 = Math.max(box.y1, p[k + 1]);
    box.top = Math.max(box.top, p[k + 2]);
  }
  const at: number[] = [], z: number[] = [];
  for (let t = 0; t < m.topCount; t += 3) {
    const a = 3 * index[t], b = 3 * index[t + 1], c = 3 * index[t + 2];
    const ax = (p[a] - g.x0) / g.cell, ay = (p[a + 1] - g.y0) / g.cell, bx = (p[b] - g.x0) / g.cell, by = (p[b + 1] - g.y0) / g.cell;
    const cx = (p[c] - g.x0) / g.cell, cy = (p[c + 1] - g.y0) / g.cell;
    const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(det) < 1e-9) continue;
    const i1 = Math.min(g.w - 1, Math.floor(Math.max(ax, bx, cx))), j1 = Math.min(g.h - 1, Math.floor(Math.max(ay, by, cy)));
    for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy))); j <= j1; j++)
      for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= i1; i++) {
        const u = ((bx - i) * (cy - j) - (by - j) * (cx - i)) / det, v = ((cx - i) * (ay - j) - (cy - j) * (ax - i)) / det;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const rest = m.rest ? m.rest(g.x0 + i * g.cell, g.y0 + j * g.cell, 1.5 * g.cell + 0.3) : NaN;
        at.push(j * g.w + i);
        z.push(rest === rest ? rest : u * p[a + 2] + v * p[b + 2] + (1 - u - v) * p[c + 2]);
      }
  }
  return { grid, box, at, z };
}
/** Distance (texels) to the cut edge of the paper, + inside it. */
function edgeOf(p: BuiltPiece, x: number, y: number): number {
  const u = x - 0.5, v = y - 0.5;
  if (u < 0 || v < 0 || u >= p.width - 1 || v >= p.height - 1) return -1e3;
  const i = Math.floor(u), j = Math.floor(v), k = 4 * (j * p.width + i), r = 4 * p.width, s = u - i, t = v - j;
  const q = p.fields;
  return (q[k] * (1 - s) + q[k + 4] * s) * (1 - t) + (q[k + r] * (1 - s) + q[k + r + 4] * s) * t;
}

function hashOf(a: Float32Array): number {
  const b = new Uint32Array(a.buffer, a.byteOffset, a.length);
  let h = 2166136261;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i] ^ (b[i] >>> 13), 16777619);
  return h >>> 0;
}

/** Colour of the flakes (linear): the one the painted glitter glue has. */
function glitterRgb(seed: number): RGB3 {
  const n = parseInt(glitterColorFor(seed).c.slice(1), 16);
  const lin = (v: number) => (v / 255) ** 2.2;
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
}

/** hotGlueNear() has one answer for each square of the table of this size, mm. */
export const NEAR_CELL_MM = 2;
/**
 * For hot glue among these solids: a question "is there glue within `reach` mm of this place" (world mm), answered from
 * cells of 2 mm that hold a point of the glue's mesh. null when none of them is hot glue.
 */
export function hotGlueNear(solids: readonly Solid3D[]): ((X: number, Y: number, reach: number) => boolean) | null {
  const cells = new Set<number>(), at: [number, number][] = [], C = NEAR_CELL_MM, key = (i: number, j: number): number => (i + 4096) * 16384 + (j + 4096);
  for (const s of solids) {
    const m = s.mesh;
    if (!isGlueMesh(m) || m.look !== 'hot') continue;
    for (let k = 0; k < m.position.length; k += 3) {
      const i = Math.floor(m.position[k] / C), j = Math.floor(m.position[k + 1] / C), c = key(i, j);
      if (!cells.has(c)) (cells.add(c), at.push([i, j]));
    }
  }
  if (!cells.size) return null;
  // (the answer is the cell's: every piece asks at each of its points, and searched anew each time that was most of a photo's sheets)
  const known = new Map<number, Map<number, boolean>>();
  return (X, Y, reach) => {
    const i0 = Math.floor(X / C), j0 = Math.floor(Y / C), n = Math.ceil(reach / C), c = key(i0, j0);
    let of = known.get(n);
    if (!of) known.set(n, (of = new Map()));
    let yes = of.get(c);
    if (yes === undefined) of.set(c, (yes = at.some(([i, j]) => (i - i0) ** 2 + (j - j0) ** 2 <= n * n)));
    return yes;
  };
}
