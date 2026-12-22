/**
 * The vocabulary of the Simple interface option (docs/SIMPLE_INTERFACE.md, sections 2 and 3) and the two pure
 * functions that decide what a panel shows. No React, no store, no skill model: everything here is a table lookup, so
 * the whole behaviour is unit-tested as a table (levels.test.ts).
 *
 * Words: users see "Simple" and "All settings". The word "level" is never user-visible for this feature, and in code
 * the type is `InterfaceLevel` so a search never collides with the skill ladder (Daycare ... God-like). Simple is never
 * tied to a skill name: nothing in this file (or in this folder) reads the skill.
 */

/** The two interface levels (the user's switch). Off = Simple, on = All settings. */
export type InterfaceLevel = 'simple' | 'all';

/**
 * What one control declares:
 *  - `simple`: shown at both interface levels;
 *  - `more`: hidden in Simple until the section's chip is opened (a peek), shown in All, counted by the chip;
 *  - `all`: hidden in Simple even when the chip is open, shown in All, not counted by the chip (the panel footnote
 *    names these).
 */
export type ControlLevel = 'simple' | 'more' | 'all';

/** What a whole section declares: `all` sections are not shown in Simple at all (their children never mount). */
export type SectionLevel = 'simple' | 'all';

export const INTERFACE_LEVELS: readonly InterfaceLevel[] = ['simple', 'all'];
export const CONTROL_LEVELS: readonly ControlLevel[] = ['simple', 'more', 'all'];

export function isInterfaceLevel(v: unknown): v is InterfaceLevel {
  return v === 'simple' || v === 'all';
}
export function isControlLevel(v: unknown): v is ControlLevel {
  return v === 'simple' || v === 'more' || v === 'all';
}
export function isSectionLevel(v: unknown): v is SectionLevel {
  return v === 'simple' || v === 'all';
}

/**
 * The tier a control is treated as, after the two escapes (state is never hidden):
 *  1. `keepWhen`: a control whose state is not the default stays visible (a locked layer's lock, the options of the
 *     active tool). It then counts as `simple`.
 *  2. `changed` promotion: a hidden `all` control that differs from the style is treated as `more`, so the chip counts
 *     it and the peek reveals it. Only where the code has a per-field baseline (piece looks).
 */
export function effectiveTier(declared: ControlLevel, o: { changed?: boolean; keepWhen?: boolean }): ControlLevel {
  if (declared === 'simple' || o.keepWhen) return 'simple';
  if (declared === 'all' && o.changed) return 'more';
  return declared;
}

/** Whether a control of this (effective) tier is on screen at this interface level, given whether its scope is peeked. */
export function isShown(tier: ControlLevel, level: InterfaceLevel, peeked: boolean): boolean {
  return level === 'all' || tier === 'simple' || (tier === 'more' && peeked);
}

/** Whether a section declared at `declared` has any frame at all at this interface level (`opened`: its link in the panel footnote was used). */
export function isSectionShown(declared: SectionLevel, level: InterfaceLevel, opened = false): boolean {
  return level === 'all' || declared === 'simple' || opened;
}
