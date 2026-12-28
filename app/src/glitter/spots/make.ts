/**
 * "Glitter on bright spots" (GLU-NEW-1): what a person does with a brush and a glitter pot. The bright spots of the photo are
 * found (find.ts, off the page), a dab of white glue is brushed on each (record.ts), each colour is poured over its own dabs
 * with the pour the glitter tool uses, and what is loose is blown away. One glue layer and one glitter layer right above the
 * photo, in ONE step; pressed again it takes their place. The two sliders lay the same record again.
 */
import { getAssetBlob, registerAsset } from '../../assets/assetStore';
import { engine, layerMatrix } from '../../engine/Engine';
import { createGlueLayer } from '../../model/factory';
import { allLayers } from '../../model/pages';
import { taskLevel } from '../../model/pieceDefaults';
import type { AssetMeta, GlitterAction, GlitterLayer, GlueLayer, GlueStroke, ID, Project } from '../../model/types';
import { useStore } from '../../state/store';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { decodeDeposit, encodeDeposit, SLOT_HELD, type Deposit } from '../deposit/format';
import { createGlitterLayer, depositMeta, GLITTER_MIME, MAX_GLITTER_INKS, POUR_STREAM_MM_MIN } from '../model';
import { actionSeed } from '../pourPath';
import { buildSimScene, type BuiltLike } from '../sceneInput';
import { depositIdOf, runPour } from '../simPort';
import { GLITTER_TEXT } from '../text';
import { findInWorker, type FindSpots } from './find';
import { FINE_FROM, paintFlakes } from './paint';
import { dabInks, dabStrokes, placeOf, readSpots, SPOTS_DEFAULT, SPOTS_NAMES, spotsGlueOf, type GlueSpots, type SpotPlace } from './record';

export interface SpotsEnv {
  find: FindSpots;
  whenIdle(): Promise<void>;
  latest(id: string): BuiltLike | undefined;
  matrix(layer: Parameters<typeof layerMatrix>[0], built: BuiltLike | null): ReturnType<typeof layerMatrix>;
  blob(id: ID): Blob | undefined;
  register(meta: AssetMeta, blob: Blob): void;
}

const realEnv: SpotsEnv = {
  find: (job) => findInWorker(job),
  whenIdle: () => engine.whenIdle(),
  latest: (id) => engine.builder.latest(id) as unknown as BuiltLike | undefined,
  matrix: (layer, built) => layerMatrix(layer, built as never),
  blob: (id) => getAssetBlob(id),
  register: (meta, blob) => registerAsset(meta, blob),
};
let override: Partial<SpotsEnv> | null = null;
/** Tests: replace parts of the environment; `null` puts everything back. */
export function setSpotsEnv(patch: Partial<SpotsEnv> | null): void {
  override = patch;
}
const env = (): SpotsEnv => ({ ...realEnv, ...(override ?? {}) });

const st = () => useStore.getState();
const say = (status: string) => st().setUi({ status });
const busy = (on: boolean) => useToolPrefs.getState().set({ glitterBusy: on ? 'pour' : null });

interface Laid {
  glue: GlueLayer;
  glitter: GlitterLayer;
  meta: AssetMeta;
  bytes: Uint8Array;
}

/** Grains left lying, for each one the glue holds: much spilled at Daycare, less at Kindergarten, a stray one here and there at Weekend. */
const strayFor = (skill: number): number => (skill < 0.125 ? 0.45 : skill < 0.375 ? 0.16 : skill < 0.625 ? 0.025 : 0);
const flakeOf = (skill: number): 'chunky' | 'medium' | 'fine' => (skill < 0.125 ? 'chunky' : skill < 0.375 ? 'medium' : 'fine');

function inRings(rings: readonly (readonly (readonly [number, number])[])[], x: number, y: number): boolean {
  let inside = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i], [bx, by] = ring[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
  return inside;
}

/** The two layers of a record as the card is now. Nothing on the card changes. */async function lay(project: Project, rec: GlueSpots, place: SpotPlace, had: { glue?: GlueLayer; glitter?: GlitterLayer }): Promise<Laid> {
  const skill = taskLevel(project, 'gluing');
  const fresh = createGlueLayer(project);
  const glue: GlueLayer = {
    ...(had.glue ?? fresh),
    name: had.glue?.name ?? SPOTS_NAMES.glue,
    glue: 'pva',
    transform: place.transform,
    laid: { v: 1, skill, film: 1 },
    spots: rec,
    strokes: [],
  };
  glue.strokes = dabStrokes(rec, { cx: place.cx, cy: place.cy, k: place.k, scale: place.transform.scale, dpi: project.canvas.dpi }, skill, glue.seed);
  const inks = dabInks(rec, MAX_GLITTER_INKS);

  // the card with the glue on it, in its place above the photo: what lies higher covers the dabs as it does any glue
  const at = rec.of === 'card' ? 0 : project.layers.findIndex((l) => l.id === rec.of) + 1;
  const others = project.layers.filter((l) => l.id !== had.glue?.id && l.id !== had.glitter?.id);
  const index = Math.min(others.length, Math.max(0, at));
  const e = env();
  const seed = had.glitter?.seed ?? createGlitterLayer(project).seed;
  const glitterOf = (dep: Deposit, inksUsed: string[], actions: GlitterAction[], seq: number, held: number, stray: number): Laid => {
    const kept = encodeDeposit(dep);
    const id = depositIdOf(kept);
    const glitter: GlitterLayer = {
      ...(had.glitter ?? { ...createGlitterLayer(project), metal: 2 as const }),
      name: had.glitter?.name ?? SPOTS_NAMES.glitter,
      seed,
      depositId: id,
      actions,
      inks: inksUsed,
      seq,
      stats: { held, stray, seam: 0, offCard: 0 },
      follow: { glue: [glue.id], m: [1, 0, 0, 1, 0, 0] },
    };
    return { glue, glitter, meta: depositMeta(id), bytes: kept };
  };

  // Master and God-like: the glitter goes where the light is, on a touch of glue too small to see
  if (skill >= FINE_FROM) {
    const dpi = project.canvas.dpi;
    const mm = (v: number) => (v * 25.4) / dpi;
    glue.strokes = glue.strokes.map((s) => {
      const [a, b] = [s.points[0], s.points[s.points.length - 1]];
      const at: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      return { points: [at, [at[0] + 0.01, at[1]]], widthMm: 0.6 / place.transform.scale };
    });
    const layers = others.slice();
    layers.splice(index, 0, glue);
    const scene = buildSimScene<BuiltLike>({ ...project, layers }, { latest: (id) => e.latest(id), matrix: (layer, built) => e.matrix(layer, built) });
    const above = scene.pieces.filter((p) => p.order > index);
    const painted = paintFlakes(rec, place, { wMm: mm(project.canvas.widthPx), hMm: mm(project.canvas.heightPx), dpi }, skill, seed, (x, y) => above.some((p) => inRings(p.rings, x, y)));
    return glitterOf(painted.deposit, painted.inks, [], 0, painted.held, 0);
  }

  let bytes: Uint8Array | null = null;  let used: string[] = [];
  let seq = 0;
  const actions: GlitterAction[] = [];
  for (const ink of [...new Set(inks)]) {
    // only this colour's dabs take glitter (the others keep their places in the list: a dab's shape goes by its number)
    const none: GlueStroke = { points: [], widthMm: 1 };
    const layers = others.slice();
    layers.splice(index, 0, { ...glue, strokes: glue.strokes.map((s, i) => (inks[i] === ink ? s : none)) });
    const scene = buildSimScene<BuiltLike>({ ...project, layers }, { latest: (id) => e.latest(id), matrix: (layer, built) => e.matrix(layer, built) });
    scene.glue = scene.glue.filter((g) => g.order === index);
    if (!scene.glue.length) continue;
    const action: Extract<GlitterAction, { k: 'pour' }> = { k: 'pour', seed: actionSeed(seed, seq), ink, size: flakeOf(skill), amount: 0.6 + rec.much * 0.8, streamMm: POUR_STREAM_MM_MIN, path: null, skill };
    const out: Awaited<ReturnType<typeof runPour>> = await runPour({ scene, deposit: bytes, inks: used, action });
    bytes = out.bytes;
    used = out.inks;
    seq++;
    actions.push(action);
  }
  if (!bytes) throw new Error('no glue to pour on');

  // the loose grains are blown away: how many a hand leaves lying goes by its skill
  const dep = decodeDeposit(bytes);
  let held = 0;
  let loose = 0;
  for (const l of dep.lattices)
    for (const v of l.data) {
      held += v & SLOT_HELD;
      loose += v > SLOT_HELD ? 1 : 0;
    }
  const share = Math.min(1, (strayFor(skill) * held) / Math.max(1, loose));
  let stray = 0;
  for (const l of dep.lattices)
    for (let i = 0; i < l.data.length; i++) {
      const v = l.data[i];
      if (v <= SLOT_HELD) continue;
      if ((Math.imul(i + 1, 0x9e3779b1) >>> 0) / 4294967296 < share) stray++;
      else l.data[i] = v & SLOT_HELD;
    }
  dep.offCard = 0;
  return glitterOf(dep, used, actions, seq, held, stray);
}
/** The made pairs of one photo (or of the card). */
function pairsOf(project: Pick<Project, 'layers'>, of: string): { glue: ID[]; glitter: GlitterLayer[] } {
  const glue = project.layers.filter((l): l is GlueLayer => l.kind === 'glue' && l.spots?.of === of).map((l) => l.id);
  const glitter = project.layers.filter((l): l is GlitterLayer => l.kind === 'glitter' && !!l.follow?.glue.length && l.follow.glue.every((g) => glue.includes(g)));
  return { glue, glitter };
}

/** Takes the old pair off and puts the new one (or none) where the photo is. Inside one `updateProject`. */
function commit(of: string, laid: Laid | null, label: string, coalesce?: string, noHistory?: boolean): void {
  if (laid) env().register(laid.meta, new Blob([laid.bytes.slice().buffer as ArrayBuffer], { type: GLITTER_MIME }));
  st().updateProject(
    (d) => {
      const old = pairsOf(d as Project, of);
      const gone = new Set<string>([...old.glue, ...old.glitter.map((g) => g.id)]);
      // a slider keeps the pair where it is in the list; a press puts it right above the photo
      const kept = d.layers.findIndex((l) => l.id === laid?.glue.id);
      const deposits = old.glitter.map((g) => g.depositId);
      d.layers = d.layers.filter((l) => !gone.has(l.id));
      if (laid) {
        const at = kept >= 0 ? kept : of === 'card' ? 0 : d.layers.findIndex((l) => l.id === of) + 1;
        d.layers.splice(at, 0, laid.glue as never, laid.glitter as never);
        d.assets[laid.meta.id] = laid.meta;
      }
      for (const dep of deposits) if (dep && !allLayers(d).some((l) => l.kind === 'glitter' && l.depositId === dep)) delete d.assets[dep];
    },
    { label, ...(coalesce ? { coalesce } : {}), ...(noHistory ? { noHistory: true } : {}) },
  );
}

export type SpotsResult = 'done' | 'none' | 'busy' | 'cancelled' | 'failed';

/** The button: find the bright spots of a photo piece (its id) or of the picture on the card ('card') and glitter them. */
export async function glitterBrightSpots(of: ID | 'card'): Promise<SpotsResult> {
  if (useToolPrefs.getState().glitterBusy) {
    say(GLITTER_TEXT.busyWait);
    return 'busy';
  }
  busy(true);
  say(GLITTER_TEXT.spots.looking);
  try {
    const start = st().project;
    const place = placeOf(start, of);
    const e = env();
    const photo = place ? e.blob(place.photo) : undefined;
    if (!place || !photo) throw new Error('no photo');
    const mask = place.mask ? (e.blob(place.mask) ?? null) : null;
    const found = await e.find({ photo, mask, part: place.part });
    await e.whenIdle();
    const now = st().project;
    const still = placeOf(now, of);
    if (now.id !== start.id || !still || still.photo !== place.photo || still.mask !== place.mask) {
      say(GLITTER_TEXT.spots.changed);
      return 'cancelled';
    }
    const old = pairsOf(now, of);
    if (!found.list.length) {
      if (old.glue.length) commit(of, null, GLITTER_TEXT.spots.undo);
      say(GLITTER_TEXT.spots.none);
      return 'none';
    }
    // a second press finds afresh and keeps where the sliders stood
    const before = readSpots(now.layers.find((l): l is GlueLayer => l.kind === 'glue' && l.spots?.of === of)?.spots);
    const rec: GlueSpots = { v: 1, of, list: found.list, strong: found.strong, many: before?.many ?? SPOTS_DEFAULT, much: before?.much ?? SPOTS_DEFAULT };
    const laid = await lay(now, rec, still, {});
    if (st().project !== now) {
      say(GLITTER_TEXT.spots.changed);
      return 'cancelled';
    }
    commit(of, laid, GLITTER_TEXT.spots.undo);
    st().select([laid.glitter.id]);
    say(GLITTER_TEXT.spots.done);
    return 'done';
  } catch (err) {
    console.error('glitter on bright spots failed', err);
    say(GLITTER_TEXT.failed);
    return 'failed';
  } finally {
    busy(false);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The two sliders
// ---------------------------------------------------------------------------------------------------------------------

const wanted = new Map<ID, { many?: number; much?: number; skill?: true }>();
let running: Promise<void> | null = null;

/** A slider of made glitter moved: lays it again. Only the newest value counts; a drag is one undo step. */
export function setSpotSliders(glitterId: ID, patch: { many?: number; much?: number; skill?: true }): Promise<void> {
  wanted.set(glitterId, { ...wanted.get(glitterId), ...patch });
  running ??= (async () => {
    try {
      while (wanted.size) {
        const [id, p] = [...wanted][0];
        wanted.delete(id);
        await again(id, p);
      }
    } finally {
      running = null;
    }
  })();
  return running;
}

async function again(glitterId: ID, patch: { many?: number; much?: number; skill?: true }): Promise<void> {
  if (useToolPrefs.getState().glitterBusy) return;
  busy(true);
  try {
    await env().whenIdle();
    const project = st().project;
    const glitter = project.layers.find((l): l is GlitterLayer => l.id === glitterId && l.kind === 'glitter');
    const glue = glitter && spotsGlueOf(project, glitter);
    const old = readSpots(glue?.spots);
    const place = old && placeOf(project, old.of);
    if (!glitter || !glue || !old || !place) return;
    const rec = { ...old, ...patch };
    const redo = patch.skill === true && glue.laid?.skill !== taskLevel(project, 'gluing');
    if (!redo && rec.many === old.many && rec.much === old.much) return;
    const laid = await lay(project, rec, place, { glue, glitter });
    if (st().project !== project) return;
    // (a change of skill is one step already: the glitter follows it without a second one)
    commit(rec.of, laid, GLITTER_TEXT.spots.undoChange, redo ? undefined : `spots:${glue.id}`, redo);
  } catch (err) {
    console.error('glitter on bright spots failed', err);
    say(GLITTER_TEXT.failed);
  } finally {
    busy(false);
  }
}

// the skill moved: the made glitter is laid again by the new hand, as the other things on the card are
useStore.subscribe((s, before) => {
  if (s.project === before.project || s.project.id !== before.project.id) return;
  if (taskLevel(s.project, 'gluing') === taskLevel(before.project, 'gluing')) return;
  for (const l of s.project.layers) if (l.kind === 'glitter' && spotsGlueOf(s.project, l)) void setSpotSliders(l.id, { skill: true });
});