import { describe, expect, it } from 'vitest';
import { HISTORY_KINDS, HISTORY_KIND_WORD, historyKind, type HistoryKind } from '../historyKind';

/**
 * Fixtures: the undo labels the app really gives its steps (found by reading the store actions: state/store.ts, groupOps.ts,
 * groupTurn.ts, pieceDefaults.ts, layerOps.ts, LayersPanel / PropertiesPanel / KindProps / StylePanel, Viewport.tsx,
 * ContextMenu.tsx, shortcuts.ts, scene/sceneOps.ts, glitter/text.ts, ai/assetActions.ts, ai/mat/place.ts, ModeSwitch.tsx,
 * project/io.ts, project/styleSwitch.ts, project/moodboard.ts, history/nav.ts).
 */
const FIXTURES: ReadonlyArray<readonly [string, HistoryKind]> = [
  // move / resize / rotate
  ['Move', 'move'], ['Nudge', 'move'], ['Move again', 'move'],
  ['Scale', 'resize'], ['Stretch', 'resize'], ['Letter size', 'resize'], ['Tape length', 'resize'], ['Tape width', 'resize'],
  ['Rotate', 'rotate'], ['Flip', 'rotate'], ['Straighten', 'rotate'], ['Turn group “Sleigh”', 'rotate'], ['Turn 3 pieces', 'rotate'], ['Flip group “Sleigh”', 'rotate'], ['Flip 3 pieces', 'rotate'],
  // add / delete / duplicate / paste
  ['Add Star', 'add'], ['Add light', 'add'], ['Add Photo of the dog', 'add'], ['New wobble', 'cut'],
  ['Delete', 'delete'], ['Delete group “Sleigh”', 'delete'], ['Delete 2 groups', 'delete'], ['Remove light', 'delete'],
  ['Remove card background picture', 'delete'], ['Remove picture and 2 pieces', 'delete'],
  ['Duplicate', 'duplicate'], ['Duplicate group “Sleigh”', 'duplicate'], ['Duplicate 2 groups', 'duplicate'], ['Duplicate light', 'duplicate'],
  ['Exact copy', 'duplicate'], ['Copy by dragging', 'duplicate'],
  ['Paste', 'paste'], ['Paste exact copy', 'paste'],
  // colour / text
  ['Shape colour', 'colour'], ['Tape colour', 'colour'],
  ['Rename', 'text'], ['Rename card', 'text'], ['Rename group', 'text'], ['Wonkiness', 'text'], ['Line spacing', 'text'], ['Letter spacing', 'text'],
  // glue / cut / style
  ['Glue stroke', 'glue'], ['Glue smear', 'glue'], ['Pour glitter', 'glue'], ['Blow', 'glue'], ['Remove glitter', 'glue'],
  ['Fix in place', 'glue'], ['Fix 3 pieces in place', 'glue'], ['Stuck down with: follow the default', 'glue'], ['Stuck down with: every piece follows the default', 'glue'], ['Change glue', 'glue'],
  ['Cut out Star', 'cut'], ['Re-cut Star', 'cut'], ['Change cut', 'cut'], ['Reset cut to style', 'cut'], ['Skill: custom', 'cut'], ['Skill: every piece follows the default', 'cut'],
  ['Style: Plain paper', 'style'], ['Scene: Cosy', 'style'], ['Scene to style', 'style'], ['Change edge', 'style'], ['Reset to style', 'style'],
  ['Card age', 'style'], ['Card wrinkles', 'style'], ['Washi pattern', 'style'], ['Light kind', 'style'], ['Main light', 'style'], ['Evenness', 'style'],
  ['Second shadow', 'style'], ['No second shadow', 'style'], ['White balance: Keep my mood', 'style'],
  // group / order / visibility / lock
  ['Group 3 pieces', 'group'], ['Ungroup “Sleigh”', 'group'], ['Ungroup 2 groups', 'group'], ['Put “Star” in “Sleigh”', 'group'], ['Take “Star” out of “Sleigh”', 'group'],
  ['Reorder', 'order'], ['Bring forward', 'order'], ['Send backward', 'order'], ['Height', 'order'],
  ['Hide', 'visibility'], ['Show', 'visibility'], ['Show all', 'visibility'], ['Hide group “Sleigh”', 'visibility'], ['Light on/off', 'visibility'],
  ['Lock', 'lock'], ['Unlock', 'lock'], ['Lock group “Sleigh”', 'lock'], ['Unlock 2 groups', 'lock'],
  // mode / peel / import
  ['Moving a stuck piece leaves no mark', 'mode'], ['Moving a stuck piece leaves a mark', 'mode'], ['Moving a stuck piece is not allowed', 'mode'], ['Make loose', 'mode'], ['Make 3 pieces loose', 'mode'],
  ['Peel marks from dry-fit moves', 'peel'],
  ['Import 3 pictures', 'import'], ['Picture as card background', 'import'], ['Fit photo to card', 'import'], ['Unpin reference', 'import'], ['Keep reference picture', 'import'], ['Remove reference picture', 'delete'],
  // the first row
  ['Start of the undo history', 'start'], ['Older steps weren’t saved with the card', 'start'], ['Older steps need a photo you removed, so they weren’t saved', 'start'],
  // unknown
  ['Edit', 'other'], ['Frobnicate', 'other'], ['', 'other'], ['A', 'other'],
];

describe('historyKind', () => {
  it.each(FIXTURES)('%s -> %s', (label, kind) => {
    expect(historyKind(label)).toBe(kind);
  });

  it('ignores case and surrounding space', () => {
    expect(historyKind('  MOVE ')).toBe('move');
    expect(historyKind('delete group “x”')).toBe('delete');
  });

  it('never throws on odd input and always gives a known kind', () => {
    for (const s of ['\n', '   ', '😀', 'x'.repeat(5000), '(((', '\\']) expect(HISTORY_KINDS).toContain(historyKind(s));
  });

  it('every kind has a screen-reader word', () => {
    for (const k of HISTORY_KINDS) expect(HISTORY_KIND_WORD[k].length).toBeGreaterThan(2);
  });

  it('the fixtures cover every kind', () => {
    const seen = new Set(FIXTURES.map(([, k]) => k));
    for (const k of HISTORY_KINDS) expect(seen.has(k)).toBe(true);
  });
});
