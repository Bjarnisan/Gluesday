/**
 * "Glitter on bright spots" (GLU-188): what a person does with a brush and a glitter pot. The bright spots of the photo are
 * found (find.ts, off the page), a dab of white glue is brushed on each (record.ts), each colour is poured over its own dabs
 * with the pour the glitter tool uses, and what is loose is blown away. One glue layer and one glitter layer right above the
 * photo, in ONE step; pressed again it takes their place. The two sliders lay the same record again.
 */
import { getAssetBlob, registerAsset } from '../../assets/assetStore';
import { mat3Apply } from '../../render/glkit';
import { newId } from '../../util/random';
import { engine, layerMatrix } from '../../engine/Engine';
import { createGlueLayer } from '../../model/factory';
import { allLayers } from '../../model/pages';
import { taskLevel } from '../../model/pieceDefaults';
import type { AssetMeta, GlitterLayer, GlueLayer, ID, Project } from '../../model/types';
import { useStore } from '../../state/store';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { createGlitterLayer, depositMeta, GLITTER_MIME, MAX_GLITTER_INKS } from '../model';
import { buildSimScene, type BuiltLike } from '../sceneInput';
import { GLITTER_TEXT } from '../text';
import { bake, inRings, type BakeJob, type Baked } from './bake';
import { bakeInWorker, findInWorker, useSpotsWork, type FindSpots } from './find';
import { dabInks, dabShapes, dabStrokes, placeOf, readSpots, SPOTS_DEFAULT, SPOTS_NAMES, spotsGlueOf, type GlueSpots, type SpotPlace } from './record';

export interface SpotsEnv {
  find: FindSpots;
  bake(job: BakeJob): Promise<Baked>;
  whenIdle(): Promise<void>;
  latest(id: string): BuiltLike | undefined;
  matrix(layer: Parameters<typeof layerMatrix>[0], built: BuiltLike | null): ReturnType<typeof layerMatrix>;
  blob(id: ID): Blob | undefined;
  register(meta: AssetMeta, blob: Blob): void;
}

const realEnv: SpotsEnv = {
  find: (job) => findInWorker(job),
  bake: async (job) => (typeof Worker === 'undefined' ? bake(job) : bakeInWorker(job)),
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

/** The two layers of a record as the card is now. Nothing on the card changes. */
async function lay(project: Project, rec: GlueSpots, place: SpotPlace, had: { glue?: GlueLayer; glitter?: GlitterLayer }): Promise<Laid> {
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
  const glitterOf = ({ bytes, id, inks: inksUsed, held, stray }: Baked): Laid => {
    const glitter: GlitterLayer = {
      ...(had.glitter ?? { ...createGlitterLayer(project), metal: 2 as const }),
      name: had.glitter?.name ?? SPOTS_NAMES.glitter,
      seed,
      depositId: id,
      actions: [],
      inks: inksUsed,
      seq: 0,
      stats: { held, stray, seam: 0, offCard: 0 },
      follow: { glue: [glue.id], m: [1, 0, 0, 1, 0, 0] },
    };
    return { glue, glitter, meta: depositMeta(id), bytes };
  };

  // the glitter is laid flake by flake where the glue is (and, by a skilled hand, where the light is)
  const dpi = project.canvas.dpi;
  const mm = (v: number) => (v * 25.4) / dpi;
  // only the outlines of what lies higher are wanted: with no glue in it the scene works out no glue maps (they held the page)
  const scene = buildSimScene<BuiltLike>({ ...project, layers: others.slice(rec.of === 'card' ? index : index - 1).filter((l) => l.kind !== 'glue') }, { latest: (id) => e.latest(id), matrix: (layer, built) => e.matrix(layer, built) });
  const card = { wMm: mm(project.canvas.widthPx), hMm: mm(project.canvas.heightPx), dpi };
  const dabs = dabShapes(rec, { cx: place.cx, cy: place.cy, k: place.k, scale: place.transform.scale, dpi }, skill, glue.seed);
  const on = rec.of === 'card' ? [] : scene.pieces.filter((p) => p.order === 0).map((p) => p.rings);
  // no dot of glue off a photo that has been cut to another shape
  if (on.length) {
    const m = e.matrix(glue, null);
    glue.strokes = glue.strokes.filter((s) => {
      const [x, y] = mat3Apply(m, s.points[0][0], s.points[0][1]);
      return on.some((rings) => inRings(rings, mm(x), mm(y)));
    });
  }
  return glitterOf(await e.bake({ rec, place, card, skill, seed, above: scene.pieces.filter((p) => rec.of === 'card' || p.order > 0).map((p) => p.rings), on, dabs }));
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
  useSpotsWork.setState({ on: true });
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
    useSpotsWork.setState({ on: false });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The two sliders
// ---------------------------------------------------------------------------------------------------------------------

const wanted = new Map<ID, Redo>();
let running: Promise<void> | null = null;

/** `skill`: the hand changed; `cut`: the photo is another shape now. Both lay it again without a step of their own. */
interface Redo {
  many?: number;
  much?: number;
  skill?: true;
  cut?: true;
}

/** `skill`: the hand changed; `cut`: the photo is another shape now. Both lay it again without a step of their own. */
interface Redo {
  many?: number;
  much?: number;
  skill?: true;
  cut?: true;
}

/** A slider of made glitter moved: lays it again. Only the newest value counts; a drag is one undo step. */
export function setSpotSliders(glitterId: ID, patch: Redo): Promise<void> {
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

async function again(glitterId: ID, patch: Redo): Promise<void> {
  if (useToolPrefs.getState().glitterBusy) {
    // (the button is at work: what was asked for waits its turn)
    await new Promise((r) => setTimeout(r, 100));
    wanted.set(glitterId, { ...patch, ...wanted.get(glitterId) });
    return;
  }
  busy(true);
  try {
    await env().whenIdle();
    const project = st().project;
    const glitter = project.layers.find((l): l is GlitterLayer => l.id === glitterId && l.kind === 'glitter');
    const glue = glitter && spotsGlueOf(project, glitter);
    const old = readSpots(glue?.spots);
    const place = old && placeOf(project, old.of);
    if (!glitter || !glue || !old || !place) return;
    // (only the two sliders belong to the record; `skill` and `cut` say why it is laid again)
    const rec: GlueSpots = { ...old, many: patch.many ?? old.many, much: patch.much ?? old.much };
    const redo = patch.cut === true || (patch.skill === true && glue.laid?.skill !== taskLevel(project, 'gluing'));
    if (!redo && rec.many === old.many && rec.much === old.much) return;
    const laid = await lay(project, rec, place, { glue, glitter });
    if (st().project !== project) {
      // something else changed meanwhile: lay it again on the card as it is now, unless a newer value waits
      wanted.set(glitterId, { ...patch, ...wanted.get(glitterId) });
      return;
    }
    // (a change of skill is one step already: the glitter follows it without a second one)
    commit(rec.of, laid, GLITTER_TEXT.spots.undoChange, redo ? undefined : `spots:${glue.id}`, redo);
  } catch (err) {
    console.error('glitter on bright spots failed', err);
    say(GLITTER_TEXT.failed);
  } finally {
    busy(false);
  }
}

/** What of a photo piece decides where its glitter may lie: all but where it is, how it is turned and what it is called. */
function shapeOf(layer: Project['layers'][number] | undefined): string {
  if (!layer) return '';
  const { transform: _t, visible: _v, locked: _l, name: _n, opacity: _o, look: _k, elevationMm: _e, ...rest } = layer as unknown as Record<string, unknown>;
  return JSON.stringify(rest);
}

/** Duplicated photos (`copies`: original -> copy) bring glue and glitter of their own, in the same step as the copying. */
export async function copySpots(copies: ReadonlyMap<ID, ID>): Promise<void> {
  const fresh: ID[] = [];
  st().updateProject(
    (d) => {
      for (const [from, to] of copies) {
        const old = pairsOf(d as Project, from);
        const glue = d.layers.find((l): l is GlueLayer => l.kind === 'glue' && l.id === old.glue[0]);
        const glitter = d.layers.find((l) => l.id === old.glitter[0]?.id) as GlitterLayer | undefined;
        const at = d.layers.findIndex((l) => l.id === to);
        if (!glue?.spots || !glitter || at < 0 || copies.has(glue.id)) continue;
        const g: GlueLayer = { ...(glue as GlueLayer), id: newId('l_'), spots: { ...(glue.spots as GlueSpots), of: to } };
        const x: GlitterLayer = { ...glitter, id: newId('l_'), follow: { glue: [g.id], m: [1, 0, 0, 1, 0, 0] } };
        d.layers.splice(at + 1, 0, g as never, x as never);
        // the copy was put right above its photo: the original's own pair goes back under it, on its photo
        const pair = d.layers.filter((l) => l.id === glue.id || l.id === glitter.id);
        d.layers = d.layers.filter((l) => !pair.includes(l));
        d.layers.splice(d.layers.findIndex((l) => l.id === from) + 1, 0, ...pair);
        fresh.push(x.id);
      }
    },
    { noHistory: true },
  );
  // (until it is laid the copy's glitter lies where the original's does)
  await Promise.all(fresh.map((id) => setSpotSliders(id, { cut: true })));
}

// the skill moved, or the photo was cut anew: the made glitter is laid again, as the other things on the card follow
useStore.subscribe((s, before) => {
  if (s.project === before.project || s.project.id !== before.project.id || s.project.layers === undefined) return;
  // a card that is opened shows what was saved: nothing is laid again (also when it is the same card once more)
  if (s.loaded.seq !== before.loaded.seq) return;
  const skill = taskLevel(s.project, 'gluing') !== taskLevel(before.project, 'gluing');
  if (!skill && s.project.layers === before.project.layers) return;
  for (const l of s.project.layers) {
    const of = l.kind === 'glitter' ? spotsGlueOf(s.project, l)?.spots?.of : undefined;
    if (!of) continue;
    const now = of === 'card' ? undefined : s.project.layers.find((x) => x.id === of);
    const was = of === 'card' ? undefined : before.project.layers.find((x) => x.id === of);
    const cut = !!now && !!was && now !== was && shapeOf(now) !== shapeOf(was);
    if (skill || cut) void setSpotSliders(l.id, { ...(skill ? { skill: true as const } : {}), ...(cut ? { cut: true as const } : {}) });
  }
});
