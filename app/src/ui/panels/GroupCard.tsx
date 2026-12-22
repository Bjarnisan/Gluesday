/**
 * The Properties card of layer groups (docs/LAYER_GROUPS.md section 7, first-release slice). `GroupCard` sits at the top of the
 * Properties panel and says what the pick amounts to:
 *   - one group picked: a note card `Group “Snowman” — 4 pieces`, what is in it, the `Group name` box and `Ungroup`, then the
 *     line that tells the panels below act on every piece (hidden ones included);
 *   - two or more units picked: today's `N pieces selected` note (or `A group and 2 pieces — 6 pieces in all`) and a 44 px
 *     `Group them` button;
 *   - one piece picked whose group holds more pieces: `In “Snowman” — Pick the whole group`;
 *   - nothing picked: today's text plus `Pick two or more pieces and press Ctrl+G to keep them together.`
 * `GroupPosition` is the group's Position section: Turn left 15, Turn right 15, Flip (mirror), all baked per piece, one undo
 * step each. A card WITHOUT groups renders what it always did (the multi-pick note) plus the Group them button.
 *
 * Every control declares its Simple level through ui/panels/groupLevels.ts (UI-92); the scope id is `props:group`.
 * The strings are in groupCardText.ts. Every colour is a theme token; no blur; hit boxes 44 px; text at least 13 px.
 */
import { useEffect, useState } from 'react';
import { deepMembers } from '../../model/groups';
import type { ID, Project } from '../../model/types';
import { isPieceLayer } from '../../build/builder';
import { flipPicked, groupSelection, renameGroup, ungroup } from '../../state/groupOps';
import { turnPicked } from '../../state/groupTurn';
import { useStore } from '../../state/store';
import { Button, Field, Panel, TextInput } from '../kit';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { Section } from './controls';
import { pickedBoxCentre } from './groupBox';
import { GROUP_CARD_TEXT as T, compositionLine, pickState } from './groupCardText';
import { groupControlLevel } from './groupLevels';
import './groupCard.css';

const st = () => useStore.getState();
/** 15 degrees, in radians. */
const FIFTEEN = (15 * Math.PI) / 180;

/** The name box: commits on Enter or when it loses the focus (one `Rename group` step; nothing when unchanged; empty restores "Group N"). */
function GroupNameBox(props: { id: ID; name: string }) {
  const [text, setText] = useState(props.name);
  // a rename from elsewhere (the list, F2) shows here
  useEffect(() => setText(props.name), [props.name]);
  const commit = () => {
    const r = renameGroup(props.id, text);
    setText(r.name ?? props.name);
  };
  return (
    <Field label={T.nameLabel} inline>
      <TextInput value={text} onChange={setText} onEnter={commit} onBlur={commit} maxLength={80} ariaLabel={T.nameLabel} />
    </Field>
  );
}

export function GroupCard(props: { project: Project; selection: readonly ID[] }) {
  const s = pickState(props.project, props.selection);
  if (s.kind === 'none') return <p className="pp-soft pp-group-hint">{T.hint}</p>;

  if (s.kind === 'piece') {
    if (!s.group || s.groupPieces < 2) return null;
    const group = s.group;
    return (
      <div className="pp-ingroup" data-level-chrome="link">
        <span>{T.inGroup(group.name)}</span>
        <button type="button" className="pp-ingroup-link" title={T.pickWholeTitle} onClick={() => st().select(deepMembers(st().project, group.id))}>
          {T.pickWhole}
        </button>
      </div>
    );
  }

  if (s.kind === 'units') {
    return (
      <>
        <div className="pp-multi">{T.multiNote(s, s.layers.some(isPieceLayer))}</div>
        <LevelScope id="props:group" title="Group" level="simple" chip="none">
          <Setting level={groupControlLevel('group.group')}>
            <div className="pp-group-them">
              <Button className="pp-group-btn" title={T.groupThemTitle} onClick={() => void groupSelection()}>
                {T.groupThem}
              </Button>
            </div>
          </Setting>
        </LevelScope>
      </>
    );
  }

  const { group, pieces, hidden } = s;
  return (
    <LevelScope id="props:group" title="Group" level="simple" chip="none">
      <Panel tone="note" className="pp-group-card" seed="pp-group-card" title={T.heading(group.name, pieces.length)}>
        <p className="pp-group-comp">{compositionLine(pieces)}</p>
        <div className="pp-group-name-row">
          <Setting level={groupControlLevel('group.name')}>
            <GroupNameBox key={group.id} id={group.id} name={group.name} />
          </Setting>
          <Setting level={groupControlLevel('group.ungroup')}>
            <Button className="pp-group-btn" title="Let the pieces in this group go their own ways again" onClick={() => void ungroup([group.id])}>
              {T.ungroup}
            </Button>
          </Setting>
        </div>
        <p className="pp-group-applies">{T.applies(group.name, pieces.length, hidden)}</p>
      </Panel>
    </LevelScope>
  );
}

/** The Position section of a picked group (more than one piece: a group of one shows its piece's own Position). */
export function GroupPosition(props: { project: Project; selection: readonly ID[] }) {
  const s = pickState(props.project, props.selection);
  if (s.kind !== 'group') return null;
  const { group } = s;
  const blocked = group.locked ? T.lockedGroup(group.name) : undefined;
  const centre = () => pickedBoxCentre(st().project, st().selection);
  return (
    <Section title={T.positionTitle} id="group-position" level="simple" className="pp-transform pp-group-pos" chip="none">
      <p className="pp-desc">{T.positionNote}</p>
      <div className="pp-frow pp-group-turns">
        <Setting level={groupControlLevel('group.turnLeft')}>
          <Button className="pp-group-btn" disabled={group.locked} title={blocked ?? 'Turn the whole group a little to the left'} onClick={() => void turnPicked(-FIFTEEN, centre())}>
            {T.turnLeft}
          </Button>
        </Setting>
        <Setting level={groupControlLevel('group.turnRight')}>
          <Button className="pp-group-btn" disabled={group.locked} title={blocked ?? 'Turn the whole group a little to the right'} onClick={() => void turnPicked(FIFTEEN, centre())}>
            {T.turnRight}
          </Button>
        </Setting>
      </div>
      <div className="pp-frow">
        <Setting level={groupControlLevel('group.flip')}>
          <Button className="pp-group-btn" disabled={group.locked} title={blocked ?? 'Mirror the whole group left to right'} onClick={() => void flipPicked(centre()?.[0] ?? null)}>
            {T.flip}
          </Button>
        </Setting>
      </div>
    </Section>
  );
}
