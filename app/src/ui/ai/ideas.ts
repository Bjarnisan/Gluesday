/**
 * Which dozen ideas the Generate window shows (owner answer interface-ideas): they follow the card style and the season of
 * the year. Local and offline: a pure function of the style id and the date, no network, no setting, nothing stored.
 *
 *  - Season from the date: 20 November to 6 January is Christmas (December keeps the Christmas set); 7 January to 28 February
 *    winter; March to May spring; June to August summer; 1 September to 19 November autumn.
 *  - An idea scores 4 when it belongs to the season, 1 when it is always welcome (general and birthday ideas), 0 otherwise;
 *    +2 when it leans to the card style (Victorian Scraps leans to angels, robins and roses, Rustic to acorns and cabins, ...).
 *  - The best 12 are shown. Equal scores are told apart by a fixed shuffle that depends on the style and the season, so the
 *    list differs from style to style and from season to season but never changes between two openings.
 */
import { QUICK_PICKS, type QuickPick } from './prompts';
import type { IdeaTheme } from './ideaList';

export type Season = 'christmas' | 'winter' | 'spring' | 'summer' | 'autumn';

/** About a dozen. */
export const IDEAS_SHOWN = 12;

/** The season a date falls in (local calendar date). */
export function seasonOf(date: Date): Season {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if (m === 12 || (m === 11 && d >= 20) || (m === 1 && d <= 6)) return 'christmas';
  if (m === 1 || m === 2) return 'winter';
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  return 'autumn';
}

const ALWAYS: readonly IdeaTheme[] = ['general', 'birthday'];

/** A small fixed hash (FNV-1a) of a string, 0 to 1. */
function unit(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h / 4294967296;
}

export function scoreIdea(p: QuickPick, styleId: string, season: Season): number {
  let s = 0;
  if (p.themes.includes(season)) s += 4;
  else if (p.themes.some((t) => ALWAYS.includes(t))) s += 1;
  if (p.styles?.includes(styleId)) s += 2;
  return s;
}

/** The ideas to show for a card style and a date (default: now): `IDEAS_SHOWN` of them, never the same one twice. */
export function ideasFor(styleId: string, date: Date = new Date(), all: readonly QuickPick[] = QUICK_PICKS, count = IDEAS_SHOWN): QuickPick[] {
  const season = seasonOf(date);
  return all
    .map((p, i) => ({ p, i, score: scoreIdea(p, styleId, season), tie: unit(`${styleId}|${season}|${p.id}`) }))
    .sort((a, b) => b.score - a.score || a.tie - b.tie || a.i - b.i)
    .slice(0, count)
    .map((x) => x.p);
}
