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
import { bakeInWorker, findInWorker, marksInWorker, useSpotsWork, type FindSpots, type ThingsJob } from './find';
import { decodeLevels } from './patch';
import { onThing } from './thing';
import { dabInks, dabShapes, dabStrokes, placeOf, readSpots, SPOTS_DEFAULT, SPOTS_NAMES, spotsGlueOf, THING_NAMES, THINGS_MOST, type GlueSpots, type SpotMark, type SpotPlace } from './record';

export interface SpotsEnv {
  find: FindSpots;
  bake(job: BakeJob): Promise<Baked>;
  marks(job: ThingsJob): Promise<SpotMark[]>;
  /** The thing at a place of the photo (photo pixels) and, unless `only`, all like it. */
  alike(photoId: ID, photo: Blob, at: [number, number], only: boolean, width: number): Promise<{ things: ThingsJob['things']; all: boolean }>;
  whenIdle(): Promise<void>;
  latest(id: string): BuiltLike | undefined;
  matrix(layer: Parameters<typeof layerMatrix>[0], built: BuiltLike | null): ReturnType<typeof layerMatrix>;
  blob(id: ID): Blob | undefined;
  register(meta: AssetMeta, blob: Blob): void;
}

const realEnv: SpotsEnv = {
  find: (job) => findInWorker(job),
  bake: async (job) => (typeof Worker === 'undefined' ? bake(job) : bakeInWorker(job)),
  marks: (job) => marksInWorker(job),
  alike: async (photoId, photo, at, only, width) => {
    const ai = await import('../../ai/client');
    const key = `glitter:${photoId}`;
    for (let attempt = 0; ; attempt++) {
      const prep = await ai.segmentPrepare(photo, { cacheKey: key });
      // (the helper may look at a smaller copy than the card's photo)
      const k = width ? prep.width / width : 1;
      try {
        const found = await ai.segmentAlike(prep.image_id, [at[0] * k, at[1] * k], only);
        return { all: found.all, things: found.things.map((t) => ({ mask: t.mask, box: t.box.map((v) => v / k) as [number, number, number, number] })) };
      } catch (err) {
        // (the helper has let the photo go: send it once more)
        ai.forgetPrepared(key);
        if (attempt) throw err;
      }
    }
  },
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
  const names = rec.list.length ? SPOTS_NAMES : THING_NAMES;
  const glue: GlueLayer = {
    ...(had.glue ?? fresh),
    name: had.glue?.name ?? names.glue,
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
      name: had.glitter?.name ?? names.glitter,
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
    const before = readSpots(now.layers.find((l): l is GlueLayer => l.kind === 'glue' && l.spots?.of === of)?.spots);
    // (what was pointed at stays)
    const things = before?.things;
    if (!found.list.length && !things) {
      if (old.glue.length) commit(of, null, GLITTER_TEXT.spots.undo);
      say(GLITTER_TEXT.spots.none);
      return 'none';
    }
    // a second press finds afresh and keeps where the sliders stood
    const rec: GlueSpots = { v: things ? 2 : 1, of, list: found.list, ...(things ? { things } : {}), strong: found.strong, many: before?.many ?? SPOTS_DEFAULT, much: before?.much ?? SPOTS_DEFAULT };
    const laid = await lay(now, rec, still, {});
    if (st().project !== now) {
      say(GLITTER_TEXT.spots.changed);
      return 'cancelled';
    }
    commit(of, laid, GLITTER_TEXT.spots.undo);
    st().select([laid.glitter.id]);
    say(found.list.length ? GLITTER_TEXT.spots.done : GLITTER_TEXT.spots.none);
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
// Pointing: a click on a thing
// ---------------------------------------------------------------------------------------------------------------------

const peeked = new Map<string, Promise<{ box: [number, number, number, number]; url: string } | null>>();

/** What a click there would take: its box (photo px) and a tinted picture of its outline. A glittered thing: that one. */
export async function peekThing(of: ID | 'card', at: [number, number]): Promise<{ box: [number, number, number, number]; url: string } | null> {
  const project = st().project;
  const place = placeOf(project, of);
  const photo = place && env().blob(place.photo);
  if (!place || !photo || useToolPrefs.getState().glitterBusy) return null;
  const hit = spotsOf(project, of)?.things?.find((m) => onThing(m, at[0], at[1]));
  if (hit) {
    const p = hit.p!;
    const levels = decodeLevels(p.d, p.w * p.h);
    return { box: [p.x, p.y, p.x + p.w * p.s, p.y + p.h * p.s], url: tint(p.w, p.h, (i) => (levels[i] ? 1 : 0), OFF) };
  }
  // (one look per small square of the photo: a resting pointer asks once)
  const cell = Math.max(4, Math.max(place.part.w, place.part.h) / 200);
  const key = `${place.photo}:${Math.round(at[0] / cell)}:${Math.round(at[1] / cell)}`;
  let looked = peeked.get(key);
  if (!looked) {
    looked = env()
      .alike(place.photo, photo, at, true, project.assets[place.photo]?.width ?? 0)
      .then(async (found) => {
        const t = found.things[0];
        if (!t) return null;
        const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${t.mask}`)).blob());
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(bmp, 0, 0);
        bmp.close();
        const grey = g.getImageData(0, 0, c.width, c.height).data;
        return { box: t.box, url: tint(c.width, c.height, (i) => grey[4 * i] / 255, ON) };
      })
      .catch(() => null);
    peeked.set(key, looked);
    if (peeked.size > 200) peeked.delete(peeked.keys().next().value!);
    void looked.then((v) => v ?? peeked.delete(key));
  }
  return looked;
}

const ON = [60, 160, 255] as const;
const OFF = [255, 90, 70] as const;

function tint(w: number, h: number, a: (i: number) => number, [r, gr, b]: readonly [number, number, number]): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return '';
  const img = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) img.data.set([r, gr, b, a(i) * 140], 4 * i);
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

export type PointResult = { did: 'added'; count: number; all: boolean } | { did: 'removed' | 'nothing' | 'busy' | 'cancelled' | 'noai' | 'failed' };

/** The record on a photo (or on the card's picture), if any. */
export function spotsOf(project: Pick<Project, 'layers'>, of: string): GlueSpots | null {
  return readSpots(project.layers.find((l): l is GlueLayer => l.kind === 'glue' && l.spots?.of === of)?.spots);
}

/** Lays `rec` (or takes the glitter off when nothing is left in it), in one step. False when the card changed meanwhile. */
async function relay(now: Project, rec: GlueSpots, label: string): Promise<boolean> {
  const place = placeOf(now, rec.of);
  if (!place) return false;
  if (!rec.list.length && !rec.things?.length) {
    commit(rec.of, null, label);
    return true;
  }
  const old = pairsOf(now, rec.of);
  const had = { glue: now.layers.find((l): l is GlueLayer => l.kind === 'glue' && l.id === old.glue[0]), glitter: old.glitter[0] };
  const laid = await lay(now, rec, place, had);
  if (st().project !== now) return false;
  commit(rec.of, laid, label);
  return true;
}

/** A thing that covers the other's middle is the same thing. */
const same = (a: SpotMark, b: SpotMark): boolean => onThing(a, b.x, b.y) || onThing(b, a.x, a.y);

/**
 * A click at `at` (the photo's own pixels) while pointing. On a thing that has glitter: that one loses it. Elsewhere: the thing
 * there gets glitter, and all like it unless `only`; all of one click in one colour, that of the clicked one. One undo step.
 */
export async function pointAt(of: ID | 'card', at: [number, number], only: boolean): Promise<PointResult> {
  if (useToolPrefs.getState().glitterBusy) {
    say(GLITTER_TEXT.busyWait);
    return { did: 'busy' };
  }
  busy(true);
  try {
    const e = env();
    await e.whenIdle();
    const start = st().project;
    const place = placeOf(start, of);
    const photo = place ? e.blob(place.photo) : undefined;
    if (!place || !photo) throw new Error('no photo');
    const old = spotsOf(start, of);
    const hit = old?.things?.findIndex((m) => onThing(m, at[0], at[1])) ?? -1;
    if (old && hit >= 0) {
      const things = old.things!.filter((_, i) => i !== hit);
      const rec: GlueSpots = { ...old, v: things.length ? 2 : 1, things };
      if (!things.length) delete rec.things;
      return { did: (await relay(start, rec, GLITTER_TEXT.point.undoOff)) ? 'removed' : 'cancelled' };
    }
    const found = await e.alike(place.photo, photo, at, only, start.assets[place.photo]?.width ?? 0);
    const marks = found.things.length ? await e.marks({ photo, things: found.things }) : [];
    await e.whenIdle();
    const now = st().project;
    const still = placeOf(now, of);
    if (now.id !== start.id || !still || still.photo !== place.photo) return { did: 'cancelled' };
    if (!marks.length) return { did: 'nothing' };
    const before = spotsOf(now, of);
    const kept = (before?.things ?? []).filter((m) => !marks.some((n) => same(n, m)));
    const group = 1 + Math.max(0, ...kept.map((m) => m.g ?? 0));
    const things = [...kept, ...marks.map((m) => ({ ...m, ink: marks[0].ink, g: group }))].slice(-THINGS_MOST);
    const rec: GlueSpots = { ...(before ?? { of, list: [], strong: 0, many: SPOTS_DEFAULT, much: SPOTS_DEFAULT }), v: 2, things };
    if (!(await relay(now, rec, GLITTER_TEXT.point.undo))) return { did: 'cancelled' };
    return { did: 'added', count: marks.length, all: found.all };
  } catch (err) {
    console.error('glitter on what was clicked failed', err);
    const code = (err as { kind?: string }).kind;
    return { did: code === 'offline' || code === 'unavailable' ? 'noai' : 'failed' };
  } finally {
    busy(false);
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
