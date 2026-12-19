/**
 * Which group controls show in Simple and which only at All settings (docs/LAYER_GROUPS.md section 10, amendment G16).
 *
 * `GROUP_LEVELS` is the one table `controlId -> 'basic' | 'detail'`. It is wired into the level kit (ui/level) in one place:
 * a control declares `<Setting level={groupControlLevel('group.caret')}>` and the kit does the rest ("basic" is the kit's
 * `simple`: shown at both levels; "detail" is the kit's `all`: only at All settings). Every new group control has an id
 * here from its first commit (UI-92), basic or detail; `groupLevels.test.ts` fails an id that is used and not listed.
 *
 * The first release (amendment G1) builds the Layers tree and the keys; the ids of the controls of the deferred
 * second step (numeric group Position, Open all ...) are listed too, so the table already holds the whole of section 10.
 *
 * Not in this table, on purpose: the row's kind icon and height stepper (`OWNED_ELSEWHERE`): those exist today and belong to
 * the Simple/All sweep of the piece panels, which declares them (proposed: detail).
 */
import type { ControlLevel } from '../level/levels';

export type GroupLevel = 'basic' | 'detail';

export const GROUP_LEVELS = {
  // ---- basic: Group, Ungroup (keys, Edit menu, both menus, "Group them", "Ungroup")
  'group.group': 'basic',
  'group.ungroup': 'basic',
  // the group's name: row rename, F2, double-click, the Properties name box
  'group.name': 'basic',
  // the Layers tree
  'group.caret': 'basic',
  'group.eye': 'basic',
  'group.lock': 'basic',
  // drag into and out, Put in a group, Take out of, Alt+Shift+Left and Right
  'group.dragInto': 'basic',
  'group.dragOut': 'basic',
  'group.putIn': 'basic',
  'group.takeOut': 'basic',
  'group.keyPutIn': 'basic',
  'group.keyTakeOut': 'basic',
  // the canvas box, tag and member outlines
  'group.canvasBox': 'basic',
  'group.canvasTag': 'basic',
  'group.memberOutlines': 'basic',
  // lane G3: Select group members (Edit menu), Pick just this piece / Pick the whole group (right-click), the status line that says
  // how many locked pieces stayed behind, and the side handles of a picked group (drawn when every piece is turned a quarter)
  'group.selectMembers': 'basic',
  'group.pickJust': 'basic',
  'group.pickWhole': 'basic',
  'group.lockedStay': 'basic',
  'group.sideHandles': 'basic',
  // delete, duplicate, copy, paste of groups
  'group.delete': 'basic',
  'group.duplicate': 'basic',
  'group.copy': 'basic',
  'group.paste': 'basic',
  // Turn left 15, Turn right 15, Flip group
  'group.turnLeft': 'basic',
  'group.turnRight': 'basic',
  'group.flip': 'basic',

  // ---- detail: group Width, Height, X, Y, Turn by; Raise or lower the group
  'group.width': 'detail',
  'group.height': 'detail',
  'group.x': 'detail',
  'group.y': 'detail',
  'group.turnBy': 'detail',
  'group.raiseLower': 'detail',
  // Show every piece, Unlock every piece, Pick the pieces inside, Open all and Close all groups
  'group.showEvery': 'detail',
  'group.unlockEvery': 'detail',
  'group.pickInside': 'detail',
  'group.openAll': 'detail',
  'group.closeAll': 'detail',
  // the boundary level pick while dragging
  'group.levelPick': 'detail',
} as const satisfies Record<string, GroupLevel>;

export type GroupControlId = keyof typeof GROUP_LEVELS;

/** Every id of the table. */
export const GROUP_CONTROL_IDS = Object.keys(GROUP_LEVELS) as GroupControlId[];

/** Controls of the rows that the Simple/All design declares itself (they exist today). */
export const OWNED_ELSEWHERE = ['row.kindIcon', 'row.heightStepper'] as const;

/** basic or detail. */
export function groupLevel(id: GroupControlId): GroupLevel {
  return GROUP_LEVELS[id];
}

/** The level kit's word for it: `simple` (shown at both levels) or `all` (only at All settings). */
export function groupControlLevel(id: GroupControlId): Extract<ControlLevel, 'simple' | 'all'> {
  return GROUP_LEVELS[id] === 'basic' ? 'simple' : 'all';
}
