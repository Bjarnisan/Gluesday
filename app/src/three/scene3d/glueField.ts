/**
 * The app's glue maps (glue/glueMap.ts, strokes.ts, overlay.ts) as smooth height fields in millimetres, the input of glueMesh.ts, and
 * the hot-glue strings as centre lines. Heights are the app's own (GLUE_HEIGHT_MM); nothing is invented here.
 *
 * The maps are 8 bit: a step of the hot-glue height is 0.01 mm, which a glossy surface shows as ripples. The fields are therefore means
 * over several texels, smoothed a little: what surface tension does to the real thing.
 */
import { finish } from '../../util/steps';
import type { BuiltPiece } from '../../build/types';
import { glueHeightMm } from '../../glue/glueMap';
import { hotDecodeD } from '../../glue/hotGlueCodec';
import { shapesAt } from '../../glue/hotSim/apply';
import { gridAt } from '../../glue/hotSim/over';
import { hotSettle, hotSimReady, onSettleWarm, takeShapes } from '../../glue/hotSim/cache';
import type { StrokeShape } from '../../glue/hotSim/stroke';
import { contactTan } from '../../glue/hotSim/free';
import { atFoot, meetAt, wanderer } from '../../glue/hotSim/meet';
import { hotStringPaths, type HotStringPath } from '../../glue/hotStringMap';
import { piecesThreads } from '../../glue/strings/pieces';
import { dropHigh } from '../../glue/strings/roots';
import { overlayMapSteps } from '../../glue/overlay';
import type { PressInput } from '../../glue/hotPress';
import { askHotMap, hotMapAsked, hotMapsDone, takeHotField, warmHotMap } from '../../glue/hotMapClient';
import { hotLayerMapSteps, strokeMapSteps, paintHere, planHotLayerMap, settledHotWork, type HotMap, type HotStroke, type MapWork } from '../../glue/strokes';
import type { GlueLayer, GlueStroke, GlueTypeId } from '../../model/types';
import { hashSeed } from '../../util/random';

/** Node (i, j) sits at layer unit (x0 + i step, y0 + j step). */
export interface HeightField {
  w: number;
  h: number;
  x0: number;
  y0: number;
  step: number;
  /** Signed distance (mm, about) to the outline of the glue, + inside. */
  d: Float32Array;
  /** Height mm; below zero outside, falling away, so that a slope across the outline is the slope of the edge. */
  z: Float32Array;
  /** White haze (PVA) or density of flakes (glitter glue), 0..1. */
  extra: Float32Array;
  /** The heights are the glue gun study's own, with their own foot at the outline: the mesh rounds nothing there. */
  true_?: boolean;
  /** A drop so small that its mesh has to be finer than a bead's. */
  small?: boolean;
  /** Glue over the edges of pieces (glue/hotSim/over.ts), per node, mm over the bare card: its surface, its underside, and the top of what lies there. */
  over?: { top: Float32Array; base: Float32Array; ground: Float32Array };
}

/** Wanted distance of the nodes, mm. */
const NODE_MM = 0.22;
/** How fast the height field falls outside the outline (tangent of the contact angle there). */
const EDGE_SLOPE = 1.1;
/** Below this height (mm) glue is a film, not a body. */
export const BODY_MM = 0.08;
/** Thickness (mm) of a full film (gluePass.ts GLUE_FILM_MM: 0.05 for the two gels). */
const FILM_MM = 0.05;

export interface RawMap {
  data: Uint8ClampedArray;
  w: number;
  h: number;
  /** Layer units per texel, and the corner of the first texel. */
  cell: number;
  x0: number;
  y0: number;
}

/** 1-2-1 both ways, `n` times. */
function smooth(a: Float32Array, w: number, h: number, n: number): void {
  const t = new Float32Array(a.length);
  for (let p = 0; p < n; p++) {
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) t[k] = 0.25 * (a[i ? k - 1 : k] + a[i < w - 1 ? k + 1 : k]) + 0.5 * a[k];
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) a[k] = 0.25 * (t[j ? k - w : k] + t[j < h - 1 ? k + w : k]) + 0.5 * t[k];
  }
}

/** Means of f x f texels of one channel, 0..1. */
function shrink(m: RawMap, ch: number, f: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let s = 0, n = 0;
      for (let y = j * f; y < Math.min(m.h, (j + 1) * f); y++) for (let x = i * f, k = 4 * (y * m.w + x) + ch; x < Math.min(m.w, (i + 1) * f); x++, k += 4, n++) s += m.data[k];
      out[j * w + i] = n ? s / (255 * n) : 0;
    }
  return out;
}

/** Wet glue has not slumped yet (gluePass.ts u_hmm). */
const WET_HEIGHT = 1.7;

/** `mm`: millimetres per layer unit. null when there is no glue with a height in the map. */
/** `film`: white glue's dried film (GlueLayer.laid.film), whose narrow rim the slumping of a thick body would round away. */
export const heightField = (...a: Parameters<typeof heightFieldSteps>): HeightField | null => finish(heightFieldSteps(...a));
/** heightField() in small parts. */
export function* heightFieldSteps(m: RawMap, type: GlueTypeId, mm: number, wet = false, film = false): Generator<void, HeightField | null> {
  const f = Math.max(1, Math.round(NODE_MM / (m.cell * mm)));
  const w = Math.ceil(m.w / f), h = Math.ceil(m.h / f);
  const step = m.cell * f, stepMm = step * mm;
  // (a dried film's thickness is a tenth of a millimetre and its rim is what is seen of it: given its true slope, which the mesh would halve)
  const top = glueHeightMm(type) * (wet ? WET_HEIGHT : film ? 1.5 : 1);
  const g = shrink(m, 1, f, w, h), z = shrink(m, 2, f, w, h);
  yield;
  const extra = type === 'hot-glue' ? new Float32Array(w * h) : shrink(m, 3, f, w, h);
  const d = new Float32Array(w * h);
  let any = false;
  if (type === 'hot-glue') {
    // (a texel the painters never touched is 0 = the far end of the code)
    for (let k = 0; k < d.length; k++) d[k] = hotDecodeD(g[k]);
    smooth(d, w, h, 1);
  } else {
    // where the glue is thicker than a smear or a fingerprint (dry, those are nothing to see); a blurred mask has a smooth outline,
    // whatever the cells of the map were
    // (wet glue is opaque from the first film on: it ends where the painted one does, at half cover)
    for (let k = 0; k < d.length; k++) d[k] = Math.min(1, Math.max(0, wet ? (g[k] - 0.5) / 0.6 + 0.5 : (z[k] * top + FILM_MM * g[k] - 0.035) / 0.03));
    const n = Math.max(1, Math.round(2 * ((film && !wet ? 0.1 : 0.2) / stepMm) ** 2));
    smooth(d, w, h, n);
    // a step blurred by sigma has the slope 1 / (sigma sqrt(2 pi)); n passes: sigma = sqrt(n / 2) nodes
    const k0 = stepMm * Math.sqrt(n / 2) * 2.5;
    for (let k = 0; k < d.length; k++) d[k] = (d[k] - 0.5) * k0;
  }
  yield;
  // how high the glue is near a point: the edge of a smear is not steep
  const high = new Float32Array(w * h), here = new Float32Array(w * h);
  for (let k = 0; k < z.length; k++) {
    z[k] = z[k] * top + (type === 'hot-glue' ? 0 : FILM_MM * g[k]);
    if (d[k] <= 0) continue;
    if (z[k] > BODY_MM) any = true;
    high[k] = z[k];
    here[k] = 1;
  }
  for (let k = 0; k < 6; k++) { if (k % 2) yield; smooth(high, w, h, 1); smooth(here, w, h, 1); }
  yield;
  for (let k = 0; k < z.length; k++) if (d[k] <= 0) z[k] += EDGE_SLOPE * d[k] * Math.min(1, high[k] / (here[k] + 1e-3) / 0.25);
  if (!any) return null;
  smooth(z, w, h, film && !wet ? 1 : 2);
  return { w, h, x0: m.x0 + 0.5 * step, y0: m.y0 + 0.5 * step, step, d, z, extra };
}

/** One channel of a field at a layer point: bilinear; `beyond` outside the map. */
export function fieldAt(f: HeightField, a: Float32Array, x: number, y: number, beyond: number): number {
  const u = (x - f.x0) / f.step, v = (y - f.y0) / f.step;
  if (u < 0 || v < 0 || u >= f.w - 1 || v >= f.h - 1) return beyond;
  const i = Math.floor(u), j = Math.floor(v), k = j * f.w + i;
  const s = u - i, t = v - j;
  return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + f.w] * (1 - s) + a[k + f.w + 1] * s) * t;
}

/** The glue under a piece's edge ('under') or over it ('over'), in texels of the piece. */
export const pieceField = (...a: Parameters<typeof pieceFieldSteps>): HeightField | null => finish(pieceFieldSteps(...a));
export function* pieceFieldSteps(piece: BuiltPiece, what: 'under' | 'over', pxPerMm: number): Generator<void, HeightField | null> {
  yield;
  const { type, wet } = piece.look.glue;
  if (what === 'under') return piece.glue ? yield* heightFieldSteps({ data: piece.glue, w: piece.width, h: piece.height, cell: 1, x0: 0, y0: 0 }, type, 1 / pxPerMm, wet) : null;
  const o = yield* overlayMapSteps(piece, pxPerMm);
  yield;
  return o ? yield* heightFieldSteps({ ...o, x0: 0, y0: 0 }, type, 1 / pxPerMm, wet) : null;
}

/** The drop a drawn thread of a piece leaves (glue/strings/roots.ts), in texels of the piece. */
export function dropField([x, y]: readonly [number, number], r: number, pxPerMm: number): HeightField {
  const mm = 0.12, n = Math.ceil((r + 0.4) / mm), w = 2 * n + 1, d = new Float32Array(w * w), z = new Float32Array(w * w);
  for (let j = 0, k = 0; j < w; j++) for (let i = 0; i < w; i++, k++) { const far = Math.hypot(i - n, j - n) * mm; d[k] = r - far; z[k] = dropHigh(r, far); }
  const step = mm * pxPerMm;
  return { w, h: w, x0: x - n * step, y0: y - n * step, step, d, z, extra: new Float32Array(w * w), true_: true, small: true };
}

/** Fields of single strokes: one more line does not make the others again. */
const strokeFields = new WeakMap<GlueStroke, { key: string; field: HeightField | null }>();

/** Who laid a layer of glue and what it met: what the standard renderer gives the same painters (gluePass.ts drawGlueLayer). */
export interface GlueHand {
  /** A LADDER value, passed on. */
  skill: number;
  mess: number;
  /** Hot glue: the beads of all the layers that melt into this one, and the pieces that press it. */
  beads?: readonly HotStroke[];
  press?: PressInput;
  /** Hot glue laid since it goes over pieces (gluePass.ts laidOver). */
  over?: boolean;
  /** Whose it is for the settling (hotSim/cache.ts hotOwner); absent: the layer's. */
  owner?: string;
}

/** Hot glue of a layer: one body, whatever number of beads (and layers) melted into it, and the hairs the nozzle left. */
export const hotLayer = (...a: Parameters<typeof hotLayerSteps>): HotLayer => finish(hotLayerSteps(...a));
type HotLayer = { fields: HeightField[]; hairs: HotStringPath[]; sim?: HotMap['sim'] };
export function* hotLayerSteps(layer: GlueLayer, pxPerMm: number, h: GlueHand, photo = false): Generator<void, HotLayer> {
  const owner = h.owner ?? layer.id;
  yield;
  // (the same shapes as the standard view; worked out here and now if they are not there yet. The photo takes the slow ones.)
  const map = (end?: 'from' | 'to') => hotLayerMapSteps(h.beads ?? layer.strokes, pxPerMm, layer.seed, h.skill, h.press, { sim: photo ? 'photo' : 'wait', owner, end });
  if (photo) {
    const m = yield* map();
    yield;
    const f = m && heightField(m, layer.glue, 1 / pxPerMm);
    yield;
    if (f && m.sim) { trueHeights(f, m.sim, pxPerMm); overHeights(f, m.sim, pxPerMm); }
    return { fields: f ? [f] : [], hairs: m?.hairs ?? [], sim: m?.sim };
  }
  // (the glue settles onto its slow shapes, glue/hotSim/cache.ts: the field before and the field after, blended)
  const field = (m: HotMap | null): HeightField | null => m && mapField(m, layer.glue, pxPerMm);
  const t = hotSettle(owner), m = yield* map(t <= 0 ? 'from' : 'to');
  yield;
  let f = field(m);
  if (f && t > 0 && t < 1) { const a = field(yield* map('from')); if (a) f = blendFields(a, f, t); }
  yield;
  hotCalls.set(owner, () => field(finish(map('to'))));
  if (hotCalls.size > 16) hotCalls.delete(hotCalls.keys().next().value!);
  return { fields: f ? [f] : [], hairs: m?.hairs ?? [], sim: m?.sim };
}
/** The same for a photo off the page (glue/hotPhoto.worker.ts): plain data, with the shapes of its strokes that are there. */
export interface PhotoGlueWork { layer: GlueLayer; ppm: number; hand: GlueHand; shapes: [string, StrokeShape][] }
export type PhotoGlueLaid = ReturnType<typeof hotLayer>;
export function photoGlueLaid({ layer, ppm, hand, shapes }: PhotoGlueWork): PhotoGlueLaid {
  takeShapes(shapes);
  return hotLayer(layer, ppm, hand, true);
}
/** The field of each map (a map that settles is made once and asked for at every step). */
const fieldOfMap = new WeakMap<HotMap, HeightField | null>();
function mapField(m: HotMap, glue: GlueTypeId, pxPerMm: number): HeightField | null {
  if (!fieldOfMap.has(m)) {
    const f = heightField(m, glue, 1 / pxPerMm);
    if (f && m.sim) overHeights(f, m.sim, pxPerMm);
    fieldOfMap.set(m, f);
  }
  return fieldOfMap.get(m)!;
}

/** Hot glue of a layer as a view on screen builds it (glue.ts): what hotLayer gives, without what only a photo asks for. */
export interface LaidGlue {
  fields: HeightField[];
  hairs: HotStringPath[];
  /** In the glue gun study's shapes; taking up its paper; how much its paper drinks where its foot goes by that everywhere; with a soft shadow. */
  sim: boolean;
  set: boolean;
  foot?: number;
  shade: boolean;
}
export const laidOf = ({ fields, hairs, sim }: ReturnType<typeof hotLayer>): LaidGlue => ({
  fields, hairs, sim: !!sim, set: !!sim?.meet || !!sim?.foot, ...(sim?.foot ? { foot: sim.foot.base.soak } : {}), shade: !!sim?.foot?.shade,
});
/** The worker's job for it (glue/hotMap.worker.ts): the maps of hotLayer, and their fields blended as there. */
export function laidGlue({ plans, blend, field }: MapWork): LaidGlue {
  const maps = plans.map((p) => paintHere({ plans: [p] })!), m = maps[maps.length - 1], of = (q: HotMap) => mapField(q, field!.glue, field!.pxPerMm);
  let f = of(m);
  if (f && blend !== undefined && maps.length > 1) { const a = of(maps[0]); if (a) f = blendFields(a, f, blend); }
  return laidOf({ fields: f ? [f] : [], hairs: m.hairs, sim: m.sim });
}

/**
 * Asks for it off the page (glue/hotMapClient.ts, the worker the standard view paints in). `came`: what has come for this layer, which
 * may be of a moment ago (its `key`); `steady`: no step of a settling. `until`: more is on its way, build again when it has come.
 * `keyNow`: the name of what is asked for, as things are; `key`: the one that counts, for planning tells the settling where the pieces
 * lie now, and until then the name says how far the glue of the place BEFORE has settled: quick glue would be kept as settled.
 */
export function askHotLayer(slot: string, keyNow: () => string, layer: GlueLayer, pxPerMm: number, h: GlueHand, have: (key: string) => boolean = () => false): { key: string; came?: { key: string; laid: LaidGlue; steady: boolean }; until?: Promise<unknown> } {
  let key = keyNow();
  const owner = h.owner ?? layer.id;
  const got = takeHotField(slot, slot), came = got && { key: got.key, laid: got.laid, steady: got.work.blend === undefined };
  if (came?.key === key) return { key, came };
  hotCalls.delete(owner);
  // (one being painted is finished and shown, so the glue follows a hand that does not rest; this one is asked for after it)
  let until: Promise<unknown> | undefined;
  const wait = (): void => { until = hotSimReady(); };
  const plan = (end: 'from' | 'to') => planHotLayerMap(h.beads ?? layer.strokes, pxPerMm, layer.seed, h.skill, h.press, { sim: 'live', owner, end, wait, warm: warmHotMap });
  let work = settledHotWork(plan, hotSettle(owner));
  const told = keyNow();
  if (told !== key) {
    // (planned again under that name, which is read before how far it has settled, never after)
    key = told;
    if (came?.key === key) return { key, came };
    until = undefined;
    work = settledHotWork(plan, hotSettle(owner));
  }
  // (`have`: made before, and only the planning was wanting)
  if (have(key)) return { key, came };
  if (work && !until) askHotMap(slot, key, slot, { ...work, field: { glue: layer.glue, pxPerMm } });
  if (hotMapAsked(slot, slot)) until = hotMapsDone();
  return { key, came, until };
}
/** The last field of each layer, to make again with a slow shape that has come before it settles (in a task of its own). */
const hotCalls = new Map<string, () => void>();
onSettleWarm(() => { for (const again of [...hotCalls.values()]) again(); });

/** Two fields of the same glue on the same grid, `t` of the way from `a` to `b` (eased). */
export function blendFields(a: HeightField, b: HeightField, t: number): HeightField {
  if (a.w !== b.w || a.h !== b.h || a.x0 !== b.x0 || a.y0 !== b.y0) return b;
  const e = t * t * (3 - 2 * t), d = b.d.slice(), z = b.z.slice();
  for (let k = 0; k < d.length; k++) { d[k] = a.d[k] + (b.d[k] - a.d[k]) * e; z[k] = a.z[k] + (b.z[k] - a.z[k]) * e; }
  if (!a.over || !b.over) return { ...b, d, z };
  const A = a.over, B = b.over, mix = (p: Float32Array, q: Float32Array): Float32Array => q.map((v, k) => p[k] + (v - p[k]) * e);
  return { ...b, d, z, over: { top: mix(A.top, B.top), base: mix(A.base, B.base), ground: B.ground } };
}

/** The heights of glue that runs over edges, at the nodes of its field. */
function overHeights(f: HeightField, sim: NonNullable<HotMap['sim']>, pxPerMm: number): void {
  const o = sim.over;
  if (!o) return;
  const n = f.w * f.h, over = { top: new Float32Array(n), base: new Float32Array(n), ground: new Float32Array(n) };
  for (let j = 0, k = 0; j < f.h; j++)
    for (let i = 0; i < f.w; i++, k++) {
      const x = (f.x0 + i * f.step) / pxPerMm - sim.x0Mm, y = (f.y0 + j * f.step) / pxPerMm - sim.y0Mm, base = gridAt(o, o.base, x, y);
      // (at its rim the glue ends as this field's thickness does; inside, the surface is the glue's own, smooth across the edges)
      const own = gridAt(o, o.top, x, y), q = Math.min(1, Math.max(0, (f.d[k] - 0.15) / 0.45));
      over.base[k] = base;
      over.ground[k] = gridAt(o, o.ground, x, y);
      over.top[k] = base + Math.max(0, f.z[k]) + (own - base - Math.max(0, f.z[k])) * q * q * (3 - 2 * q);
    }
  f.over = over;
}

/**
 * A photo gets the glue gun study's own heights, not the map's: the map holds 2.4 mm at most in 255 steps and is smoothed on
 * its way here. The outline is the photo map's own, a little outside the shapes' lowest glue. There the glue ends as a
 * liquid does on paper: its height goes straight to nothing at the contact angle (hotSim/free.ts contactTan), with no film
 * left standing and no last step, and the field goes on at that slope outside, so the mesh's normal at the rim is the
 * contact angle. What the map has beside the shapes (today's droplets) stays.
 */
const TAN_CARD = Math.tan((48 * Math.PI) / 180);
function trueHeights(f: HeightField, sim: NonNullable<HotMap['sim']>, pxPerMm: number): void {
  const at = (i: number, j: number): number => f.d[Math.min(f.h - 1, Math.max(0, j)) * f.w + Math.min(f.w - 1, Math.max(0, i))];
  const wander = sim.meet && wanderer(sim.meet.on, sim.meet.skill);
  for (let j = 0, k = 0; j < f.h; j++)
    for (let i = 0; i < f.w; i++, k++) {
      const d = f.d[k];
      if (d <= -1) continue;
      const x = (f.x0 + i * f.step) / pxPerMm - sim.x0Mm, y = (f.y0 + j * f.step) / pxPerMm - sim.y0Mm;
      // (into the glue: up the distance to the outline)
      let nx = at(i + 1, j) - at(i - 1, j), ny = at(i, j + 1) - at(i, j - 1);
      const l = Math.hypot(nx, ny);
      if (l > 1e-6) { nx /= l; ny /= l; } else nx = ny = 0;
      // (on the paper it lies on: how steep the foot is, and the shape read where the fibres let it run, hotSim/meet.ts)
      const lies = sim.meet?.on ?? sim.foot, here = lies && meetAt(lies, sim.x0Mm + x, sim.y0Mm + y);
      const tan = contactTan(sim.x0Mm + x, sim.y0Mm + y, 1) * (here ? here.tan / TAN_CARD : 1);
      const w = wander?.(sim.x0Mm + x, sim.y0Mm + y), thin = w ? atFoot(shapesAt(sim.parts, x, y)) : 0, wx = x + (w?.[0] ?? 0) * thin, wy = y + (w?.[1] ?? 0) * thin;
      if (d <= 0) {
        // (beside an outline of the shapes: the slope of the edge)
        if (shapesAt(sim.parts, wx + nx * (sim.outMm + 0.15 - d), wy + ny * (sim.outMm + 0.15 - d)) > 0.01) f.z[k] = tan * d;
        continue;
      }
      // the shapes' own front lies outMm inside the outline: near it they are read that much further in
      const q = Math.min(1, d / 0.6), back = sim.outMm * (1 - q * q * (3 - 2 * q));
      const h = Math.max(shapesAt(sim.parts, wx, wy), back > 0 ? shapesAt(sim.parts, wx + nx * back, wy + ny * back) : 0);
      // (where the shapes have glue it is theirs, dents and all; beside them the map's stays)
      // (the foot is the first half millimetre: the distance is not known further in than about one)
      if (h > 0.01) { f.z[k] = d < 0.5 ? Math.min(h, (tan * d) / (1 - (d / 0.5) ** 3)) : h; f.true_ = true; }
    }
}
/** The gels keep a body per stroke. */
export const layerFields = (...a: Parameters<typeof layerFieldsSteps>): HeightField[] => finish(layerFieldsSteps(...a));
export function* layerFieldsSteps(layer: GlueLayer, pxPerMm: number, h: GlueHand): Generator<void, HeightField[]> {
  const wet = !!layer.wet, out: HeightField[] = [];
  for (const [i, s] of layer.strokes.entries()) {
    const seed = hashSeed(layer.seed, i), key = [layer.glue, pxPerMm, seed, h.mess, h.skill, wet, layer.laid?.film ?? 0].join('|');
    let hit = strokeFields.get(s);
    if (hit?.key !== key) {
      yield;
      const m = yield* strokeMapSteps(layer.glue, s, pxPerMm, seed, h.mess, h.skill, wet, !!layer.laid?.film);
      yield;
      hit = { key, field: m && (yield* heightFieldSteps(m, layer.glue, 1 / pxPerMm, wet, !!layer.laid?.film && layer.glue === 'pva')) };
      strokeFields.set(s, hit);
    }
    if (hit.field) out.push(hit.field);
  }
  return out;
}

const inUnits = (p: HotStringPath[], k: number, x0: number, y0: number): HotStringPath[] =>
  p.map((s) => ({ widthMm: s.widthMm, pts: s.pts.map(([x, y]) => [(x + x0) * k, (y + y0) * k] as [number, number]), ...(s.thread ? { thread: s.thread } : {}), ...(s.drop ? { drop: s.drop } : {}) }));

/** The threads of a piece's hot glue, in texels of the piece (hotStringMap.ts buildStringMap paints the same); `wait`: they are still being drawn out (strings/pieces.ts). */
export function pieceStrings(piece: BuiltPiece, pxPerMm: number, now = true): { paths: HotStringPath[]; wait?: Promise<void> } {
  const rings = piece.rings.map((r) => r.map(([x, y]) => [(x - piece.x) / pxPerMm, (y - piece.y) / pxPerMm] as [number, number]));
  let area2 = 0;
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
  const { skill } = piece.look.cut; // a LADDER value, passed on
  const { paths, wait } = piecesThreads(piece, pxPerMm, () => hotStringPaths({ seed: piece.seed, skill, mess: piece.look.glue.mess, rings, areaMm2: Math.abs(area2) / 2 }), now);
  return { paths: inUnits(paths, pxPerMm, 0, 0), wait };
}
