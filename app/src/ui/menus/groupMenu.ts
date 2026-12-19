/**
 * Layer groups in the menus (docs/LAYER_GROUPS.md sections 6.8 and 8): the one place that decides which group items a pick
 * offers and what they say, shared by the Edit menu (MenuBar) and the right-click menu of a piece (viewport/ContextMenu), so the two
 * can never disagree.
 *
 * `groupMenuState` is a pure function of the project and the pick (plain data in, plain data out); `groupMenuItems` turns it into
 * menu rows whose actions call the group operations (state/groupOps). Menus never follow the Simple / All level.
 */
import { produce } from 'immer';
import { applyMoveRelative } from '../../model/groupsOps';
import { deepMembers, groupIndex, selectionUnits, ungroupTargets } from '../../model/groups';
import type { ID, Project } from '../../model/types';
import { groupSelection, labelName, moveRelative, takeOutOfGroup, ungroupSelection } from '../../state/groupOps';
import { useStore } from '../../state/store';
import type { MenuItem } from './NotepadMenu';

/** The words of the group items (section 8, exact; the ones the design did not list are in docs/OPEN_QUESTIONS.md UI-G14). */
export const GROUP_WORDS = {
  group: 'Group',
  groupHint: 'Keep the picked pieces together so they move as one',
  /** The disabled Group item says why (section 8). */
  alreadyGroup: 'It is already a group',
  needTwo: 'Pick two or more pieces to group them',
  ungroup: 'Ungroup',
  ungroupHint: 'Let the pieces in this group go their own ways again',
  noGroupPicked: 'Nothing picked is in a group',
  putIn: 'Put in a group',
  putInHint: 'Move the picked pieces into a group that is already on the card',
  takeOut: (name: string): string => `Take out of “${labelName(name)}”`,
  selectMembers: 'Select group members',
  selectMembersHint: 'Pick every piece in the group',
  selectMembersDone: 'Every piece of the group is picked already',
} as const;

export interface GroupTarget {
  id: ID;
  name: string;
}

export interface GroupMenuState {
  /** Group (Ctrl+G): two or more units are picked. */
  canGroup: boolean;
  /** Why Group is disabled (a tooltip); null when it is enabled. */
  groupWhy: string | null;
  /** Ungroup (Ctrl+Shift+G): something picked is a group, or sits in one. */
  canUngroup: boolean;
  /** The group "Take out" leaves (the one the topmost picked unit sits in), if any. */
  takeOutOf: GroupTarget | null;
  /** The groups the pick can go into, nearest first. Empty when there is none (or the pick cannot go into a group). */
  putInto: GroupTarget[];
  /** Select group members: the groups of the picked pieces that are only partly picked, whole. Empty when every group is picked whole. */
  memberPieces: ID[];
  /** Some picked piece sits in a group (Select group members is meaningful, even when it has nothing more to pick). */
  inAGroup: boolean;
}

/**
 * Where a pick may be put, in the order of the list: the groups nearest to the topmost picked piece first. A group never goes
 * into itself, a pick that is already directly in a group is not offered that group, and whatever the model refuses (a group into
 * a group while groups are one level deep) is left out: the rehearsal is the model's own `applyMoveRelative`.
 */
export function putInTargets(project: Project, selection: readonly ID[]): GroupTarget[] {
  const gi = groupIndex(project);
  if (gi.empty) return [];
  const units = selectionUnits(project, selection);
  if (!units.length) return [];
  const index = new Map(project.layers.map((l, i) => [l.id, i] as const));
  const pieces = new Set(units.flatMap((u) => (gi.group(u) ? deepMembers(project, u) : [u])));
  const top = Math.max(...project.layers.flatMap((l, i) => (pieces.has(l.id) ? [i] : [])));
  const out: { g: GroupTarget; d: number; order: number }[] = [];
  (project.groups?.list ?? []).forEach((g, order) => {
    if (units.includes(g.id)) return;
    if (units.every((u) => gi.parentOf(u) === g.id)) return;
    let possible = false;
    produce(project, (d) => {
      const r = applyMoveRelative(d, units, g.id, 'into');
      possible = r.ok && r.changed;
    });
    if (!possible) return;
    out.push({ g: { id: g.id, name: g.name }, d: distance(index, deepMembers(project, g.id), top), order });
  });
  return out.sort((a, b) => a.d - b.d || a.order - b.order).map((x) => x.g);
}

/** How far (in places of the list) the nearest piece of a group is from `at`. */
function distance(index: ReadonlyMap<ID, number>, members: readonly ID[], at: number): number {
  let best = Infinity;
  for (const m of members) best = Math.min(best, Math.abs((index.get(m) ?? at) - at));
  return best;
}

/**
 * What the status bar says of the pick: `units` is the count after "sel." (a whole group counts once), `text` the tooltip. A pick
 * without a group keeps today's words (`3 selected`); a group reads `Snowman (group of 4) picked`; several units `2 groups and
 * 1 piece picked`.
 */
export function pickSummary(project: Project, selection: readonly ID[]): { units: number; text: string } {
  const units = selectionUnits(project, selection);
  if (!units.length) return { units: 0, text: '' };
  const gi = groupIndex(project);
  const groups = units.filter((u) => gi.group(u) !== undefined);
  if (!groups.length) return { units: units.length, text: `${units.length} selected` };
  if (units.length === 1) {
    const g = gi.group(groups[0])!;
    return { units: 1, text: `${labelName(g.name)} (group of ${deepMembers(project, g.id).length}) picked` };
  }
  const loose = units.length - groups.length;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  return { units: units.length, text: `${plural(groups.length, 'group')}${loose ? ` and ${plural(loose, 'piece')}` : ''} picked` };
}

/** What the group items of the menus offer for this pick. */
export function groupMenuState(project: Project, selection: readonly ID[]): GroupMenuState {
  const gi = groupIndex(project);
  const units = selectionUnits(project, selection);
  const canGroup = units.length >= 2;
  const groupWhy = canGroup ? null : units.length === 1 && gi.group(units[0]) !== undefined ? GROUP_WORDS.alreadyGroup : GROUP_WORDS.needTwo;
  const canUngroup = ungroupTargets(project, selection).length > 0;
  const inGroup = units.filter((u) => gi.parentOf(u) !== undefined);
  let takeOutOf: GroupTarget | null = null;
  if (inGroup.length) {
    const holder = gi.group(gi.parentOf(inGroup[inGroup.length - 1])!);
    if (holder) takeOutOf = { id: holder.id, name: holder.name };
  }
  // the groups holding a picked piece that are not picked whole: their pieces are what "Select group members" adds
  const picked = new Set(selection);
  const memberPieces: ID[] = [];
  let inAGroup = false;
  const groups = new Set<ID>();
  for (const l of project.layers) if (picked.has(l.id)) for (const a of gi.ancestors(l.id)) groups.add(a);
  for (const g of groups) {
    inAGroup = true;
    for (const m of deepMembers(project, g)) if (!picked.has(m) && !memberPieces.includes(m)) memberPieces.push(m);
  }
  const order = new Map(project.layers.map((l, i) => [l.id, i] as const));
  memberPieces.sort((a, b) => order.get(a)! - order.get(b)!);
  return { canGroup, groupWhy, canUngroup, takeOutOf, putInto: putInTargets(project, selection), memberPieces, inAGroup };
}

/**
 * "Select group members": picks every piece of the groups the pick sits in (the pick stays, the rest of those groups joins it).
 * Returns false (and changes nothing) when there is nothing to add.
 */
export function selectGroupMembers(): boolean {
  const s = useStore.getState();
  const st = groupMenuState(s.project, s.selection);
  if (!st.memberPieces.length) return false;
  const want = new Set([...s.selection, ...st.memberPieces]);
  s.select(s.project.layers.filter((l) => want.has(l.id)).map((l) => l.id));
  return true;
}

/**
 * The group rows of the Edit menu: Group and Ungroup (greyed with the reason when they do not apply), `Put in a group`, `Take out
 * of “Snowman”` and `Select group members` when the pick has a group to speak of. Nothing while the menu is closed (`null`).
 */
export function groupEditItems(state: GroupMenuState | null): MenuItem[] {
  if (!state) return [];
  const rows = groupMenuItems(state, { always: true });
  if (state.inAGroup) {
    rows.push({
      id: 'select-members',
      tall: true,
      label: GROUP_WORDS.selectMembers,
      hint: state.memberPieces.length ? GROUP_WORDS.selectMembersHint : GROUP_WORDS.selectMembersDone,
      disabled: !state.memberPieces.length,
      action: () => void selectGroupMembers(),
    });
  }
  return rows;
}

/** The rows of a pick's group commands: Group, Ungroup, Put in a group (a submenu of the groups), Take out of “Snowman”. */
export function groupMenuItems(state: GroupMenuState, opts: { always?: boolean } = {}): MenuItem[] {
  // (`always`: the Edit menu keeps Group and Ungroup on screen, greyed with the reason; the right-click menu only offers what applies)
  const out: MenuItem[] = [];
  const show = (cond: boolean) => cond || !!opts.always;
  if (show(state.canGroup)) {
    out.push({ id: 'group', label: GROUP_WORDS.group, tall: true, icon: 'group', accel: 'Ctrl+G', hint: state.canGroup ? GROUP_WORDS.groupHint : (state.groupWhy ?? GROUP_WORDS.groupHint), disabled: !state.canGroup, action: () => void groupSelection() });
  }
  if (show(state.canUngroup)) {
    out.push({ id: 'ungroup', label: GROUP_WORDS.ungroup, tall: true, icon: 'ungroup', accel: 'Ctrl+Shift+G', hint: state.canUngroup ? GROUP_WORDS.ungroupHint : GROUP_WORDS.noGroupPicked, disabled: !state.canUngroup, action: () => void ungroupSelection() });
  }
  if (state.putInto.length) {
    out.push({
      id: 'put-in',
      tall: true,
      label: GROUP_WORDS.putIn,
      icon: 'group',
      hint: GROUP_WORDS.putInHint,
      // (a submenu row opens its list; the rows are the group names, nearest first)
      submenu: state.putInto.map((g) => ({
        id: `put-in:${g.id}`,
        tall: true,
        label: labelName(g.name),
        icon: 'group' as const,
        action: () => {
          const s = useStore.getState();
          void moveRelative(selectionUnits(s.project, s.selection), g.id, 'into');
        },
      })),
    });
  }
  if (state.takeOutOf) {
    out.push({ id: 'take-out', tall: true, label: GROUP_WORDS.takeOut(state.takeOutOf.name), action: () => void takeOutOfGroup() });
  }
  return out;
}
