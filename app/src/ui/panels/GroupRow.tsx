/**
 * A group's row in the Layers tree (docs/LAYER_GROUPS.md 6.2): grip, caret, the group icon, the name, then the eye and the lock
 * of the GROUP (its own flags: everything inside inherits them). No kind icon and no height stepper. Click picks everything
 * inside; F2 or a double-click on the name renames; H and L hide and lock; Left and Right close and open.
 *
 * Fixed columns, so a hidden button never moves the name; the caret, the eye and the lock declare their Simple/All level
 * through the table of groupLevels.ts. The state the row shows (picked, inside a picked group, partly hidden or locked, hidden
 * or locked by a group above) comes from `VisibleRow`, plain data from state/groupUi.
 */
import { memo } from 'react';
import { Icon } from '../kit';
import { renameGroup, toggleGroupLocked, toggleGroupVisible } from '../../state/groupOps';
import type { VisibleRow } from '../../state/groupUi';
import { Cell, FarRow, RowButton, RowName, samePlaced, TreeRow, type RowDrop, type TreeHandlers } from './treeCells';
import type { PickState, TreeKeyAction } from './treeKeys';
import { useToolPrefs } from './toolPrefs';
import { caretTitle, eyeAriaLabel, eyeTitle, groupRowTitle, lockAriaLabel, lockTitle, nickText, rowAriaLabel } from './treeWords';

export interface GroupRowProps {
  /** A row of kind 'group'. */
  row: VisibleRow;
  pick: PickState;
  renaming: boolean;
  /** The one row Tab reaches. */
  tabbable: boolean;
  drop: RowDrop | null;
  /** Name of the group above that hides / locks this one (a nested group), else null. */
  hiddenBy: string | null;
  lockedBy: string | null;
  handlers: TreeHandlers;
  /** In or near sight (listWindow.ts); else only its name is drawn. */
  whole: boolean;
}

/** The "n/m" paper nick: only some of the pieces inside are hidden (or locked), and the group itself is not. */
function nickFor(some: number, all: number, groupOn: boolean): string | undefined {
  return !groupOn && some > 0 && some < all ? nickText(some, all) : undefined;
}

const labelOf = (row: VisibleRow): string =>
  rowAriaLabel({
    name: row.name,
    kind: 'group',
    pieces: row.pieces,
    hidden: row.hidden,
    locked: row.effectiveLocked,
    someHidden: row.hiddenInside > 0,
    someLocked: row.lockedInside > 0,
  });

const GROUP_THUMB = (
  <span className="lp-thumb lp-thumb-group" aria-hidden>
    <Icon name="group" size={28} />
  </span>
);

export const GroupRow = memo(function GroupRow(props: GroupRowProps) {
  return props.whole ? <WholeGroupRow {...props} /> : <FarRow row={props.row} name={props.row.name} label={labelOf(props.row)} pick={props.pick} thumb={GROUP_THUMB} />;
}, (a, b) => samePlaced(a.row, b.row) && (['pick', 'renaming', 'tabbable', 'drop', 'hiddenBy', 'lockedBy', 'handlers', 'whole'] as const).every((k) => a[k] === b[k]));

function WholeGroupRow(props: GroupRowProps) {
  const { row, pick } = props;
  const open = !!row.expanded;
  const hiddenNick = nickFor(row.hiddenInside, row.pieces, row.hidden);
  const lockedNick = nickFor(row.lockedInside, row.pieces, row.effectiveLocked);
  const classes = [
    'is-group',
    open ? 'is-open' : 'is-closed',
    row.depth > 0 ? 'is-child' : '',
    pick === 'picked' ? 'is-selected' : '',
    pick === 'inside' ? 'is-inside' : '',
    pick === 'tick' ? 'has-pick-inside' : '',
    row.visible ? '' : 'is-hidden',
    row.hiddenByGroup ? 'is-hidden-by-group' : '',
    row.locked ? 'is-locked' : '',
    row.lockedByGroup ? 'is-locked-by-group' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const onLocalAction = (a: TreeKeyAction): boolean => {
    if (a.type === 'rename') useToolPrefs.getState().set({ renamingId: row.id });
    else if (a.type === 'hide') toggleGroupVisible(row.id);
    else if (a.type === 'lock') toggleGroupLocked(row.id);
    else return false;
    return true;
  };

  return (
    <TreeRow
      row={row}
      className={classes}
      pick={pick}
      tabbable={props.tabbable}
      renaming={props.renaming}
      ariaLabel={labelOf(row)}
      title={groupRowTitle(row.pieces)}
      drop={props.drop}
      handlers={props.handlers}
      onLocalAction={onLocalAction}
    >
      <span className="lp-grip" aria-hidden>
        ⋮⋮
      </span>
      <Cell kind="caret" control="group.caret">
        <RowButton
          icon="caret"
          variant="plain"
          seedKey="caret"
          title={caretTitle(row.name, open)}
          ariaLabel={caretTitle(row.name, open)}
          onClick={() => props.handlers.toggleOpen(row.id)}
        />
      </Cell>
      {GROUP_THUMB}
      <RowName
        id={row.id}
        text={row.name}
        current={row.name}
        renaming={props.renaming}
        ariaLabel="Group name"
        // (an empty name restores "Group N": the operation decides)
        onFinish={(commit, value) => {
          if (commit && value !== row.name) renameGroup(row.id, value);
        }}
      />
      <span className="lp-btns">
        <Cell kind="eye" control="group.eye" nick={hiddenNick}>
          <RowButton
            icon={row.visible ? 'eye' : 'eye-off'}
            active={!row.visible}
            inherited={row.hiddenByGroup}
            seedKey={row.visible ? 'Hideeye' : 'Showeye-off'}
            title={eyeTitle({ name: row.name, visible: row.visible, hiddenBy: props.hiddenBy, group: true, someHidden: row.hiddenInside > 0 })}
            ariaLabel={eyeAriaLabel(row.name, row.visible)}
            onClick={() => toggleGroupVisible(row.id)}
          />
        </Cell>
        <Cell kind="lock" control="group.lock" nick={lockedNick}>
          <RowButton
            icon={row.locked ? 'lock' : 'unlock'}
            active={row.locked}
            inherited={row.lockedByGroup}
            seedKey={row.locked ? 'Unlocklock' : 'Lock (stops accidental moves)unlock'}
            title={lockTitle({ name: row.name, locked: row.locked, lockedBy: props.lockedBy, group: true })}
            ariaLabel={lockAriaLabel(row.name, row.locked)}
            onClick={() => toggleGroupLocked(row.id)}
          />
        </Cell>
      </span>
    </TreeRow>
  );
}
