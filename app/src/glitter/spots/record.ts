/**
 * What "Glitter on bright spots" keeps on the glue it lays (GlueLayer.spots, version 1) and the dabs made from it
 * (GLU-188). The spots are kept in the photo's own pixels, so the dabs can be laid again when the photo is cut anew, and the
 * two sliders work on what was found, without looking at the photo a second time. Pure and DOM-free.
 */
import { framingOf, pictureRect } from '../../model/cardFraming';
import type { CropRect, GlitterLayer, GlueLayer, GlueStroke, ID, Project, Transform, Vec2 } from '../../model/types';

import { GLITTER_INKS } from '../model';
import type { Patch } from './patch';
import { THING_CELLS } from './thing';

export interface SpotMark {
  /** Middle and radius, in the photo's own pixels. */
  x: number;
  y: number;
  r: number;
  ink: string;
  /** A bright thing with a shape (a flame): half its width and height, photo pixels. */
  sx?: number;
  sy?: number;
  /** How the light lies inside it (patch.ts): the outline a skilled hand follows. */
  p?: Patch;
  /** A thing somebody pointed at (thing.ts): p is its outline, and all of it is covered. */
  t?: true;
  /** Lights of one kind share a number: they are done together and get one colour. */
  g?: number;
}

export interface GlueSpots {
  /** 2: there are things in it. */
  v: 1 | 2;
  /** The photo piece the dabs are on, or 'card': the picture printed on the card. */
  of: ID | 'card';
  /** Strongest and best spread first. */
  list: SpotMark[];
  /** What was pointed at; g is the same for all of one click. */
  things?: SpotMark[];
  /** How many of them are clearly strong: what the slider shows untouched, at its middle. */
  strong: number;
  /** The two sliders, 0 to 1. */
  many: number;
  much: number;
}

export const SPOTS_DEFAULT = 0.5;
/** Skill from which the glitter follows the light itself and the glue is a touch too small to see (paint.ts). */
export const FINE_FROM = 0.625;
export const SPOTS_NAMES = { glue: 'Glue on bright spots', glitter: 'Glitter on bright spots' } as const;
/** ...and when all of it was pointed at. */
export const THING_NAMES = { glue: 'Glue on clicked things', glitter: 'Glitter on clicked things' } as const;

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const unit = (v: unknown): number => (fin(v) ? Math.min(1, Math.max(0, v)) : SPOTS_DEFAULT);
const near = (v: unknown, most = 1e6): v is number => fin(v) && Math.abs(v) <= most;
const size = (v: unknown, most = 1e5): v is number => fin(v) && v > 0 && v <= most;
const isInk = (v: unknown): v is string => GLITTER_INKS.some((i) => i.id === v);
/** As many spots as a find ever gives. */
const LIST_MOST = 60;
/** ...and as many things as are ever kept. */
export const THINGS_MOST = 160;

function readPatch(raw: unknown, wide = 100, long = 40000): Patch | undefined {
  const p = raw as Partial<Patch> | null | undefined;
  if (!p || typeof p !== 'object') return undefined;
  if (!(near(p.x) && near(p.y) && size(p.s) && size(p.w, wide) && size(p.h, wide) && Number.isInteger(p.w) && Number.isInteger(p.h) && typeof p.d === 'string' && p.d.length <= long)) return undefined;
  return { x: p.x, y: p.y, s: p.s, w: p.w, h: p.h, d: p.d, ...(isInk(p.ink2) ? { ink2: p.ink2 } : {}), ...(p.soft === true ? { soft: true as const } : {}), ...(p.gold === true ? { gold: true as const } : {}), ...(size(p.white) ? { white: p.white } : {}) };
}

/** The record of a glue layer read from a file, cleaned (only what is known and sound passes); null when there is none. */
export function readSpots(raw: unknown): GlueSpots | null {
  const o = raw as Partial<GlueSpots> | null | undefined;
  if (!o || typeof o !== 'object' || (o.v !== 1 && o.v !== 2) || typeof o.of !== 'string' || o.of.length > 200 || !Array.isArray(o.list)) return null;
  const list: SpotMark[] = [];
  for (const s of o.list.slice(0, LIST_MOST) as Partial<SpotMark>[]) {
    if (!(s && near(s.x) && near(s.y) && size(s.r) && isInk(s.ink))) continue;
    const p = readPatch(s.p);
    list.push({ x: s.x, y: s.y, r: s.r, ink: s.ink, ...(size(s.sx) && size(s.sy) ? { sx: s.sx, sy: s.sy } : {}), ...(p ? { p } : {}), ...(near(s.g) && Number.isInteger(s.g) ? { g: s.g } : {}) });
  }
  const things: SpotMark[] = [];
  for (const s of (o.v === 2 && Array.isArray(o.things) ? o.things.slice(0, THINGS_MOST) : []) as Partial<SpotMark>[]) {
    if (!(s && near(s.x) && near(s.y) && size(s.r) && isInk(s.ink))) continue;
    const p = readPatch(s.p, THING_CELLS, 120000);
    if (p) things.push({ x: s.x, y: s.y, r: s.r, ink: s.ink, t: true, p, ...(near(s.g) && Number.isInteger(s.g) ? { g: s.g } : {}) });
  }
  // (version 2 is a record with things in it)
  if (o.v === 2 ? !things.length : !list.length) return null;
  const strong = fin(o.strong) ? Math.min(list.length, Math.max(1, Math.round(o.strong))) : list.length;
  return { v: things.length ? 2 : 1, of: o.of, list, ...(things.length ? { things } : {}), strong: list.length ? strong : 0, many: unit(o.many), much: unit(o.much) };
}

/** The glue and the glitter that were made on a photo piece. */
export interface MadePair {
  glue: GlueLayer;
  glitter: GlitterLayer;
}
export function madePairOf(project: Pick<Project, 'layers'>, photo: ID): MadePair | null {
  const glue = project.layers.find((l): l is GlueLayer => l.kind === 'glue' && l.spots?.of === photo);
  const glitter = glue && project.layers.find((l): l is GlitterLayer => l.kind === 'glitter' && l.follow?.glue.length === 1 && l.follow.glue[0] === glue.id);
  return glue && glitter ? { glue, glitter } : null;
}

/** The pairs on these photos, by photo. */
export function pairsOn(photos: readonly Project['layers'][number][], project: Pick<Project, 'layers'>): Map<ID, MadePair> {
  const out = new Map<ID, MadePair>();
  if (project.layers.some((l) => l.kind === 'glue' && l.spots)) for (const l of photos) {
    const pair = l.kind === 'image' ? madePairOf(project, l.id) : null;
    if (pair) out.set(l.id, pair);
  }
  return out;
}

/** What a thrown-away photo keeps of its made glitter (desk events): all it takes to lay the same again when it is fetched back. */
export interface KeptSpots {
  rec: GlueSpots;
  /** The seeds of the glue and of the glitter: the same hand, the same grains. */
  seeds: [number, number];
  /** GlitterLayer.metal. */
  metal?: 2;
}
export function keptSpots(project: Pick<Project, 'layers'>, photo: ID): KeptSpots | null {
  const pair = madePairOf(project, photo), rec = readSpots(pair?.glue.spots);
  return pair && rec ? { rec, seeds: [pair.glue.seed, pair.glitter.seed], ...(pair.glitter.metal === 2 ? { metal: 2 } : {}) } : null;
}
/** From a file, never trusted. */
export function readKept(raw: unknown): KeptSpots | null {
  const o = raw as Partial<KeptSpots> | null | undefined, rec = o && typeof o === 'object' ? readSpots(o.rec) : null;
  if (!rec || !Array.isArray(o!.seeds) || o!.seeds.length !== 2 || !o!.seeds.every(fin)) return null;
  return { rec, seeds: [o!.seeds[0], o!.seeds[1]], ...(o!.metal === 2 ? { metal: 2 } : {}) };
}

/** How many spots the "How many spots" slider takes: its middle is the clearly strong ones, right is all that were found. */
export function spotCount(rec: Pick<GlueSpots, 'list' | 'strong' | 'many'>): number {
  const n = rec.list.length;
  if (!n) return 0;
  const strong = Math.min(n, Math.max(1, rec.strong));
  const t = rec.many;
  const raw = Math.round(t <= 0.5 ? 1 + (strong - 1) * t * 2 : strong + (n - strong) * (t - 0.5) * 2);
  // a kind is done or it is not: the count goes to the nearer end of the kind it lands in (the first kind is always there)
  const g = rec.list[raw - 1]?.g;
  if (g === undefined) return raw;
  let from = raw - 1, to = raw;
  while (from > 0 && rec.list[from - 1].g === g) from--;
  while (to < n && rec.list[to].g === g) to++;
  return from === 0 || raw - from >= (to - from) / 2 ? to : from;
}

/** Everything that gets glitter: the lights the slider takes, then what was pointed at. */
export function shown(rec: Pick<GlueSpots, 'list' | 'things' | 'strong' | 'many'>): SpotMark[] {
  return [...rec.list.slice(0, spotCount(rec)), ...(rec.things ?? [])];
}

export interface SpotPlace {
  /** The glue layer's transform: the photo's own, so that it goes where the photo goes. */
  transform: Transform;
  cx: number;
  cy: number;
  k: number;
  /** The part of the picture that can be seen, photo pixels. */
  part: CropRect;
  photo: ID;
  mask: ID | null;
}

/** Where the dabs of `of` go now; null when there is no such photo on the card. */
export function placeOf(project: Pick<Project, 'layers' | 'background' | 'assets' | 'canvas'>, of: string): SpotPlace | null {
  if (of !== 'card') {
    const l = project.layers.find((x) => x.id === of);
    if (!l || l.kind !== 'image') return null;
    const c = l.crop;
    return { transform: { ...l.transform }, cx: c.x + c.w / 2, cy: c.y + c.h / 2, k: l.sourceScale, part: { ...c }, photo: l.sourceAssetId, mask: l.maskAssetId };
  }
  const id = project.background.imageAssetId;
  const meta = id ? project.assets[id] : undefined;
  if (!id || !meta || !meta.width || !meta.height) return null;
  const W = project.canvas.widthPx, H = project.canvas.heightPx;
  const f = framingOf(project.background);
  const r = pictureRect(meta.width, meta.height, W, H, f);
  const px = meta.width / r.w, py = meta.height / r.h; // photo pixels per card pixel
  return {
    transform: { x: r.x + r.w / 2, y: r.y + r.h / 2, rotation: 0, scale: f.zoom, flipX: false },
    cx: meta.width / 2,
    cy: meta.height / 2,
    k: r.w / meta.width / f.zoom,
    part: { x: Math.max(0, -r.x * px), y: Math.max(0, -r.y * py), w: Math.min(meta.width, W * px), h: Math.min(meta.height, H * py) },
    photo: id,
    mask: null,
  };
}

/** A number 0..1 that stays the same for this dab of this card, whatever the sliders say. */
function chance(seed: number, i: number, k: number): number {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface DabPlace {
  /** The middle of the photo's kept part, photo pixels: layer-local (0, 0). */
  cx: number;
  cy: number;
  /** Layer px per photo px. */
  k: number;
  /** The glue layer's own scale (a stroke's width and its points are drawn times it). */
  scale: number;
  dpi: number;
}

/** The glue itself: a touch under the glitter at each dab, too small to show a rim of its own. */
export function dabStrokes(rec: GlueSpots, at: DabPlace, skill: number, seed: number): GlueStroke[] {
  return dabShapes(rec, at, skill, seed).map((s) => {
    const a = s.points[0], b = s.points[s.points.length - 1];
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    return { points: [[x, y] as Vec2, [x + 0.01, y] as Vec2], widthMm: 0.6 / at.scale };
  });
}

/**
 * One brush dab per spot: where the glitter is caught. By skill, as a hand lays glue: at Daycare the dab is large, beside the mark and drawn on past it;
 * at God-like it is on the spot and its size.
 */
export function dabShapes(rec: GlueSpots, at: DabPlace, skill: number, seed: number): GlueStroke[] {
  const pxPerMm = at.dpi / 25.4;
  const mmPerSrc = (at.k * at.scale) / pxPerMm; // card mm per photo pixel
  const rough = 1 - Math.min(1, Math.max(0, skill));
  const size = 0.7 + rec.much * 0.6;
  return shown(rec).map((s, i) => {
    const tall = !!s.sx && !!s.sy && s.sy > s.sx * 1.2;
    const across = tall ? 2 * 1.7 * s.sx! : 2 * s.r;
    let wide = Math.min(7, Math.max(1.3, across * mmPerSrc)) * size;
    wide *= 1 + rough * rough * (0.9 + 0.7 * chance(seed, i, 1));
    const slip = (rough ** 1.5) * 2.6 * (0.35 + 0.65 * chance(seed, i, 2)); // mm beside the mark
    const way = chance(seed, i, 3) * Math.PI * 2;
    const local = (mmX: number, mmY: number): Vec2 => [(s.x - at.cx) * at.k + (mmX * pxPerMm) / at.scale, (s.y - at.cy) * at.k + (mmY * pxPerMm) / at.scale];
    const dx = Math.cos(way) * slip, dy = Math.sin(way) * slip;
    // a flame's dab runs up and down it; a clumsy brush is drawn on past the mark
    const half = tall ? Math.max(0, (1.6 * s.sy! * mmPerSrc * size - wide / 2)) : 0.05;
    const run = rough * rough * 2.2 * chance(seed, i, 4);
    const turn = way + 1.9;
    const points: Vec2[] = tall
      ? [local(dx, dy - half), local(dx, dy + half)]
      : [local(dx - 0.05, dy), local(dx + 0.05 + Math.cos(turn) * run, dy + Math.sin(turn) * run)];
    return { points, widthMm: wide / at.scale };
  });
}

/** The inks of the dabs shown, at most `max`: the rarest beyond it become gold (warm ones) or silver. */
export function dabInks(rec: GlueSpots, max: number): string[] {
  const inks = shown(rec).map((s) => s.ink);
  const n = new Map<string, number>();
  for (const k of inks) n.set(k, (n.get(k) ?? 0) + 1);
  const warm = new Set(['gold', 'red', 'copper', 'pink']);
  while (n.size > max) {
    const [rare] = [...n.entries()].filter(([k]) => k !== 'gold' && k !== 'silver').sort((a, b) => a[1] - b[1])[0];
    const into = warm.has(rare) ? 'gold' : 'silver';
    for (let i = 0; i < inks.length; i++) if (inks[i] === rare) inks[i] = into;
    n.set(into, (n.get(into) ?? 0) + n.get(rare)!);
    n.delete(rare);
  }
  return inks;
}

/** The made glue layers a glitter layer sits on (none for glitter a person poured). */
export function spotsGlueOf(project: Pick<Project, 'layers'>, glitter: { kind: string; follow?: { glue: ID[] } }) {
  const ids = glitter.follow?.glue;
  if (!ids?.length) return undefined;
  // (a record whose photo is not on the card can lay nothing again: no sliders for it)
  for (const l of project.layers) if (l.kind === 'glue' && l.spots && ids.includes(l.id) && (l.spots.of === 'card' || project.layers.some((p) => p.id === l.spots!.of && p.kind === 'image'))) return l;
  return undefined;
}
