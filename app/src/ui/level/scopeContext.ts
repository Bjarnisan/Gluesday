/**
 * The React contexts of the level kit. Kept apart from the components so Setting, LevelScope, MoreSettings, LevelRoot and
 * Section can all read them without importing each other.
 *
 * Two contexts per scope, on purpose: a Setting only needs `SettingScope` (it changes when the interface level, the peek or
 * the lone-row decision changes), while the chip and the section frame read the richer `ScopeInfo` (it also changes with
 * every count). "Subscriptions equal the number of scopes, not controls."
 */
import { createContext, useContext } from 'react';
import type { InterfaceLevel, SectionLevel } from './levels';
import { EMPTY_SUMMARY, type RootStore, type ScopeStore, type ScopeSummary } from './registry';

/** What a Setting needs from the scope above it. */
export interface SettingScope {
  id: string;
  /** No declared level: the scope hides nothing (a mistake shows too much, it never hides). */
  inert: boolean;
  /** The interface level in force. */
  level: InterfaceLevel;
  /** This scope's chip is open. */
  peeked: boolean;
  /** The key of the only `more` setting, shown instead of a one-row chip (A10). */
  lone: string | null;
  /** The scope has no chip (`chip="none"`): what it hides can only be opened by All settings. */
  noChip?: boolean;
  /** The whole section is declared `all`: Simple shows none of it until its footnote link is used. */
  sectionAll?: boolean;
  /** Where Settings register (only while the interface is Simple). */
  store: ScopeStore | null;
}

export const INERT_SETTING_SCOPE: SettingScope = Object.freeze({ id: '', inert: true, level: 'all', peeked: false, lone: null, store: null });

/** What the chip and the section frame need. */
export interface ScopeInfo {
  id: string;
  title: string;
  inert: boolean;
  /** The section's own declaration. */
  declared: SectionLevel;
  /** The interface level in force. */
  level: InterfaceLevel;
  noun: string;
  contains?: string;
  recap?: string;
  chip: 'auto' | 'manual' | 'none';
  /** The section differs from the style (A2: where only the section, not each field, is known to differ). */
  sectionChanged: boolean;
  peeked: boolean;
  /** Simple, and a section declared `all` that its footnote link opened for now: it ends in a "Hide Height" button. */
  opened: boolean;
  /** What the registered Settings add up to (empty at All). */
  summary: ScopeSummary;
  /** The chip is drawn: Simple, at least two `more` settings, and the scope has a chip. */
  showChip: boolean;
  /** Simple, no `simple` setting but a chip: the section is its header plus the chip, with no caret. */
  chipOnly: boolean;
  /** Simple, and nothing but `all` settings: the frame is hidden (and the coverage test fails). */
  frameHidden: boolean;
}

export const INERT_SCOPE_INFO: ScopeInfo = Object.freeze({
  id: '',
  title: '',
  inert: true,
  declared: 'simple',
  level: 'all',
  noun: 'settings',
  chip: 'none',
  sectionChanged: false,
  peeked: false,
  opened: false,
  summary: EMPTY_SUMMARY,
  showChip: false,
  chipOnly: false,
  frameHidden: false,
});

export const SettingScopeContext = createContext<SettingScope | null>(null);
export const ScopeInfoContext = createContext<ScopeInfo | null>(null);
export const RootContext = createContext<RootStore | null>(null);

/** The scope above (null outside any scope: everything is then shown, the fail-safe). */
export function useScopeInfo(): ScopeInfo | null {
  return useContext(ScopeInfoContext);
}
