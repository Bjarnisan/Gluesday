/**
 * Glitter layer model (docs/GLITTER.md section 1.3): the layer kind that holds poured-and-blown glitter, its limits, the
 * ink list, `createGlitterLayer` and `normalizeGlitterLayer` (the clamping seam that runs on the ASSEMBLED layer in
 * project/zip.ts normalizeProject, after project.assets is filled, so a deposit that is not in the file can be dropped).
 *
 * Pure and DOM-free. The types live in model/types.ts (the `Layer` union needs them) and are re-exported here.
 */
import type { AssetMeta, GlitterAction, GlitterLayer, ID, Project } from '../model/types';
import { newId, randomSeed } from '../util/random';

export type { GlitterAction, GlitterLayer };

/** Version written into `GlitterLayer.v`; normalizeGlitterLayer is where an older one would be migrated. */
export const GLITTER_LAYER_VERSION = 2 as const;

/** Layer name in the Layers panel until the person renames it. */
export const GLITTER_LAYER_NAME = 'Glitter';

/** The recipe is kept for a later replay: at most this many actions per layer (the newest win). */
export const MAX_GLITTER_ACTIONS = 200;
/** Ink ids in lattice order: at most this many per layer. */
export const MAX_GLITTER_INKS = 8;
/** A pour path is simplified to at most this many points (project.json size). */
export const MAX_POUR_PATH_POINTS = 128;
/** Amount slider range (flakes per monolayer), default 2. */
export const POUR_AMOUNT_MIN = 0.6;
export const POUR_AMOUNT_MAX = 6;
/** Stream width range in mm, default 10. */
export const POUR_STREAM_MM_MIN = 4;
export const POUR_STREAM_MM_MAX = 30;

/** Smallest to largest: ultrafine 0.1 mm (dust), fine 0.2 mm (the default), medium 0.5 mm, chunky 1 mm. */
export const GLITTER_SIZES = ['ultrafine', 'fine', 'medium', 'chunky'] as const;
/** A second colour in one pour: the share of the flakes it takes (the first colour keeps the rest). */
export const MIX_SHARE_MIN = 0.05;
export const MIX_SHARE_MAX = 0.5;
/** Default of the mix slider in the flyout: 0 = no mix at all (the pour is one colour, as always). */
export const MIX_SHARE_OFF = 0;
export const GLITTER_STRENGTHS = ['gentle', 'normal', 'hard'] as const;
/**
 * The eight blow directions (owner answer glitter-blow-direction): degrees clockwise from the top of the card, N NE E SE
 * S SW W NW. A blow stores one in its action; 0 (towards the top) is the original blow.
 */
export const BLOW_DIRS = [0, 45, 90, 135, 180, 225, 270, 315] as const;
export type BlowDir = (typeof BLOW_DIRS)[number];
/** A stored direction made one of the eight (the nearest; anything that is not a number is 0, towards the top). */
export function normBlowDir(v: unknown): BlowDir {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return ((((Math.round(v / 45) * 45) % 360) + 360) % 360) as BlowDir;
}
/**
 * A free blow angle (owner request: not only the eight compass points): degrees clockwise from the top, rounded to a whole
 * degree and wrapped into 0..359. Anything that is not a number is 0. The eight pad directions come out unchanged.
 */
export function normBlowAngle(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return ((Math.round(v) % 360) + 360) % 360;
}
export type GlitterSize = (typeof GLITTER_SIZES)[number];
export type GlitterStrength = (typeof GLITTER_STRENGTHS)[number];
/** Defaults of the Amount and Stream width sliders (docs/GLITTER.md 1.5). */
export const GLITTER_AMOUNT_DEFAULT = 2;
export const GLITTER_STREAM_DEFAULT_MM = 10;

/** Flake colours of the first slice (solid colours, plain words). Order = chip order; the first is the default. */
export interface GlitterInk {
  id: string;
  name: string;
  /** Sheen colour (a stand-in for the thumbnail swatch; the render's own table refines it). */
  hex: string;
  /** Holographic: the colour is meant to shift with the view angle (the picker swatch is a rainbow; see `swatch`). */
  holo?: true;
  /** CSS background of the picker chip when a flat `hex` does not say it (the holographic rainbow). */
  swatch?: string;
}
export const GLITTER_INKS: readonly GlitterInk[] = [
  { id: 'gold', name: 'Gold', hex: '#f0b030' },
  { id: 'silver', name: 'Silver', hex: '#c9cdd3' },
  { id: 'red', name: 'Red', hex: '#c8202c' },
  { id: 'green', name: 'Green', hex: '#1f8a3c' },
  { id: 'blue', name: 'Blue', hex: '#2a5fc4' },
  { id: 'copper', name: 'Copper', hex: '#b8683a' },
  { id: 'pink', name: 'Pink', hex: '#e87aa8' },
  { id: 'purple', name: 'Purple', hex: '#7a3fb0' },
  { id: 'snow', name: 'Snow white', hex: '#f4f4f6' },
  {
    id: 'holo',
    name: 'Holographic',
    hex: '#9fc6e0',
    holo: true,
    swatch: 'linear-gradient(135deg, #ff7ac8 0%, #ffd36a 22%, #7aff9c 45%, #6ad0ff 68%, #b07aff 100%)',
  },
];
/** True for an ink (or lattice key such as 'holo:chunky') whose colour is meant to shift with the view angle. */
export const isHoloInk = (idOrKey: string): boolean => GLITTER_INKS.some((i) => i.holo && (idOrKey === i.id || idOrKey.startsWith(`${i.id}:`)));
/** A usable ink id: a known one, else null. */
export const knownInk = (id: unknown): string | null => (typeof id === 'string' && GLITTER_INKS.some((i) => i.id === id) ? id : null);
/**
 * The second colour of a pour, made safe: a known ink that is not the first, with its share clamped to 5..50 percent. Anything
 * else (no ink, the same ink, a share under 5 percent that is not worth a second lattice) is no mix (undefined).
 */
export function normalizeMix(raw: unknown, firstInk: string): { ink: string; share: number } | undefined {
  if (!isObj(raw)) return undefined;
  const ink = knownInk(raw.ink);
  if (!ink || ink === firstInk || !fin(raw.share) || raw.share < MIX_SHARE_MIN * 0.999) return undefined;
  return { ink, share: clamp(raw.share, MIX_SHARE_MIN, MIX_SHARE_MAX) };
}
export const DEFAULT_GLITTER_INK = GLITTER_INKS[0].id;

/** Asset id of a deposit: 'gd' + 16 hex digits (two FNV-1a passes over the bytes, glitter/deposit/hash.ts). */
export const DEPOSIT_ID_RE = /^gd[0-9a-f]{16}$/;
export const GLITTER_MIME = 'application/x-gluesday-glitter';
export const GLITTER_ASSET_NAME = 'glitter.glitter';

export const isGlitterLayer = (l: { kind: string }): l is GlitterLayer => l.kind === 'glitter';

/** A new, empty glitter layer (nothing poured yet). `transform` is the identity: a deposit is in absolute card mm. */
export function createGlitterLayer(_p: Pick<Project, 'canvas'>): GlitterLayer {
  return {
    id: newId('l_'),
    kind: 'glitter',
    v: GLITTER_LAYER_VERSION,
    name: GLITTER_LAYER_NAME,
    visible: true,
    locked: false,
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    opacity: 1,
    look: {},
    seed: randomSeed(),
    depositId: null,
    actions: [],
    inks: [],
    seq: 0,
    stats: { held: 0, stray: 0, seam: 0, offCard: 0 },
  };
}

/** The asset record of a deposit (kind 'glitter', not 'generated': the picture lists must never show it). */
export function depositMeta(id: ID, createdAt: number = Date.now()): AssetMeta {
  return { id, kind: 'glitter', name: GLITTER_ASSET_NAME, mime: GLITTER_MIME, width: 0, height: 0, createdAt };
}

// ---------------------------------------------------------------------------
// normalizeGlitterLayer
// ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const u32 = (v: unknown, d = 0): number => (fin(v) ? Math.floor(v) >>> 0 : d);
const count = (v: unknown, max = 1e9): number => (fin(v) ? Math.floor(clamp(v, 0, max)) : 0);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

function normalizeAction(raw: unknown): GlitterAction | null {
  if (!isObj(raw)) return null;
  const skill = fin(raw.skill) ? clamp(raw.skill, 0, 1) : 0.5;
  if (raw.k === 'pour') {
    let path: [number, number][] | null = null;
    if (raw.path !== null) {
      if (!Array.isArray(raw.path)) return null; // a pour with a damaged path is dropped, not widened to "all glue"
      const pts: [number, number][] = [];
      for (const q of raw.path) if (Array.isArray(q) && fin(q[0]) && fin(q[1])) pts.push([q[0], q[1]]);
      if (!pts.length) return null;
      path = pts.length > MAX_POUR_PATH_POINTS ? pts.slice(0, MAX_POUR_PATH_POINTS) : pts;
    }
    const ink = typeof raw.ink === 'string' && raw.ink && raw.ink.length <= 24 ? raw.ink : DEFAULT_GLITTER_INK;
    const mix = normalizeMix(raw.mix, ink);
    return {
      k: 'pour',
      seed: u32(raw.seed),
      ink,
      size: oneOf(raw.size, GLITTER_SIZES, 'fine'),
      amount: fin(raw.amount) ? clamp(raw.amount, POUR_AMOUNT_MIN, POUR_AMOUNT_MAX) : 2,
      streamMm: fin(raw.streamMm) ? clamp(raw.streamMm, POUR_STREAM_MM_MIN, POUR_STREAM_MM_MAX) : 10,
      path,
      skill,
      ...(mix ? { mix } : {}),
    };
  }
  if (raw.k === 'blow') {
    return { k: 'blow', seed: u32(raw.seed), strength: oneOf(raw.strength, GLITTER_STRENGTHS, 'normal'), dirDeg: normBlowAngle(raw.dirDeg), skill };
  }
  return null;
}

/**
 * Clamps an assembled glitter layer (anything `normalizeProject` built from a file: the defaults spread under the raw
 * fields). `assets` is the project's asset table AFTER it was filled: a `depositId` that is not in it (or not a glitter
 * asset) is dropped, and with it the lattice order (`inks`) and the counts, which only describe that deposit. The recipe
 * (`actions`) is kept. A glitter layer always has the identity transform and no elevation (it has no handles, a group
 * move skips it, and its deposit is in absolute card mm). Returns a new object.
 */
export function normalizeGlitterLayer(layer: unknown, assets: Readonly<Record<string, AssetMeta>>): GlitterLayer {
  const l = isObj(layer) ? layer : {};
  const depositId =
    typeof l.depositId === 'string' && DEPOSIT_ID_RE.test(l.depositId) && assets[l.depositId]?.kind === 'glitter' ? l.depositId : null;
  const actions: GlitterAction[] = [];
  if (Array.isArray(l.actions)) {
    for (const a of l.actions) {
      const n = normalizeAction(a);
      if (n) actions.push(n);
    }
  }
  const inks: string[] = [];
  if (depositId && Array.isArray(l.inks)) {
    for (const k of l.inks) {
      if (typeof k === 'string' && k && k.length <= 24 && !inks.includes(k) && inks.length < MAX_GLITTER_INKS) inks.push(k);
    }
  }
  // follow (layer v2): glue ids and a finite, invertible map; anything else (a v1 layer has none) is no follow. The seam for
  // v3 is here: read `l.v` before this line.
  let follow: GlitterLayer['follow'];
  if (isObj(l.follow) && Array.isArray(l.follow.glue) && Array.isArray(l.follow.m) && l.follow.m.length === 6 && l.follow.m.every(fin)) {
    const m = l.follow.m as [number, number, number, number, number, number];
    const glue = l.follow.glue.filter((g): g is string => typeof g === 'string' && g.length > 0 && g.length <= 64).slice(0, 32);
    if (glue.length && Math.abs(m[0] * m[3] - m[1] * m[2]) > 1e-9) follow = { glue, m };
  }
  const st = isObj(l.stats) ? l.stats : {};
  const stats = depositId
    ? { held: count(st.held), stray: count(st.stray), seam: count(st.seam), offCard: count(st.offCard) }
    : { held: 0, stray: 0, seam: 0, offCard: 0 };
  return {
    ...(l as object),
    kind: 'glitter',
    v: GLITTER_LAYER_VERSION,
    id: typeof l.id === 'string' ? l.id : newId('l_'),
    name: typeof l.name === 'string' ? l.name : GLITTER_LAYER_NAME,
    visible: l.visible !== false, // own flag: the file reader's clamp
    locked: l.locked === true, // own flag: the file reader's clamp
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    opacity: fin(l.opacity) ? clamp(l.opacity, 0, 1) : 1,
    // (only actions.ts gives it, never createGlitterLayer: zip.ts lays a new layer's fields under every file it reads)
    metal: l.metal === 2 ? 2 : undefined,
    look: isObj(l.look) ? l.look : {},
    seed: u32(l.seed, 1),
    depositId,
    actions: actions.length > MAX_GLITTER_ACTIONS ? actions.slice(actions.length - MAX_GLITTER_ACTIONS) : actions,
    inks,
    seq: count(l.seq, 0x7fffffff),
    stats,
    // (no deposit, nothing to follow)
    follow: depositId ? follow : undefined,
  } as GlitterLayer;
}
