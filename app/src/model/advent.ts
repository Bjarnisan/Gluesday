/**
 * The advent calendar made from the card: the choices kept in the project. Nothing about drawing. A project whose owner never
 * chose anything has no `advent` key at all: one press uses the defaults below.
 *
 * Doors are counted 1..n; door n is the last and opens on the day itself, the others on the days before it.
 */
import { isHand, newWriting } from '../fonts/handwriting/hands';
import type { HandId, ID, Project } from './types';

export type Behind =
  /** A photo of their own. */
  | { kind: 'photo'; assetId: ID }
  /** A few words, written on a slip of paper. */
  | { kind: 'words'; text: string }
  /** A piece of the card, cut a second time. */
  | { kind: 'piece'; layerId: ID }
  /** The program fills it; `shuffle` counts how often another surprise was asked for. */
  | { kind: 'auto'; shuffle: number };

export interface AdventSettings {
  v: 1;
  /** The day it counts down to, 'YYYY-MM-DD'; null = the coming Christmas Eve. */
  date: string | null;
  /** How many doors, 1..24. */
  doors: number;
  seed: number;
  /** By door number. A door that is not listed is the program's. */
  behind: Record<string, Behind>;
  /** Doors dragged elsewhere: their middle, as fractions of the card. */
  at: Record<string, [number, number]>;
  /** How the words behind the doors are written, as for a TextLayer. Absent = a calendar from before this: a felt pen of the first kind. */
  written?: { e?: 4; flow?: 1 | 2 | 3; bite?: 1 | 2; dent?: 1 | 2; hand?: HandId };
}

export const MAX_DOORS = 24;
export const DOOR_CHOICES = [7, 12, 24] as const;
export const WORDS_MAX = 200;

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** A calendar made now, from this card. */
export const defaultAdvent = (p: Pick<Project, 'id' | 'layers'>): AdventSettings => ({ v: 1, date: null, doors: MAX_DOORS, seed: hash(p.id), behind: {}, at: {}, written: newWriting(p) });
export const adventOf = (p: Pick<Project, 'id' | 'layers' | 'advent'>): AdventSettings => p.advent ?? defaultAdvent(p);

/** A day of the calendar, without a clock: [year, month 1..12, day]. */
export type Day = [number, number, number];
const serial = ([y, m, d]: Day): number => Math.round(Date.UTC(y, m - 1, d) / 864e5);
export const dayOfSerial = (n: number): Day => {
  const t = new Date(n * 864e5);
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
};
export const todayDay = (now = new Date()): Day => [now.getFullYear(), now.getMonth() + 1, now.getDate()];
export const daysUntil = (to: Day, from: Day): number => serial(to) - serial(from);
export const isoDay = ([y, m, d]: Day): string => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export function parseDay(s: unknown): Day | null {
  if (typeof s !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const day: Day = [Number(m[1]), Number(m[2]), Number(m[3])];
  return day[0] >= 2000 && day[0] <= 2199 && isoDay(dayOfSerial(serial(day))) === s ? day : null;
}
export const christmasEve = (year: number): Day => [year, 12, 24];
/** The day counted down to: the chosen one, else the next Christmas Eve that has not passed. */
export function targetDay(s: Pick<AdventSettings, 'date'>, today: Day): Day {
  const chosen = parseDay(s.date);
  if (chosen) return chosen;
  return daysUntil(christmasEve(today[0]), today) >= 0 ? christmasEve(today[0]) : christmasEve(today[0] + 1);
}
export const isChristmas = ([, m, d]: Day): boolean => m === 12 && (d === 24 || d === 25);
/** How many of `doors` doors may be opened on `today`. */
export const openOn = (target: Day, doors: number, today: Day): number => Math.max(0, Math.min(doors, doors - daysUntil(target, today)));
/** The day door `n` opens. */
export const doorDay = (target: Day, doors: number, n: number): Day => dayOfSerial(serial(target) - (doors - n));

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const doorKey = (k: string): boolean => /^([1-9]|1\d|2[0-4])$/.test(k);

/** From a file, never trusted. `assets`: the project's own. null = leave the key off. */
export function normalizeAdvent(v: unknown, assets: Record<string, unknown>): AdventSettings | null {
  if (!isObj(v) || v.v !== 1) return null;
  const out: AdventSettings = { v: 1, date: null, doors: MAX_DOORS, seed: hash(''), behind: {}, at: {} };
  out.date = parseDay(v.date) ? (v.date as string) : null;
  if (Number.isInteger(v.doors)) out.doors = Math.max(1, Math.min(MAX_DOORS, v.doors as number));
  if (typeof v.seed === 'number' && Number.isFinite(v.seed)) out.seed = v.seed >>> 0;
  for (const [k, b] of Object.entries(isObj(v.behind) ? v.behind : {})) {
    if (!doorKey(k) || !isObj(b)) continue;
    if (b.kind === 'photo' && typeof b.assetId === 'string' && Object.hasOwn(assets, b.assetId)) out.behind[k] = { kind: 'photo', assetId: b.assetId };
    else if (b.kind === 'words' && typeof b.text === 'string' && b.text.trim()) out.behind[k] = { kind: 'words', text: b.text.slice(0, WORDS_MAX) };
    else if (b.kind === 'piece' && typeof b.layerId === 'string') out.behind[k] = { kind: 'piece', layerId: b.layerId };
    else if (b.kind === 'auto' && Number.isInteger(b.shuffle) && (b.shuffle as number) > 0) out.behind[k] = { kind: 'auto', shuffle: Math.min(1e6, b.shuffle as number) };
  }
  for (const [k, p] of Object.entries(isObj(v.at) ? v.at : {})) {
    if (doorKey(k) && Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n))) out.at[k] = [Math.min(1, Math.max(0, p[0])), Math.min(1, Math.max(0, p[1]))];
  }
  if (isObj(v.written)) {
    const w = v.written;
    out.written = { ...(w.e === 4 ? { e: 4 } : {}), ...(w.flow === 1 || w.flow === 2 || w.flow === 3 ? { flow: w.flow } : {}), ...(w.bite === 1 || w.bite === 2 ? { bite: w.bite } : {}), ...(w.dent === 1 || w.dent === 2 ? { dent: w.dent } : {}), ...(isHand(w.hand) ? { hand: w.hand } : {}) };
  }
  return out;
}
