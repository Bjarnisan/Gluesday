/**
 * The words of the Layers tree: every string of docs/LAYER_GROUPS.md section 8 (row tooltips, drop chips, accessible names)
 * and 6.1 (row names), exactly. A change of wording is a change of the design: it is made in the document first.
 */
import { describe, expect, it } from 'vitest';
import { labelName } from '../../../state/groupOps';
import {
  DROP_BEHIND,
  TREE_ARIA_LABEL,
  caretTitle,
  dropPutIn,
  dropTakeOut,
  eyeAriaLabel,
  eyeTitle,
  groupRowTitle,
  lockAriaLabel,
  lockTitle,
  nickText,
  rowAriaLabel,
} from '../treeWords';

describe('accessible names (section 8)', () => {
  it('the tree', () => expect(TREE_ARIA_LABEL).toBe('Pieces and groups on the card'));

  it('the eye and the lock are named by the action', () => {
    expect(eyeAriaLabel('Snowman', true)).toBe('Hide Snowman');
    expect(eyeAriaLabel('Snowman', false)).toBe('Show Snowman');
    expect(lockAriaLabel('Snowman', false)).toBe('Lock Snowman');
    expect(lockAriaLabel('Snowman', true)).toBe('Unlock Snowman');
  });

  it('rows read as in 6.1', () => {
    expect(rowAriaLabel({ name: 'Snowman', kind: 'group', pieces: 4, hidden: true, locked: false })).toBe('Snowman, group of 4 pieces, hidden');
    expect(rowAriaLabel({ name: 'Christmas tree', kind: 'photo cut-out', hidden: false, locked: true })).toBe('Christmas tree, photo cut-out, locked');
    expect(rowAriaLabel({ name: 'Star', kind: 'shape', hidden: false, locked: false })).toBe('Star, shape');
    expect(rowAriaLabel({ name: 'Snowman', kind: 'group', pieces: 1, hidden: false, locked: false })).toBe('Snowman, group of 1 piece');
    expect(rowAriaLabel({ name: 'Snowman', kind: 'group', pieces: 4, hidden: true, locked: true })).toBe('Snowman, group of 4 pieces, hidden, locked');
  });

  it('a group with some pieces off says so (and says nothing more once the whole group is off)', () => {
    expect(rowAriaLabel({ name: 'Snowman', kind: 'group', pieces: 4, hidden: false, locked: false, someHidden: true })).toBe('Snowman, group of 4 pieces, some pieces are hidden');
    expect(rowAriaLabel({ name: 'Snowman', kind: 'group', pieces: 4, hidden: false, locked: false, someLocked: true })).toBe('Snowman, group of 4 pieces, some pieces are locked');
    expect(rowAriaLabel({ name: 'Snowman', kind: 'group', pieces: 4, hidden: true, locked: false, someHidden: true })).toBe('Snowman, group of 4 pieces, hidden');
  });
});

describe('row tooltips (section 8)', () => {
  it('caret', () => {
    expect(caretTitle('Snowman', false)).toBe('Open “Snowman”');
    expect(caretTitle('Snowman', true)).toBe('Close “Snowman”');
  });

  it('row', () => {
    expect(groupRowTitle(4)).toBe('Group of 4 pieces — double-click the name to rename');
    expect(groupRowTitle(1)).toBe('Group of 1 piece — double-click the name to rename');
  });

  it('eye of a group', () => {
    const g = { name: 'Snowman', hiddenBy: null, group: true };
    expect(eyeTitle({ ...g, visible: true })).toBe('Hide “Snowman” and its pieces');
    expect(eyeTitle({ ...g, visible: false })).toBe('Show “Snowman” and its pieces');
    expect(eyeTitle({ ...g, visible: true, someHidden: true })).toBe('Hide “Snowman” (some pieces inside are already hidden)');
  });

  it('inherited: a piece shown by its own flag but hidden by a group above', () => {
    expect(eyeTitle({ name: 'Star', visible: true, hiddenBy: 'Snowman', group: false })).toBe('Hidden because “Snowman” is hidden');
    expect(eyeTitle({ name: 'Inner', visible: true, hiddenBy: 'Snowman', group: true })).toBe('Hidden because “Snowman” is hidden');
    // its own flag off: the plain action
    expect(eyeTitle({ name: 'Star', visible: false, hiddenBy: 'Snowman', group: false })).toBe('Show');
  });

  it('lock of a group', () => {
    const g = { name: 'Snowman', lockedBy: null, group: true };
    expect(lockTitle({ ...g, locked: false })).toBe('Lock “Snowman” (stops accidental moves)');
    expect(lockTitle({ ...g, locked: true })).toBe('Unlock “Snowman”');
    expect(lockTitle({ name: 'Star', locked: false, lockedBy: 'Snowman', group: false })).toBe('Locked because “Snowman” is locked');
  });

  it('a piece keeps the words it always had', () => {
    expect(eyeTitle({ name: 'Star', visible: true, hiddenBy: null, group: false })).toBe('Hide');
    expect(eyeTitle({ name: 'Star', visible: false, hiddenBy: null, group: false })).toBe('Show');
    expect(lockTitle({ name: 'Star', locked: false, lockedBy: null, group: false })).toBe('Lock (stops accidental moves)');
    expect(lockTitle({ name: 'Star', locked: true, lockedBy: null, group: false })).toBe('Unlock');
  });

  it('the "1/2" nick', () => expect(nickText(1, 2)).toBe('1/2'));
});

describe('drop chips (section 8)', () => {
  it('the three chips', () => {
    expect(dropPutIn('Snowman')).toBe('Put in “Snowman”');
    expect(dropTakeOut('Snowman')).toBe('Take out of “Snowman”');
    expect(DROP_BEHIND).toBe('Behind everything');
  });
});

describe('names in labels are cut to 24 characters', () => {
  const long = 'A very long name for a snowman group';
  it('tooltips and chips cut it, with an ellipsis', () => {
    const cut = labelName(long);
    expect(cut.length).toBeLessThanOrEqual(24);
    expect(cut.endsWith('…')).toBe(true);
    for (const s of [caretTitle(long, false), eyeTitle({ name: long, visible: true, hiddenBy: null, group: true }), lockTitle({ name: long, locked: false, lockedBy: null, group: true }), dropPutIn(long), dropTakeOut(long)]) {
      expect(s).toContain(cut);
      expect(s).not.toContain(long);
    }
  });

  it('the accessible names keep the whole name (a screen reader has no width to save)', () => {
    expect(eyeAriaLabel(long, true)).toBe(`Hide ${long}`);
    expect(lockAriaLabel(long, false)).toBe(`Lock ${long}`);
    expect(rowAriaLabel({ name: long, kind: 'group', pieces: 2, hidden: false, locked: false })).toBe(`${long}, group of 2 pieces`);
  });

  it('a short name is left alone', () => expect(dropPutIn('Snowman')).toBe('Put in “Snowman”'));
});

describe('plain words', () => {
  it('no jargon in any string the tree can say', () => {
    const all = [
      TREE_ARIA_LABEL,
      caretTitle('X', true),
      caretTitle('X', false),
      groupRowTitle(2),
      eyeTitle({ name: 'X', visible: true, hiddenBy: 'Y', group: true }),
      eyeTitle({ name: 'X', visible: true, hiddenBy: null, group: true, someHidden: true }),
      lockTitle({ name: 'X', locked: false, lockedBy: 'Y', group: true }),
      dropPutIn('X'),
      dropTakeOut('X'),
      DROP_BEHIND,
      rowAriaLabel({ name: 'X', kind: 'group', pieces: 3, hidden: false, locked: false, someHidden: true }),
    ].join(' | ');
    expect(all).not.toMatch(/\b(node|child|children|parent|wrapper|flatten|unit|level|pile)\b/i);
  });
});
