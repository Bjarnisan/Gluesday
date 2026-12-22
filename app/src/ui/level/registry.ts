/**
 * The bookkeeping of the level kit, as plain stores with no React in them (so they are unit-tested directly; static
 * markup never runs effects, so the components that feed them are covered by the headless interaction scripts).
 *
 *  - ScopeStore: one per LevelScope. The Settings of the scope tell it what they are (their effective tier, whether they
 *    differ from the style, whether they are on screen) while the interface is Simple; it publishes ONE small summary,
 *    and only when that summary changes, so the scope re-renders when a chip appears or its count changes and not on every
 *    registration. `summarize` is the pure function behind it.
 *  - RootStore: one per LevelRoot. The scopes report what they hide; it publishes the data of the panel footnote.
 *
 * "Subscriptions equal the number of scopes, not controls": a Setting never subscribes to anything; it writes into its
 * scope's store from a layout effect and reads the scope's context.
 */
import type { ControlLevel } from './levels';
import type { FootnoteData, FootnoteSection } from './wording';

/** What a Setting tells its scope (only while the interface is Simple). */
export interface SettingEntry {
  /** The effective tier (after `changed` promotion and `keepWhen`). */
  tier: ControlLevel;
  /** Differs from the style (the round-arrow dot). */
  changed: boolean;
  /** On screen by the plain rule (a `more` setting of an open chip counts as shown). */
  shown: boolean;
}

export interface ScopeSummary {
  /** Settings registered. */
  total: number;
  /** Settings of tier `simple` (shown). */
  simple: number;
  /** Settings of tier `more`, hidden or shown by an open chip: what the chip counts. */
  more: number;
  /** Of those, how many differ from the style. */
  moreChanged: number;
  /** `more` settings that are hidden now. */
  hiddenMore: number;
  /** Settings of tier `all`: hidden at Simple even when the chip is open. */
  hiddenAll: number;
  /** Hidden settings that differ from the style (what "Reset to style" also resets without showing it). */
  hiddenChanged: number;
  /** False only when settings exist and none is `simple` (a chip-only section, or a section of only `all` settings). */
  hasSimple: boolean;
  /** The key of the only `more` setting when there is exactly one: with a single hidden setting the row is shown instead of a chip (A10). */
  lone: string | null;
}

export const EMPTY_SUMMARY: ScopeSummary = Object.freeze({ total: 0, simple: 0, more: 0, moreChanged: 0, hiddenMore: 0, hiddenAll: 0, hiddenChanged: 0, hasSimple: true, lone: null });

/** The summary of a set of registered settings. Pure. */
export function summarize(entries: Iterable<readonly [string, SettingEntry]>): ScopeSummary {
  const list = [...entries];
  if (list.length === 0) return EMPTY_SUMMARY;
  let simple = 0;
  let more = 0;
  let moreChanged = 0;
  let hiddenMore = 0;
  let hiddenAll = 0;
  let loneKey: string | null = null;
  for (const [key, e] of list) {
    if (e.tier === 'simple') simple++;
    else if (e.tier === 'more') {
      more++;
      loneKey = key;
      if (e.changed) moreChanged++;
      if (!e.shown) hiddenMore++;
    } else hiddenAll++;
  }
  const lone = more === 1 ? loneKey : null;
  let hiddenChanged = 0;
  for (const [key, e] of list) if (e.changed && e.tier !== 'simple' && !e.shown && key !== lone) hiddenChanged++;
  return { total: list.length, simple, more, moreChanged, hiddenMore, hiddenAll, hiddenChanged, hasSimple: simple > 0, lone };
}

export function sameSummary(a: ScopeSummary, b: ScopeSummary): boolean {
  return (
    a.total === b.total &&
    a.simple === b.simple &&
    a.more === b.more &&
    a.moreChanged === b.moreChanged &&
    a.hiddenMore === b.hiddenMore &&
    a.hiddenAll === b.hiddenAll &&
    a.hiddenChanged === b.hiddenChanged &&
    a.hasSimple === b.hasSimple &&
    a.lone === b.lone
  );
}

export interface ScopeShape {
  /** The chip is drawn: at least two `more` settings (A10: with one the row is shown instead) and the scope has a chip. */
  showChip: boolean;
  /** No `simple` setting but a chip: the section is its header plus the chip, with no caret. */
  chipOnly: boolean;
  /** Nothing but `all` settings: the frame has nothing to show (and the coverage test fails it). */
  frameHidden: boolean;
}

/** What a SHOWN scope looks like at Simple, from what its Settings add up to. `chip` is the scope's chip mode. `rows`: a list whose rows always show, so its frame does too. Pure. */
export function scopeShape(s: ScopeSummary, chip: 'auto' | 'manual' | 'none', rows = false): ScopeShape {
  const showChip = chip !== 'none' && s.more >= 2;
  return { showChip, chipOnly: showChip && !s.hasSimple, frameHidden: !rows && s.total > 0 && !s.hasSimple && s.more === 0 };
}

export interface ScopeStore {
  /** Registers (or updates) a setting; `null` removes it. */
  set(key: string, entry: SettingEntry | null): void;
  getSnapshot(): ScopeSummary;
  subscribe(listener: () => void): () => void;
}

export function createScopeStore(): ScopeStore {
  const entries = new Map<string, SettingEntry>();
  const listeners = new Set<() => void>();
  let snap: ScopeSummary = EMPTY_SUMMARY;
  return {
    set(key, entry) {
      if (entry === null) {
        if (!entries.delete(key)) return;
      } else {
        const cur = entries.get(key);
        if (cur && cur.tier === entry.tier && cur.changed === entry.changed && cur.shown === entry.shown) return;
        entries.set(key, entry);
      }
      const next = summarize(entries);
      if (sameSummary(next, snap)) return;
      snap = next;
      for (const l of [...listeners]) l();
    },
    getSnapshot: () => snap,
    subscribe(l) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}

/** What a scope tells its panel root about what it hides. */
export interface ScopeReport {
  title: string;
  /** The whole section is not shown in Simple. */
  sectionHidden: boolean;
  /** The section differs from the style (its footnote name gets "(changed)"). */
  sectionChanged: boolean;
  /** Settings of this (shown) scope that Simple cannot reveal in place. */
  settingsHidden: boolean;
  /** The section can be opened in place from the footnote (it is declared `all`). */
  opens?: boolean;
}

export interface RootStore {
  report(scopeId: string, report: ScopeReport | null): void;
  getSnapshot(): FootnoteData;
  subscribe(listener: () => void): () => void;
}

const NO_FOOTNOTE: FootnoteData = Object.freeze({ sections: Object.freeze([]) as FootnoteData['sections'], settings: false });

/** `order`: scope ids in panel order (e.g. PROPS_SECTION_ORDER) so a section that mounts late still lists in its place. */
export function createRootStore(order?: () => readonly string[] | undefined): RootStore {
  const reports = new Map<string, ScopeReport>();
  const listeners = new Set<() => void>();
  let snap: FootnoteData = NO_FOOTNOTE;
  const key = (d: FootnoteData) => `${d.settings ? 1 : 0}|${d.sections.map((s) => `${s.title}\u0001${s.changed ? 1 : 0}\u0001${s.opens ?? ''}`).join('\u0002')}`;
  const compute = (): FootnoteData => {
    const ids = [...reports.keys()];
    const ord = order?.();
    if (ord && ord.length) {
      const rank = (id: string) => {
        const i = ord.indexOf(id);
        return i < 0 ? ord.length : i;
      };
      ids.sort((a, b) => rank(a) - rank(b)); // stable: ties keep insertion order
    }
    const sections: FootnoteSection[] = [];
    let settings = false;
    for (const id of ids) {
      const r = reports.get(id)!;
      if (r.sectionHidden) sections.push(r.opens ? { title: r.title, changed: r.sectionChanged, opens: id } : { title: r.title, changed: r.sectionChanged });
      else if (r.settingsHidden) settings = true;
    }
    return sections.length === 0 && !settings ? NO_FOOTNOTE : { sections, settings };
  };
  return {
    report(scopeId, r) {
      if (r === null) {
        if (!reports.delete(scopeId)) return;
      } else {
        const cur = reports.get(scopeId);
        if (cur && cur.title === r.title && cur.sectionHidden === r.sectionHidden && cur.sectionChanged === r.sectionChanged && cur.settingsHidden === r.settingsHidden && !cur.opens === !r.opens) return;
        reports.set(scopeId, r);
      }
      const next = compute();
      if (key(next) === key(snap)) return;
      snap = next;
      for (const l of [...listeners]) l();
    },
    getSnapshot: () => snap,
    subscribe(l) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}
