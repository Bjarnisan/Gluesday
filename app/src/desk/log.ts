/**
 * The desk's event log (DOC-187, DOC-200 to DOC-203): adding, tidying, cleaning, and reading an untrusted `desk` block.
 * Pure. Every function gives back the same object when nothing changes, and `undefined` for a desk with nothing to remember:
 * such a card has no `desk` key at all and saves byte for byte as before.
 */
import { readKept } from '../glitter/spots/record';
import { CUT_TOOLS } from '../model/cutTools';
import { GLUE_TYPES } from '../model/glues';
import { PAPER_TYPES } from '../model/papers';
import type { CutToolId, GlueTypeId, Layer, PaperTypeId, TapeKind } from '../model/types';
import {
  AUTO_TIDY_KEEP, DOTS_MOST, DESK_MAX_EVENTS, DESK_MAX_INK, DESK_MAX_INK_POINTS, DESK_MAX_PIECES, DESK_MAX_RINGS, DESK_MAX_RING_POINTS, DESK_VERSION,
  type Desk, type DeskEvent, type DeskInk, type DeskOutline, type DeskPaper, type DeskRing, type DiscardManner,
} from './types';

const PENS: ReadonlySet<unknown> = new Set(['felt', 'crayon', 'pencil', 'poster', 'ballpoint']);

export const emptyDesk = (): Desk => ({ v: 1, events: [] });

/** The number in an event's id. */
export const eventNo = (e: Pick<DeskEvent, 'id'>): number => Number(e.id.slice(1));
export const nextNo = (d: Desk | undefined): number => (d && d.events.length ? eventNo(d.events[d.events.length - 1]) + 1 : (d?.tidy ?? 0) + 1);
export const isTidied = (d: Desk, e: Pick<DeskEvent, 'id'>): boolean => d.tidy !== undefined && eventNo(e) <= d.tidy;

/** The desk as it is stored: nothing to remember = undefined; no tidy mark without anything tidied. */
export function settle(d: Desk): Desk | undefined {
  let out = d;
  if (out.events.length > DESK_MAX_EVENTS) out = { ...out, events: out.events.slice(-DESK_MAX_EVENTS) };
  if (out.auto && out.events.length > AUTO_TIDY_KEEP) {
    const mark = eventNo(out.events[out.events.length - 1 - AUTO_TIDY_KEEP]);
    if (mark > (out.tidy ?? 0)) out = { ...out, tidy: mark };
  }
  if (out.tidy !== undefined && !(out.events.length && eventNo(out.events[0]) <= out.tidy)) {
    const { tidy: _gone, ...rest } = out;
    out = rest;
  }
  return out.events.length || out.auto || out.left || out.pic ? out : undefined;
}

/** 'Tidy up the desk': everything there now is stacked and heaped. */
export function tidyDesk(d: Desk | undefined): Desk | undefined {
  const last = d?.events[d.events.length - 1];
  if (!d || !last || d.tidy === eventNo(last)) return d;
  return { ...d, tidy: eventNo(last) };
}

/** 'Clean the desk': everything goes in the bin. The card's desk settings stay. */
export function cleanDesk(d: Desk | undefined): Desk | undefined {
  return d && d.events.length ? settle({ ...d, events: [] }) : d;
}

export type DeskSwitch = 'auto' | 'left' | 'pic';
export function setSwitch(d: Desk | undefined, key: DeskSwitch, on: boolean): Desk | undefined {
  const was = d ?? emptyDesk();
  if (!!was[key] === on) return d;
  const { [key]: _old, ...rest } = was;
  return settle(on ? { ...rest, [key]: true } : rest);
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading a file
// ---------------------------------------------------------------------------------------------------------------------

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const HEX = /^#[0-9a-f]{6}$/i;
const LIMIT = 200_000; // 10 m, in stored units
const TOOLS: ReadonlySet<unknown> = new Set(CUT_TOOLS.map((t) => t.id));
const PAPERS: ReadonlySet<unknown> = new Set([...PAPER_TYPES.map((t) => t.id), 'handmade']);
const GLUES: ReadonlySet<unknown> = new Set(GLUE_TYPES.map((t) => t.id));
const TAPES: ReadonlySet<unknown> = new Set<TapeKind>(['clear', 'masking', 'washi', 'duct', 'electrical', 'glitter']);
const MANNERS: ReadonlySet<unknown> = new Set<DiscardManner>(['aside', 'ripped', 'ball', 'scattered', 'wad']);

const whole = (v: unknown): v is number => Number.isInteger(v) && Math.abs(v as number) <= LIMIT;

function readRing(v: unknown): DeskRing | null {
  return Array.isArray(v) && v.length >= 6 && v.length % 2 === 0 && v.length <= DESK_MAX_RING_POINTS * 2 && v.every(whole) ? (v as number[]).slice() : null;
}
function readOutline(v: unknown): DeskOutline | null {
  if (!Array.isArray(v) || !v.length || v.length > DESK_MAX_PIECES) return null;
  const out: DeskOutline = [];
  for (const p of v) {
    if (!Array.isArray(p) || !p.length || p.length > DESK_MAX_RINGS) return null;
    const rings = p.map(readRing);
    if (rings.some((r) => !r)) return null;
    out.push(rings as DeskRing[]);
  }
  return out;
}
function readPaper(v: unknown): DeskPaper | null {
  if (!isObj(v) || !PAPERS.has(v.t)) return null;
  const out: DeskPaper = { t: v.t as PaperTypeId };
  if (v.own === true) out.own = true; // (the keys in the order desk/piece.ts writes them: saving again changes no byte)
  if (typeof v.r === 'number' && v.r >= 0 && v.r <= 1) out.r = v.r;
  if (typeof v.c === 'string' && HEX.test(v.c)) out.c = v.c;
  else if (Array.isArray(v.c) && v.c.length && v.c.length <= DESK_MAX_PIECES && v.c.every((c) => typeof c === 'string' && HEX.test(c))) out.c = v.c.slice() as string[];
  const p = v.pic;
  if (isObj(p) && typeof p.a === 'string' && Array.isArray(p.crop) && p.crop.length === 4 && p.crop.every(fin) && fin(p.w) && fin(p.h) && p.w > 0 && p.h > 0 && p.w < 1e4 && p.h < 1e4) {
    out.pic = { a: p.a, crop: p.crop.slice() as [number, number, number, number], w: p.w, h: p.h };
  }
  if (fin(v.g)) out.g = Math.min(Math.PI, Math.max(-Math.PI, v.g));
  return out;
}

const clampTo = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function readInk(v: unknown): DeskInk[] {
  if (!isObj(v) || !PENS.has(v.t) || typeof v.c !== 'string' || !HEX.test(v.c) || !fin(v.w) || !(v.w > 0 && v.w < 1e4)) return [];
  const p = v.p;
  if (!Array.isArray(p) || p.length < 2 || p.length % 2 || p.length > 2 * DESK_MAX_INK_POINTS + 2 || !p.every(whole)) return [];
  return [{ t: v.t as DeskInk['t'], c: v.c, w: v.w, p: (p as number[]).slice() }];
}

/** The same data, in whatever order its keys are written. */
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
};

/** Reads a stored layer by the same rules as one on the card. */
export type ReadLayer = (raw: unknown) => Layer | null;

/** One event, rebuilt from its known fields; null when anything it needs is missing or wrong. */
function readEvent(e: unknown, readLayer?: ReadLayer): DeskEvent | null {
  if (!isObj(e) || typeof e.id !== 'string' || !/^s[1-9]\d{0,8}$/.test(e.id) || !fin(e.sd)) return null;
  const p = e.pile;
  const pile = isObj(p) && typeof p.k === 'string' && p.k && p.k.length <= 200 && whole(p.x) && whole(p.y) && whole(p.r) && p.r > 0
    ? { pile: { k: p.k, x: p.x, y: p.y, r: p.r } } : {};
  const base = { id: e.id, sd: e.sd >>> 0, ...pile };
  const of = typeof e.of === 'string' && e.of ? e.of : null;
  switch (e.k) {
    case 'cut': {
      if (!of) return null;
      if (e.was === undefined) return { ...base, k: 'cut', of };
      const out = isObj(e.was) ? readOutline(e.was.out) : null;
      const paper = isObj(e.was) ? readPaper(e.was.paper) : null;
      if (!out || !paper || !TOOLS.has((e.was as Raw).tool)) return null;
      return { ...base, k: 'cut', of, was: { tool: (e.was as Raw).tool as CutToolId, paper, out } };
    }
    case 'discard': {
      const out = readOutline(e.out), paper = readPaper(e.paper);
      if (!of || !out || !paper || !TOOLS.has(e.tool) || !MANNERS.has(e.how)) return null;
      const torn = Array.isArray(e.torn) && e.torn.length >= 4 && e.torn.length % 2 === 0 && e.torn.length <= 1200 && e.torn.every(whole) ? { torn: (e.torn as number[]).slice() } : {};
      const ink = Array.isArray(e.ink) ? e.ink.slice(0, DESK_MAX_INK).flatMap(readInk) : [];
      const read = e.src !== undefined ? readLayer?.(e.src) : null;
      // (a sound layer is kept as written, so that saving an opened card again changes no byte)
      const src = read && same(read, e.src) ? (JSON.parse(JSON.stringify(e.src)) as Layer) : read;
      const spots = src?.kind === 'image' ? readKept(e.spots) : null;
      const taken = Array.isArray(e.taken) ? e.taken.filter((k): k is string => typeof k === 'string' && k.length <= 60).slice(0, DESK_MAX_PIECES * 2) : [];
      return { ...base, k: 'discard', of, how: e.how as DiscardManner, tool: e.tool as CutToolId, paper, out, ...torn, ...(ink.length ? { ink } : {}), ...(e.flip === true ? { flip: true as const } : {}), ...(fin(e.far) && e.far > 0 ? { far: Math.min(1, e.far) } : {}), ...(src ? { src } : {}), ...(spots ? { spots } : {}), ...(taken.length ? { taken } : {}) };
    }
    case 'dot': {
      const paper = readPaper(e.paper), dots = e.dots;
      if (!paper || !Array.isArray(dots) || !dots.length || dots.length % 4 || dots.length > 4 * DOTS_MOST) return null;
      // (each: the hole's seed, its width, its place)
      if (!dots.every((v, i) => (i % 4 === 0 ? Number.isInteger(v) && v >= 0 && v < 2 ** 32 : whole(v) && (i % 4 !== 1 || (v > 0 && v * 0.05 <= 12))))) return null;
      return { ...base, k: 'dot', paper, dots: (dots as number[]).slice(), ...(e.flip === true ? { flip: true as const } : {}) };
    }
    case 'tape':
      if (!of || (e.what !== 'end' && e.what !== 'wad') || !TAPES.has(e.tape) || typeof e.c !== 'string' || !HEX.test(e.c) || !fin(e.w) || !fin(e.l)) return null;
      return { ...base, k: 'tape', of, what: e.what, tape: e.tape as TapeKind, c: e.c, w: clampTo(e.w, 1, 200), l: clampTo(e.l, 1, 3000) };
    case 'film': {
      if (!GLUES.has(e.glue) || e.glue === 'none') return null;
      const discs = Array.isArray(e.discs) && e.discs.length && e.discs.length % 3 === 0 && e.discs.length <= 900 && e.discs.every(whole) ? (e.discs as number[]).slice() : undefined;
      if (!discs && e.drip !== true) return null;
      return { ...base, k: 'film', glue: e.glue as GlueTypeId, ...(discs ? { discs } : {}), ...(e.drip === true ? { drip: true } : {}) };
    }
    case 'specks':
      if (typeof e.c !== 'string' || !HEX.test(e.c) || !fin(e.n) || !fin(e.dir)) return null;
      return { ...base, k: 'specks', c: e.c, n: clampTo(Math.round(e.n), 1, 400), dir: ((e.dir % 360) + 360) % 360 };
    case 'liner': {
      if (!of) return null;
      const kiss = e.kiss === true ? { kiss: true as const } : {};
      if (e.was === undefined) return { ...base, k: 'liner', of, ...kiss };
      const out = isObj(e.was) ? readOutline(e.was.out) : null;
      return out ? { ...base, k: 'liner', of, ...kiss, was: { ...((e.was as Raw).clear === true ? { clear: true as const } : {}), out } } : null;
    }
    default:
      return null;
  }
}

/**
 * Validates an untrusted `desk` value (project.json, a history snapshot). Wrong events are dropped one by one, so are events
 * that read their outline from a piece the card does not have, a block of a newer version goes as a whole, and nothing left =
 * undefined (no `desk` key). A valid block comes back equal.
 */
export function normalizeDesk(raw: unknown, layerIds?: ReadonlySet<string>, readLayer?: ReadLayer): Desk | undefined {
  if (!isObj(raw) || raw.v !== DESK_VERSION) return undefined;
  const events: DeskEvent[] = [];
  let last = 0;
  for (const r of Array.isArray(raw.events) ? raw.events.slice(-DESK_MAX_EVENTS) : []) {
    const e = readEvent(r, readLayer);
    if (!e || eventNo(e) <= last) continue; // (numbers rise: also no two events with one id)
    if ((e.k === 'cut' || e.k === 'liner') && !e.was && layerIds && !layerIds.has(e.of)) continue;
    last = eventNo(e);
    events.push(e);
  }
  const d: Desk = { v: 1, events };
  if (Number.isInteger(raw.tidy) && (raw.tidy as number) > 0) d.tidy = Math.min(raw.tidy as number, last);
  if (raw.auto === true) d.auto = true;
  if (raw.left === true) d.left = true;
  if (raw.pic === true) d.pic = true;
  return settle(d);
}
