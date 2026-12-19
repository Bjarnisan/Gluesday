/**
 * UI-92 for layer groups: every new group control has a level (basic = shown in Simple, detail = only at All settings), from its
 * first commit. The table `GROUP_LEVELS` is the one place; this test fails a control id that a source file declares and the table
 * does not list, and a table that stops matching docs/LAYER_GROUPS.md section 10.
 */
import { describe, expect, it } from 'vitest';
import { GROUP_CONTROL_IDS, GROUP_LEVELS, OWNED_ELSEWHERE, groupControlLevel, groupLevel, type GroupControlId } from '../groupLevels';
import { readSources } from './readSources';

const uiSources = () => readSources('ui');

describe('GROUP_LEVELS (docs/LAYER_GROUPS.md section 10)', () => {
  it('every id is "group.<name>" and has a level of basic or detail', () => {
    expect(GROUP_CONTROL_IDS.length).toBeGreaterThan(30);
    for (const id of GROUP_CONTROL_IDS) {
      expect(id).toMatch(/^group\.[a-zA-Z]+$/);
      expect(['basic', 'detail']).toContain(GROUP_LEVELS[id]);
      expect(['basic', 'detail']).toContain(groupLevel(id));
    }
  });

  it('basic is the kit\'s simple, detail is its all', () => {
    for (const id of GROUP_CONTROL_IDS) expect(groupControlLevel(id)).toBe(GROUP_LEVELS[id] === 'basic' ? 'simple' : 'all');
  });

  it('the tree\'s controls and the first-release verbs are basic; numeric position and the bulk commands are detail', () => {
    const basic: GroupControlId[] = ['group.group', 'group.ungroup', 'group.name', 'group.caret', 'group.eye', 'group.lock', 'group.dragInto', 'group.dragOut', 'group.putIn', 'group.takeOut', 'group.keyPutIn', 'group.keyTakeOut', 'group.canvasBox', 'group.canvasTag', 'group.memberOutlines', 'group.selectMembers', 'group.pickJust', 'group.pickWhole', 'group.lockedStay', 'group.sideHandles', 'group.delete', 'group.duplicate', 'group.copy', 'group.paste', 'group.turnLeft', 'group.turnRight', 'group.flip'];
    const detail: GroupControlId[] = ['group.width', 'group.height', 'group.x', 'group.y', 'group.turnBy', 'group.raiseLower', 'group.showEvery', 'group.unlockEvery', 'group.pickInside', 'group.openAll', 'group.closeAll', 'group.levelPick'];
    for (const id of basic) expect(GROUP_LEVELS[id], id).toBe('basic');
    for (const id of detail) expect(GROUP_LEVELS[id], id).toBe('detail');
    expect([...basic, ...detail].sort()).toEqual([...GROUP_CONTROL_IDS].sort());
  });

  it('the row\'s kind icon and height stepper are not in the table (the Simple/All sweep of the piece panels owns them)', () => {
    for (const id of OWNED_ELSEWHERE) expect(Object.keys(GROUP_LEVELS)).not.toContain(id);
  });
});

describe('every group control a source declares is in the table', () => {
  it('groupControlLevel(...), groupLevel(...) and control="group.x" name listed ids; the tree uses caret, eye and lock', async () => {
    const used = new Set<string>();
    for (const { text } of await uiSources()) {
      for (const m of text.matchAll(/\b(?:groupControlLevel|groupLevel)\(\s*['"](group\.[A-Za-z]+)['"]/g)) used.add(m[1]);
      for (const m of text.matchAll(/\bcontrol=["'](group\.[A-Za-z]+)["']/g)) used.add(m[1]);
    }
    for (const id of used) expect(Object.keys(GROUP_LEVELS), `"${id}" is declared in a source file but missing from GROUP_LEVELS`).toContain(id);
    for (const id of ['group.caret', 'group.eye', 'group.lock']) expect([...used], `${id} is not declared by the group row`).toContain(id);
  });
});
