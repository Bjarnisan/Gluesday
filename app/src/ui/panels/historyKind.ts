/**
 * The kind of change a History step stands for, read from its label (DOC-247).
 *
 * History entries carry only a label (`{ id, label, at }`; the saved file keeps the same three), so the kind is worked out
 * from the words the store actions give their undo steps ("Move", "Add Star", "Hide group “Sleigh”", "Change cut" ...).
 * Pure and total: any text gives a kind, unknown words give `other`. The labels in `__tests__/historyKind.test.ts` are the
 * ones the app really produces; a new label that is not listed there still shows the neutral `other` icon.
 */
export type HistoryKind =
  | 'move'
  | 'resize'
  | 'rotate'
  | 'add'
  | 'delete'
  | 'duplicate'
  | 'paste'
  | 'colour'
  | 'text'
  | 'glue'
  | 'cut'
  | 'style'
  | 'group'
  | 'order'
  | 'visibility'
  | 'lock'
  | 'mode'
  | 'peel'
  | 'import'
  /** The first row: where the kept history starts. */
  | 'start'
  | 'other';

export const HISTORY_KINDS: readonly HistoryKind[] = [
  'move', 'resize', 'rotate', 'add', 'delete', 'duplicate', 'paste', 'colour', 'text', 'glue', 'cut', 'style',
  'group', 'order', 'visibility', 'lock', 'mode', 'peel', 'import', 'start', 'other',
];

/** The word a screen reader gets for the icon ("Moved"). */
export const HISTORY_KIND_WORD: Record<HistoryKind, string> = {
  move: 'Moved',
  resize: 'Resized',
  rotate: 'Turned',
  add: 'Added',
  delete: 'Removed',
  duplicate: 'Copied',
  paste: 'Pasted',
  colour: 'Recoloured',
  text: 'Wording changed',
  glue: 'Glue changed',
  cut: 'Cut changed',
  style: 'Look changed',
  group: 'Grouping changed',
  order: 'Order changed',
  visibility: 'Shown or hidden',
  lock: 'Locked or unlocked',
  mode: 'Mode changed',
  peel: 'Peel marks',
  import: 'Picture brought in',
  start: 'Start of the history',
  other: 'Changed',
};

/** First match wins, so the specific words come before the general ones ("Remove glitter" before "Remove"). */
const RULES: ReadonlyArray<readonly [HistoryKind, RegExp]> = [
  ['start', /^start of the undo history|weren.t saved/],
  ['peel', /\bpeel/],
  ['mode', /^moving a stuck piece |^make (loose|\d+ pieces loose)|\bmode\b/],
  ['paste', /^paste/],
  ['duplicate', /^(duplicate|exact copy|copy by dragging)/],
  ['group', /^(group|ungroup)\b|^put .+ in |^take .+ out of /],
  ['rotate', /^(rotate|turn|flip|straighten)\b/],
  ['lock', /^(lock|unlock)\b/],
  ['visibility', /^(hide|show)\b|^light on\/off/],
  ['glue', /^(glue|pour|blow|remove glitter|fix\b|stuck down with|change glue|reset glue)|\bglitter\b/],
  ['cut', /^(cut out|re-cut|new wobble|change cut|reset cut|skill\b)/],
  ['delete', /^(delete|remove)\b|^lift the tape/],
  ['add', /^(add|new)\b/],
  ['import', /^(import|picture as card background|fit photo|unpin reference|keep reference picture)/],
  ['order', /^(reorder|bring|send|height)\b/],
  ['resize', /^(scale|stretch|resize|letter size|tape (length|width))\b/],
  ['move', /^(move|nudge)\b/],
  ['colour', /colou?r|^more papers|palette/],
  ['text', /^(rename|text|edit text|wonkiness|line spacing|letter spacing)\b/],
  ['style', /^(style|scene|change|reset|card|light|main light|evenness|second shadow|no second shadow|white balance|washi|default|every piece)\b/],
];

/** Case-insensitive; the smart quotes and group names inside a label do not matter. Unknown words give `other`. */
export function historyKind(label: string): HistoryKind {
  const s = (label ?? '').trim().toLowerCase();
  if (!s) return 'other';
  for (const [kind, re] of RULES) if (re.test(s)) return kind;
  return 'other';
}
