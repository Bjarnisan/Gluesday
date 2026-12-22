/**
 * Every word the level kit shows or speaks, as pure functions of numbers and names, so the exact strings of
 * docs/SIMPLE_INTERFACE.md (sections 2, 3 and 5, amendment A2) are unit-tested and nothing in a component can drift.
 * Plain words, no brand names, never the word "level".
 */

/** The switch: visible label, the accessible name (the visible label first, the state comes from aria-checked) and tooltip. */
export const SWITCH_LABEL = 'All settings';
export const SWITCH_NAME = 'All settings';
export const SWITCH_HINT = 'Simple shows the main settings. Turn this on to see every setting. Nothing is lost: hidden settings keep their values and still shape the card.';
/**
 * The single key that switches between Simple and All settings. One source for the switch (aria-keyshortcuts), the View
 * menu item (accelerator), the key handler in viewport/shortcuts.ts and the About dialog's keyboard list.
 */
export const LEVEL_KEY = 'M';
/** What the keyboard list says the key does. */
export const LEVEL_KEY_HELP = 'Switch between Simple and All settings';
/** The View menu item (docs/SIMPLE_INTERFACE.md section 2): checked follows the level. */
export const LEVEL_MENU_LABEL = 'All settings';
export const LEVEL_MENU_HINT = 'Show every setting in the panels. Off shows the main settings (Simple).';
/** The button after the panel footnote (and the footnote of a closed chip-less panel). */
export const SHOW_ALL_LABEL = 'Show all settings';
export const SHOW_ALL_HINT = 'Show every setting in the panels. Nothing is lost: hidden settings keep their values.';

/** "settings" -> "setting", "tools" -> "tool", "options" -> "option". */
export function singularNoun(noun: string): string {
  return noun.length > 1 && noun.endsWith('s') ? noun.slice(0, -1) : noun;
}

/** "3 more settings" (singular "1 more setting"). `noun` is the plural: 'settings' (default), 'tools', 'options'. */
export function moreCount(count: number, noun = 'settings'): string {
  return `${count} more ${count === 1 ? singularNoun(noun) : noun}`;
}

export interface ChipWords {
  /** The visible text: "3 more settings", "3 more settings, 1 changed" or "Fewer settings". */
  label: string;
  /** A muted second part of the visible text: "(differs from the style)". */
  note?: string;
  /** The accessible name. */
  name: string;
}

/**
 * The words of a section's "more settings" chip.
 *  - closed: "3 more settings"; with changes "3 more settings, 1 changed" (name: "Show 3 more settings in Paper, 1 of them
 *    changed from the style"); where only the section is known to differ (no per-setting baseline, amendment A2):
 *    "3 more settings" plus the note "(differs from the style)" and no count of changed settings;
 *  - open: "Fewer settings" (name: "Show fewer settings in Paper").
 */
export function chipWords(o: { count: number; changed?: number; differs?: boolean; open: boolean; noun?: string; title: string; /** What a change is measured from. A dialog has no style to differ from: null. */ from?: string | null }): ChipWords {
  const noun = o.noun ?? 'settings';
  if (o.open) return { label: `Fewer ${noun}`, name: `Show fewer ${noun} in ${o.title}` };
  const base = moreCount(o.count, noun);
  const changed = o.changed ?? 0;
  const from = o.from === null ? '' : ` from ${o.from ?? 'the style'}`;
  if (changed > 0) return { label: `${base}, ${changed} changed`, name: `Show ${base} in ${o.title}, ${changed} of them changed${from}` };
  if (o.differs) return { label: base, note: '(differs from the style)', name: `Show ${base} in ${o.title} (differs from the style)` };
  return { label: base, name: `Show ${base} in ${o.title}` };
}

/** "Glue", "Glue and Height", "Paper, Glue and Height". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The button at the end of a section that its footnote link opened: "Hide Height". */
export function hideSectionWords(title: string): ChipWords {
  return { label: `Hide ${title}`, name: `Hide ${title}` };
}

/** Tooltip of a section's name in the footnote. */
export function openSectionHint(s: { title: string; changed: boolean }): string {
  return s.changed ? `${s.title} was changed on this card. Show it here.` : `Show ${s.title} here.`;
}

export interface FootnoteSection {
  title: string;
  changed: boolean;
  /** The scope to open when the name is clicked. Without one the name is plain text (nothing in it can be opened in place). */
  opens?: string;
}

export interface FootnoteData {
  /** Sections not shown in Simple (declared `all`, or with nothing but `all` settings), in panel order. */
  sections: readonly FootnoteSection[];
  /** Whether some `all` settings (or settings with no chip to open) are hidden inside the shown sections. */
  settings: boolean;
}

/**
 * The panel footnote, exact strings (section 3):
 *  - whole sections hidden: "Not shown here: Glue and Height." (a changed section: "Height (changed)");
 *  - only `all` settings hidden: "A few more settings are only in All settings.";
 *  - both: "Not shown here: Paper and Height, and a few more settings.";
 *  - nothing hidden: "" (no footnote).
 *
 * `footnoteParts` is the same sentence in pieces: every section name is its own piece, so it can be drawn as a link.
 */
export function footnoteParts(d: FootnoteData): (string | FootnoteSection)[] {
  const n = d.sections.length;
  if (n === 0) return d.settings ? ['A few more settings are only in All settings.'] : [];
  const out: (string | FootnoteSection)[] = ['Not shown here: '];
  d.sections.forEach((s, i) => {
    if (i > 0) out.push(i === n - 1 ? ' and ' : ', ');
    out.push(s);
  });
  out.push(d.settings ? ', and a few more settings.' : '.');
  return out;
}

export function footnoteName(s: FootnoteSection): string {
  return s.changed ? `${s.title} (changed)` : s.title;
}

export function footnoteText(d: FootnoteData): string {
  return footnoteParts(d)
    .map((p) => (typeof p === 'string' ? p : footnoteName(p)))
    .join('');
}

/** Added to a section's "Reset to style" hint and name only while hidden changed settings exist (section 5). */
export function resetNote(hiddenChanged: number): string {
  if (hiddenChanged <= 0) return '';
  return `This also resets ${hiddenChanged} changed ${hiddenChanged === 1 ? 'setting' : 'settings'} that Simple does not show.`;
}
